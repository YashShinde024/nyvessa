/**
 * Design Tokens — Smart Expense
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

    // Typography
    textPrimary: '#F5F8FE',
    textSecondary: '#9BA6BC',
    textTertiary: '#66718A',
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
    full: '9999px',
  },

  typography: {
    fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    monoFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
  },
} as const;
