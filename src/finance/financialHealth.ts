/**
 * FINANCIAL HEALTH (v0.4) — evidence-backed dimensions only.
 * No universal score is invented.
 */
import type { Transaction } from '../types';
import { CoreCalculations } from './calculations/coreCalculations';
import { localDateISO, localDatePlusDays } from '../utils/dates';

export interface HealthDimension {
  id: 'cash-stability' | 'spending-consistency' | 'recurring-load' | 'budget-discipline' | 'income-stability';
  label: string;
  status: 'healthy' | 'watch' | 'attention' | 'insufficient-data';
  evidence: string;
}

export function assessFinancialHealth(
  transactions: Transaction[],
  monthlyBudgetLimit: number,
  referenceDate = new Date()
): HealthDimension[] {
  const txs = transactions || [];
  if (txs.length < 5) {
    return [
      { id: 'cash-stability', label: 'Cash stability', status: 'insufficient-data', evidence: 'Not enough transactions yet.' },
      { id: 'spending-consistency', label: 'Spending consistency', status: 'insufficient-data', evidence: 'Not enough transactions yet.' },
      { id: 'recurring-load', label: 'Recurring load', status: 'insufficient-data', evidence: 'Not enough transactions yet.' },
      { id: 'budget-discipline', label: 'Budget discipline', status: 'insufficient-data', evidence: 'Set a monthly budget to track this.' },
      { id: 'income-stability', label: 'Income stability', status: 'insufficient-data', evidence: 'Not enough transactions yet.' },
    ];
  }
  const today = localDateISO(referenceDate);
  const start28 = localDatePlusDays(referenceDate, -27);
  const recent = txs.filter((t) => t && t.date >= start28 && t.date <= today);
  const expenses = recent.filter((t) => t.type === 'expense');
  const incomes = recent.filter((t) => t.type === 'income');

  const expPaise = expenses.reduce((s, t) => s + CoreCalculations.txPaise(t), 0);
  const incPaise = incomes.reduce((s, t) => s + CoreCalculations.txPaise(t), 0);

  // Spending consistency: coefficient of variation across 4 weeks.
  const weeks: number[] = [0, 0, 0, 0];
  for (const t of expenses) {
    const idx = Math.min(3, Math.floor(((parseDate(t.date) ?? 0) - (parseDate(start28) ?? 0)) / (7 * 86400000)));
    if (idx >= 0 && idx < 4) weeks[idx] += CoreCalculations.txPaise(t);
  }
  const mean = weeks.reduce((a, b) => a + b, 0) / 4;
  const sd = Math.sqrt(weeks.reduce((a, b) => a + (b - mean) * (b - mean), 0) / 4);
  const cv = mean > 0 ? sd / mean : 1;

  const budgetPaise = Math.round((monthlyBudgetLimit || 0) * 100);
  const monthSpend = expPaise;

  return [
    {
      id: 'cash-stability',
      label: 'Cash stability',
      status: incPaise >= expPaise ? 'healthy' : expPaise > 0 && incPaise / expPaise > 0.7 ? 'watch' : 'attention',
      evidence: `₹${Math.round(incPaise / 100).toLocaleString('en-IN')} in vs ₹${Math.round(expPaise / 100).toLocaleString('en-IN')} out over 28 days.`,
    },
    {
      id: 'spending-consistency',
      label: 'Spending consistency',
      status: cv < 0.4 ? 'healthy' : cv < 0.8 ? 'watch' : 'attention',
      evidence: `Weekly spending varies ${Math.round(cv * 100)}% around the average.`,
    },
    {
      id: 'recurring-load',
      label: 'Recurring load',
      status: 'insufficient-data',
      evidence: 'Confirmed subscriptions appear here once detected from repeated billing.',
    },
    {
      id: 'budget-discipline',
      label: 'Budget discipline',
      status:
        budgetPaise <= 0
          ? 'insufficient-data'
          : monthSpend <= budgetPaise
            ? 'healthy'
            : monthSpend <= budgetPaise * 1.1
              ? 'watch'
              : 'attention',
      evidence:
        budgetPaise <= 0
          ? 'Set a monthly budget to track this.'
          : `₹${Math.round(monthSpend / 100).toLocaleString('en-IN')} of ₹${Math.round(budgetPaise / 100).toLocaleString('en-IN')} budget used.`,
    },
    {
      id: 'income-stability',
      label: 'Income stability',
      status: incomes.length >= 2 ? 'healthy' : incomes.length === 1 ? 'watch' : 'insufficient-data',
      evidence: incomes.length === 0 ? 'No income recorded in the last 28 days.' : `${incomes.length} income credit${incomes.length === 1 ? '' : 's'} in 28 days.`,
    },
  ];
}

function parseDate(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
}
