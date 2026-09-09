/**
 * NYVESSA Design System 2.0 (v0.4) — formal tokens.
 * Premium editorial fintech: clean surfaces, strong numbers, restrained borders.
 */
export const nyvessaType = {
  display: 'text-3xl font-bold tracking-tight',
  heroAmount: 'text-4xl font-bold tabular-nums tracking-tight',
  heading: 'text-2xl font-bold tracking-tight',
  sectionHeading: 'text-sm font-semibold tracking-wide uppercase',
  body: 'text-sm leading-relaxed',
  label: 'text-xs font-medium',
  caption: 'text-[11px] leading-snug',
  numeric: 'tabular-nums font-semibold',
} as const;

export const nyvessaSpacing = {
  s4: 4, s8: 8, s12: 12, s16: 16, s20: 20, s24: 24, s32: 32, s40: 40,
  s48: 48, s64: 64, s80: 80,
} as const;

export const nyvessaRadii = {
  r12: 12, r16: 16, r20: 20, r24: 24, r32: 32,
  sheet: 28, hero: 36,
} as const;

/**
 * NYVESSA Design System 3.0 (v0.5.x) — additive editorial layer.
 * Restrained elevation, explicit stacking, consistent icon geometry.
 * Glass is hierarchy-only: elevated dock/sheets, never whole screens.
 */
export const nyvessaElevation = {
  flat: 'shadow-none',
  raised: 'shadow-[0_8px_24px_-12px_rgba(0,0,0,0.18)]',
  floating: 'shadow-[0_18px_44px_-12px_rgba(0,0,0,0.22)]',
  hero: 'shadow-[0_24px_56px_-16px_rgba(0,0,0,0.20)]',
} as const;

export const nyvessaZ = {
  base: 0, content: 10, stickyHeader: 20, sheet: 40, nav: 40, modal: 50, toast: 60, lock: 100,
} as const;

export const nyvessaIconSizes = {
  xs: 14, sm: 16, md: 20, lg: 24, xl: 32,
} as const;

/** Editorial section: kicker eyebrow + title + optional action. Not a card. */
export const nyvessaEditorial = {
  kicker: 'text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--text-tertiary)]',
  title: 'text-[19px] leading-[24px] font-bold tracking-tight text-[var(--text-primary)]',
  lede: 'text-[13.5px] leading-[20px] text-[var(--text-secondary)]',
} as const;

export const nyvessaSurfaces = {
  canvas: 'bg-[var(--bg-canvas)]',
  surface: 'bg-[var(--bg-surface-1)]',
  elevated: 'bg-[var(--bg-surface-2)]',
  floating: 'bg-[var(--bg-surface-3)]',
  hero: 'nyvessa-hero',
} as const;

export const nyvessaStates = {
  rest: '',
  pressed: 'active:scale-[0.98] transition-transform',
  focused: 'focus-visible:outline-2 focus-visible:outline-offset-2',
  disabled: 'opacity-50 pointer-events-none',
  loading: 'animate-pulse pointer-events-none',
  success: 'border-emerald-500/40',
  error: 'border-rose-500/40',
} as const;
