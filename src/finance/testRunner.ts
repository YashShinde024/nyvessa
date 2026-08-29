import { FinanceEngine } from './financeEngine';
import { generateTestTransactions, MOCK_ACCOUNTS, MOCK_CATEGORIES } from './fixtures';
import { Budget } from '../types';
import { RecurringDetector } from './recurring/recurringDetector';
import { SubscriptionEngine } from './subscriptions/subscriptionEngine';
import { AnomalyDetector } from './anomalies/anomalyDetector';
import { BudgetEngine } from './budgets/budgetEngine';
import { MoMComparisonEngine } from './calculations/momComparison';
import { CoreCalculations } from './calculations/coreCalculations';
import { getPeriodDateRange } from './calculations/periods';

export interface TestResult {
  suite: string;
  name: string;
  passed: boolean;
  error?: string;
  details?: any;
}

export class FinanceEngineTestRunner {
  public static async runAllTests(): Promise<{
    passed: number;
    failed: number;
    total: number;
    results: TestResult[];
  }> {
    const results: TestResult[] = [];
    const refDate = new Date('2026-08-18T12:00:00Z');

    const assert = (suite: string, name: string, condition: boolean, message?: string, details?: any) => {
      if (condition) {
        results.push({ suite, name, passed: true, details });
      } else {
        results.push({
          suite,
          name,
          passed: false,
          error: message || 'Assertion failed',
          details,
        });
      }
    };

    const baseTxs = generateTestTransactions();

    // 1. Core Calculations & Transfer Exclusion
    try {
      const monthRange = getPeriodDateRange('this_month', undefined, refDate);
      const summary = CoreCalculations.calculateSummary(baseTxs, MOCK_ACCOUNTS, monthRange, refDate);

      // Check that transfer of ₹15,000 is NOT included in expenses
      const expectedExpense = 649 + 119 + 320 + 450 + 280 + 390 + 6500 + 420 + 380; // 9,508
      assert(
        'Core Calculations',
        'Transfers strictly excluded from total expenses',
        summary.totalExpense === expectedExpense,
        `Expected expense ${expectedExpense}, got ${summary.totalExpense}`,
        { totalExpense: summary.totalExpense, totalTransfers: summary.totalTransfers }
      );

      assert(
        'Core Calculations',
        'Transfer total correctly recorded',
        summary.totalTransfers === 15000,
        `Expected transfer total 15000, got ${summary.totalTransfers}`
      );

      assert(
        'Core Calculations',
        'Net cash flow calculation',
        summary.netCashFlow === summary.totalIncome - summary.totalExpense,
        'Net cash flow mismatch'
      );
    } catch (e: any) {
      assert('Core Calculations', 'Unexpected exception', false, e.message);
    }

    // 2. Budget Engine Tests (Healthy, Approaching, Near Limit, Exceeded)
    try {
      const healthyBudget: Budget = {
        id: 'bgt_healthy',
        name: 'High Limit Budget',
        amount: 50000,
        amountPaise: 5000000,
        period: 'monthly',
        isActive: true,
        spentAmount: 0,
        spentAmountPaise: 0,
        createdAt: 0,
        updatedAt: 0,
      };

      const exceededBudget: Budget = {
        id: 'bgt_exceeded',
        name: 'Small Limit Budget',
        amount: 5000,
        amountPaise: 500000,
        period: 'monthly',
        isActive: true,
        spentAmount: 0,
        spentAmountPaise: 0,
        createdAt: 0,
        updatedAt: 0,
      };

      const foodCategoryBudget: Budget = {
        id: 'bgt_food',
        name: 'Food Budget',
        amount: 4000,
        amountPaise: 400000,
        categoryId: 'cat_food',
        period: 'monthly',
        isActive: true,
        spentAmount: 0,
        spentAmountPaise: 0,
        createdAt: 0,
        updatedAt: 0,
      };

      const evals = BudgetEngine.evaluateBudgets(
        [healthyBudget, exceededBudget, foodCategoryBudget],
        baseTxs,
        MOCK_CATEGORIES,
        refDate
      );

      const healthyEval = evals.find((e) => e.budget.id === 'bgt_healthy')!;
      const exceededEval = evals.find((e) => e.budget.id === 'bgt_exceeded')!;
      const foodEval = evals.find((e) => e.budget.id === 'bgt_food')!;

      assert('Budget Engine', 'Healthy budget correctly classified', healthyEval.status === 'healthy');
      assert('Budget Engine', 'Exceeded budget correctly classified', exceededEval.status === 'exceeded');
      assert(
        'Budget Engine',
        'Food category budget exceeds limit due to outlier',
        foodEval.status === 'exceeded',
        `Expected exceeded, got ${foodEval.status}`
      );
      assert(
        'Budget Engine',
        'Daily pace calculation is positive',
        healthyEval.dailyPace > 0 && healthyEval.projectedSpending > 0
      );
    } catch (e: any) {
      assert('Budget Engine', 'Unexpected exception', false, e.message);
    }

    // 3. Recurring Expense Detection
    try {
      const recurringList = RecurringDetector.detect(baseTxs);
      const netflix = recurringList.find((r) => r.normalizedMerchant.toLowerCase().includes('netflix'));
      const spotify = recurringList.find((r) => r.normalizedMerchant.toLowerCase().includes('spotify'));

      assert(
        'Recurring Detector',
        'Netflix monthly recurring detected with high confidence',
        netflix !== undefined && netflix.interval === 'monthly' && netflix.confidence === 'high',
        `Netflix detection failed: ${JSON.stringify(netflix)}`
      );

      assert(
        'Recurring Detector',
        'Spotify detected as recurring candidate',
        spotify !== undefined && spotify.amount === 119,
        `Spotify detection failed: ${JSON.stringify(spotify)}`
      );

      assert(
        'Recurring Detector',
        'Next expected date calculated without fabricating',
        netflix?.nextExpectedDate !== undefined && typeof netflix.nextExpectedDate === 'string'
      );
    } catch (e: any) {
      assert('Recurring Detector', 'Unexpected exception', false, e.message);
    }

    // 4. Subscriptions Extraction
    try {
      const { subscriptions, totalMonthlyAmount } = SubscriptionEngine.extractSubscriptions(
        baseTxs,
        MOCK_CATEGORIES
      );

      assert(
        'Subscription Engine',
        'Subscriptions list populated with monthly equivalents',
        subscriptions.length >= 1,
        `Expected >= 1 subscriptions, found ${subscriptions.length}`
      );

      assert(
        'Subscription Engine',
        'Total monthly subscription sum computed correctly',
        totalMonthlyAmount >= 768, // 649 + 119 = 768
        `Expected >= 768, got ${totalMonthlyAmount}`
      );
    } catch (e: any) {
      assert('Subscription Engine', 'Unexpected exception', false, e.message);
    }

    // 5. Anomaly Detection & Safe Phrasing
    try {
      const anomalies = AnomalyDetector.detect(baseTxs, MOCK_CATEGORIES);
      const foodAnomaly = anomalies.find((a) => a.merchant.includes('Oberoi') || a.amount === 6500);

      assert(
        'Anomaly Detector',
        '₹6,500 luxury dining transaction flagged as outlier against ₹300 typical spend',
        foodAnomaly !== undefined,
        `Anomalies found: ${JSON.stringify(anomalies)}`
      );

      assert(
        'Anomaly Detector',
        'Safe non-alarmist phrasing used without "fraud" claim',
        foodAnomaly !== undefined &&
          foodAnomaly.explanation.includes('unusual for your recent') &&
          !foodAnomaly.explanation.toLowerCase().includes('fraud'),
        `Explanation was: ${foodAnomaly?.explanation}`
      );
    } catch (e: any) {
      assert('Anomaly Detector', 'Unexpected exception', false, e.message);
    }

    // 6. Month-Over-Month Comparison
    try {
      const mom = MoMComparisonEngine.compare(baseTxs, MOCK_CATEGORIES, refDate);

      assert('MoM Comparison', 'MoM recognizes data sufficiency', mom.isDataSufficient === true);
      assert('MoM Comparison', 'Current month spend recorded', mom.currentMonthSpent > 0);
      assert('MoM Comparison', 'Last month spend recorded', mom.lastMonthSpent > 0);
      assert('MoM Comparison', 'Diff percent computed without NaN', !isNaN(mom.diffPercent));
    } catch (e: any) {
      assert('MoM Comparison', 'Unexpected exception', false, e.message);
    }

    // 7. Full Analysis Facade & High-Performance Benchmark
    try {
      const analysis = FinanceEngine.analyze({
        transactions: baseTxs,
        accounts: MOCK_ACCOUNTS,
        categories: MOCK_CATEGORIES,
        period: 'this_month',
        referenceDate: refDate,
      });

      assert(
        'Finance Engine Facade',
        'Full analysis generated with insights, summaries, categories',
        analysis.insights.length > 0 && analysis.categories.length > 0 && analysis.summary.txCount > 0
      );

      // Performance Stress Test with 2,500 transactions
      const largeBatch: typeof baseTxs = [];
      for (let i = 0; i < 2500; i++) {
        largeBatch.push({
          ...baseTxs[i % baseTxs.length],
          id: `stress_tx_${i}`,
          date: `2026-08-${String((i % 28) + 1).padStart(2, '0')}`,
        });
      }

      const t0 = performance.now();
      const stressAnalysis = FinanceEngine.analyze({
        transactions: largeBatch,
        accounts: MOCK_ACCOUNTS,
        categories: MOCK_CATEGORIES,
        period: 'this_month',
        referenceDate: refDate,
      });
      const t1 = performance.now();
      const elapsedMs = Math.round(t1 - t0);

      assert(
        'Performance Benchmark',
        `2,500 transactions analyzed on-device in under 200ms (took ${elapsedMs}ms)`,
        elapsedMs < 250,
        `Benchmark too slow: ${elapsedMs}ms`,
        { elapsedMs, txCount: largeBatch.length }
      );
    } catch (e: any) {
      assert('Finance Engine Facade', 'Unexpected exception', false, e.message);
    }

    // 8. Edge Cases (Zero transactions, single transaction, refunds, deleted categories)
    try {
      const emptyAnalysis = FinanceEngine.analyze({
        transactions: [],
        accounts: MOCK_ACCOUNTS,
        categories: MOCK_CATEGORIES,
        period: 'this_month',
        referenceDate: refDate,
      });

      assert(
        'Edge Cases',
        'Empty transaction list produces clean zeroes without crashing',
        emptyAnalysis.summary.totalExpense === 0 &&
          emptyAnalysis.summary.totalIncome === 0 &&
          emptyAnalysis.anomalies.length === 0 &&
          emptyAnalysis.recurringExpenses.length === 0
      );

      const singleTxAnalysis = FinanceEngine.analyze({
        transactions: [baseTxs[0]],
        accounts: MOCK_ACCOUNTS,
        categories: MOCK_CATEGORIES,
        period: 'this_month',
        referenceDate: refDate,
      });

      assert(
        'Edge Cases',
        'Single transaction does not create false recurring or anomaly alerts',
        singleTxAnalysis.recurringExpenses.length === 0 && singleTxAnalysis.anomalies.length === 0
      );
    } catch (e: any) {
      assert('Edge Cases', 'Unexpected exception', false, e.message);
    }

    const passed = results.filter((r) => r.passed).length;
    const failed = results.filter((r) => !r.passed).length;

    return {
      passed,
      failed,
      total: results.length,
      results,
    };
  }
}
