import { Transaction } from '../../types';
import { DuplicateStatus, NormalizedStatementTransaction } from './types';
import { parseLocalDate } from '../../utils/dates';
import { MerchantIdentity } from '../../finance/categorization/merchantIdentity';

/** Normalize references: strip spaces/dashes/punctuation, lowercase. */
function normalizeRef(ref: string): string {
  return ref.trim().toLowerCase().replace(/[\s\-_./]+/g, '');
}

/** Merchant similarity via shared normalization (strips UPI handles, case). */
function sameMerchant(a: string, b: string): boolean {
  const na = MerchantIdentity.normalize(a || '');
  const nb = MerchantIdentity.normalize(b || '');
  if (!na || !nb) return false;
  if (na === nb) return true;
  // Bounded substring: both sides ≥4 chars to avoid "Pay" false positives.
  if (na.length >= 4 && nb.length >= 4 && (na.includes(nb) || nb.includes(na))) return true;
  return false;
}

export interface DuplicateEvaluation {
  status: DuplicateStatus;
  score: number;
  reason?: string;
  matchedExistingTxId?: string;
}

export class DuplicateDetector {
  /**
   * Indexed duplicate evaluation: O(1) ref lookup + O(K) paise/date bucket
   * (K = same-amount-same-day rows, tiny) instead of O(N*M) full scans.
   * Intra-batch handled via seenRefs/seenRows sets passed by the caller.
   */
  public static evaluateIndexed(
    candidate: NormalizedStatementTransaction,
    existingDbTransactions: Transaction[],
    refIndex: Map<string, number>,
    paiseDateIndex: Map<string, number[]>,
    seenRefs: Set<string>,
    seenRows: Set<string>
  ): DuplicateEvaluation {
    const candRef = candidate.referenceNumber ? normalizeRef(candidate.referenceNumber) : '';
    const candPaise = candidate.amountPaise;
    const candMerchant = candidate.merchant.trim();
    const candDate = candidate.date;

    if (candRef) {
      const idx = refIndex.get(candRef);
      if (idx !== undefined) {
        const existing = existingDbTransactions[idx];
        return {
          status: 'likely_duplicate',
          score: 1.0,
          reason: `Exact Reference Number match in database (Ref: ${candidate.referenceNumber})`,
          matchedExistingTxId: existing?.id,
        };
      }
      if (seenRefs.has(candRef)) {
        return {
          status: 'likely_duplicate',
          score: 0.99,
          reason: `Duplicate row in this statement (Repeated Ref: ${candidate.referenceNumber})`,
        };
      }
    }

    const rowKey = `${candPaise}|${candDate}|${MerchantIdentity.normalize(candMerchant)}`;
    if (seenRows.has(rowKey)) {
      return {
        status: 'possible_duplicate',
        score: 0.75,
        reason: `Identical row repeated in this statement`,
      };
    }

    const bucket = paiseDateIndex.get(`${candPaise}|${candDate}`);
    if (bucket) {
      for (const idx of bucket) {
        const existing = existingDbTransactions[idx];
        if (!existing) continue;
        const existMerchant = existing.merchant;
        if (sameMerchant(candMerchant, existMerchant)) {
          return {
            status: 'likely_duplicate',
            score: 0.95,
            reason: `Exact amount (₹${candidate.amount}) and date (${candidate.date}) match existing record for "${existing.merchant}"`,
            matchedExistingTxId: existing.id,
          };
        }
      }
      // Same amount+date but different merchant: NOT a duplicate (two legit
      // purchases). Check ±1 day possible-duplicate only for same merchant.
      for (const idx of bucket) {
        const existing = existingDbTransactions[idx];
        if (!existing) continue;
        if (isNearDate(candDate, existing.date, 1)) {
          if (sameMerchant(candMerchant, existing.merchant)) {
            return {
              status: 'possible_duplicate',
              score: 0.7,
              reason: `Similar transaction exists on ${existing.date} for ₹${candidate.amount}`,
              matchedExistingTxId: existing.id,
            };
          }
        }
      }
    } else {
      // No same-day bucket: still check ±1 day same-merchant via ref-adjacent?
      // Bounded scan of ±1 day is expensive without date index; skip — the
      // common duplicate (same ref / same day) is already covered. Fall back
      // to legacy evaluate for correctness on small DBs.
      if (existingDbTransactions.length < 2000) {
        return DuplicateDetector.evaluate(candidate, existingDbTransactions, []);
      }
    }

    return {
      status: 'new',
      score: 0,
    };
  }

  /**
   * Evaluates duplicate probability against existing DB transactions and previous transactions in the same import.
   * Kept for small-DB fallback + unit tests.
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
    // v0.4: local-calendar parse (BAN new Date("YYYY-MM-DD")).
    const t1 = parseLocalDate(d1)?.getTime() ?? NaN;
    const t2 = parseLocalDate(d2)?.getTime() ?? NaN;
    const diffDays = Math.abs(t1 - t2) / (1000 * 60 * 60 * 24);
    return diffDays <= dayTolerance;
  } catch {
    return false;
  }
}
