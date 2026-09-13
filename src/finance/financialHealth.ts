/**
 * FINANCIAL HEALTH (v0.4) — evidence-backed dimensions only.
 * No universal score is invented.
 */
import type { Transaction } from '../types';
import { CoreCalculations } from './calculations/coreCalculations';
import { localDateISO, localDatePlusDays } from '../utils/dates';
import { parseRupeesToPaise } from '../utils/money';

export interface HealthDimension {
  id: 'cash-stability' | 'spending-consistency' | 'recurring-load' | 'budget-discipline' | 'income-stability';
  label: string;
  status: 'healthy' | 'watch' | 'attention' | 'insufficient-data';
  evidence: string;
  /** Human reading of the evidence — derived from the same numbers, never invented. */
  explanation: string;
  /** Ledger window the evidence covers, e.g. 'last 28 days'. */
  period: string;
}

export function assessFinancialHealth(
  transactions: Transaction[],
  monthlyBudgetLimit: number,
  referenceDate = new Date()
): HealthDimension[] {
  const txs = transactions || [];
  const WINDOW = 'last 28 days';
  if (txs.length < 5) {
    const na = (id: HealthDimension['id'], label: string, evidence: string): HealthDimension => ({
      id, label, status: 'insufficient-data', evidence,
      explanation: 'There is not enough ledger history to judge this yet — it activates automatically as you record.',
      period: WINDOW,
    });
    return [
      na('cash-stability', 'Cash stability', 'Not enough transactions yet.'),
      na('spending-consistency', 'Spending consistency', 'Not enough transactions yet.'),
      na('recurring-load', 'Recurring load', 'Not enough transactions yet.'),
      na('budget-discipline', 'Budget discipline', 'Set a monthly budget to track this.'),
      na('income-stability', 'Income stability', 'Not enough transactions yet.'),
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
  // Empty window: no evidence — never scold. Zero spend with transactions elsewhere = steady, not attention.
  const cv = mean > 0 ? sd / mean : null;

  const budgetPaise = parseRupeesToPaise(monthlyBudgetLimit || 0) ?? 0;
  const monthSpend = expPaise;

  return [
    {
      id: 'cash-stability',
      label: 'Cash stability',
      status: incPaise >= expPaise ? 'healthy' : expPaise > 0 && incPaise / expPaise > 0.7 ? 'watch' : 'attention',
      evidence: `₹${Math.round(incPaise / 100).toLocaleString('en-IN')} in vs ₹${Math.round(expPaise / 100).toLocaleString('en-IN')} out over 28 days.`,
      explanation:
        incPaise >= expPaise
          ? 'Money in covered money out across the window — the position is self-funding.'
          : expPaise > 0 && incPaise / expPaise > 0.7
            ? 'Income covered most of spending, but the gap is narrowing — worth watching.'
            : 'Spending clearly outpaced income in this window — the deficit needs attention.',
      period: WINDOW,
    },
    {
      id: 'spending-consistency',
      label: 'Spending consistency',
      status: cv === null ? 'insufficient-data' : cv < 0.4 ? 'healthy' : cv < 0.8 ? 'watch' : 'attention',
      evidence: cv === null ? 'No spending in this window.' : `Weekly spending varies ${Math.round(cv * 100)}% around the average.`,
      explanation:
        cv === null
          ? 'Nothing spent in the window — consistency cannot be judged yet.'
          : cv < 0.4
          ? 'Week-to-week spending is steady — no wild swings.'
          : cv < 0.8
            ? 'Spending rhythm wobbles week to week — one heavy week moves the average.'
            : 'Spending arrives in bursts — smoothing the peaks would stabilize cash flow.',
      period: WINDOW,
    },
    {
      id: 'recurring-load',
      label: 'Recurring load',
      status: 'insufficient-data',
      evidence: 'Confirmed subscriptions appear here once detected from repeated billing.',
      explanation: 'Recurring detection activates once repeated billing evidence exists — nothing is guessed.',
      period: WINDOW,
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
      explanation:
        budgetPaise <= 0
          ? 'There is no budget to measure against — set one and this activates.'
          : monthSpend <= budgetPaise
            ? 'Spending sits inside the budget — pace is sustainable.'
            : monthSpend <= budgetPaise * 1.1
              ? 'Spending is brushing the budget ceiling — small choices decide the month.'
              : 'Spending has broken through the budget — the plan needs a reset.',
      period: WINDOW,
    },
    {
      id: 'income-stability',
      label: 'Income stability',
      status: incomes.length >= 2 ? 'healthy' : incomes.length === 1 ? 'watch' : 'insufficient-data',
      evidence: incomes.length === 0 ? 'No income recorded in the last 28 days.' : `${incomes.length} income credit${incomes.length === 1 ? '' : 's'} in 28 days.`,
      explanation:
        incomes.length >= 2
          ? 'Income arrived more than once — the inflow has a pulse.'
          : incomes.length === 1
            ? 'A single income event — one data point is not yet a pattern.'
            : 'No income in the window — stability cannot be judged yet.',
      period: WINDOW,
    },
  ];
}

function parseDate(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
}
