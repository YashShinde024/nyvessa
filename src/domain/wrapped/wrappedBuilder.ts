import type { Transaction } from '../../types';
import type { FinancialPeriodSummary } from '../../finance/periodSummary';

/**
 * NYVESSA WRAPPED (Phase 15) — original monthly story built ONLY from the
 * user's real on-device ledger. No diagnosis, no guarantees, no fabrication:
 * every card carries its evidence, weak signals are dropped, comparisons
 * require sufficient prior-period data.
 */
export type MoneyPersonality =
  | 'Planner'
  | 'Explorer'
  | 'Treat Yourself'
  | 'Routine Keeper'
  | 'Weekend Warrior';

export interface WrappedCard {
  id: string;
  title: string;
  headline: string;
  lines: string[];
}

export interface WrappedStory {
  eligible: boolean;
  reason?: string;
  monthLabel: string; // e.g. "September"
  year: number;
  cards: WrappedCard[];
  personality: MoneyPersonality | null;
  personalityWhy: string | null;
  share: {
    monthLabel: string;
    year: number;
    spent: number;
    topCategory: string;
    topMerchant: string;
    netFlow: number;
  } | null;
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function monthLabelOf(yyyymm: string): { month: string; year: number } {
  const [y, m] = yyyymm.split('-').map(Number);
  return { month: MONTHS[(m || 1) - 1] || '', year: y || 0 };
}

import { formatCurrencyAmount } from '../../constants/currencies';

function inr(n: number): string {
  try {
    return formatCurrencyAmount(n, 'INR');
  } catch {
    return `₹${Math.round(n).toLocaleString('en-IN')}`;
  }
}

function signed(n: number): string {
  return `${n >= 0 ? '+' : '−'}${inr(Math.abs(n))}`;
}

function weekdayName(dateStr: string): string | null {
  const d = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()] ?? null;
}

export function buildWrappedStory(
  monthKey: string, // YYYY-MM
  current: FinancialPeriodSummary,
  previous: FinancialPeriodSummary | null,
  monthTxs: Transaction[]
): WrappedStory {
  const { month, year } = monthLabelOf(monthKey);
  const txs = (monthTxs || []).filter(Boolean);

  // Eligibility: real month of real data, nothing corrupted.
  if (current.transactionCount < 5 || current.expensePaise <= 0) {
    return {
      eligible: false,
      reason:
        current.transactionCount === 0
          ? 'No transactions this month.'
          : 'Not enough activity yet — Wrapped unlocks at 5+ transactions.',
      monthLabel: month,
      year,
      cards: [],
      personality: null,
      personalityWhy: null,
      share: null,
    };
  }

  const cards: WrappedCard[] = [];
  const expenses = txs.filter((t) => t.type === 'expense');

  // CARD 1 — YOUR MONTH
  cards.push({
    id: 'month',
    title: 'Your month',
    headline: `Your ${month} in money.`,
    lines: [
      `Income ${inr(current.income)}`,
      `Expenses ${inr(current.expense)}`,
      `Net flow ${signed(current.netFlow)}`,
    ],
  });

  // CARD 2 — BIGGEST SPEND (category)
  const topCat = current.categoryTotals[0];
  if (topCat) {
    cards.push({
      id: 'biggest-spend',
      title: 'Biggest spend',
      headline: "Your wallet's main character.",
      lines: [`${topCat.name} · ${inr(topCat.amount)}`],
    });
  }

  // CARD 3 — WHERE IT WENT
  if (current.categoryTotals.length > 0) {
    cards.push({
      id: 'distribution',
      title: 'Where it went',
      headline: 'Every rupee, accounted for.',
      lines: current.categoryTotals.slice(0, 5).map(
        (c) => `${c.name} ${Math.round(c.percentage)}% · ${inr(c.amount)}`
      ),
    });
  }

  // CARD 4 — TOP MERCHANT
  const topMerchant = current.merchantTotals[0];
  if (topMerchant) {
    cards.push({
      id: 'top-merchant',
      title: 'Top destination',
      headline: 'Most visited wallet destination.',
      lines: [`${topMerchant.merchant} · ${inr(topMerchant.amount)}`],
    });
  }

  // CARD 5 — BIGGEST TRANSACTION
  if (current.largestTransaction) {
    const lt = current.largestTransaction;
    cards.push({
      id: 'biggest-tx',
      title: 'Biggest single move',
      headline: 'The one that moved the needle.',
      lines: [`${lt.merchant} · ${inr(lt.amount)} · ${lt.date}`],
    });
  }

  // CARD 6 — SAVING / FLOW
  {
    const lines = [`Net flow ${signed(current.netFlow)}`];
    if (current.savingsRate !== null) {
      lines.push(`Savings rate ${Math.round(current.savingsRate * 100)}% of income`);
    }
    cards.push({ id: 'flow', title: 'Flow check', headline: 'Did money stay or stray?', lines });
  }

  // CARD 7 — HABIT (only when statistically meaningful: 6+ dated expenses)
  {
    const dated = expenses.filter((t) => t.date);
    if (dated.length >= 6) {
      const byDay = new Map<string, number>();
      let evening = 0;
      let timed = 0;
      for (const t of dated) {
        const day = weekdayName(t.date);
        if (day) byDay.set(day, (byDay.get(day) || 0) + 1);
        const hh = typeof t.time === 'string' ? parseInt(t.time.slice(0, 2), 10) : NaN;
        if (Number.isFinite(hh)) {
          timed++;
          if (hh >= 18) evening++;
        }
      }
      const top = [...byDay.entries()].sort((a, b) => b[1] - a[1])[0];
      const habitLines: string[] = [];
      if (top && top[1] >= 3) habitLines.push(`Your busiest spending day was ${top[0]}.`);
      if (timed >= 6 && evening / timed >= 0.5) {
        habitLines.push(`Most transactions happened after 6 PM (${Math.round((evening / timed) * 100)}%).`);
      }
      if (habitLines.length > 0) {
        cards.push({ id: 'habit', title: 'Rhythm', headline: 'Your money has a rhythm.', lines: habitLines });
      }
    }
  }

  // CARD 8 — VS LAST MONTH (only with sufficient prior data)
  if (previous && (previous.expensePaise > 0 || previous.incomePaise > 0) && previous.transactionCount >= 3) {
    const lines: string[] = [];
    const spendChg = previous.expensePaise > 0
      ? Math.round(((current.expensePaise - previous.expensePaise) / previous.expensePaise) * 100)
      : null;
    if (spendChg !== null && Math.abs(spendChg) >= 3 && Math.abs(spendChg) < 1000) {
      lines.push(`Spending ${spendChg < 0 ? '↓' : '↑'} ${Math.abs(spendChg)}%`);
    }
    const prevCats = new Map(previous.categoryTotals.map((c) => [c.categoryId, c]));
    for (const c of current.categoryTotals.slice(0, 4)) {
      const p = prevCats.get(c.categoryId);
      if (!p || p.amountPaise <= 0) continue;
      const chg = Math.round(((c.amountPaise - p.amountPaise) / p.amountPaise) * 100);
      if (Math.abs(chg) >= 8 && Math.abs(chg) < 1000) {
        lines.push(`${c.name} ${chg < 0 ? '↓' : '↑'} ${Math.abs(chg)}%`);
      }
    }
    if (lines.length > 0) {
      cards.push({ id: 'compare', title: 'Vs last month', headline: 'How the story changed.', lines });
    }
  }

  // CARD 9 — MONEY PERSONALITY (playful, deterministic, explained)
  const weekendCount = expenses.filter((t) => {
    const d = weekdayName(t.date);
    return d === 'Saturday' || d === 'Sunday';
  }).length;
  const weekendShare = expenses.length > 0 ? weekendCount / expenses.length : 0;
  const topShare = topCat && current.expensePaise > 0 ? topCat.amountPaise / current.expensePaise : 0;
  const topMerchantVisits = topMerchant?.txCount || 0;
  let personality: MoneyPersonality = 'Explorer';
  let why = 'You spread spending across many places.';
  if (current.savingsRate !== null && current.savingsRate >= 0.2) {
    personality = 'Planner';
    why = `You kept ${Math.round(current.savingsRate * 100)}% of income. Deliberate and steady.`;
  } else if (weekendShare >= 0.5 && expenses.length >= 6) {
    personality = 'Weekend Warrior';
    why = `${Math.round(weekendShare * 100)}% of your spending lands on weekends.`;
  } else if (topShare >= 0.4 && topCat && (topCat.name === 'Food' || topCat.name === 'Entertainment' || topCat.name === 'Shopping')) {
    personality = 'Treat Yourself';
    why = `${topCat.name} took ${Math.round(topShare * 100)}% — joy, budgeted or not.`;
  } else if (topMerchantVisits >= 5 && topMerchant) {
    personality = 'Routine Keeper';
    why = `${topMerchant.merchant} saw you ${topMerchantVisits} times. Rituals matter.`;
  }
  cards.push({ id: 'personality', title: 'Money personality', headline: personality, lines: [why] });

  // CARD 10 — FINAL SUMMARY
  cards.push({
    id: 'summary',
    title: "That's your month",
    headline: `${month} ${year}, closed out.`,
    lines: [
      `Income ${inr(current.income)}`,
      `Expenses ${inr(current.expense)}`,
      `Net flow ${signed(current.netFlow)}`,
      topCat ? `Top category ${topCat.name}` : '',
    ].filter(Boolean),
  });

  return {
    eligible: true,
    monthLabel: month,
    year,
    cards,
    personality,
    personalityWhy: why,
    share: topCat && topMerchant
      ? {
          monthLabel: month,
          year,
          spent: current.expense,
          topCategory: topCat.name,
          topMerchant: topMerchant.merchant,
          netFlow: current.netFlow,
        }
      : null,
  };
}
