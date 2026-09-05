/**
 * Money Inbox (Phase 12) — one unified, actionable review center.
 * Pure builder: callers supply what they know, the inbox explains the rest.
 * Everything is actionable + dismissible; there are no hidden pendings.
 */
import { formatCurrencyAmount } from '../../constants/currencies';

export type InboxKind =
  | 'ocr-review'
  | 'statement-review'
  | 'duplicate'
  | 'category-suggestion'
  | 'recurring-suggestion'
  | 'uncertain-direction'
  | 'backup-warning';

export interface InboxItem {
  id: string;
  kind: InboxKind;
  title: string;
  detail: string;
  count?: number;
}

export interface InboxInput {
  ocrPending: number;
  statementPending: number;
  duplicates: Array<{ id: string; merchant: string; amount: number }>;
  categorySuggestions: Array<{
    transactionId: string;
    merchant: string;
    suggestedCategoryName: string;
  }>;
  recurringSuggestions: Array<{ merchant: string; amount: number; interval: string }>;
  uncertainDirection: Array<{ id: string; merchant: string; amount: number }>;
  backupWarning: string | null;
  currency?: string;
}

export function buildInbox(input: InboxInput): InboxItem[] {
  const items: InboxItem[] = [];
  const cur = input.currency || 'INR';
  const money = (n: number) => {
    try {
      return formatCurrencyAmount(n, cur);
    } catch {
      return `₹${n}`;
    }
  };

  if (input.ocrPending > 0) {
    items.push({
      id: 'inbox-ocr',
      kind: 'ocr-review',
      title: input.ocrPending === 1 ? '1 OCR review' : `${input.ocrPending} OCR reviews`,
      detail: 'Scanned items waiting for your confirmation.',
      count: input.ocrPending,
    });
  }
  if (input.statementPending > 0) {
    items.push({
      id: 'inbox-statement',
      kind: 'statement-review',
      title: 'Statement import awaiting review',
      detail: `${input.statementPending} detected ${input.statementPending === 1 ? 'entry' : 'entries'} to approve.`,
      count: input.statementPending,
    });
  }
  for (const d of input.duplicates.slice(0, 5)) {
    items.push({
      id: `inbox-dup-${d.id}`,
      kind: 'duplicate',
      title: 'Possible duplicate',
      detail: `${d.merchant} · ${money(d.amount)} looks saved twice.`,
    });
  }
  for (const c of input.categorySuggestions.slice(0, 5)) {
    items.push({
      id: `inbox-cat-${c.transactionId}`,
      kind: 'category-suggestion',
      title: 'Category suggestion',
      detail: `${c.merchant} → ${c.suggestedCategoryName}. Apply or correct it.`,
    });
  }
  for (const r of input.recurringSuggestions.slice(0, 5)) {
    items.push({
      id: `inbox-rec-${r.merchant.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      kind: 'recurring-suggestion',
      title: 'Looks recurring. Track it?',
      detail: `${r.merchant} · ${money(r.amount)} · ~${r.interval}. Confirm or ignore.`,
    });
  }
  for (const u of input.uncertainDirection.slice(0, 5)) {
    items.push({
      id: `inbox-dir-${u.id}`,
      kind: 'uncertain-direction',
      title: 'Direction needs you',
      detail: `${u.merchant} · ${money(u.amount)} — expense or income?`,
    });
  }
  if (input.backupWarning) {
    items.push({
      id: 'inbox-backup',
      kind: 'backup-warning',
      title: 'Backup needs attention',
      detail: input.backupWarning,
    });
  }
  return items;
}

/** One-line header, e.g. "5 items need your attention". Null when empty. */
export function inboxHeadline(count: number): string | null {
  if (count <= 0) return null;
  return count === 1 ? '1 item needs your attention' : `${count} items need your attention`;
}
