import { Category, Transaction } from '../../types';
import {
  BudgetEvaluation,
  FinanceInsight,
  MonthOverMonthComparison,
  RecurringCandidate,
  SpendingAnomaly,
  SpendingPattern,
} from '../types';
import { formatINR } from '../../utils/formatters';

export class InsightEngine {
  /**
   * Generates prioritized, explainable local insights.
   */
  public static generateInsights(params: {
    budgetEvaluations?: BudgetEvaluation[];
    overallBudgetEvaluation?: BudgetEvaluation;
    anomalies?: SpendingAnomaly[];
    recurring?: RecurringCandidate[];
    momComparison?: MonthOverMonthComparison;
    patterns?: SpendingPattern[];
    categories?: Category[];
    transactions?: Transaction[];
    limit?: number;
  }): FinanceInsight[] {
    const rawInsights: FinanceInsight[] = [];
    const now = Date.now();
    const budgetEvals = params.budgetEvaluations || [];
    const anomaliesList = params.anomalies || [];
    const recurringList = params.recurring || [];
    const patternsList = params.patterns || [];
    const categoriesList = params.categories || [];
    const transactionsList = params.transactions || [];

    // 1. Budget Alerts (High Priority)
    if (params.overallBudgetEvaluation) {
      const b = params.overallBudgetEvaluation;
      if (b.status === 'exceeded') {
        rawInsights.push({
          id: 'insight_budget_exceeded',
          type: 'budget_exceeded',
          title: 'Monthly Budget Exceeded',
          description: `Total spending (${formatINR(b.spent)}) has exceeded your ${formatINR(b.budget.amount)} monthly budget by ${formatINR(b.spent - b.budget.amount)}.`,
          priority: 'high',
          severity: 'danger',
          metricValue: `${Math.round(b.percentage)}% used`,
          timestamp: now,
        });
      } else if (b.status === 'near_limit') {
        rawInsights.push({
          id: 'insight_budget_near_limit',
          type: 'budget_approaching',
          title: 'Approaching Monthly Budget Limit',
          description: `You have utilized ${Math.round(b.percentage)}% of your monthly budget. Only ${formatINR(b.remaining)} remains.`,
          priority: 'high',
          severity: 'warning',
          metricValue: `${formatINR(b.remaining)} left`,
          timestamp: now,
        });
      } else if (b.isPaceWarning) {
        rawInsights.push({
          id: 'insight_budget_pace',
          type: 'pace_warning',
          title: 'Spending Pace Alert',
          description: `At your average rate of ${formatINR(b.dailyPace)}/day, monthly spending is estimated to reach ${formatINR(b.projectedSpending)}.`,
          priority: 'medium',
          severity: 'warning',
          metricValue: `Pace ${formatINR(b.dailyPace)}/d`,
          timestamp: now,
        });
      }
    }

    // Category Budget Alerts
    for (const b of budgetEvals) {
      if (b.budget.categoryId && b.status === 'exceeded') {
        const catName = categoriesList.find((c) => c && c.id === b.budget.categoryId)?.name || 'Category';
        rawInsights.push({
          id: `insight_cat_exceeded_${b.budget.id}`,
          type: 'budget_exceeded',
          title: `${catName} Budget Exceeded`,
          description: `${catName} spending (${formatINR(b.spent)}) has exceeded the ${formatINR(b.budget.amount)} limit.`,
          priority: 'high',
          severity: 'danger',
          metricValue: `${Math.round(b.percentage)}%`,
          categoryId: b.budget.categoryId,
          timestamp: now,
        });
      }
    }

    // 2. Spending Anomalies (High Priority)
    if (anomaliesList.length > 0) {
      const topAnomaly = anomaliesList[0];
      rawInsights.push({
        id: `insight_anomaly_${topAnomaly.transactionId}`,
        type: 'unusual_spending',
        title: 'Unusual Outflow Detected',
        description: topAnomaly.explanation,
        priority: 'high',
        severity: 'warning',
        metricValue: formatINR(topAnomaly.amount),
        supportingData: { transactionId: topAnomaly.transactionId },
        timestamp: now,
      });
    }

    // 3. Month-Over-Month Comparison Insights (Medium/High Priority)
    if (params.momComparison && params.momComparison.isDataSufficient) {
      const mom = params.momComparison;
      if (Math.abs(mom.diffPercent) >= 15) {
        if (mom.isIncrease) {
          rawInsights.push({
            id: 'insight_mom_increase',
            type: 'mom_increase',
            title: 'Spending Up vs Last Month',
            description: `You have spent ${formatINR(mom.diffAmount)} (${Math.abs(Math.round(mom.diffPercent))}%) more this month compared to the same period last month.`,
            priority: 'medium',
            severity: 'warning',
            metricValue: `+${Math.round(mom.diffPercent)}%`,
            timestamp: now,
          });
        } else {
          rawInsights.push({
            id: 'insight_mom_decrease',
            type: 'mom_decrease',
            title: 'Lower Outflow this Month',
            description: `Your spending is down ${Math.abs(Math.round(mom.diffPercent))}% (${formatINR(Math.abs(mom.diffAmount))}) compared to last month.`,
            priority: 'medium',
            severity: 'success',
            metricValue: `-${Math.abs(Math.round(mom.diffPercent))}%`,
            timestamp: now,
          });
        }
      }
    }

    // 4. Recurring Payment Discovery (Medium Priority)
    const newRecurring = recurringList.filter((r) => r && r.confidence === 'high');
    if (newRecurring.length > 0) {
      const topRec = newRecurring[0];
      rawInsights.push({
        id: `insight_rec_${topRec.id}`,
        type: 'recurring_detected',
        title: `Recurring Payment: ${topRec.normalizedMerchant}`,
        description: `${topRec.normalizedMerchant} (${formatINR(topRec.amount)}) charged regularly ${topRec.interval}. Next expected on ${topRec.nextExpectedDate || 'next month'}.`,
        priority: 'medium',
        severity: 'info',
        metricValue: formatINR(topRec.amount),
        timestamp: now,
      });
    }

    // 5. Behavioral Patterns (Medium/Low Priority)
    for (const pattern of patternsList) {
      if (!pattern) continue;
      rawInsights.push({
        id: `insight_pattern_${pattern.id}`,
        type: 'spending_pattern',
        title: pattern.title,
        description: pattern.description,
        priority: 'medium',
        severity: 'info',
        metricValue: pattern.metric,
        timestamp: now,
      });
    }

    // 6. Dominant Category Distribution (Low Priority Fallback)
    const expenseTxs = transactionsList.filter((t) => t && t.type === 'expense');
    const totalExp = expenseTxs.reduce((s, t) => s + t.amount, 0);
    if (totalExp > 0) {
      const catMap: Record<string, number> = {};
      expenseTxs.forEach((t) => {
        if (!t) return;
        const cId = t.categoryId || 'cat_other';
        catMap[cId] = (catMap[cId] || 0) + t.amount;
      });

      const topCatEntry = Object.entries(catMap).sort((a, b) => b[1] - a[1])[0];
      if (topCatEntry) {
        const topRatio = topCatEntry[1] / totalExp;
        if (topRatio >= 0.35) {
          const catName = categoriesList.find((c) => c && c.id === topCatEntry[0])?.name || 'Top Category';
          rawInsights.push({
            id: 'insight_dominant_cat',
            type: 'dominant_category',
            title: `${catName} is Top Spending Area`,
            description: `${catName} accounts for ${Math.round(topRatio * 100)}% (${formatINR(topCatEntry[1])}) of your total expenses in this period.`,
            priority: 'low',
            severity: 'info',
            metricValue: `${Math.round(topRatio * 100)}%`,
            categoryId: topCatEntry[0],
            timestamp: now,
          });
        }
      }
    }

    // Deduplicate and Rank by Priority
    const priorityWeight: Record<string, number> = { high: 3, medium: 2, low: 1 };
    const ranked = rawInsights.sort((a, b) => priorityWeight[b.priority] - priorityWeight[a.priority]);

    const maxInsights = params.limit || 4;
    return ranked.slice(0, maxInsights);
  }
}
