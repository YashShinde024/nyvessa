/**
 * Field-level OCR fusion — each field may come from a different pass.
 *
 * Pass A: amount 1299        Pass B: amount ₹1,299      Pass C: 1299.00
 * → fused amount = 1299 (consensus). Merchant may win from B, date from A,
 * reference from C. Never picks one whole frame as "winner".
 */

export interface FieldCandidate<T> {
  value: T;
  confidence: number;
  source: string; // e.g. 'original' | 'contrast' | 'gamma' | 'inversion'
}

function normalizeAmount(v: number): string {
  return v.toFixed(2);
}

export function fuseAmountField(candidates: FieldCandidate<number>[]): { value?: number; confidence: number } {
  if (candidates.length === 0) return { confidence: 0 };
  const votes = new Map<string, { total: number; count: number; example: number }>();
  for (const c of candidates) {
    const key = normalizeAmount(c.value);
    const e = votes.get(key) ?? { total: 0, count: 0, example: c.value };
    e.total += c.confidence;
    e.count += 1;
    votes.set(key, e);
  }
  const ranked = [...votes.entries()].sort((a, b) => {
    // Consensus first (count), then summed confidence.
    if (b[1].count !== a[1].count) return b[1].count - a[1].count;
    return b[1].total - a[1].total;
  });
  const [key, best] = ranked[0];
  const avgConf = best.total / best.count;
  const consensusBoost = best.count >= 2 ? 0.12 : best.count >= 3 ? 0.18 : 0;
  return {
    value: best.example,
    confidence: Math.min(0.99, avgConf + consensusBoost),
  };
}

export function fuseTextField(candidates: FieldCandidate<string>[]): { value?: string; confidence: number } {
  if (candidates.length === 0) return { confidence: 0 };
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  const votes = new Map<string, { total: number; count: number; example: string }>();
  for (const c of candidates) {
    const key = norm(c.value);
    if (!key) continue;
    const e = votes.get(key) ?? { total: 0, count: 0, example: c.value.trim() };
    e.total += c.confidence;
    e.count += 1;
    votes.set(key, e);
  }
  if (votes.size === 0) return { confidence: 0 };
  const ranked = [...votes.entries()].sort((a, b) => {
    if (b[1].count !== a[1].count) return b[1].count - a[1].count;
    return b[1].total - a[1].total;
  });
  const [, best] = ranked[0];
  return {
    value: best.example,
    confidence: Math.min(0.99, best.total / best.count + (best.count >= 2 ? 0.1 : 0)),
  };
}
