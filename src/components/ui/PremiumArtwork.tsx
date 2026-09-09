import React from 'react';

/**
 * NYVESSA artwork language v0.5 — money flow / paths / orbital movement /
 * geometric forms / soft financial structures.
 *
 * Vector-only, theme-aware (CSS vars), lightweight, animation-friendly.
 * Decorative by default (aria-hidden); pass `label` for meaningful images.
 */
export type ArtworkVariant =
  | 'welcome' | 'onboarding' | 'identity' | 'profile' | 'money' | 'account'
  | 'capture' | 'screenshot' | 'camera' | 'scan' | 'ocr' | 'review'
  | 'success' | 'insight' | 'insights' | 'story' | 'timeline' | 'replay'
  | 'health' | 'security' | 'backup' | 'restore'
  | 'empty' | 'emptyTransactions' | 'emptyInsights' | 'emptyAccounts' | 'emptyBudgets'
  | 'error' | 'intelligence' | 'protection';

interface ArtDef {
  orbits: string[];
  nodes: Array<[number, number, number]>;
  /** Optional second accent path (e.g. check, shield tick, scan frame). */
  mark?: string;
  frame?: string;
}

const BASE_FLOW_A = 'M8 60 C 40 20, 80 20, 112 60 S 184 100, 216 60';
const BASE_FLOW_B = 'M8 84 C 48 52, 96 52, 128 84 S 192 116, 216 84';

const ART: Record<ArtworkVariant, ArtDef> = {
  welcome: { orbits: [BASE_FLOW_A, BASE_FLOW_B], nodes: [[112, 60, 6], [56, 72, 3.5], [168, 72, 3.5]] },
  onboarding: { orbits: [BASE_FLOW_A, BASE_FLOW_B], nodes: [[112, 60, 6], [56, 72, 3.5], [168, 72, 3.5]] },
  identity: { orbits: ['M110 14 C 150 14, 182 46, 182 86 S 150 158, 110 158 S 38 126, 38 86 S 70 14, 110 14'], nodes: [[110, 86, 6], [110, 30, 3.5], [150, 120, 3.5]] },
  profile: { orbits: ['M110 30 m-34 0 a 34 34 0 1 0 68 0 a 34 34 0 1 0 -68 0', 'M52 148 C 58 118, 84 104, 110 104 S 162 118, 168 148'], nodes: [[110, 126, 4]] },
  money: { orbits: ['M10 110 C 60 110, 70 60, 120 60 S 180 60, 210 30', 'M10 134 C 70 134, 84 96, 130 92 S 182 88, 208 62'], nodes: [[120, 60, 6], [210, 30, 3.5], [60, 110, 3.5]] },
  account: { orbits: ['M40 40 H180 V130 H40 Z', 'M40 66 H180'], nodes: [[40, 40, 4], [180, 130, 4], [110, 100, 5]] },
  capture: { orbits: ['M40 20 H180 V140 H40 Z', 'M70 60 C 90 40, 130 40, 150 60 S 150 100, 110 100 S 70 90, 70 60'], nodes: [[110, 70, 5], [70, 60, 3], [150, 60, 3]] },
  screenshot: { orbits: ['M60 14 H160 V120 H60 Z', 'M60 34 H160', 'M84 66 C 96 54, 124 54, 136 66 S 136 88, 110 88 S 84 80, 84 66'], nodes: [[110, 71, 4]] },
  camera: { orbits: ['M40 60 H70 L84 44 H136 L150 60 H180 V120 H40 Z', 'M110 90 m-20 0 a 20 20 0 1 0 40 0 a 20 20 0 1 0 -40 0'], nodes: [[110, 90, 4]] },
  scan: { orbits: ['M40 30 H100 M120 30 H180 M40 130 H100 M120 130 H180', 'M40 40 V120 M180 40 V120', 'M48 80 H172'], nodes: [[172, 80, 4], [48, 80, 3]] },
  ocr: { orbits: ['M30 40 H190 M30 80 H190 M30 120 H150', 'M160 108 H190 V138 H160 Z'], nodes: [[60, 40, 3], [60, 80, 3], [175, 123, 4]] },
  review: { orbits: ['M60 30 H160 M60 62 H160 M60 94 H140 M60 126 H120', 'M170 108 l10 10 l18 -20'], nodes: [[60, 30, 3], [60, 62, 3], [60, 94, 3]], mark: 'M170 108 l10 10 l18 -20' },
  success: { orbits: ['M40 110 A 70 70 0 1 1 180 110', 'M84 110 L104 130 L140 88'], nodes: [[110, 40, 4]], mark: 'M84 110 L104 130 L140 88' },
  insight: { orbits: ['M24 130 L70 90 L110 104 L150 60 L196 72', 'M24 142 H196'], nodes: [[70, 90, 4], [110, 104, 4], [150, 60, 5]] },
  insights: { orbits: ['M24 130 L70 90 L110 104 L150 60 L196 72', 'M24 142 H196'], nodes: [[70, 90, 4], [110, 104, 4], [150, 60, 5]] },
  story: { orbits: ['M16 110 C 56 110, 64 70, 104 70 S 152 70, 168 40 S 196 30, 206 30', 'M16 130 C 66 130, 76 100, 116 96 S 170 90, 204 60'], nodes: [[16, 110, 4], [104, 70, 5], [206, 30, 4]] },
  timeline: { orbits: ['M110 10 V160', 'M70 50 H150 M70 90 H150 M70 130 H130'], nodes: [[110, 50, 5], [110, 90, 5], [110, 130, 4]] },
  replay: { orbits: ['M40 110 A 70 70 0 1 1 180 110', 'M104 88 L132 110 L104 132 Z'], nodes: [[110, 40, 3]], mark: 'M104 88 L132 110 L104 132 Z' },
  health: { orbits: ['M30 120 C 70 120, 70 60, 110 60 S 150 60, 190 60', 'M30 140 H190'], nodes: [[110, 60, 5], [150, 60, 3.5], [70, 120, 3.5]] },
  security: { orbits: ['M110 20 L170 44 V90 C 170 128, 140 150, 110 162 C 80 150, 50 128, 50 90 V44 Z'], nodes: [[110, 162, 3]], mark: 'M86 88 L104 106 L136 70' },
  protection: { orbits: ['M110 20 L170 44 V90 C 170 128, 140 150, 110 162 C 80 150, 50 128, 50 90 V44 Z'], nodes: [[110, 162, 3]], mark: 'M86 88 L104 106 L136 70' },
  backup: { orbits: ['M70 130 V80 M70 80 L50 100 M70 80 L90 100', 'M50 140 C 50 100, 70 60, 110 60 S 170 100, 170 140'], nodes: [[70, 80, 4], [110, 60, 3.5]] },
  restore: { orbits: ['M70 60 V110 M70 110 L50 90 M70 110 L90 90', 'M50 140 C 50 100, 70 60, 110 60 S 170 100, 170 140'], nodes: [[70, 110, 4], [110, 60, 3.5]] },
  empty: { orbits: ['M30 100 C 70 60, 150 60, 190 100', 'M46 118 C 80 88, 140 88, 174 118'], nodes: [[110, 84, 5], [70, 100, 3], [150, 100, 3]] },
  emptyTransactions: { orbits: ['M30 100 C 70 60, 150 60, 190 100', 'M46 118 C 80 88, 140 88, 174 118'], nodes: [[110, 84, 5], [70, 100, 3], [150, 100, 3]] },
  emptyInsights: { orbits: ['M24 130 L70 90 L110 104 L150 60 L196 72', 'M24 142 H196'], nodes: [[150, 60, 5], [70, 90, 3]] },
  emptyAccounts: { orbits: ['M40 40 H180 V130 H40 Z', 'M40 66 H180'], nodes: [[110, 100, 5], [40, 40, 3]] },
  emptyBudgets: { orbits: ['M40 130 A 70 70 0 1 1 180 130', 'M40 130 H180'], nodes: [[110, 60, 5]] },
  error: { orbits: ['M110 26 m-66 0 a 66 66 0 1 0 132 0 a 66 66 0 1 0 -132 0', 'M110 66 V100'], nodes: [[110, 122, 4]] },
  intelligence: { orbits: ['M20 120 C 60 80, 90 90, 120 60 S 180 30, 200 50', 'M20 140 C 70 110, 110 110, 150 80 S 190 60, 205 70'], nodes: [[120, 60, 5], [60, 95, 3], [180, 45, 3]] },
};

export const PremiumArtwork: React.FC<{
  variant?: ArtworkVariant;
  className?: string;
  animated?: boolean;
  label?: string;
}> = ({ variant = 'empty', className = '', animated = true, label }) => {
  const art = ART[variant] ?? ART.empty;
  const gid = `nyv-flow-${variant}`;
  return (
    <svg
      viewBox="0 0 220 170"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={className}
    >
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.9" />
          <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0.25" />
        </linearGradient>
      </defs>
      {art.frame && (
        <path d={art.frame} fill="none" stroke="var(--border-strong)" strokeWidth="1.5" opacity="0.5" />
      )}
      {art.orbits.map((d, i) => (
        <path
          key={i}
          d={d}
          fill="none"
          stroke={`url(#${gid})`}
          strokeWidth={i === 0 ? 2.5 : 1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={i === 0 ? 0.95 : 0.55}
          strokeDasharray={animated && i === 1 ? '6 6' : undefined}
          className={animated && i === 1 ? 'nyvessa-flow-dash' : undefined}
        />
      ))}
      {art.mark && (
        <path d={art.mark} fill={variant === 'replay' ? 'var(--color-accent)' : 'none'} stroke="var(--color-accent)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" opacity="0.95" />
      )}
      {art.nodes.map(([cx, cy, r], i) => (
        <circle key={i} cx={cx} cy={cy} r={r} fill="var(--color-accent)" opacity={i === 0 ? 0.95 : 0.6} />
      ))}
    </svg>
  );
};
