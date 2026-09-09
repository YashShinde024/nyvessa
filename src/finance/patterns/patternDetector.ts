import { Transaction } from '../../types';
import { SpendingPattern } from '../types';
import { parseLocalDate } from '../../utils/dates';
import { formatINR } from '../../utils/formatters';

export class PatternDetector {
  /**
   * Evaluates deterministic behavioral spending patterns.
   */
  public static detect(transactions: Transaction[]): SpendingPattern[] {
    const expenseTxs = (transactions || []).filter((t) => t && t.type === 'expense');
    if (expenseTxs.length < 8) return [];

    const patterns: SpendingPattern[] = [];

    // 1. Weekend vs Weekday spending pattern
    const weekendPattern = this.checkWeekendSurge(expenseTxs);
    if (weekendPattern) patterns.push(weekendPattern);

    // 2. Micro-transactions pattern (frequent small expenses)
    const microPattern = this.checkMicroTransactions(expenseTxs);
    if (microPattern) patterns.push(microPattern);

    // 3. Digital dominance (UPI/Card adoption)
    const digitalPattern = this.checkDigitalDominance(expenseTxs);
    if (digitalPattern) patterns.push(digitalPattern);

    // 4. Month-end surge
    const monthEndPattern = this.checkMonthEndSurge(expenseTxs);
    if (monthEndPattern) patterns.push(monthEndPattern);

    return patterns;
  }

  /**
   * Analyzes if weekend daily spending is substantially higher than weekday.
   */
  private static checkWeekendSurge(expenseTxs: Transaction[]): SpendingPattern | null {
    if (expenseTxs.length < 12) return null;

    let weekendTotal = 0;
    let weekendCount = 0;
    let weekdayTotal = 0;
    let weekdayCount = 0;

    expenseTxs.forEach((t) => {
      // Local-calendar parse only. Unparseable dates are skipped, never guessed.
      const parsed = parseLocalDate(t.date);
      if (!parsed) return;
      const day = parsed.getDay();
      if (day === 0 || day === 6) {
        // Sunday or Saturday
        weekendTotal += t.amount;
        weekendCount++;
      } else {
        weekdayTotal += t.amount;
        weekdayCount++;
      }
    });

    if (weekendCount < 3 || weekdayCount < 5) return null;

    const avgWeekendSpend = weekendTotal / weekendCount;
    const avgWeekdaySpend = weekdayTotal / weekdayCount;

    if (avgWeekendSpend > avgWeekdaySpend * 1.5 && avgWeekendSpend > 500) {
      const surgePercent = Math.round(((avgWeekendSpend - avgWeekdaySpend) / avgWeekdaySpend) * 100);
      return {
        id: 'pattern_weekend_surge',
        type: 'weekend_surge',
        title: 'Higher Weekend Spending',
        description: `Average spending on Saturdays & Sundays (${formatINR(avgWeekendSpend)}) is ${surgePercent}% higher than weekdays (${formatINR(avgWeekdaySpend)}).`,
        confidence: 0.85,
        metric: `+${surgePercent}% on weekends`,
      };
    }

    return null;
  }

  /**
   * Checks if user frequently spends small amounts under ₹150.
   */
  private static checkMicroTransactions(expenseTxs: Transaction[]): SpendingPattern | null {
    if (expenseTxs.length < 15) return null;

    const microTxs = expenseTxs.filter((t) => t.amount <= 150);
    const microRatio = microTxs.length / expenseTxs.length;

    if (microRatio >= 0.45 && microTxs.length >= 8) {
      const totalMicroAmount = microTxs.reduce((s, t) => s + t.amount, 0);
      return {
        id: 'pattern_micro_txs',
        type: 'micro_transactions',
        title: 'Frequent Micro-Expenses',
        description: `${microTxs.length} transactions (${Math.round(microRatio * 100)}% of expenses) are under ₹150, totaling ${formatINR(totalMicroAmount)}.`,
        confidence: 0.8,
        metric: `${Math.round(microRatio * 100)}% under ₹150`,
      };
    }

    return null;
  }

  /**
   * Checks digital payment adoption (UPI / Card).
   */
  private static checkDigitalDominance(expenseTxs: Transaction[]): SpendingPattern | null {
    if (expenseTxs.length < 10) return null;

    const digitalTxs = expenseTxs.filter((t) => t.paymentMethod === 'UPI' || t.paymentMethod === 'Card');
    const ratio = digitalTxs.length / expenseTxs.length;

    if (ratio >= 0.85) {
      return {
        id: 'pattern_digital_dominance',
        type: 'digital_dominance',
        title: 'Digital-First Spending',
        description: `${Math.round(ratio * 100)}% of your transactions are conducted seamlessly via UPI & Cards.`,
        confidence: 0.9,
        metric: `${Math.round(ratio * 100)}% digital`,
      };
    }

    return null;
  }

  /**
   * Checks if spending significantly spikes in the last 7 days of the month.
   */
  private static checkMonthEndSurge(expenseTxs: Transaction[]): SpendingPattern | null {
    if (expenseTxs.length < 15) return null;

    let monthEndTotal = 0;
    let monthEndCount = 0;
    let midMonthTotal = 0;
    let midMonthCount = 0;

    expenseTxs.forEach((t) => {
      const day = parseInt(t.date.split('-')[2], 10);
      if (day >= 24) {
        monthEndTotal += t.amount;
        monthEndCount++;
      } else if (day >= 1 && day <= 23) {
        midMonthTotal += t.amount;
        midMonthCount++;
      }
    });

    if (monthEndCount >= 4 && midMonthCount >= 8) {
      const avgEnd = monthEndTotal / monthEndCount;
      const avgMid = midMonthTotal / midMonthCount;

      if (avgEnd > avgMid * 1.6 && avgEnd > 600) {
        return {
          id: 'pattern_month_end',
          type: 'month_end_surge',
          title: 'Month-End Spending Surge',
          description: `Transactions in the last week of the month average ${formatINR(avgEnd)}, notably higher than earlier weeks (${formatINR(avgMid)}).`,
          confidence: 0.75,
          metric: `${formatINR(avgEnd)}/tx at month end`,
        };
      }
    }

    return null;
  }
}
