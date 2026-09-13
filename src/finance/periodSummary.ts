import type { Account, Category, Transaction } from '../types';
import { CoreCalculations } from './calculations/coreCalculations';
import type {
  CategoryBreakdown,
  MerchantBreakdown,
} from './types';
import { parseLocalDate } from '../utils/dates';
import { parseRupeesToPaise, toRupees } from '../utils/money';

/**
 * FinancialPeriodSummary — the SINGLE shared aggregation every surface uses:
 * Home insights, Analytics, Wrapped, PDF. No surface re-implements totals.
 *
 * Money math stays in integer paise. Transfers are NEVER counted as
 * income or expense (enforced inside CoreCalculations).
 */
export interface PeriodCategoryTotal {
  categoryId: string;
  name: string;
  color: string;
  icon: string;
  amount: number;
  amountPaise: number;
  percentage: number;
  txCount: number;
}

export interface PeriodMerchantTotal {
  merchant: string;
  amount: number;
  amountPaise: number;
  txCount: number;
}

export interface FinancialPeriodSummary {
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  income: number;
  incomePaise: number;
  expense: number;
  expensePaise: number;
  transfer: number;
  transferPaise: number;
  netFlow: number;
  netFlowPaise: number;
  /**
   * Correct period accounting (v0.3): reconstructed from each account's
   * initial seed plus its own ledger legs — NEVER from today's balances.
   * opening = state immediately before startDate.
   * closing = opening + income − expense (± transfer edge legs).
   * Internal transfers cancel out globally; source↓ / destination↑ per leg.
   * Precondition: pass the complete account list (active + inactive).
   */
  openingBalance: number;
  openingBalancePaise: number;
  closingBalance: number;
  closingBalancePaise: number;
  transactionCount: number;
  expenseCount: number;
  incomeCount: number;
  categoryTotals: PeriodCategoryTotal[];
  merchantTotals: PeriodMerchantTotal[];
  largestTransaction: Transaction | null;
  /** 0..1 when income > 0, else null (not meaningful). */
  savingsRate: number | null;
  dailyAvgSpending: number;
}

export interface PeriodComparison {
  spendingPctChange: number | null;
  incomePctChange: number | null;
  perCategory: Array<{
    categoryId: string;
    name: string;
    current: number;
    previous: number;
    pctChange: number | null;
  }>;
  isDataSufficient: boolean;
}

function txPaise(t: Transaction): number {
  if (typeof t.amountPaise === 'number' && Number.isFinite(t.amountPaise)) return Math.round(t.amountPaise);
  if (typeof t.amount === 'number' && Number.isFinite(t.amount)) return parseRupeesToPaise(t.amount) ?? 0;
  return 0;
}

function inRange(date: string | undefined, start: string, end: string): boolean {
  if (!date) return false;
  return date >= start && date <= end;
}

/**
 * Per-account ledger reconstruction for one period (integer paise).
 * Lives inside buildSummaryFromInPeriod, fed either by a full-array scan
 * (summarizePeriod) or by one per-account SQL aggregate
 * (summarizePeriodScoped via TransactionRepository.getPrePeriodAccountDeltas):
 *   open_i   = (existed at start ? initial_i : 0) + pre-period legs
 *   close_i  = open_i + in-period legs + (created inside period ? initial_i : 0)
 * Legs: income→account +, expense→account −, transfer source −, transfer dest +.
 * Internal transfers cancel globally; one-sided transfer legs move net worth
 * exactly once. Accounts created after the period contribute zero.
 */

export function summarizePeriod(
  transactions: Transaction[],
  accounts: Account[],
  categories: Category[],
  startDate: string,
  endDate: string
): FinancialPeriodSummary {
  const beforeOf = (accountId: string): number => {
    let before = 0;
    for (const t of transactions || []) {
      // Strictly pre-period legs only — in-period and post-period legs excluded.
      if (!t || !t.date || t.date >= startDate) continue;
      const p = txPaise(t);
      if (p === 0) continue;
      if (t.type === 'income' && t.accountId === accountId) before += p;
      else if (t.type === 'expense' && t.accountId === accountId) before -= p;
      else if (t.type === 'transfer') {
        if (t.accountId === accountId) before -= p;
        if (t.toAccountId === accountId) before += p;
      }
    }
    return before;
  };
  const inPeriod = (transactions || []).filter((t) => t && inRange(t.date, startDate, endDate));
  return buildSummaryFromInPeriod(inPeriod, accounts, categories, startDate, endDate, beforeOf);
}

/**
 * Scope-correct period summary WITHOUT hydrating full history (0.6.2).
 * In-period legs come from a range-bounded repository read; pre-period legs
 * come from one per-account SQL aggregate. Opening/closing balances are
 * bit-identical to summarizePeriod over the full ledger.
 */
export async function summarizePeriodScoped(
  accounts: Account[],
  categories: Category[],
  startDate: string,
  endDate: string
): Promise<FinancialPeriodSummary> {
  const { TransactionRepository } = await import('../database/repositories/TransactionRepository');
  const [inPeriod, deltas] = await Promise.all([
    TransactionRepository.getTransactions({ startDate, endDate }),
    TransactionRepository.getPrePeriodAccountDeltas(startDate),
  ]);
  const beforeOf = (accountId: string): number => deltas.get(accountId) ?? 0;
  return buildSummaryFromInPeriod(inPeriod, accounts, categories, startDate, endDate, beforeOf);
}
/**
 * Shared builder: every figure derives from in-period legs plus a
 * per-account pre-period delta provider. summarizePeriod (full array) and
 * summarizePeriodScoped (bounded reads) produce identical output.
 */
function buildSummaryFromInPeriod(
  inPeriod: Transaction[],
  accounts: Account[],
  categories: Category[],
  startDate: string,
  endDate: string,
  beforeOf: (accountId: string) => number
): FinancialPeriodSummary {
  const range = { startDate, endDate, label: `${startDate} → ${endDate}` };
  const summary = CoreCalculations.calculateSummary(inPeriod || [], accounts || [], range);
  const cats: CategoryBreakdown[] = CoreCalculations.calculateCategoryBreakdown(
    inPeriod || [],
    categories || [],
    range
  );
  const merchants: MerchantBreakdown[] = CoreCalculations.calculateMerchantBreakdown(
    inPeriod || [],
    range,
    10
  );

  let largest: Transaction | null = null;
  let largestPaise = -1;
  for (const t of inPeriod || []) {
    if (!t || t.type !== 'expense') continue;
    const p = txPaise(t);
    if (p > largestPaise) {
      largestPaise = p;
      largest = t;
    }
  }

  // Paise-first totals: sum integer paise directly, convert once for display.
  // Never Math.round(rupees * 100) — that reintroduces binary float drift.
  let incomePaise = 0;
  let expensePaise = 0;
  let transferPaise = 0;
  for (const t of inPeriod || []) {
    if (!t) continue;
    const p = txPaise(t);
    if (t.type === 'income') incomePaise += p;
    else if (t.type === 'expense') expensePaise += p;
    else if (t.type === 'transfer') transferPaise += p;
  }
  const netFlowPaise = incomePaise - expensePaise;
  // Opening/closing from per-account pre-period deltas + in-period legs.
  // v0.4: noon-safe local parse. BAN new Date("YYYY-MM-DD") (UTC midnight).
  const startMs = parseLocalDate(startDate)?.getTime() ?? NaN;
  const endMs = (parseLocalDate(endDate)?.getTime() ?? NaN) + 24 * 60 * 60 * 1000 - 1;
  let openingPaise = 0;
  let closingPaise = 0;
  for (const a of accounts || []) {
    if (!a) continue;
    const initial =
      typeof a.initialBalancePaise === 'number' && Number.isFinite(a.initialBalancePaise)
        ? Math.round(a.initialBalancePaise)
        : 0;
    const createdAt = typeof a.createdAt === 'number' ? a.createdAt : 0;
    const existedAtStart = createdAt < startMs;
    const createdInside = createdAt >= startMs && createdAt <= endMs;
    const before = beforeOf(a.id);
    let inside = 0;
    for (const t of inPeriod || []) {
      if (!t || !t.date) continue;
      const p = txPaise(t);
      if (p === 0) continue;
      if (t.type === 'income' && t.accountId === a.id) inside += p;
      else if (t.type === 'expense' && t.accountId === a.id) inside -= p;
      else if (t.type === 'transfer') {
        if (t.accountId === a.id) inside -= p;
        if (t.toAccountId === a.id) inside += p;
      }
    }
    openingPaise += (existedAtStart ? initial : 0) + before;
    closingPaise += (existedAtStart ? initial : 0) + before + inside + (createdInside ? initial : 0);
  }
  const openingBalance = toRupees(openingPaise);
  const closingBalance = toRupees(closingPaise);

  return {
    startDate,
    endDate,
    income: toRupees(incomePaise),
    incomePaise,
    expense: toRupees(expensePaise),
    expensePaise,
    transfer: toRupees(transferPaise),
    transferPaise,
    netFlow: toRupees(netFlowPaise),
    netFlowPaise,
    openingBalance,
    openingBalancePaise: openingPaise,
    closingBalance,
    closingBalancePaise: closingPaise,
    transactionCount: summary.txCount,
    expenseCount: summary.expenseTxCount,
    incomeCount: summary.incomeTxCount,
    categoryTotals: cats.map((c) => ({
      categoryId: c.categoryId,
      name: c.name,
      color: c.color,
      icon: c.icon,
      amount: c.amount,
      amountPaise: parseRupeesToPaise(c.amount) ?? 0,
      percentage: c.percentage,
      txCount: c.txCount,
    })),
    merchantTotals: merchants.map((m) => ({
      merchant: m.merchant,
      amount: m.totalAmount,
      amountPaise: parseRupeesToPaise(m.totalAmount) ?? 0,
      txCount: m.txCount,
    })),
    largestTransaction: largest,
    savingsRate: incomePaise > 0 ? netFlowPaise / incomePaise : null,
    dailyAvgSpending: summary.dailyAvgSpending,
  };
}

function pctChange(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? null : 0;
  return ((current - previous) / previous) * 100;
}

/** Previous-period comparison. Nulls mean "not enough data" — never fabricate. */
export function comparePeriods(
  current: FinancialPeriodSummary,
  previous: FinancialPeriodSummary
): PeriodComparison {
  const sufficient =
    previous.transactionCount > 0 && (previous.expensePaise > 0 || previous.incomePaise > 0);
  const prevByCat = new Map(previous.categoryTotals.map((c) => [c.categoryId, c]));
  const perCategory = current.categoryTotals.slice(0, 6).map((c) => {
    const p = prevByCat.get(c.categoryId);
    return {
      categoryId: c.categoryId,
      name: c.name,
      current: c.amount,
      previous: p ? p.amount : 0,
      pctChange: p ? pctChange(c.amountPaise, p.amountPaise) : null,
    };
  });
  return {
    spendingPctChange: sufficient ? pctChange(current.expensePaise, previous.expensePaise) : null,
    incomePctChange: sufficient ? pctChange(current.incomePaise, previous.incomePaise) : null,
    perCategory,
    isDataSufficient: sufficient,
  };
}

/** Shift a YYYY-MM-DD month back by n months, returning [start, end] of that month. */
export function shiftMonthRange(startDate: string, endDate: string, backByMonths: number): { start: string; end: string } {
  const [y, m] = startDate.split('-').map(Number);
  const base = new Date(y, m - 1 - backByMonths, 1);
  const s = `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-01`;
  const last = new Date(base.getFullYear(), base.getMonth() + 1, 0);
  const e = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`;
  void endDate;
  return { start: s, end: e };
}
