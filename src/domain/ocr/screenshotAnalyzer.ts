/**
 * ScreenshotAnalyzer — multi-signal screenshot / dark-mode detection.
 *
 * Never uses filename. Combines layout + text signals:
 *   aspect ratio, digital sharpness proxy, flat-region score,
 *   repeated UI text, text baseline regularity, rectangular UI structures,
 *   status-bar / navigation-bar signatures, UI density, perspective cues.
 */

export interface ScreenshotAnalysis {
  isScreenshot: boolean;
  confidence: number;
  darkMode: boolean;
  darkConfidence: number;
  textDensity: number;
  uiDensity: number;
  flatColorScore: number;
  edgeStructure: number;
  systemBarScore: number;
  layoutScore: number;
  probableApp: string | null;
}

export interface ScreenshotSignals {
  /** width / height of the image */
  aspectRatio?: number;
  /** 0..1 fraction of near-flat pixels (screenshots are flatter than photos) */
  flatColorScore?: number;
  /** 0..1 straight-edge / rectangle density */
  edgeStructure?: number;
  /** raw OCR text for UI-text signals */
  ocrText?: string;
  /** line boxes in page fractions when available */
  lineCount?: number;
  /** mean line-height regularity 0..1 */
  baselineRegularity?: number;
  /** EXIF / metadata hints: { hasPerspectiveDistortion } */
  hasPerspectiveDistortion?: boolean;
  /** mean luminance 0..1 when measured natively */
  meanLuminance?: number;
  /** fraction of near-black pixels when measured natively */
  blackFraction?: number;
}

const STATUS_BAR_RE = /\b(?:\d{1,2}:\d{2}|5G|4G|LTE|VoLTE|100%|\d{1,3}%)\b/;
const NAV_BAR_RE = /\b(?:back|home|recents|gesture|navigation)\b/i;
const UI_CHROME_RE = /\b(?:notifications?|settings|share|download|done|close|cancel|search|filter|see\s+details|view\s+history|check\s+balance)\b/gi;
const APP_SIGNATURES: Array<{ re: RegExp; app: string }> = [
  { re: /google\s*pay|gpay/i, app: 'Google Pay' },
  { re: /phonepe/i, app: 'PhonePe' },
  { re: /paytm/i, app: 'Paytm' },
  { re: /bhim/i, app: 'BHIM' },
  { re: /cred/i, app: 'CRED' },
  { re: /amazon\s*pay/i, app: 'Amazon Pay' },
  { re: /whatsapp/i, app: 'WhatsApp' },
];

export function analyzeScreenshot(signals: ScreenshotSignals): ScreenshotAnalysis {
  const text = signals.ocrText || '';
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  // --- layout score ---
  let layout = 0;
  const ar = signals.aspectRatio ?? 0.5;
  // Phone screenshots: tall portrait ~0.45–0.55 (9:19.5 ≈ 0.46)
  if (ar > 0.35 && ar < 0.75) layout += 0.25;
  else if (ar > 0.3 && ar < 1.0) layout += 0.1;
  if ((signals.flatColorScore ?? 0) > 0.55) layout += 0.2;
  else if ((signals.flatColorScore ?? 0) > 0.35) layout += 0.1;
  if ((signals.edgeStructure ?? 0) > 0.5) layout += 0.2;
  else if ((signals.edgeStructure ?? 0) > 0.3) layout += 0.1;
  if (signals.hasPerspectiveDistortion === false) layout += 0.15;
  if ((signals.baselineRegularity ?? 0) > 0.6) layout += 0.2;
  layout = Math.min(1, layout);

  // --- system bar score ---
  let systemBar = 0;
  const head = lines.slice(0, 3).join(' ');
  const tail = lines.slice(-3).join(' ');
  if (STATUS_BAR_RE.test(head)) systemBar += 0.5;
  if (NAV_BAR_RE.test(tail)) systemBar += 0.3;
  // Repeated short UI labels anywhere
  const chromeHits = (text.match(UI_CHROME_RE) || []).length;
  if (chromeHits >= 3) systemBar += 0.2;
  systemBar = Math.min(1, systemBar);

  // --- text / UI density ---
  const textDensity = Math.min(1, lines.length / 25);
  const uiDensity = Math.min(1, (chromeHits + (systemBar > 0 ? 2 : 0)) / 8);
  const flat = Math.min(1, Math.max(0, signals.flatColorScore ?? 0.4));
  const edge = Math.min(1, Math.max(0, signals.edgeStructure ?? 0.4));

  const isScreenshotScore = 0.4 * layout + 0.3 * systemBar + 0.15 * uiDensity + 0.15 * flat;
  const isScreenshot = isScreenshotScore >= 0.45;

  // --- dark mode: luminance + black fraction + dark UI vocabulary ---
  const lum = signals.meanLuminance;
  const black = signals.blackFraction ?? 0;
  let darkScore = 0;
  if (lum !== undefined) {
    if (lum < 0.25) darkScore += 0.6;
    else if (lum < 0.4) darkScore += 0.3;
  } else {
    darkScore += 0.25; // unknown luminance: rely on text/UI cues below
  }
  if (black > 0.4) darkScore += 0.3;
  else if (black > 0.2) darkScore += 0.15;
  if (/\bdark\s*mode\b|\bamoled\b|\bnight\s*mode\b/i.test(text)) darkScore += 0.2;
  darkScore = Math.min(1, darkScore);

  let probableApp: string | null = null;
  for (const s of APP_SIGNATURES) {
    if (s.re.test(text)) {
      probableApp = s.app;
      break;
    }
  }

  return {
    isScreenshot,
    confidence: Math.round(isScreenshotScore * 100) / 100,
    darkMode: darkScore >= 0.5,
    darkConfidence: Math.round(darkScore * 100) / 100,
    textDensity: Math.round(textDensity * 100) / 100,
    uiDensity: Math.round(uiDensity * 100) / 100,
    flatColorScore: Math.round(flat * 100) / 100,
    edgeStructure: Math.round(edge * 100) / 100,
    systemBarScore: Math.round(systemBar * 100) / 100,
    layoutScore: Math.round(layout * 100) / 100,
    probableApp,
  };
}

/** Screenshot-safe OCR candidate plan (digital docs — never photo-style binarization). */
export const SCREENSHOT_CANDIDATE_PLAN = [
  'original',
  'luminance-normalized',
  'local-contrast',
  'gamma-adjusted',
  'mild-sharpen',
  'intelligent-inversion',
  'screenshot-safe-enhancement',
] as const;
