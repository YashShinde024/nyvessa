import { Category, Transaction } from '../../types';
import { SpendingAnomaly } from '../types';
import { formatINR } from '../../utils/formatters';

export class AnomalyDetector {
  /**
   * Identifies statistically unusual transactions compared to user history.
   * Uses safe, non-alarmist phrasing ("Unusual for your recent spending").
   */
  public static detect(
    transactions: Transaction[],
    categories: Category[],
    limit = 5
  ): SpendingAnomaly[] {
    const expenseTxs = (transactions || []).filter((t) => t && t.type === 'expense');
    if (expenseTxs.length < 5) return [];

    // Group transactions by category to establish normal baselines
    const catGroups: Record<string, Transaction[]> = {};
    expenseTxs.forEach((t) => {
      if (!t) return;
      const catId = t.categoryId || 'cat_other';
      if (!catGroups[catId]) catGroups[catId] = [];
      catGroups[catId].push(t);
    });

    const anomalies: SpendingAnomaly[] = [];

    for (const [catId, txList] of Object.entries(catGroups)) {
      // Need at least 4 transactions in category to establish baseline
      if (txList.length < 4) continue;

      const amounts = txList.map((t) => t.amount).sort((a, b) => a - b);
      const mean = amounts.reduce((s, a) => s + a, 0) / amounts.length;
      const median = amounts[Math.floor(amounts.length / 2)];

      // Compute standard deviation
      const variance =
        amounts.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / amounts.length;
      const stdDev = Math.sqrt(variance);

      // Typical range: Q1 to Q3 or mean +/- 1.5 stdDev
      const typicalMin = Math.max(0, Math.round(Math.min(...amounts.slice(0, Math.floor(amounts.length * 0.75)))));
      const typicalMax = Math.round(mean + stdDev * 1.5);

      const catName = categories.find((c) => c.id === catId)?.name || 'General';

      // Check for outlier transactions exceeding 2.5 standard deviations or 3x median
      txList.forEach((t) => {
        const isOutlier = (t.amount > mean + 2.5 * stdDev && t.amount > typicalMax) || (t.amount > median * 3.5 && t.amount > 1000);

        if (isOutlier) {
          const deviationFactor = Math.round((t.amount / Math.max(1, mean)) * 10) / 10;

          anomalies.push({
            id: `anom_${t.id}`,
            transactionId: t.id,
            transaction: t,
            merchant: t.merchant,
            amount: t.amount,
            typicalRange: {
              min: typicalMin,
              max: typicalMax,
            },
            deviationFactor,
            explanation: `${t.merchant} (${formatINR(t.amount)}) is unusual for your recent ${catName.toLowerCase()} spending (typical is ${formatINR(typicalMin)}–${formatINR(typicalMax)}).`,
          });
        }
      });
    }

    // Sort by largest deviation and latest date
    return anomalies
      .sort((a, b) => b.deviationFactor - a.deviationFactor || b.transaction.date.localeCompare(a.transaction.date))
      .slice(0, limit);
  }
}
