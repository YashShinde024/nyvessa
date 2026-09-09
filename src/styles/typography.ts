/**
 * NYVESSA Typography 2.0 — centralized roles.
 * Financial numbers: tabular-nums, stable alignment, no tiny-text abuse.
 */
export const typeRoles = {
  display: 'text-[32px] leading-[36px] font-bold tracking-tight',
  heroAmount: 'text-[44px] leading-[48px] font-bold tabular-nums tracking-tight',
  heroSecondary: 'text-[15px] leading-[20px] font-semibold tabular-nums',
  headline: 'text-[22px] leading-[28px] font-bold tracking-tight',
  subheadline: 'text-[17px] leading-[22px] font-bold tracking-tight',
  sectionHeading: 'text-[13px] leading-[18px] font-bold uppercase tracking-[0.08em]',
  body: 'text-[15px] leading-[22px] font-normal',
  bodySmall: 'text-[13.5px] leading-[19px] font-normal',
  label: 'text-[13px] leading-[18px] font-semibold',
  caption: 'text-[12px] leading-[16px] font-normal',
  numeric: 'tabular-nums font-semibold',
  numericLarge: 'text-[20px] leading-[26px] tabular-nums font-bold',
  numericSmall: 'text-[13px] leading-[18px] tabular-nums font-semibold',
} as const;

export type TypeRole = keyof typeof typeRoles;
