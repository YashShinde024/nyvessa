/**
 * NYVESSA Motion System — single source of truth.
 *
 * All durations / easings / springs / press scales live here.
 * Components must import from here instead of hardcoding
 * `transition: 300ms` or inline motion configs.
 *
 * Principles:
 * - transform + opacity only (no layout animation)
 * - 60fps feel, short durations, native-like springs
 * - respects prefers-reduced-motion
 */

export const motionDurations = {
  micro: 0.12,
  fast: 0.18,
  standard: 0.24,
  emphasis: 0.34,
  sheet: 0.38,
  page: 0.22,
} as const;

export const motionEasings = {
  /** iOS/Android-like decelerate */
  out: [0.22, 0.68, 0.3, 1] as const,
  /** expressive standard (matches existing CSS cubic-bezier) */
  standard: [0.16, 1, 0.3, 1] as const,
  /** snappy emphasis */
  emphasis: [0.32, 0.72, 0, 1] as const,
} as const;

export const motionSprings = {
  sheet: { type: 'spring', damping: 32, stiffness: 380 } as const,
  snappy: { type: 'spring', damping: 28, stiffness: 420 } as const,
  gentle: { type: 'spring', damping: 26, stiffness: 260 } as const,
  switch: { type: 'spring', stiffness: 500, damping: 32 } as const,
} as const;

export const pressScale = {
  button: 0.97,
  card: 0.985,
  chip: 0.95,
  icon: 0.9,
} as const;

/**
 * Sheet size keys. The vh classes below are display hints only — real
 * max-heights come from sheetMetrics.computeSheetMaxHeight (px, visual
 * viewport, keyboard-aware). Kept for backwards-compatible imports.
 */
export const sheetSizes = {
  action: 'max-h-[42vh]',
  form: 'max-h-[68vh]',
  review: 'max-h-[85vh]',
  full: 'max-h-[94vh]',
} as const;

export type SheetSize = keyof typeof sheetSizes;

/** Shared variants (transform/opacity only). */
export const sheetPanelVariants = {
  initial: { y: '100%' },
  animate: { y: 0 },
  exit: { y: '100%' },
} as const;

export const dialogVariants = {
  initial: { opacity: 0, scale: 0.94, y: 10 },
  animate: { opacity: 1, scale: 1, y: 0 },
  exit: { opacity: 0, scale: 0.96, y: 8 },
} as const;

export const pageVariants = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: 0 },
} as const;

export const fadeVariants = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
} as const;

export const listItemVariants = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0 },
} as const;

/** Velocity-aware dismiss threshold shared by all sheets. */
export function shouldDismissSheet(offsetY: number, velocityY: number): boolean {
  return offsetY > 110 || velocityY > 550;
}

/** Reduced-motion helpers. */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Returns a duration clamped for reduced motion (instant-ish, keeps function). */
export function motionDuration(kind: keyof typeof motionDurations): number {
  if (prefersReducedMotion()) return 0.01;
  return motionDurations[kind];
}

/** CSS var injection for non-motion (CSS transition) consumers. */
export const motionCssVars: Record<string, string> = {
  '--motion-micro': `${motionDurations.micro * 1000}ms`,
  '--motion-fast': `${motionDurations.fast * 1000}ms`,
  '--motion-standard': `${motionDurations.standard * 1000}ms`,
  '--motion-emphasis': `${motionDurations.emphasis * 1000}ms`,
  '--motion-sheet': `${motionDurations.sheet * 1000}ms`,
  '--motion-page': `${motionDurations.page * 1000}ms`,
  '--ease-out': 'cubic-bezier(0.22, 0.68, 0.3, 1)',
  '--ease-standard': 'cubic-bezier(0.16, 1, 0.3, 1)',
  '--press-button': String(pressScale.button),
};
