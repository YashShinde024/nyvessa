import { useEffect, useState } from 'react';

/**
 * Global bottom-sheet usable-height contract (Phase 1 root-cause fix).
 *
 * Every full/large sheet derives its max height from ONE calculation:
 *
 *   usable = viewportH − keyboardInset − safeBottom − topClearance
 *
 * where viewportH is the *visual* viewport (shrinks with the IME), not the
 * layout viewport. Individual sheets must NOT invent their own fixed values.
 */

export interface SheetHeightInput {
  /** Visual viewport height in px (window.visualViewport.height). */
  viewportH: number;
  /**
   * Keyboard overlap in px. Informational only: the visual viewport height
   * ALREADY excludes the IME, so subtracting it again would double-count.
   * The wrapper lift (paddingBottom) handles positioning; this calc budgets
   * height exactly once.
   */
  keyboardInset: number;
  /** Safe-area bottom inset in px (Android gesture/nav bar). */
  safeBottom: number;
  /** Desired sheet height as a fraction of the usable space (0..1). */
  sizeFraction: number;
  /** Space kept above the sheet so the scrim reads as a sheet (default 48). */
  topClearance?: number;
  /** Preferred floor, clamped so it never exceeds usable height (default 280). */
  minHeight?: number;
}

/** Pure, unit-tested: returns the sheet container max-height in px. */
export function computeSheetMaxHeight(input: SheetHeightInput): number {
  const topClearance = input.topClearance ?? 48;
  const usable =
    Math.max(0, input.viewportH) - Math.max(0, input.safeBottom) - topClearance;
  if (usable <= 0) return 0;
  const sized = usable * Math.min(1, Math.max(0.2, input.sizeFraction));
  const floor = Math.min(input.minHeight ?? 280, usable);
  return Math.floor(Math.min(usable, Math.max(floor, sized)));
}

/**
 * True when the keyboard inset already comes through the visual viewport
 * height. On Android WebView (adjustResize) vv.height shrinks with the IME,
 * so callers must NOT subtract keyboardInset again. Exported so sheets can
 * assert the contract instead of guessing.
 */
export function keyboardAlreadyInViewport(): boolean {
  return typeof window !== 'undefined' && !!window.visualViewport;
}

/** Reads var(--safe-bottom) in px. Falls back to 0 outside a browser. */
export function readSafeBottom(): number {
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue('--safe-bottom');
    const px = parseFloat(raw);
    return Number.isFinite(px) ? px : 0;
  } catch {
    return 0;
  }
}

export interface SheetMetrics {
  keyboardInset: number;
  visualH: number;
  safeBottom: number;
}

/** Live visual-viewport metrics for any bottom-anchored surface. */
export function useSheetMetrics(enabled: boolean): SheetMetrics {
  const [metrics, setMetrics] = useState<SheetMetrics>(() => ({
    keyboardInset: 0,
    visualH: typeof window !== 'undefined' ? window.innerHeight : 800,
    safeBottom: 0,
  }));

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const update = () => {
      const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      setMetrics({
        keyboardInset: Math.round(kb),
        visualH: Math.round(vv.height),
        safeBottom: readSafeBottom(),
      });
    };
    update();
    setMetrics((m) => ({ ...m, safeBottom: readSafeBottom() }));
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, [enabled]);

  return metrics;
}

/** Fraction map kept next to sizes so sheets stay consistent (action/form/review/full). */
export const SHEET_SIZE_FRACTIONS = {
  action: 0.42,
  form: 0.68,
  review: 0.85,
  full: 0.94,
} as const;

export type SheetSizeKey = keyof typeof SHEET_SIZE_FRACTIONS;
