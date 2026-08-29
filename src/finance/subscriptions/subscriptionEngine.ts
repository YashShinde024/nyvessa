import { Category, Transaction } from '../../types';
import { RecurringCandidate, SubscriptionItem } from '../types';
import { RecurringDetector } from '../recurring/recurringDetector';

export class SubscriptionEngine {
  /**
   * Identifies subscriptions and computes monthly subscription totals.
   */
  public static extractSubscriptions(
    transactions: Transaction[],
    categories: Category[]
  ): { subscriptions: SubscriptionItem[]; totalMonthlyAmount: number } {
    const recurringList = RecurringDetector.detect(transactions);

    const subscriptions: SubscriptionItem[] = [];
    let totalMonthlyAmount = 0;

    for (const rec of recurringList) {
      if (!rec.isSubscription) continue;

      const cat = categories.find((c) => c.id === rec.categoryId);

      let monthlyEquivalent = rec.amount;
      if (rec.interval === 'weekly') {
        monthlyEquivalent = Math.round(rec.amount * 4.33);
      } else if (rec.interval === 'yearly') {
        monthlyEquivalent = Math.round(rec.amount / 12);
      }

      totalMonthlyAmount += monthlyEquivalent;

      subscriptions.push({
        id: rec.id,
        merchant: rec.normalizedMerchant,
        amount: rec.amount,
        frequency: rec.interval,
        nextExpectedDate: rec.nextExpectedDate,
        monthlyEquivalent,
        categoryId: rec.categoryId,
        categoryName: cat?.name || 'Subscriptions & Services',
        confidence: rec.confidence,
        lastBilledDate: rec.lastChargedDate,
      });
    }

    return {
      subscriptions: subscriptions.sort((a, b) => b.monthlyEquivalent - a.monthlyEquivalent),
      totalMonthlyAmount,
    };
  }
}
