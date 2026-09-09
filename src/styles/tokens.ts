/**
 * Design Tokens — Nyvessa
 * Coherent, Calm, Precision Product Design Tokens
 */

export const tokens = {
  colors: {
    // Canvas & Layered Surfaces (Aurora dark)
    canvas: '#060810',
    canvasLight: '#FAF7F2',

    surface1: '#0C101A',       // Primary surface / grouped section
    surface2: '#121726',       // Elevated surface / interactive element
    surface3: '#182034',       // Highlighted surface
    surfaceHover: '#141B2C',

    // Hairline Borders
    borderSubtle: 'rgba(255, 255, 255, 0.06)',
    borderRegular: 'rgba(148, 197, 255, 0.09)',
    borderStrong: 'rgba(255, 255, 255, 0.14)',
    borderFocus: 'rgba(255, 255, 255, 0.25)',

    // Typography (Aurora — independently art-directed, not inverted Ivory)
    textPrimary: '#F5F8FE',
    textSecondary: '#A8B3C9',
    textTertiary: '#6B7690',
    textMuted: '#454E63',

    // Accents & Semantics
    accent: '#10B981',         // Calibrated mint
    accentHover: '#059669',
    accentMuted: 'rgba(16, 185, 129, 0.12)',
    accentGradient: 'linear-gradient(135deg, #10B981 0%, #34D3C0 100%)',

    expense: '#FB7185',        // Restrained rose (dark-optimized)
    expenseMuted: 'rgba(251, 113, 133, 0.1)',

    income: '#34D399',         // Restrained mint (dark-optimized)
    incomeMuted: 'rgba(52, 211, 153, 0.1)',

    transfer: '#818CF8',       // Calm indigo
    transferMuted: 'rgba(129, 140, 248, 0.1)',
  },

  radii: {
    sm: '6px',
    md: '10px',
    lg: '14px',
    xl: '18px',
    // v0.4 canonical radii (spec: 12 / 16 / 20 / 24 / 32).
    r12: '12px',
    r16: '16px',
    r20: '20px',
    r24: '24px',
    r32: '32px',
    full: '9999px',
  },

  /** Spacing scale — prefer these steps over one-off px values. */
  spacing: {
    xs: '4px',
    sm: '8px',
    md: '12px',
    lg: '16px',
    xl: '20px',
    xxl: '24px',
    xxxl: '32px',
    // v0.4 canonical scale adds 40 (spec: 4/8/12/16/20/24/32/40).
    xxxxl: '40px',
  },

  /** Restrained elevation — depth via layering, never heavy blur. */
  shadows: {
    none: 'none',
    sm: '0 1px 2px rgba(15, 23, 42, 0.05)',
    md: '0 4px 16px -2px rgba(0, 0, 0, 0.06)',
    lg: '0 12px 32px -12px rgba(15, 23, 42, 0.12)',
    sheet: '0 20px 40px -10px rgba(15, 23, 42, 0.14)',
  },

  /** Stacking order — mirrors the .z-* CSS classes in index.css. */
  zIndex: {
    content: 10,
    header: 30,
    nav: 40,
    sheet: 50,
    dialog: 60,
    toast: 70,
  },

  /** Minimum touch targets (Android accessibility). */
  touch: {
    min: '44px',
    cta: '52px',
    tile: '64px',
  },

  typography: {
    fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    monoFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
  },
} as const;
