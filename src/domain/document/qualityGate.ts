/**
 * Pre-OCR image quality gate (JS side).
 *
 * Calls the native analyzeImageQuality plugin method (ML-Kit-free bitmap math:
 * variance-of-Laplacian blur, brightness, glare, edge density, skew, min
 * dimension) and converts measured facts into actionable user guidance.
 * Purely advisory — the scan still proceeds; a warning card is shown when
 * quality is poor so the user can retake before spending OCR time.
 */

import { getNativePlugin } from '../../native/nativeBridge';

export interface ImageQuality {
  blur?: number;
  brightness?: number;
  glarePct?: number;
  edgeDensity?: number;
  skewDeg?: number;
  minDim?: number;
  tooBlurry?: boolean;
  tooDark?: boolean;
  tooBright?: boolean;
  highGlare?: boolean;
  lowRes?: boolean;
  skewed?: boolean;
}

export interface QualityAdvice {
  severity: 'ok' | 'warn';
  issues: string[]; // i18n keys resolved by the caller via t(key)
  quality: ImageQuality;
}

const ISSUE_KEYS = {
  tooBlurry: 'qualityIssueBlur',
  tooDark: 'qualityIssueDark',
  tooBright: 'qualityIssueBright',
  highGlare: 'qualityIssueGlare',
  lowRes: 'qualityIssueLowRes',
  skewed: 'qualityIssueSkew',
} as const;

export async function analyzeImageQuality(
  source: { uri?: string; base64?: string }
): Promise<ImageQuality | null> {
  const native = getNativePlugin();
  if (typeof native?.analyzeImageQuality !== 'function') return null;
  try {
    return (await native.analyzeImageQuality({
      maxDim: 1080,
      ...source,
    })) as ImageQuality;
  } catch {
    return null; // advisory only — never blocks the scan
  }
}

export function qualityToAdvice(q: ImageQuality | null): QualityAdvice {
  if (!q) return { severity: 'ok', issues: [], quality: {} };
  const issues: string[] = [];
  if (q.tooBlurry) issues.push(ISSUE_KEYS.tooBlurry);
  if (q.tooDark) issues.push(ISSUE_KEYS.tooDark);
  if (q.tooBright) issues.push(ISSUE_KEYS.tooBright);
  if (q.highGlare) issues.push(ISSUE_KEYS.highGlare);
  if (q.lowRes) issues.push(ISSUE_KEYS.lowRes);
  if (q.skewed) issues.push(ISSUE_KEYS.skewed);
  return { severity: issues.length > 0 ? 'warn' : 'ok', issues, quality: q };
}
