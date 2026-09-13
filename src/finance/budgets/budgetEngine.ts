import { Budget, Category, Transaction } from '../../types';
import { BudgetEvaluation, BudgetStatus, DateRange } from '../types';
import { getDaysElapsedInPeriod, getPeriodDateRange, getTotalDaysInPeriod, isDateInRange } from '../calculations/periods';
import { formatINR } from '../../utils/formatters';
import { CoreCalculations } from '../calculations/coreCalculations';
import { toPaise, toRupees } from '../../utils/money';

export const BUDGET_THRESHOLDS = {
  HEALTHY_MAX: 70,       // 0 - 70%
  APPROACHING_MAX: 90,   // 70 - 90%
  NEAR_LIMIT_MAX: 100,   // 90 - 100%
  MIN_DAYS_FOR_PACE: 3,  // Minimum days elapsed before evaluating pace warning
};

export class BudgetEngine {
  /**
   * Evaluates all active budgets against transactions for the active period.
   */
  public static evaluateBudgets(
    budgets: Budget[],
    transactions: Transaction[],
    categories: Category[],
    referenceDate = new Date()
  ): BudgetEvaluation[] {
    const currentMonthRange = getPeriodDateRange('this_month', undefined, referenceDate);

    return budgets
      .filter((b) => b.isActive)
      .map((b) => this.evaluateSingleBudget(b, transactions, categories, currentMonthRange, referenceDate));
  }

  /**
   * Evaluates a single budget against transactions.
   */
  public static evaluateSingleBudget(
    budget: Budget,
    transactions: Transaction[],
    categories: Category[],
    periodRange: DateRange,
    referenceDate = new Date()
  ): BudgetEvaluation {
    const daysElapsed = getDaysElapsedInPeriod(periodRange, referenceDate);
    const daysInPeriod = getTotalDaysInPeriod(periodRange);

    // Filter relevant expense transactions
    const relevantTxs = (transactions || []).filter((t) => {
      if (!t || t.type !== 'expense') return false;
      if (!isDateInRange(t.date, periodRange)) return false;
      if (budget.categoryId && t.categoryId !== budget.categoryId) return false;
      return true;
    });

    const spentPaise = relevantTxs.reduce((sum, t) => sum + CoreCalculations.txPaise(t), 0);
    const budgetPaise = toPaise(budget.amountPaise ?? budget.amount ?? 0);
    const spent = toRupees(spentPaise);
    const remaining = toRupees(Math.max(0, budgetPaise - spentPaise));
    const percentage = budgetPaise > 0 ? (spentPaise / budgetPaise) * 100 : 0;

    // Determine status based on configured thresholds
    let status: BudgetStatus = 'healthy';
    if (percentage > BUDGET_THRESHOLDS.NEAR_LIMIT_MAX) {
      status = 'exceeded';
    } else if (percentage >= BUDGET_THRESHOLDS.APPROACHING_MAX) {
      status = 'near_limit';
    } else if (percentage >= BUDGET_THRESHOLDS.HEALTHY_MAX) {
      status = 'approaching';
    }

    // Calculate pace & projection (paise-first, display in rupees)
    const dailyPacePaise = daysElapsed > 0 ? spentPaise / daysElapsed : 0;
    const dailyPace = toRupees(dailyPacePaise);
    const projectedSpending = toRupees(dailyPacePaise * daysInPeriod);

    // Pace warning is only valid if enough days have passed and we aren't already exceeded
    const isPaceWarning =
      daysElapsed >= BUDGET_THRESHOLDS.MIN_DAYS_FOR_PACE &&
      percentage <= BUDGET_THRESHOLDS.NEAR_LIMIT_MAX &&
      dailyPacePaise * daysInPeriod > budgetPaise;

    // Generate clear, explainable statements
    let explanation = '';
    const catName = budget.categoryId
      ? categories.find((c) => c.id === budget.categoryId)?.name || 'Category'
      : 'Overall';

    if (status === 'exceeded') {
      const overAmount = toRupees(spentPaise - budgetPaise);
      explanation = `${catName} budget is exceeded by ${formatINR(overAmount)}.`;
    } else if (status === 'near_limit') {
      explanation = `${catName} budget is near its limit (${Math.round(percentage)}% used, ${formatINR(remaining)} remaining).`;
    } else if (isPaceWarning) {
      explanation = `At your current pace of ${formatINR(dailyPace)}/day, ${catName} budget may be exceeded (projected ${formatINR(projectedSpending)}).`;
    } else if (status === 'approaching') {
      explanation = `${catName} is at ${Math.round(percentage)}% of budget with ${formatINR(remaining)} remaining.`;
    } else {
      explanation = `You've used ${Math.round(percentage)}% of your ${catName.toLowerCase()} budget. ${formatINR(remaining)} remaining.`;
    }

    return {
      budget,
      spent,
      remaining,
      percentage,
      status,
      daysElapsed,
      daysInPeriod,
      dailyPace,
      projectedSpending,
      isPaceWarning,
      explanation,
    };
  }
}
