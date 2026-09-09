/**
 * NYVESSA Typography 3.0 — Editorial Native Financial Hierarchy.
 * Financial numbers: tabular-nums, visually dominant, stable alignment.
 */
export const typeRoles = {
  displayXL: 'text-[40px] leading-[44px] font-extrabold tracking-tight tabular-nums',
  display: 'text-[32px] leading-[36px] font-bold tracking-tight',
  heroAmount: 'text-[44px] leading-[48px] font-extrabold tabular-nums tracking-tight',
  heroSecondary: 'text-[16px] leading-[22px] font-semibold tabular-nums',
  headline: 'text-[22px] leading-[28px] font-bold tracking-tight',
  subheadline: 'text-[17px] leading-[22px] font-bold tracking-tight',
  sectionHeading: 'text-[12px] leading-[16px] font-bold uppercase tracking-[0.1em]',
  body: 'text-[15px] leading-[22px] font-normal',
  bodySmall: 'text-[13.5px] leading-[19px] font-normal',
  label: 'text-[13px] leading-[18px] font-semibold',
  caption: 'text-[11.5px] leading-[16px] font-medium',
  numeric: 'tabular-nums font-semibold',
  numericLarge: 'text-[22px] leading-[28px] tabular-nums font-bold',
  numericMedium: 'text-[16px] leading-[22px] tabular-nums font-bold',
  numericSmall: 'text-[13px] leading-[18px] tabular-nums font-semibold',
} as const;

export type TypeRole = keyof typeof typeRoles;
