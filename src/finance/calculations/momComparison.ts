import { Transaction, Category } from '../../types';
import { MonthOverMonthComparison } from '../types';
import { getPeriodDateRange, isDateInRange } from './periods';
import { txPaise } from './coreCalculations';

export class MoMComparisonEngine {
  /**
   * Compares the current month against the previous month.
   */
  public static compare(
    transactions: Transaction[],
    categories: Category[],
    referenceDate = new Date()
  ): MonthOverMonthComparison {
    const currentMonthRange = getPeriodDateRange('this_month', undefined, referenceDate);
    const lastMonthRange = getPeriodDateRange('last_month', undefined, referenceDate);

    let currentMonthSpent = 0;
    let lastMonthSpent = 0;
    let currentMonthIncome = 0;
    let lastMonthIncome = 0;
    let currentExpenseCount = 0;
    let lastExpenseCount = 0;

    const currentCatSpend: Record<string, number> = {};
    const lastCatSpend: Record<string, number> = {};

    (transactions || []).forEach((t) => {
      if (!t || !t.date) return;
      const p = txPaise(t);
      if (isDateInRange(t.date, currentMonthRange)) {
        if (t.type === 'expense') {
          currentMonthSpent += p;
          currentExpenseCount++;
          const catId = t.categoryId || 'cat_other';
          currentCatSpend[catId] = (currentCatSpend[catId] || 0) + p;
        } else if (t.type === 'income') {
          currentMonthIncome += p;
        }
      } else if (isDateInRange(t.date, lastMonthRange)) {
        if (t.type === 'expense') {
          lastMonthSpent += p;
          lastExpenseCount++;
          const catId = t.categoryId || 'cat_other';
          lastCatSpend[catId] = (lastCatSpend[catId] || 0) + p;
        } else if (t.type === 'income') {
          lastMonthIncome += p;
        }
      }
    });

    // Check if data is sufficient for a trustworthy comparison
    const isDataSufficient = lastExpenseCount >= 2 && currentExpenseCount >= 2 && lastMonthSpent > 0;

    // Internal sums above are integer paise; public API stays in rupees.
    const diffPaise = currentMonthSpent - lastMonthSpent;
    const diffPercent =
      lastMonthSpent > 0 ? (diffPaise / lastMonthSpent) * 100 : 0;
    const isIncrease = diffPaise > 0;

    const incomeDiffPaise = currentMonthIncome - lastMonthIncome;
    const incomeDiffPercent =
      lastMonthIncome > 0 ? (incomeDiffPaise / lastMonthIncome) * 100 : 0;

    // Calculate category changes
    const allCatIds = Array.from(
      new Set([...Object.keys(currentCatSpend), ...Object.keys(lastCatSpend)])
    );

    const topCategoryChanges = allCatIds
      .map((catId) => {
        const cat = categories.find((c) => c.id === catId);
        const cPaise = currentCatSpend[catId] || 0;
        const lPaise = lastCatSpend[catId] || 0;
        const catDiffPercent = lPaise > 0 ? ((cPaise - lPaise) / lPaise) * 100 : null;

        return {
          categoryId: catId,
          categoryName: cat?.name || 'General',
          currentSpent: cPaise / 100,
          lastSpent: lPaise / 100,
          diffPercent: catDiffPercent,
        };
      })
      .filter((c) => c.currentSpent > 0 || c.lastSpent > 0)
      .sort((a, b) => Math.abs(b.diffPercent ?? 0) - Math.abs(a.diffPercent ?? 0));

    let explanation = '';
    if (!isDataSufficient) {
      explanation = 'Need more transaction history from previous months to generate month-over-month comparisons.';
    } else if (Math.abs(diffPercent) < 1) {
      explanation = 'Spending is virtually unchanged compared to last month.';
    } else if (isIncrease) {
      explanation = `Spending is up ${Math.abs(Math.round(diffPercent))}% compared to last month.`;
    } else {
      explanation = `Spending is down ${Math.abs(Math.round(diffPercent))}% compared to last month.`;
    }

    return {
      currentMonthSpent: currentMonthSpent / 100,
      lastMonthSpent: lastMonthSpent / 100,
      diffAmount: diffPaise / 100,
      diffPercent,
      isIncrease,
      currentMonthIncome: currentMonthIncome / 100,
      lastMonthIncome: lastMonthIncome / 100,
      incomeDiffAmount: incomeDiffPaise / 100,
      incomeDiffPercent,
      topCategoryChanges,
      isDataSufficient,
      explanation,
    };
  }
}
