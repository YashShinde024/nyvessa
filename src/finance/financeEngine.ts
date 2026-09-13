import { Account, Budget, Category, Transaction } from '../types';
import { DateRange, FinanceAnalysisResult, FinancePeriodType } from './types';
import { getPeriodDateRange } from './calculations/periods';
import { CoreCalculations } from './calculations/coreCalculations';
import { MoMComparisonEngine } from './calculations/momComparison';
import { BudgetEngine } from './budgets/budgetEngine';
import { RecurringDetector } from './recurring/recurringDetector';
import { SubscriptionEngine } from './subscriptions/subscriptionEngine';
import { AnomalyDetector } from './anomalies/anomalyDetector';
import { PatternDetector } from './patterns/patternDetector';
import { InsightEngine } from './insights/insightEngine';
import { parseRupeesToPaise, toRupees } from '../utils/money';

export interface FinanceAnalysisOptions {
  transactions: Transaction[];
  budgets?: Budget[];
  accounts: Account[];
  categories: Category[];
  period?: FinancePeriodType;
  customRange?: { startDate: string; endDate: string };
  monthlyBudgetLimit?: number;
  referenceDate?: Date;
}

export class FinanceEngine {
  private static cachedResult: {
    key: string;
    result: FinanceAnalysisResult;
  } | null = null;

  /**
   * Main analytical entrypoint. Produces a full suite of deterministic local financial metrics.
   */
  public static analyze(options: FinanceAnalysisOptions): FinanceAnalysisResult {
    const {
      transactions,
      budgets = [],
      accounts,
      categories,
      period = 'this_month',
      customRange,
      monthlyBudgetLimit = 0,
      referenceDate = new Date(),
    } = options;

    const periodRange: DateRange = getPeriodDateRange(period, customRange, referenceDate);

    // 1. Core Financial Aggregations
    const summary = CoreCalculations.calculateSummary(transactions, accounts, periodRange, referenceDate);
    const categoryBreakdown = CoreCalculations.calculateCategoryBreakdown(transactions, categories, periodRange);
    const topMerchants = CoreCalculations.calculateMerchantBreakdown(transactions, periodRange, 8);
    const paymentMethods = CoreCalculations.calculatePaymentMethodBreakdown(transactions, periodRange);
    const accountBreakdown = CoreCalculations.calculateAccountBreakdown(transactions, accounts, periodRange);

    // 2. Budget Evaluations
    // Find or create synthetic overall monthly budget if none exists in budgets table
    let activeBudgets = [...budgets];
    let overallBudget = activeBudgets.find((b) => !b.categoryId && b.isActive);
    if (!overallBudget && monthlyBudgetLimit > 0) {
      const limitPaise = parseRupeesToPaise(monthlyBudgetLimit) ?? 0;
      overallBudget = {
        id: 'synthetic_monthly_budget',
        name: 'Monthly Budget',
        amount: toRupees(limitPaise),
        amountPaise: limitPaise,
        period: 'monthly',
        isActive: true,
        spentAmount: summary.totalExpense,
        spentAmountPaise: parseRupeesToPaise(summary.totalExpense) ?? 0,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      activeBudgets.push(overallBudget);
    }

    const budgetEvaluations = BudgetEngine.evaluateBudgets(activeBudgets, transactions, categories, referenceDate);
    const overallBudgetEvaluation = budgetEvaluations.find((b) => !b.budget.categoryId) || budgetEvaluations[0];

    // 3. Recurring & Subscriptions Extraction
    const recurringExpenses = RecurringDetector.detect(transactions);
    const { subscriptions, totalMonthlyAmount: totalMonthlySubscriptions } =
      SubscriptionEngine.extractSubscriptions(transactions, categories);

    // 4. Anomaly Detection
    const anomalies = AnomalyDetector.detect(transactions, categories, 4);

    // 5. Month-over-Month Comparisons
    const momComparison = MoMComparisonEngine.compare(transactions, categories, referenceDate);

    // 6. Behavioral Patterns
    const patterns = PatternDetector.detect(transactions);

    // 7. Actionable Explainable Insights Generation
    const insights = InsightEngine.generateInsights({
      budgetEvaluations,
      overallBudgetEvaluation,
      anomalies,
      recurring: recurringExpenses,
      momComparison,
      patterns,
      categories,
      transactions,
      limit: 4,
    });

    const result: FinanceAnalysisResult = {
      period: periodRange,
      summary,
      categories: categoryBreakdown,
      topMerchants,
      paymentMethods,
      accounts: accountBreakdown,
      budgetEvaluations,
      overallBudgetEvaluation,
      recurringExpenses,
      subscriptions,
      totalMonthlySubscriptions,
      anomalies,
      momComparison,
      patterns,
      insights,
      generatedAt: Date.now(),
    };

    return result;
  }
}
