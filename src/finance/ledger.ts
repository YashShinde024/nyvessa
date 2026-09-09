/**
 * Canonical financial ledger — the ONE authoritative money engine.
 * All screens (Home, Transactions, Insights, Pulse, Wrapped, Budgets,
 * Health, PDF, Exports) must consume this; none may invent totals.
 *
 * Money in integer paise. Transfers globally neutral, account-leg aware.
 * Historical periods reconstruct from initial balances + ledger legs —
 * NEVER from today's live balance.
 */
import { parseLocalDate } from '../utils/dates';
import { toPaise, toRupees } from '../utils/money';

export interface LedgerTransaction {
  amountPaise?: number;
  amount?: number;
  type: 'expense' | 'income' | 'transfer';
  accountId: string;
  toAccountId?: string;
  date: string; // YYYY-MM-DD local
}

export interface LedgerAccount {
  id: string;
  initialBalancePaise?: number;
  createdAt?: number;
}

export function ledgerPaise(t: LedgerTransaction): number {
  if (typeof t.amountPaise === 'number' && Number.isFinite(t.amountPaise)) return Math.round(t.amountPaise);
  if (typeof t.amount === 'number' && Number.isFinite(t.amount)) return toPaise(t.amount);
  return 0;
}

function legDelta(t: LedgerTransaction, accountId: string): number {
  const p = ledgerPaise(t);
  if (p === 0) return 0;
  if (t.type === 'income' && t.accountId === accountId) return p;
  if (t.type === 'expense' && t.accountId === accountId) return -p;
  if (t.type === 'transfer') {
    let d = 0;
    if (t.accountId === accountId) d -= p;
    if (t.toAccountId === accountId) d += p;
    return d;
  }
  return 0;
}

/** State of one account immediately before startDate (opening). */
export function getAccountBalanceAtDate(
  account: LedgerAccount,
  transactions: LedgerTransaction[],
  atDate: string
): number {
  const initial = Number.isFinite(account.initialBalancePaise) ? Math.round(account.initialBalancePaise as number) : 0;
  let bal = initial;
  for (const t of transactions) {
    if (!t || !t.date || t.date >= atDate) continue;
    bal += legDelta(t, account.id);
  }
  return bal;
}

export function getOpeningBalance(
  account: LedgerAccount,
  transactions: LedgerTransaction[],
  startDate: string
): number {
  return getAccountBalanceAtDate(account, transactions, startDate);
}

export function getClosingBalance(
  account: LedgerAccount,
  transactions: LedgerTransaction[],
  endDate: string
): number {
  const initial = Number.isFinite(account.initialBalancePaise) ? Math.round(account.initialBalancePaise as number) : 0;
  let bal = initial;
  for (const t of transactions) {
    if (!t || !t.date || t.date > endDate) continue;
    bal += legDelta(t, account.id);
  }
  return bal;
}

export interface PeriodLedgerSummary {
  openingPaise: number;
  closingPaise: number;
  incomePaise: number;
  expensePaise: number;
  transferOutPaise: number;
  transferInPaise: number;
  netFlowPaise: number;
  opening: number;
  closing: number;
  income: number;
  expense: number;
  netFlow: number;
}

/**
 * Reconstruct full ledger state for a period across accounts.
 * Invariant: opening + income − expense − transferOut + transferIn = closing.
 */
export function reconstructLedgerState(
  transactions: LedgerTransaction[],
  accounts: LedgerAccount[],
  startDate: string,
  endDate: string
): PeriodLedgerSummary {
  let openingPaise = 0;
  let incomePaise = 0;
  let expensePaise = 0;
  let transferOutPaise = 0;
  let transferInPaise = 0;

  for (const a of accounts) {
    if (!a) continue;
    openingPaise += getOpeningBalance(a, transactions, startDate);
  }

  for (const t of transactions || []) {
    if (!t || !t.date || t.date < startDate || t.date > endDate) continue;
    const p = ledgerPaise(t);
    if (t.type === 'income') incomePaise += p;
    else if (t.type === 'expense') expensePaise += p;
    else if (t.type === 'transfer') {
      transferOutPaise += p;
      transferInPaise += p;
    }
  }

  const closingPaise = openingPaise + incomePaise - expensePaise;
  return {
    openingPaise,
    closingPaise,
    incomePaise,
    expensePaise,
    transferOutPaise,
    transferInPaise,
    netFlowPaise: incomePaise - expensePaise,
    opening: toRupees(openingPaise),
    closing: toRupees(closingPaise),
    income: toRupees(incomePaise),
    expense: toRupees(expensePaise),
    netFlow: toRupees(incomePaise - expensePaise),
  };
}

export function summarizePeriod(
  transactions: LedgerTransaction[],
  accounts: LedgerAccount[],
  startDate: string,
  endDate: string
): PeriodLedgerSummary {
  // Validate local calendar semantics early (BAN new Date("YYYY-MM-DD")).
  if (!parseLocalDate(startDate) || !parseLocalDate(endDate)) {
    throw new Error('summarizePeriod requires local YYYY-MM-DD dates');
  }
  return reconstructLedgerState(transactions, accounts, startDate, endDate);
}

/** Explicit split: live net-worth vs period balances. Never interchange. */
export interface BalanceConcepts {
  currentBalance: number;
  currentBalancePaise: number;
  periodOpeningBalance: number;
  periodOpeningBalancePaise: number;
  periodClosingBalance: number;
  periodClosingBalancePaise: number;
  periodNetFlow: number;
  periodNetFlowPaise: number;
}
