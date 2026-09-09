import type { FinanceAnalysisResult } from './types';
import type { Transaction } from '../types';
import { toPaise } from '../utils/money';
import { formatCurrencyAmount } from '../constants/currencies';
import { localDateISO, localDatePlusDays } from '../utils/dates';

/**
 * Money Pulse (Phase 9) — 0–3 short home insights from REAL local data.
 * Every item carries its evidence; nothing renders without sufficient data.
 * No conclusions are fabricated: guards return null early.
 */
export interface PulseItem {
  id: string;
  text: string;
  kind: 'compare' | 'top-category' | 'anomaly' | 'recurring';
}

function isoDaysAgo(ref: Date, n: number): string {
  return localDatePlusDays(ref, -n);
}

function weekSpendPaise(txs: Transaction[], start: string, end: string): number {
  let s = 0;
  for (const t of txs) {
    if (!t || t.type !== 'expense' || !t.date) continue;
    if (t.date < start || t.date > end) continue;
    s += typeof t.amountPaise === 'number' && Number.isFinite(t.amountPaise)
      ? Math.round(t.amountPaise)
      : Math.round((t.amount || 0) * 100);
  }
  return s;
}

export function buildMoneyPulse(
  transactions: Transaction[],
  analysis: FinanceAnalysisResult | null,
  referenceDate = new Date()
): PulseItem[] {
  const out: PulseItem[] = [];
  const txs = transactions || [];
  if (txs.length === 0) return out;
  const today = localDateISO(referenceDate);

  // 1. Week-over-week spending (needs both weeks non-trivial).
  const thisW = weekSpendPaise(txs, isoDaysAgo(referenceDate, 6), today);
  const lastW = weekSpendPaise(txs, isoDaysAgo(referenceDate, 13), isoDaysAgo(referenceDate, 7));
  if (thisW > 0 && lastW > 0) {
    const pct = Math.round(((thisW - lastW) / lastW) * 100);
    if (Math.abs(pct) >= 5 && Math.abs(pct) < 1000) {
      out.push({
        id: 'pulse-wow',
        text:
          pct < 0
            ? `Your spending is ${Math.abs(pct)}% lower than last week.`
            : `Your spending is ${pct}% higher than last week.`,
        kind: 'compare',
      });
    }
  }

  // 2. Top category this month (from the shared analysis when available).
  const topCat = analysis?.categories?.[0];
  if (topCat && topCat.amount > 0 && (topCat.txCount || 0) >= 2) {
    out.push({
      id: 'pulse-topcat',
      text: `${topCat.name} is your biggest spending category this month.`,
      kind: 'top-category',
    });
  }

  // 3. Unusually large expenses (analysis anomalies, capped wording).
  const anomalies = (analysis?.anomalies || []).slice(0, 9);
  if (anomalies.length >= 2) {
    const n = anomalies.length;
    out.push({
      id: 'pulse-anomaly',
      text: n === 1
        ? 'You had 1 unusually large expense this week.'
        : `You've had ${n} unusually large expenses this week.`,
      kind: 'anomaly',
    });
  } else if (anomalies.length === 1) {
    out.push({
      id: 'pulse-anomaly',
      text: 'You had 1 unusually large expense this week.',
      kind: 'anomaly',
    });
  }

// 4. Recurring commitments (needs a positive detected monthly total).
  const recMonthly = analysis?.totalMonthlySubscriptions || 0;
  if (recMonthly > 0 && toPaise(recMonthly) > 0) {
    let inr: string;
    try {
      inr = formatCurrencyAmount(recMonthly, 'INR');
    } catch {
      inr = `₹${Math.round(recMonthly).toLocaleString('en-IN')}`;
    }
    out.push({
      id: 'pulse-recurring',
      text: `Your recurring commitments are ${inr} this month.`,
      kind: 'recurring',
    });
  }

  return out.slice(0, 3);
}
