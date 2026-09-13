import React from 'react';
import type { Account, Transaction } from '../types';
import { CoreCalculations } from './calculations/coreCalculations';

/** Single-pass period analysis — one scan feeds every consumer (no rescan per widget). */
export interface PeriodAnalysis {
  incomePaise: number;
  expensePaise: number;
  transferPaise: number;
  byCategory: Map<string, { paise: number; count: number }>;
  byMerchant: Map<string, { paise: number; count: number }>;
  byAccount: Map<string, { income: number; expense: number; transfer: number; count: number }>;
  daily: Map<string, { income: number; expense: number }>;
  txCount: number;
}

export function analyzePeriod(transactions: Transaction[], startDate: string, endDate: string): PeriodAnalysis {
  const out: PeriodAnalysis = {
    incomePaise: 0,
    expensePaise: 0,
    transferPaise: 0,
    byCategory: new Map(),
    byMerchant: new Map(),
    byAccount: new Map(),
    daily: new Map(),
    txCount: 0,
  };
  for (const t of transactions || []) {
    if (!t || !t.date || t.date < startDate || t.date > endDate) continue;
    const p = CoreCalculations.txPaise(t);
    if (p <= 0) continue;
    out.txCount += 1;
    if (t.type === 'income') out.incomePaise += p;
    else if (t.type === 'expense') out.expensePaise += p;
    else if (t.type === 'transfer') out.transferPaise += p;
    if (t.type === 'expense') {
      const c = out.byCategory.get(t.categoryId || 'uncategorized') || { paise: 0, count: 0 };
      c.paise += p;
      c.count += 1;
      out.byCategory.set(t.categoryId || 'uncategorized', c);
      const m = out.byMerchant.get(t.merchant || 'Unknown') || { paise: 0, count: 0 };
      m.paise += p;
      m.count += 1;
      out.byMerchant.set(t.merchant || 'Unknown', m);
    }
    const a = out.byAccount.get(t.accountId) || { income: 0, expense: 0, transfer: 0, count: 0 };
    a.count += 1;
    if (t.type === 'income') a.income += p;
    else if (t.type === 'expense') a.expense += p;
    else a.transfer += p;
    out.byAccount.set(t.accountId, a);
    const d = out.daily.get(t.date) || { income: 0, expense: 0 };
    if (t.type === 'income') d.income += p;
    else if (t.type === 'expense') d.expense += p;
    out.daily.set(t.date, d);
  }
  return out;
}

const Ctx = React.createContext<PeriodAnalysis | null>(null);

export function PeriodAnalysisProvider({
  transactions,
  accounts,
  startDate,
  endDate,
  children,
}: {
  transactions: Transaction[];
  accounts: Account[];
  startDate: string;
  endDate: string;
  children: React.ReactNode;
}) {
  void accounts;
  const value = React.useMemo(() => analyzePeriod(transactions, startDate, endDate), [transactions, startDate, endDate]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePeriodAnalysis(): PeriodAnalysis | null {
  return React.useContext(Ctx);
}
