import { Transaction, Budget, Account, Category } from '../types';

/**
 * Supported time period filters for deterministic local analysis.
 */
export type FinancePeriodType =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'last_week'
  | 'this_month'
  | 'last_month'
  | 'last_30_days'
  | 'this_year'
  | 'all'
  | 'custom';

export interface DateRange {
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  label: string;
}

/**
 * Core financial summary metrics.
 */
export interface FinancialSummary {
  totalIncome: number;
  totalExpense: number;
  totalTransfers: number;
  netCashFlow: number;
  currentBalance: number;
  dailyAvgSpending: number;
  daysInPeriod: number;
  daysElapsed: number;
  txCount: number;
  expenseTxCount: number;
  incomeTxCount: number;
  transferTxCount: number;
}

/**
 * Breakdown by category.
 */
export interface CategoryBreakdown {
  categoryId: string;
  name: string;
  color: string;
  icon: string;
  amount: number;
  percentage: number;
  txCount: number;
}

/**
 * Breakdown by merchant.
 */
export interface MerchantBreakdown {
  merchant: string;
  normalizedMerchant: string;
  totalAmount: number;
  txCount: number;
  avgAmount: number;
  firstSeenDate: string;
  lastSeenDate: string;
}

/**
 * Breakdown by payment instrument.
 */
export interface PaymentMethodBreakdown {
  method: 'UPI' | 'Card' | 'Cash' | 'Bank' | 'Other';
  amount: number;
  percentage: number;
  txCount: number;
}

/**
 * Breakdown by account.
 */
export interface AccountBreakdown {
  accountId: string;
  name: string;
  bankName?: string;
  type: string;
  balance: number;
  totalExpense: number;
  totalIncome: number;
  totalTransfers: number;
  txCount: number;
}

/**
 * Budget evaluation states and health indicators.
 */
export type BudgetStatus = 'healthy' | 'approaching' | 'near_limit' | 'exceeded';

export interface BudgetEvaluation {
  budget: Budget;
  spent: number;
  remaining: number;
  percentage: number;
  status: BudgetStatus;
  daysElapsed: number;
  daysInPeriod: number;
  dailyPace: number;
  projectedSpending: number;
  isPaceWarning: boolean;
  explanation: string;
}

/**
 * Recurring expense candidate.
 */
export type RecurringInterval = 'weekly' | 'monthly' | 'yearly';
export type RecurringConfidence = 'high' | 'medium' | 'low';

export interface RecurringCandidate {
  id: string;
  merchant: string;
  normalizedMerchant: string;
  amount: number;
  amountPaise: number;
  interval: RecurringInterval;
  confidence: RecurringConfidence;
  confidenceScore: number; // 0 to 1
  txCount: number;
  lastChargedDate: string;
  nextExpectedDate?: string;
  sampleTransactions: Transaction[];
  categoryId?: string;
  paymentMethod?: string;
  isSubscription: boolean;
  /**
   * v0.4 tier (Phase 11): never auto-classify repeats as subscriptions.
   * recurring-payment = cadence detected; likely-subscription = merchant+
   * cadence+amount hints; confirmed-subscription = user confirmed only.
   */
  subscriptionTier?: 'recurring-payment' | 'likely-subscription' | 'confirmed-subscription';
  isTracked?: boolean;
  isDismissed?: boolean;
  explanation: string;
}

/**
 * Subscription item with billing interval calculation.
 */
export interface SubscriptionItem {
  id: string;
  merchant: string;
  amount: number;
  frequency: RecurringInterval;
  nextExpectedDate?: string;
  monthlyEquivalent: number;
  categoryId?: string;
  categoryName?: string;
  confidence: RecurringConfidence;
  lastBilledDate: string;
}

/**
 * Statistical spending anomaly.
 */
export interface SpendingAnomaly {
  id: string;
  transactionId: string;
  transaction: Transaction;
  merchant: string;
  amount: number;
  typicalRange: { min: number; max: number };
  deviationFactor: number;
  explanation: string;
}

/**
 * Month-over-month comparison metrics.
 */
export interface MonthOverMonthComparison {
  currentMonthSpent: number;
  lastMonthSpent: number;
  diffAmount: number;
  diffPercent: number;
  isIncrease: boolean;
  currentMonthIncome: number;
  lastMonthIncome: number;
  incomeDiffAmount: number;
  incomeDiffPercent: number;
  topCategoryChanges: Array<{
    categoryId: string;
    categoryName: string;
    currentSpent: number;
    lastSpent: number;
    diffPercent: number | null;
  }>;
  isDataSufficient: boolean;
  explanation: string;
}

/**
 * Spending behavioral pattern.
 */
export type SpendingPatternType =
  | 'weekend_surge'
  | 'month_end_surge'
  | 'micro_transactions'
  | 'dominant_category'
  | 'digital_dominance';

export interface SpendingPattern {
  id: string;
  type: SpendingPatternType;
  title: string;
  description: string;
  confidence: number;
  metric?: string;
}

/**
 * Explainable, prioritized local insight.
 */
export type InsightPriority = 'high' | 'medium' | 'low';
export type InsightSeverity = 'danger' | 'warning' | 'info' | 'success';
export type InsightType =
  | 'budget_exceeded'
  | 'budget_approaching'
  | 'pace_warning'
  | 'unusual_spending'
  | 'recurring_detected'
  | 'mom_increase'
  | 'mom_decrease'
  | 'weekend_pattern'
  | 'dominant_category'
  | 'spending_pattern'
  | 'positive_savings';

export interface FinanceInsight {
  id: string;
  type: InsightType;
  title: string;
  description: string;
  priority: InsightPriority;
  severity: InsightSeverity;
  metricValue?: string;
  categoryId?: string;
  supportingData?: Record<string, any>;
  timestamp: number;
}

/**
 * Comprehensive analysis output returned by the Finance Engine.
 */
export interface FinanceAnalysisResult {
  period: DateRange;
  summary: FinancialSummary;
  categories: CategoryBreakdown[];
  topMerchants: MerchantBreakdown[];
  paymentMethods: PaymentMethodBreakdown[];
  accounts: AccountBreakdown[];
  budgetEvaluations: BudgetEvaluation[];
  overallBudgetEvaluation?: BudgetEvaluation;
  recurringExpenses: RecurringCandidate[];
  subscriptions: SubscriptionItem[];
  totalMonthlySubscriptions: number;
  anomalies: SpendingAnomaly[];
  momComparison?: MonthOverMonthComparison;
  patterns: SpendingPattern[];
  insights: FinanceInsight[];
  generatedAt: number;
}
