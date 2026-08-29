import { Transaction } from '../../types';
import { DuplicateStatus, NormalizedStatementTransaction } from './types';

export interface DuplicateEvaluation {
  status: DuplicateStatus;
  score: number;
  reason?: string;
  matchedExistingTxId?: string;
}

export class DuplicateDetector {
  /**
   * Evaluates duplicate probability against existing DB transactions and previous transactions in the same import.
   */
  public static evaluate(
    candidate: NormalizedStatementTransaction,
    existingDbTransactions: Transaction[],
    previousImportedCandidates: NormalizedStatementTransaction[]
  ): DuplicateEvaluation {
    const candRef = candidate.referenceNumber?.trim().toLowerCase();
    const candPaise = candidate.amountPaise;
    const candMerchant = candidate.merchant.trim().toLowerCase();
    const candDate = candidate.date;

    // 1. Check against SQLite DB transactions
    for (const existing of existingDbTransactions) {
      const existRef = existing.referenceNumber?.trim().toLowerCase();
      const existPaise = existing.amountPaise;
      const existMerchant = existing.merchant.trim().toLowerCase();
      const existDate = existing.date;

      // 1A. Exact Reference / UTR Match (100% Duplicate)
      if (candRef && existRef && candRef === existRef) {
        return {
          status: 'likely_duplicate',
          score: 1.0,
          reason: `Exact Reference Number match in database (Ref: ${candidate.referenceNumber})`,
          matchedExistingTxId: existing.id,
        };
      }

      // 1B. Exact Amount + Exact Date + Same/Similar Merchant
      if (candPaise === existPaise && candDate === existDate) {
        if (
          candMerchant === existMerchant ||
          candMerchant.includes(existMerchant) ||
          existMerchant.includes(candMerchant)
        ) {
          return {
            status: 'likely_duplicate',
            score: 0.95,
            reason: `Exact amount (₹${candidate.amount}) and date (${candidate.date}) match existing record for "${existing.merchant}"`,
            matchedExistingTxId: existing.id,
          };
        }
      }

      // 1C. Exact Amount + Close Date (±1 day) + Same Merchant
      if (candPaise === existPaise && isNearDate(candDate, existDate, 1)) {
        if (
          candMerchant === existMerchant ||
          candMerchant.includes(existMerchant) ||
          existMerchant.includes(candMerchant)
        ) {
          return {
            status: 'possible_duplicate',
            score: 0.7,
            reason: `Similar transaction exists on ${existDate} for ₹${candidate.amount}`,
            matchedExistingTxId: existing.id,
          };
        }
      }
    }

    // 2. Check Intra-batch duplicates (repeated rows within the same statement)
    for (const prev of previousImportedCandidates) {
      const prevRef = prev.referenceNumber?.trim().toLowerCase();
      const prevPaise = prev.amountPaise;
      const prevMerchant = prev.merchant.trim().toLowerCase();
      const prevDate = prev.date;

      if (candRef && prevRef && candRef === prevRef) {
        return {
          status: 'likely_duplicate',
          score: 0.99,
          reason: `Duplicate row in this statement (Repeated Ref: ${candidate.referenceNumber})`,
        };
      }

      if (candPaise === prevPaise && candDate === prevDate && candMerchant === prevMerchant) {
        return {
          status: 'possible_duplicate',
          score: 0.75,
          reason: `Identical row repeated in this statement (Row ${prev.rowIndex + 1})`,
        };
      }
    }

    return {
      status: 'new',
      score: 0,
    };
  }
}

function isNearDate(d1: string, d2: string, dayTolerance: number): boolean {
  try {
    const t1 = new Date(d1).getTime();
    const t2 = new Date(d2).getTime();
    const diffDays = Math.abs(t1 - t2) / (1000 * 60 * 60 * 24);
    return diffDays <= dayTolerance;
  } catch {
    return false;
  }
}
