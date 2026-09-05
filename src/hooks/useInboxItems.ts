import { useMemo } from 'react';
import { useTransactionStore } from '../store/useTransactionStore';
import { useReviewStore } from '../store/useReviewStore';
import { useStatementImportRequestStore } from '../store/useStatementImportRequestStore';
import { buildInbox, type InboxItem } from '../domain/inbox/inboxBuilder';
import { RecurringDetector } from '../finance/recurring/recurringDetector';
import { isRecurringSuggestible } from '../finance/recurringFeedback';
import { suggestMerchantCategory } from '../finance/merchantMemory';
import { suggestCategoryForTransaction } from '../domain/parser/categorySuggester';
import { readLastBackup, backupHealth } from '../domain/backup/backupStatus';
import type { Transaction } from '../types';

/** Pure pairwise near-duplicate scan over recent txs (same merchant+amount, ≤3 days). */
export function findLikelyDuplicates(txs: Transaction[]): Array<{ id: string; merchant: string; amount: number }> {
  const recent = (txs || []).filter(Boolean).slice(0, 100);
  const out: Array<{ id: string; merchant: string; amount: number }> = [];
  const seen = new Set<string>();
  const dayOf = (d: string) => {
    const t = Date.parse(d);
    return Number.isNaN(t) ? 0 : Math.floor(t / 86400000);
  };
  for (let i = 0; i < recent.length; i++) {
    const a = recent[i];
    if (!a || a.type === 'transfer' || !a.merchant) continue;
    for (let j = i + 1; j < recent.length; j++) {
      const b = recent[j];
      if (!b || b.type !== a.type) continue;
      if ((b.merchant || '').toLowerCase().trim() !== a.merchant.toLowerCase().trim()) continue;
      if (Math.abs((a.amount || 0) - (b.amount || 0)) > 0.005) continue;
      if (Math.abs(dayOf(a.date) - dayOf(b.date)) > 3) continue;
      if (!seen.has(b.id)) {
        seen.add(b.id);
        out.push({ id: b.id, merchant: b.merchant, amount: b.amount || 0 });
        if (out.length >= 5) return out;
      }
      break;
    }
  }
  return out;
}

export function useInboxItems(currency?: string): {
  items: InboxItem[];
  count: number;
  categorySuggestions: Array<{ transactionId: string; merchant: string; suggestedCategoryId: string; suggestedCategoryName: string }>;
  recurring: Array<{ merchant: string; amount: number; interval: string }>;
} {
  const transactions = useTransactionStore((s) => s.transactions);
  const categories = useTransactionStore((s) => s.categories);
  const pendingTransaction = useReviewStore((s) => s.pendingTransaction);
  const pendingQueue = useReviewStore((s) => s.pendingQueue);
  const pendingRequest = useStatementImportRequestStore((s) => s.pendingRequest);
  const queuedRequests = useStatementImportRequestStore((s) => s.queuedRequests);

  return useMemo(() => {
    const catName = (id: string) => categories.find((c) => c.id === id)?.name || id;

    // OCR queue (current + queued), flagging unknown-direction ones separately.
    const reviewItems = [
      ...(pendingTransaction ? [pendingTransaction] : []),
      ...(pendingQueue || []),
    ];
    const ocrPending = reviewItems.length;
    const uncertainDirection = reviewItems
      .filter((r) => r.receiptMeta?.directionEvidence?.direction === 'unknown')
      .map((r, i) => ({
        id: r.id || `review-${i}`,
        merchant: r.merchant || 'Untitled',
        amount: r.amount || 0,
      }));

    // Statement queue depth.
    const statementPending =
      (pendingRequest ? pendingRequest.transactions.length : 0) +
      (queuedRequests || []).reduce((s, r) => s + (r?.transactions?.length || 0), 0);

    // Duplicates over recent ledger.
    const duplicates = findLikelyDuplicates(transactions || []);

    // Category suggestions: uncategorized recent expenses with a confident hint.
    const categorySuggestions: Array<{ transactionId: string; merchant: string; suggestedCategoryId: string; suggestedCategoryName: string }> = [];
    for (const t of (transactions || []).slice(0, 60)) {
      if (!t || t.type !== 'expense' || !t.merchant) continue;
      const cat = categories.find((c) => c.id === t.categoryId);
      const uncategorized =
        !t.categoryId || t.categoryId === 'cat_other' || (cat && /general|other|uncategorized/i.test(cat.name));
      if (!uncategorized) continue;
      const mem = suggestMerchantCategory(t.merchant);
      if (mem && mem.confidence >= 0.6) {
        categorySuggestions.push({
          transactionId: t.id,
          merchant: t.merchant,
          suggestedCategoryId: mem.categoryId,
          suggestedCategoryName: catName(mem.categoryId),
        });
      } else {
        const dict = suggestCategoryForTransaction({ merchant: t.merchant, type: 'expense' });
        if (dict.confidence >= 0.9 && dict.categoryId && dict.categoryId !== t.categoryId) {
          categorySuggestions.push({
            transactionId: t.id,
            merchant: t.merchant,
            suggestedCategoryId: dict.categoryId,
            suggestedCategoryName: dict.categoryName || catName(dict.categoryId),
          });
        }
      }
      if (categorySuggestions.length >= 5) break;
    }

    // Recurring suggestions (medium+ confidence, still suggestible).
    let recurringSuggestions: Array<{ merchant: string; amount: number; interval: string }> = [];
    try {
      recurringSuggestions = RecurringDetector.detect(transactions || [])
        .filter((r) => r && (r.confidence === 'high' || r.confidence === 'medium'))
        .filter((r) => isRecurringSuggestible(r.merchant))
        .slice(0, 5)
        .map((r) => ({ merchant: r.merchant, amount: r.amount, interval: r.interval }));
    } catch {
      recurringSuggestions = [];
    }

    // Backup warning.
    let backupWarning: string | null = null;
    try {
      const last = readLastBackup();
      if (backupHealth(last) === 'needs-attention') {
        backupWarning = last
          ? 'Last backup is over 7 days old. Back up now.'
          : 'No backup yet. Protect your data with an encrypted backup.';
      }
    } catch {
      backupWarning = null;
    }

    const items = buildInbox({
      ocrPending,
      statementPending,
      duplicates,
      categorySuggestions: categorySuggestions.map((c) => ({
        transactionId: c.transactionId,
        merchant: c.merchant,
        suggestedCategoryName: c.suggestedCategoryName,
      })),
      recurringSuggestions,
      uncertainDirection,
      backupWarning,
      currency,
    });
    return { items, count: items.length, categorySuggestions, recurring: recurringSuggestions };
  }, [transactions, categories, pendingTransaction, pendingQueue, pendingRequest, queuedRequests, currency]);
}
