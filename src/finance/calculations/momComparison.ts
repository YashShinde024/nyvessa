import { Transaction, Category } from '../../types';
import { MonthOverMonthComparison } from '../types';
import { getPeriodDateRange, isDateInRange } from './periods';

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
      if (isDateInRange(t.date, currentMonthRange)) {
        if (t.type === 'expense') {
          currentMonthSpent += t.amount;
          currentExpenseCount++;
          const catId = t.categoryId || 'cat_other';
          currentCatSpend[catId] = (currentCatSpend[catId] || 0) + t.amount;
        } else if (t.type === 'income') {
          currentMonthIncome += t.amount;
        }
      } else if (isDateInRange(t.date, lastMonthRange)) {
        if (t.type === 'expense') {
          lastMonthSpent += t.amount;
          lastExpenseCount++;
          const catId = t.categoryId || 'cat_other';
          lastCatSpend[catId] = (lastCatSpend[catId] || 0) + t.amount;
        } else if (t.type === 'income') {
          lastMonthIncome += t.amount;
        }
      }
    });

    // Check if data is sufficient for a trustworthy comparison
    const isDataSufficient = lastExpenseCount >= 2 && currentExpenseCount >= 2 && lastMonthSpent > 0;

    const diffAmount = currentMonthSpent - lastMonthSpent;
    const diffPercent =
      lastMonthSpent > 0 ? ((currentMonthSpent - lastMonthSpent) / lastMonthSpent) * 100 : 0;
    const isIncrease = diffAmount > 0;

    const incomeDiffAmount = currentMonthIncome - lastMonthIncome;
    const incomeDiffPercent =
      lastMonthIncome > 0 ? ((currentMonthIncome - lastMonthIncome) / lastMonthIncome) * 100 : 0;

    // Calculate category changes
    const allCatIds = Array.from(
      new Set([...Object.keys(currentCatSpend), ...Object.keys(lastCatSpend)])
    );

    const topCategoryChanges = allCatIds
      .map((catId) => {
        const cat = categories.find((c) => c.id === catId);
        const cSpent = currentCatSpend[catId] || 0;
        const lSpent = lastCatSpend[catId] || 0;
        const catDiffPercent = lSpent > 0 ? ((cSpent - lSpent) / lSpent) * 100 : cSpent > 0 ? 100 : 0;

        return {
          categoryId: catId,
          categoryName: cat?.name || 'General',
          currentSpent: cSpent,
          lastSpent: lSpent,
          diffPercent: catDiffPercent,
        };
      })
      .filter((c) => c.currentSpent > 0 || c.lastSpent > 0)
      .sort((a, b) => Math.abs(b.diffPercent) - Math.abs(a.diffPercent));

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
      currentMonthSpent,
      lastMonthSpent,
      diffAmount,
      diffPercent,
      isIncrease,
      currentMonthIncome,
      lastMonthIncome,
      incomeDiffAmount,
      incomeDiffPercent,
      topCategoryChanges,
      isDataSufficient,
      explanation,
    };
  }
}
