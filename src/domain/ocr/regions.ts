/**
 * Region-first screenshot intelligence (OCR V3).
 *
 * Payment screenshots carry meaning in layout: the amount lives near the
 * visual center, the counterparty beside paid/sent anchors, dates and
 * references lower down, navigation chrome at the bottom. This module tags
 * every OCR line with its semantic zone + text prominence so field scoring
 * can use layout evidence instead of raw text order alone.
 *
 * Structural input only (page-fraction boxes) — no imports from the
 * document layer, so the OCR layer stays dependency-clean.
 */

export type RegionZone = 'TOP' | 'UPPER' | 'CENTER' | 'LOWER' | 'BOTTOM';

export interface SpatialLine {
  text: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface LineSpatial {
  zone: RegionZone;
  /** Line height relative to the page median (1.0 = typical body text). */
  prominence: number;
  /** Line box area as a page fraction. */
  area: number;
  /** Horizontally centered (|xc − 0.5| < 0.15). Hero amounts usually are. */
  centered: boolean;
}

export function zoneForY(yCenter: number): RegionZone {
  if (yCenter < 0.22) return 'TOP';
  if (yCenter < 0.4) return 'UPPER';
  if (yCenter < 0.6) return 'CENTER';
  if (yCenter < 0.8) return 'LOWER';
  return 'BOTTOM';
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}

/** Tag every spatial line. Order-preserving; returns null entries never. */
export function buildLineSpatials(lines: SpatialLine[]): LineSpatial[] {
  const heights = lines
    .map((l) => Math.max(0.0005, clamp01(l.y1) - clamp01(l.y0)))
    .sort((a, b) => a - b);
  const median = heights.length > 0 ? heights[Math.floor(heights.length / 2)] : 0.02;
  return lines.map((l) => {
    const x0 = clamp01(l.x0);
    const x1 = clamp01(l.x1);
    const y0 = clamp01(l.y0);
    const y1 = clamp01(l.y1);
    const h = Math.max(0.0005, y1 - y0);
    const w = Math.max(0.0005, x1 - x0);
    const yCenter = (y0 + y1) / 2;
    const xCenter = (x0 + x1) / 2;
    return {
      zone: zoneForY(yCenter),
      prominence: Math.min(3, Math.max(0.5, h / Math.max(median, 0.0005))),
      area: w * h,
      centered: Math.abs(xCenter - 0.5) < 0.15,
    };
  });
}

function norm(s: string): string {
  return (s || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Align spatial tags to normalized parser lines. Normalization drops chrome
 * lines and stitches label/value pairs, so alignment is by text containment:
 * each normalized line inherits the spatial of the first raw line it
 * contains. Returns null where no confident mapping exists (legacy
 * text-only behavior is then used for that line).
 */
export function alignSpatialsToNormalized(
  rawText: string,
  normalizedLines: string[],
  docLines: SpatialLine[]
): Array<LineSpatial | null> {
  const rawLines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (docLines.length === 0 || rawLines.length === 0) {
    return normalizedLines.map(() => null);
  }
  // Positional fast path: counts match and texts agree → 1:1 mapping.
  let positional = docLines.length === rawLines.length;
  if (positional) {
    for (let i = 0; i < rawLines.length; i++) {
      const a = norm(rawLines[i]);
      const b = norm(docLines[i]?.text ?? '');
      if (!a || !b || (!a.includes(b) && !b.includes(a))) {
        positional = false;
        break;
      }
    }
  }
  const rawSpatials = buildLineSpatials(
    docLines.map((d) => ({ text: d.text, x0: d.x0, x1: d.x1, y0: d.y0, y1: d.y1 }))
  );
  if (positional) {
    // Map normalized lines back through containment on raw lines.
    const used = new Array<boolean>(rawLines.length).fill(false);
    return normalizedLines.map((nl) => {
      const n = norm(nl);
      for (let i = 0; i < rawLines.length; i++) {
        if (used[i]) continue;
        const r = norm(rawLines[i]);
        if (r && n.includes(r)) {
          used[i] = true;
          return rawSpatials[Math.min(i, rawSpatials.length - 1)] ?? null;
        }
      }
      return null;
    });
  }
  // Fallback: containment search without consumption.
  return normalizedLines.map((nl) => {
    const n = norm(nl);
    for (let i = 0; i < rawLines.length && i < rawSpatials.length; i++) {
      const r = norm(rawLines[i]);
      if (r && n.includes(r)) return rawSpatials[i];
    }
    return null;
  });
}
