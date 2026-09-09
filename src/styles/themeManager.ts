import { AccentColorId, AppTheme, CustomThemeConfig } from '../types';

export const CURATED_ACCENTS: Record<
  AccentColorId,
  { id: AccentColorId; name: string; hex: string; contrastHex: string; mutedHex: string }
> = {
  emerald: {
    id: 'emerald',
    name: 'Luminous Emerald',
    hex: '#10B981',
    contrastHex: '#052E16',
    mutedHex: 'rgba(16, 185, 129, 0.14)',
  },
  electric_blue: {
    id: 'electric_blue',
    name: 'Electric Blue',
    hex: '#3B82F6',
    contrastHex: '#FFFFFF',
    mutedHex: 'rgba(59, 130, 246, 0.14)',
  },
  violet: {
    id: 'violet',
    name: 'Atmospheric Violet',
    hex: '#8B5CF6',
    contrastHex: '#FFFFFF',
    mutedHex: 'rgba(139, 92, 246, 0.14)',
  },
  coral: {
    id: 'coral',
    name: 'Radiant Coral',
    hex: '#F97316',
    contrastHex: '#FFFFFF',
    mutedHex: 'rgba(249, 115, 22, 0.14)',
  },
  amber: {
    id: 'amber',
    name: 'Warm Amber',
    hex: '#F59E0B',
    contrastHex: '#451A03',
    mutedHex: 'rgba(245, 158, 11, 0.14)',
  },
  rose: {
    id: 'rose',
    name: 'Velvet Rose',
    hex: '#F43F5E',
    contrastHex: '#FFFFFF',
    mutedHex: 'rgba(244, 63, 94, 0.14)',
  },
  cyan: {
    id: 'cyan',
    name: 'Glacial Cyan',
    hex: '#06B6D4',
    contrastHex: '#083344',
    mutedHex: 'rgba(6, 182, 212, 0.14)',
  },
  gold: {
    id: 'gold',
    name: 'Sovereign Gold',
    hex: '#EAB308',
    contrastHex: '#422006',
    mutedHex: 'rgba(234, 179, 8, 0.14)',
  },
  indigo: {
    id: 'indigo',
    name: 'Royal Indigo',
    hex: '#6366F1',
    contrastHex: '#FFFFFF',
    mutedHex: 'rgba(99, 102, 241, 0.14)',
  },
  mint: {
    id: 'mint',
    name: 'Vibrant Mint',
    hex: '#14B8A6',
    contrastHex: '#042F2E',
    mutedHex: 'rgba(20, 184, 166, 0.14)',
  },
};

export const DEFAULT_CUSTOM_THEME: CustomThemeConfig = {
  accentColor: 'emerald',
  backgroundMood: 'deep',
  ambientIntensity: 'medium',
  glassIntensity: 'balanced',
  cornerStyle: 'balanced',
};

export interface ResolvedThemeTokens {
  themeId: 'aurora' | 'ivory' | 'custom';
  isDark: boolean;
  bgCanvas: string;
  bgSurface1: string;
  bgSurface2: string;
  bgSurfaceElevated: string;
  bgGlass: string;
  borderGlass: string;
  borderSubtle: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  accent: string;
  accentContrast: string;
  accentMuted: string;
  accentGradient: string;
  radiusCard: string;
  radiusButton: string;
  glassBlur: string;
  ambientOpacity: number;
}

/** Mix two hex colors. t=0 → a, t=1 → b */
function mixHex(a: string, b: string, t: number): string {
  const parse = (hex: string): [number, number, number] => [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
  const [r1, g1, b1] = parse(a);
  const [r2, g2, b2] = parse(b);
  const to = (x: number) => Math.round(x).toString(16).padStart(2, '0');
  return `#${to(r1 * (1 - t) + r2 * t)}${to(g1 * (1 - t) + g2 * t)}${to(b1 * (1 - t) + b2 * t)}`;
}

/**
 * Derives the signature Nyvessa duo-tone gradient from any accent color:
 * accent → accent shifted toward glacial cyan.
 */
export function deriveAccentGradient(accentHex: string): string {
  const partner = mixHex(mixHex(accentHex, '#22D3EE', 0.45), '#FFFFFF', 0.08);
  return `linear-gradient(135deg, ${accentHex} 0%, ${partner} 100%)`;
}

export function resolveTheme(
  theme: AppTheme,
  customConfig: CustomThemeConfig = DEFAULT_CUSTOM_THEME
): ResolvedThemeTokens {
  // Normalize theme
  let effectiveTheme: 'aurora' | 'ivory' | 'custom' = 'aurora';
  if (theme === 'ivory' || theme === 'light') {
    effectiveTheme = 'ivory';
  } else if (theme === 'aurora' || theme === 'dark') {
    effectiveTheme = 'aurora';
  } else if (theme === 'custom') {
    effectiveTheme = 'custom';
  } else if (theme === 'system') {
    const prefersDark =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    effectiveTheme = prefersDark ? 'aurora' : 'ivory';
  }

  if (effectiveTheme === 'aurora') {
    return {
      themeId: 'aurora',
      isDark: true,
      bgCanvas: '#060810',
      bgSurface1: '#0C101A',
      bgSurface2: '#121726',
      bgSurfaceElevated: '#182034',
      bgGlass: 'rgba(15, 20, 34, 0.74)',
      borderGlass: 'rgba(148, 197, 255, 0.09)',
      borderSubtle: 'rgba(255, 255, 255, 0.06)',
      textPrimary: '#F5F8FE',
      textSecondary: '#A8B3C9',
      textTertiary: '#6B7690',
      accent: '#10B981',
      accentContrast: '#052E16',
      accentMuted: 'rgba(16, 185, 129, 0.14)',
      accentGradient: deriveAccentGradient('#10B981'),
      radiusCard: '20px',
      radiusButton: '14px',
      glassBlur: '20px',
      ambientOpacity: 0.07,
    };
  }

  if (effectiveTheme === 'ivory') {
    return {
      themeId: 'ivory',
      isDark: false,
      bgCanvas: '#FAF7F2',
      bgSurface1: '#FFFFFF',
      bgSurface2: '#F3EEE5',
      bgSurfaceElevated: '#FFFFFF',
      bgGlass: 'rgba(255, 253, 249, 0.9)',
      borderGlass: 'rgba(222, 213, 197, 0.85)',
      borderSubtle: 'rgba(222, 213, 197, 0.55)',
      textPrimary: '#191A1E',
      textSecondary: '#55565E',
      textTertiary: '#8B8B95',
      accent: '#008F7A',
      accentContrast: '#FFFFFF',
      accentMuted: 'rgba(0, 143, 122, 0.11)',
      accentGradient: deriveAccentGradient('#008F7A'),
      radiusCard: '20px',
      radiusButton: '14px',
      glassBlur: '16px',
      ambientOpacity: 0.04,
    };
  }

  // Custom Theme Resolution
  const accentData = CURATED_ACCENTS[customConfig.accentColor] || CURATED_ACCENTS.emerald;

  let isDark = true;
  let bgCanvas = '#07080C';
  let bgSurface1 = '#0E1118';
  let bgSurface2 = '#141822';
  let bgSurfaceElevated = '#1A1F2D';
  let bgGlass = 'rgba(16, 20, 30, 0.72)';
  let borderGlass = 'rgba(255, 255, 255, 0.08)';
  let borderSubtle = 'rgba(255, 255, 255, 0.05)';
  let textPrimary = '#F8FAFC';
  let textSecondary = '#94A3B8';
  let textTertiary = '#64748B';

  switch (customConfig.backgroundMood) {
    case 'deep':
      isDark = true;
      bgCanvas = '#05070A';
      bgSurface1 = '#0B0E14';
      bgSurface2 = '#11151F';
      bgSurfaceElevated = '#171C2A';
      bgGlass = 'rgba(14, 18, 26, 0.75)';
      borderGlass = 'rgba(255, 255, 255, 0.08)';
      borderSubtle = 'rgba(255, 255, 255, 0.05)';
      textPrimary = '#F8FAFC';
      textSecondary = '#94A3B8';
      textTertiary = '#64748B';
      break;

    case 'neutral':
      isDark = true;
      bgCanvas = '#111215';
      bgSurface1 = '#18191E';
      bgSurface2 = '#202127';
      bgSurfaceElevated = '#282931';
      bgGlass = 'rgba(26, 27, 33, 0.75)';
      borderGlass = 'rgba(255, 255, 255, 0.07)';
      borderSubtle = 'rgba(255, 255, 255, 0.04)';
      textPrimary = '#F4F4F5';
      textSecondary = '#A1A1AA';
      textTertiary = '#71717A';
      break;

    case 'warm':
      isDark = false;
      bgCanvas = '#FAF8F5';
      bgSurface1 = '#FFFFFF';
      bgSurface2 = '#F4F0E8';
      bgSurfaceElevated = '#FFFFFF';
      bgGlass = 'rgba(255, 255, 255, 0.88)';
      borderGlass = 'rgba(226, 220, 208, 0.9)';
      borderSubtle = 'rgba(226, 220, 208, 0.6)';
      textPrimary = '#18181B';
      textSecondary = '#52525B';
      textTertiary = '#878792';
      break;

    case 'cool':
      isDark = true;
      bgCanvas = '#080C14';
      bgSurface1 = '#0E1422';
      bgSurface2 = '#141C2E';
      bgSurfaceElevated = '#1B253B';
      bgGlass = 'rgba(17, 24, 39, 0.75)';
      borderGlass = 'rgba(255, 255, 255, 0.09)';
      borderSubtle = 'rgba(255, 255, 255, 0.05)';
      textPrimary = '#F8FAFC';
      textSecondary = '#94A3B8';
      textTertiary = '#64748B';
      break;

    case 'obsidian':
      isDark = true;
      bgCanvas = '#000000';
      bgSurface1 = '#080808';
      bgSurface2 = '#101010';
      bgSurfaceElevated = '#161616';
      bgGlass = 'rgba(12, 12, 12, 0.85)';
      borderGlass = 'rgba(255, 255, 255, 0.12)';
      borderSubtle = 'rgba(255, 255, 255, 0.07)';
      textPrimary = '#FFFFFF';
      textSecondary = '#A3A3A3';
      textTertiary = '#737373';
      break;
  }

  // Radius Corner Style
  let radiusCard = '20px';
  let radiusButton = '14px';
  if (customConfig.cornerStyle === 'soft') {
    radiusCard = '26px';
    radiusButton = '18px';
  } else if (customConfig.cornerStyle === 'sharp') {
    radiusCard = '10px';
    radiusButton = '8px';
  }

  // Glass Intensity
  let glassBlur = '16px';
  if (customConfig.glassIntensity === 'minimal') {
    glassBlur = '8px';
  } else if (customConfig.glassIntensity === 'expressive') {
    glassBlur = '28px';
  }

  // Ambient Intensity
  let ambientOpacity = 0.06;
  if (customConfig.ambientIntensity === 'low') {
    ambientOpacity = 0.03;
  } else if (customConfig.ambientIntensity === 'high') {
    ambientOpacity = 0.12;
  }

  return {
    themeId: 'custom',
    isDark,
    bgCanvas,
    bgSurface1,
    bgSurface2,
    bgSurfaceElevated,
    bgGlass,
    borderGlass,
    borderSubtle,
    textPrimary,
    textSecondary,
    textTertiary,
    accent: accentData.hex,
    accentContrast: accentData.contrastHex,
    accentMuted: accentData.mutedHex,
    accentGradient: deriveAccentGradient(accentData.hex),
    radiusCard,
    radiusButton,
    glassBlur,
    ambientOpacity,
  };
}

export function applyThemeToDOM(  theme: AppTheme,
  customConfig: CustomThemeConfig = DEFAULT_CUSTOM_THEME
) {
  if (typeof document === 'undefined') return;

  const root = document.documentElement;
  const resolved = resolveTheme(theme, customConfig);

  // Set data-theme attribute
  root.setAttribute('data-theme', resolved.themeId);

  // Sync Tailwind dark / light class
  if (resolved.isDark) {
    root.classList.add('dark');
    root.classList.remove('light');
  } else {
    root.classList.add('light');
    root.classList.remove('dark');
  }

  // Set CSS Variables on :root
  root.style.setProperty('--bg-canvas', resolved.bgCanvas);
  root.style.setProperty('--bg-surface-1', resolved.bgSurface1);
  root.style.setProperty('--bg-surface-2', resolved.bgSurface2);
  root.style.setProperty('--bg-surface-elevated', resolved.bgSurfaceElevated);
  root.style.setProperty('--bg-glass', resolved.bgGlass);
  root.style.setProperty('--border-glass', resolved.borderGlass);
  root.style.setProperty('--border-subtle', resolved.borderSubtle);
  root.style.setProperty('--text-primary', resolved.textPrimary);
  root.style.setProperty('--text-secondary', resolved.textSecondary);
  root.style.setProperty('--text-tertiary', resolved.textTertiary);
  root.style.setProperty('--color-accent', resolved.accent);
  root.style.setProperty('--color-accent-contrast', resolved.accentContrast);
  root.style.setProperty('--color-accent-muted', resolved.accentMuted);
  root.style.setProperty('--accent-gradient', resolved.accentGradient);
  root.style.setProperty('--radius-card', resolved.radiusCard);
  root.style.setProperty('--radius-button', resolved.radiusButton);
  root.style.setProperty('--glass-blur', resolved.glassBlur);
  root.style.setProperty('--ambient-opacity', String(resolved.ambientOpacity));
}

// ---------------- Contrast validation (WCAG 2.2) ----------------
// Pure helpers so the Custom Studio can refuse unreadable combinations
// before Apply. Also unit-tested (see scripts/run-settings-onboarding-tests).

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const f = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** WCAG contrast ratio between two hex colors (1–21). Null if unparsable. */
export function contrastRatio(hexA: string, hexB: string): number | null {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  if (!a || !b) return null;
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

export interface ThemeContrastIssue {
  pair: string;
  ratio: number;
  minimum: number;
}

/**
 * Validates resolved tokens: body text needs ≥4.5, CTA text ≥3.
 * Returns issues (empty = readable). Never throws.
 */
export function validateThemeContrast(tokens: ResolvedThemeTokens): ThemeContrastIssue[] {
  const issues: ThemeContrastIssue[] = [];
  try {
    const body = contrastRatio(tokens.textPrimary, tokens.bgCanvas);
    if (body !== null && body < 4.5) {
      issues.push({ pair: 'text/canvas', ratio: Math.round(body * 100) / 100, minimum: 4.5 });
    }
    const cta = contrastRatio(tokens.accent, tokens.accentContrast);
    if (cta !== null && cta < 3) {
      issues.push({ pair: 'accent/cta-text', ratio: Math.round(cta * 100) / 100, minimum: 3 });
    }
  } catch {
    // Validation is advisory — never block theming on a math failure.
  }
  return issues;
}
