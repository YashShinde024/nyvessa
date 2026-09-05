/**
 * Smart Merchant Memory (Phase 11). Remembers user-confirmed
 * merchant → category relationships on-device and suggests them for new
 * OCR/manual entries. Suggestions NEVER overwrite user choices — the caller
 * applies them only through an explicit Apply action or a pre-filled,
 * editable field. Corrections update the memory.
 */
import { MerchantIdentity } from './categorization/merchantIdentity';

export interface MerchantMemoryEntry {
  categoryId: string;
  count: number;
  updatedAt: number;
  ignored: boolean;
}

const KEY = 'nyvessa_merchant_memory_v1';

function load(): Record<string, MerchantMemoryEntry> {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const p = JSON.parse(raw) as unknown;
    if (!p || typeof p !== 'object' || Array.isArray(p)) return {};
    const out: Record<string, MerchantMemoryEntry> = {};
    for (const [k, v] of Object.entries(p as Record<string, unknown>)) {
      const e = v as Partial<MerchantMemoryEntry>;
      if (e && typeof e.categoryId === 'string') {
        out[k] = {
          categoryId: e.categoryId,
          count: typeof e.count === 'number' ? e.count : 1,
          updatedAt: typeof e.updatedAt === 'number' ? e.updatedAt : Date.now(),
          ignored: e.ignored === true,
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

function save(map: Record<string, MerchantMemoryEntry>): void {
  try {
    // Bound growth: keep the 500 most-recently used entries.
    const entries = Object.entries(map).sort((a, b) => b[1].updatedAt - a[1].updatedAt);
    const trimmed = Object.fromEntries(entries.slice(0, 500));
    localStorage.setItem(KEY, JSON.stringify(trimmed));
  } catch {
    // Best effort only.
  }
}

export function merchantMemoryKey(merchant: string): string {
  try {
    return MerchantIdentity.normalize(merchant || '').toLowerCase();
  } catch {
    return (merchant || '').toLowerCase().trim();
  }
}

/** Record a user-confirmed merchant → category choice (save/apply/correct). */
export function recordMerchantChoice(merchant: string, categoryId: string): void {
  const key = merchantMemoryKey(merchant);
  if (!key || !categoryId) return;
  const map = load();
  const prev = map[key];
  map[key] = {
    categoryId,
    count: (prev?.count || 0) + 1,
    updatedAt: Date.now(),
    ignored: false,
  };
  save(map);
}

/** Mark a merchant as "don't suggest" (inbox Dismiss persists here). */
export function ignoreMerchant(merchant: string): void {
  const key = merchantMemoryKey(merchant);
  if (!key) return;
  const map = load();
  const prev = map[key];
  map[key] = {
    categoryId: prev?.categoryId || '',
    count: prev?.count || 0,
    updatedAt: Date.now(),
    ignored: true,
  };
  save(map);
}

export interface MerchantSuggestion {
  categoryId: string;
  confidence: number; // 0..1, grows with confirmations (capped)
}

/** Suggest a category for a merchant, or null (unknown / ignored). */
export function suggestMerchantCategory(merchant: string): MerchantSuggestion | null {
  const key = merchantMemoryKey(merchant);
  if (!key) return null;
  const entry = load()[key];
  if (!entry || entry.ignored || !entry.categoryId) return null;
  return {
    categoryId: entry.categoryId,
    confidence: Math.min(0.95, 0.6 + entry.count * 0.1),
  };
}
