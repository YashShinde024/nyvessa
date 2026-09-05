/**
 * Recurring-expense feedback (Phase 10/14). Persists user decisions about
 * detected recurring candidates locally. Never auto-creates anything —
 * detection only ever *suggests*.
 */
import { MerchantIdentity } from './categorization/merchantIdentity';

export type RecurringFeedback = 'confirmed' | 'ignored' | 'never';

const KEY = 'nyvessa_recurring_feedback_v1';

function load(): Record<string, RecurringFeedback> {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const p = JSON.parse(raw) as unknown;
    if (p && typeof p === 'object' && !Array.isArray(p)) {
      const out: Record<string, RecurringFeedback> = {};
      for (const [k, v] of Object.entries(p as Record<string, unknown>)) {
        if (v === 'confirmed' || v === 'ignored' || v === 'never') out[k] = v;
      }
      return out;
    }
    return {};
  } catch {
    return {};
  }
}

function save(map: Record<string, RecurringFeedback>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    // Best effort only.
  }
}

export function merchantFeedbackKey(merchant: string): string {
  try {
    return MerchantIdentity.normalize(merchant || '').toLowerCase();
  } catch {
    return (merchant || '').toLowerCase().trim();
  }
}

export function getRecurringFeedback(merchant: string): RecurringFeedback | null {
  return load()[merchantFeedbackKey(merchant)] ?? null;
}

export function setRecurringFeedback(merchant: string, value: RecurringFeedback): void {
  const map = load();
  map[merchantFeedbackKey(merchant)] = value;
  save(map);
}

/** True when the candidate may still be suggested (not dismissed forever). */
export function isRecurringSuggestible(merchant: string): boolean {
  return getRecurringFeedback(merchant) !== 'never';
}
