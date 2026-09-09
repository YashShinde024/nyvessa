/**
 * PDF 3.0 report model (v0.4). The PDF layer ONLY renders this model —
 * it never recalculates financial data.
 */
import type { FinancialPeriodSummary } from './periodSummary';
import { summarizePeriod } from './periodSummary';
import type { Account, Category, Transaction } from '../types';
import { CoreCalculations } from './calculations/coreCalculations';

export interface ReportPeriod {
  startDate: string;
  endDate: string;
  label: string;
}

export interface ReportOverview {
  opening: number; openingPaise: number;
  income: number; incomePaise: number;
  expenses: number; expensesPaise: number;
  transfers: number; transferPaise: number;
  closing: number; closingPaise: number;
  netMovement: number; netMovementPaise: number;
}

export interface ReportCategories {
  items: Array<{ categoryId: string; name: string; amount: number; amountPaise: number; percentage: number; txCount: number }>;
}

export interface ReportMerchants {
  items: Array<{ merchant: string; amount: number; amountPaise: number; txCount: number }>;
}

export interface ReportMethods {
  items: Array<{ method: string; amount: number; amountPaise: number; txCount: number }>;
}

export interface ReportLedger {
  rows: Transaction[];
  capped: boolean;
  totalRows: number;
}

export interface NyvessaReport {
  period: ReportPeriod;
  overview: ReportOverview;
  categories: ReportCategories;
  merchants: ReportMerchants;
  methods: ReportMethods;
  ledger: ReportLedger;
}

export function buildReport(
  transactions: Transaction[],
  accounts: Account[],
  categories: Category[],
  startDate: string,
  endDate: string,
  periodLabel: string,
  maxLedgerRows = 1500
): NyvessaReport {
  const summary: FinancialPeriodSummary = summarizePeriod(transactions, accounts, categories, startDate, endDate);
  const inPeriod = (transactions || [])
    .filter((t) => t && t.date >= startDate && t.date <= endDate)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.timestamp ?? 0) - (b.timestamp ?? 0)));

  const methodMap = new Map<string, { paise: number; count: number }>();
  for (const t of inPeriod) {
    if (!t || t.type !== 'expense') continue;
    const m = t.paymentMethod || 'Other';
    const e = methodMap.get(m) ?? { paise: 0, count: 0 };
    e.paise += CoreCalculations.txPaise(t);
    e.count += 1;
    methodMap.set(m, e);
  }

  const totalRows = inPeriod.length;
  const rows = inPeriod.slice(0, maxLedgerRows);

  return {
    period: { startDate, endDate, label: periodLabel },
    overview: {
      opening: summary.openingBalance, openingPaise: summary.openingBalancePaise,
      income: summary.income, incomePaise: summary.incomePaise,
      expenses: summary.expense, expensesPaise: summary.expensePaise,
      transfers: summary.transfer, transferPaise: summary.transferPaise,
      closing: summary.closingBalance, closingPaise: summary.closingBalancePaise,
      netMovement: summary.netFlow, netMovementPaise: summary.netFlowPaise,
    },
    categories: {
      items: summary.categoryTotals.map((c) => ({
        categoryId: c.categoryId, name: c.name,
        amount: c.amount, amountPaise: c.amountPaise,
        percentage: c.percentage, txCount: c.txCount,
      })),
    },
    merchants: {
      items: summary.merchantTotals.map((m) => ({
        merchant: m.merchant, amount: m.amount,
        amountPaise: m.amountPaise, txCount: m.txCount,
      })),
    },
    methods: {
      items: [...methodMap.entries()].map(([method, v]) => ({
        method, amount: v.paise / 100, amountPaise: v.paise, txCount: v.count,
      })).sort((a, b) => b.amountPaise - a.amountPaise),
    },
    ledger: { rows, capped: totalRows > maxLedgerRows, totalRows },
  };
}
