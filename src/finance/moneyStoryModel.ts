/**
 * Money Story model (v0.5.x) — pure, deterministic, paise-based.
 * The narrative reads: OPENING → IN → TRANSFERS (net-neutral) → OUT
 * → LARGEST MOVEMENTS → REMAINING → KEY CHANGE.
 * Transfers never touch net: net = income − expense, always.
 */
import type { Account, Category, Transaction } from '../types';
import { CoreCalculations } from './calculations/coreCalculations';
import { summarizePeriod } from './periodSummary';

export interface StoryMovement {
  id: string;
  merchant: string;
  amountPaise: number;
  type: 'income' | 'expense' | 'transfer';
  date: string;
}

export interface StoryCategory {
  categoryId: string;
  name: string;
  amountPaise: number;
  txCount: number;
}

export interface MoneyStoryModel {
  startDate: string;
  endDate: string;
  periodLabel: string;
  txCount: number;
  openingPaise: number;
  closingPaise: number;
  incomePaise: number;
  expensePaise: number;
  transferPaise: number;
  /** Transfer legs against the modeled accounts (external legs move net worth once). */
  transferInPaise: number;
  transferOutPaise: number;
  /** income − expense. Transfers excluded by construction. */
  netPaise: number;
  topCategories: StoryCategory[];
  largest: StoryMovement[];
  /** True when the period has enough evidence for a story (≥1 flow tx). */
  sufficient: boolean;
  /** Deterministic closing sentence supplied by the caller (e.g. MoM). */
  keyChange: string | null;
}

export function buildMoneyStoryModel(args: {
  transactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  startDate: string;
  endDate: string;
  periodLabel: string;
  keyChange?: string | null;
}): MoneyStoryModel {
  const { transactions, accounts, categories, startDate, endDate, periodLabel } = args;
  const txs = (transactions || []).filter((t) => t && t.date && t.date >= startDate && t.date <= endDate);

  const period = summarizePeriod(transactions || [], accounts || [], categories || [], startDate, endDate);

  let incomePaise = 0;
  let expensePaise = 0;
  let transferPaise = 0;
  let transferInPaise = 0;
  let transferOutPaise = 0;
  const accountIds = new Set((accounts || []).map((a) => a?.id).filter(Boolean));
  const catMap = new Map<string, { amountPaise: number; txCount: number }>();
  const movements: StoryMovement[] = [];

  for (const t of txs) {
    const p = CoreCalculations.txPaise(t);
    if (p <= 0) continue;
    if (t.type === 'income') incomePaise += p;
    else if (t.type === 'expense') {
      expensePaise += p;
      const key = t.categoryId || 'uncategorized';
      const cur = catMap.get(key) || { amountPaise: 0, txCount: 0 };
      cur.amountPaise += p;
      cur.txCount += 1;
      catMap.set(key, cur);
    } else if (t.type === 'transfer') {
      transferPaise += p;
      // Leg-aware honesty: count a leg only when that side is a modeled account.
      // External legs (unknown/deleted account) are transfer VOLUME but must not
      // pretend to move the modeled closing balance — net stays income−expense.
      const srcKnown = t.accountId ? accountIds.has(t.accountId) : false;
      const dstKnown = t.toAccountId ? accountIds.has(t.toAccountId) : false;
      if (srcKnown) transferOutPaise += p;
      if (dstKnown) transferInPaise += p;
      // Fully-external transfers (neither side modeled) stay in transferPaise only.
      void srcKnown;
      void dstKnown;
    }
    movements.push({ id: t.id, merchant: t.merchant || 'Unknown', amountPaise: p, type: t.type, date: t.date });
  }

  const catName = (id: string) =>
    id === 'uncategorized' ? 'Uncategorized' : categories.find((c) => c.id === id)?.name || 'Uncategorized';
  const topCategories: StoryCategory[] = [...catMap.entries()]
    .map(([categoryId, v]) => ({ categoryId, name: catName(categoryId), amountPaise: v.amountPaise, txCount: v.txCount }))
    .sort((a, b) => b.amountPaise - a.amountPaise)
    .slice(0, 3);
  const largest = [...movements].sort((a, b) => b.amountPaise - a.amountPaise).slice(0, 3);

  return {
    startDate,
    endDate,
    periodLabel,
    txCount: txs.length,
    openingPaise: period.openingBalancePaise,
    closingPaise: period.closingBalancePaise,
    incomePaise,
    expensePaise,
    transferPaise,
    transferInPaise,
    transferOutPaise,
    netPaise: incomePaise - expensePaise,
    topCategories,
    largest,
    sufficient: incomePaise > 0 || expensePaise > 0,
    keyChange: args.keyChange ?? null,
  };
}
