import { Transaction } from '../../types';
import { RecurringCandidate, RecurringConfidence, RecurringInterval } from '../types';
import { MerchantIdentity } from '../categorization/merchantIdentity';
import { formatDateISO } from '../calculations/periods';
import { parseLocalDate } from '../../utils/dates';
import { formatINR } from '../../utils/formatters';
import { CoreCalculations } from '../calculations/coreCalculations';

// Common subscription merchants dictionary for classification hints
const SUBSCRIPTION_MERCHANTS = [
  'netflix',
  'spotify',
  'youtube',
  'prime',
  'hotstar',
  'disney',
  'apple',
  'google',
  'adobe',
  'chatgpt',
  'openai',
  'github',
  'act fibernet',
  'airtel',
  'jio',
  'cult.fit',
  'medium',
  'dropbox',
  'icloudd',
];

export class RecurringDetector {
  /**
   * Scans full transaction history for recurring expenses.
   */
  public static detect(transactions: Transaction[]): RecurringCandidate[] {
    const expenseTxs = (transactions || []).filter((t) => t && t.type === 'expense');

    // Group transactions by normalized merchant
    const merchantGroups: Record<string, Transaction[]> = {};
    expenseTxs.forEach((t) => {
      if (!t || !t.merchant) return;
      const norm = MerchantIdentity.normalize(t.merchant);
      if (!merchantGroups[norm]) {
        merchantGroups[norm] = [];
      }
      merchantGroups[norm].push(t);
    });

    const candidates: RecurringCandidate[] = [];

    for (const [normMerchant, txList] of Object.entries(merchantGroups)) {
      // Need at least 2 transactions to even evaluate an interval
      if (txList.length < 2) continue;

      // Sort chronologically ascending
      const sorted = [...txList].sort((a, b) => a.date.localeCompare(b.date));

      // Check for clusters of similar amounts
      const amountClusters = this.clusterByAmount(sorted);

      for (const cluster of amountClusters) {
        if (cluster.length < 2) continue;

        const analysis = this.analyzeIntervals(cluster);
        if (!analysis.isValid) continue;

        const lastTx = cluster[cluster.length - 1];
        // Paise-first: canonical resolver, never float `amount * 100`.
        const avgPaise = Math.round(
          cluster.reduce((s, t) => s + CoreCalculations.txPaise(t), 0) / cluster.length
        );
        const avgAmount = avgPaise / 100;

        // Calculate next expected date based on real interval
        const nextExpectedDate = this.calculateNextDate(lastTx.date, analysis.intervalDays);

        const isSubscription = this.checkIsSubscription(normMerchant, analysis.interval);

        let confidence: RecurringConfidence = 'low';
        let confidenceScore = 0.5;

        if (cluster.length >= 3 && analysis.varianceDays <= 3 && analysis.amountVariancePercent <= 5) {
          confidence = 'high';
          confidenceScore = 0.95;
        } else if (cluster.length >= 2 && analysis.varianceDays <= 5 && analysis.amountVariancePercent <= 10) {
          confidence = 'medium';
          confidenceScore = 0.75;
        }

        if (confidence === 'low') continue; // Do not surface low confidence noise

        candidates.push({
          id: `rec_${normMerchant.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${avgAmount}`,
          merchant: lastTx.merchant,
          normalizedMerchant: normMerchant,
          amount: avgAmount,
          amountPaise: avgPaise,
          interval: analysis.interval,
          confidence,
          confidenceScore,
          txCount: cluster.length,
          lastChargedDate: lastTx.date,
          nextExpectedDate,
          sampleTransactions: cluster,
          categoryId: lastTx.categoryId,
          paymentMethod: lastTx.paymentMethod,
          isSubscription,
          // v0.4: never auto-confirm. High+subscription hints = likely only.
          subscriptionTier: isSubscription && confidence === 'high' ? 'likely-subscription' : 'recurring-payment',
          explanation: `${normMerchant} (${formatINR(avgAmount)}) detected every ${analysis.interval}. Last charged on ${lastTx.date}.`,
        });
      }
    }

    return candidates.sort((a, b) => b.confidenceScore - a.confidenceScore);
  }

  /**
   * Groups transactions with amounts within 10% of each other.
   */
  private static clusterByAmount(txs: Transaction[]): Transaction[][] {
    const clusters: Transaction[][] = [];

    for (const tx of txs) {
      let matchedCluster = false;
      for (const cluster of clusters) {
        const basePaise = CoreCalculations.txPaise(cluster[0]);
        const curPaise = CoreCalculations.txPaise(tx);
        // Zero-amount (free trial) cluster: only group exact zeros, never divide by zero.
        if (basePaise <= 0) {
          if (curPaise <= 0) {
            cluster.push(tx);
            matchedCluster = true;
            break;
          }
          continue;
        }
        const diffPercent = Math.abs(curPaise - basePaise) / basePaise;
        if (diffPercent <= 0.12) {
          cluster.push(tx);
          matchedCluster = true;
          break;
        }
      }
      if (!matchedCluster) {
        clusters.push([tx]);
      }
    }

    return clusters;
  }

  /**
   * Analyzes date intervals between consecutive transactions.
   */
  private static analyzeIntervals(txs: Transaction[]): {
    isValid: boolean;
    interval: RecurringInterval;
    intervalDays: number;
    varianceDays: number;
    amountVariancePercent: number;
  } {
    const intervals: number[] = [];
    for (let i = 1; i < txs.length; i++) {
      // v0.4: local-calendar parse (BAN new Date("YYYY-MM-DD") — UTC shift).
      const prev = parseLocalDate(txs[i - 1].date)?.getTime() ?? NaN;
      const curr = parseLocalDate(txs[i].date)?.getTime() ?? NaN;
      const diffDays = Math.round((curr - prev) / (1000 * 60 * 60 * 24));
      if (diffDays > 0) {
        intervals.push(diffDays);
      }
    }

    if (intervals.length === 0) {
      return { isValid: false, interval: 'monthly', intervalDays: 30, varianceDays: 999, amountVariancePercent: 100 };
    }

    const avgInterval = intervals.reduce((s, d) => s + d, 0) / intervals.length;
    const variance = Math.max(...intervals.map((d) => Math.abs(d - avgInterval)));

    // Check amount variance
    const amounts = txs.map((t) => t.amount);
    const avgAmount = amounts.reduce((s, a) => s + a, 0) / amounts.length;
    const maxAmountDiff = Math.max(...amounts.map((a) => Math.abs(a - avgAmount)));
    const amountVariancePercent = avgAmount > 0 ? (maxAmountDiff / avgAmount) * 100 : 0;

    // Monthly pattern: 25 to 35 days
    if (avgInterval >= 25 && avgInterval <= 35) {
      return {
        isValid: true,
        interval: 'monthly',
        intervalDays: Math.round(avgInterval),
        varianceDays: variance,
        amountVariancePercent,
      };
    }

    // Weekly pattern: 6 to 9 days
    if (avgInterval >= 6 && avgInterval <= 9) {
      return {
        isValid: true,
        interval: 'weekly',
        intervalDays: Math.round(avgInterval),
        varianceDays: variance,
        amountVariancePercent,
      };
    }

    // Yearly pattern: 350 to 380 days
    if (avgInterval >= 350 && avgInterval <= 380) {
      return {
        isValid: true,
        interval: 'yearly',
        intervalDays: Math.round(avgInterval),
        varianceDays: variance,
        amountVariancePercent,
      };
    }

    return { isValid: false, interval: 'monthly', intervalDays: 30, varianceDays: variance, amountVariancePercent };
  }

  /**
   * Calculates the next expected date by adding interval days to last date.
   */
  private static calculateNextDate(lastDateStr: string, intervalDays: number): string {
    // Local-calendar arithmetic. BAN new Date("YYYY-MM-DD") (UTC shift).
    const last = parseLocalDate(lastDateStr);
    if (!last) return lastDateStr;
    const next = new Date(last.getFullYear(), last.getMonth(), last.getDate() + intervalDays);
    return formatDateISO(next);
  }

  /**
   * Classifies if a recurring candidate is a digital/service subscription.
   */
  private static checkIsSubscription(normMerchant: string, interval: RecurringInterval): boolean {
    const lower = normMerchant.toLowerCase();
    for (const sub of SUBSCRIPTION_MERCHANTS) {
      if (lower.includes(sub)) return true;
    }
    return interval === 'monthly' || interval === 'yearly';
  }
}
