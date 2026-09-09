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
} as const;

export const nyvessaRadii = {
  r12: 12, r16: 16, r20: 20, r24: 24, r32: 32,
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
