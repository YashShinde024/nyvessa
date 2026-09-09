/**
 * OCR 2.0 engine abstraction (v0.4).
 * ML Kit stays the primary engine. RapidOCR / PP-OCRv5 ONNX is the
 * alternative offline engine via the native hybridOcr path.
 * Engine names NEVER surface in production UI — only needsReview language.
 */

export type OcrEngineId = 'mlkit' | 'rapidocr' | 'paddle';

export interface EngineOcrResult {
  engine: OcrEngineId;
  text: string;
  lines: string[];
  confidence: number; // 0..1 structural heuristic
  processingMs: number;
  boxes?: Array<{ x: number; y: number; w: number; h: number; text: string }>;
}

export interface OcrEngineAdapter {
  readonly id: OcrEngineId;
  readonly available: boolean;
  recognize(image: { uri?: string; base64?: string }): Promise<EngineOcrResult>;
}

/** Quality signals that drive escalation (not keyword matching alone). */
export interface ImageQualitySignals {
  meanLuminance: number; // 0..255
  contrast: number; // 0..1
  edgeDensity: number; // 0..1+
  brightPixelRatio: number; // 0..1
  darkPixelRatio: number; // 0..1
  aspectRatio: number; // h / w
  isDarkScreenshot: boolean;
  isScreenshot: boolean;
}

export function analyzeImageQuality(
  pixels: { r: number; g: number; b: number }[],
  width: number,
  height: number
): ImageQualitySignals {
  if (!pixels.length || !width || !height) {
    return {
      meanLuminance: 128, contrast: 0.5, edgeDensity: 0,
      brightPixelRatio: 0.5, darkPixelRatio: 0.5,
      aspectRatio: height / Math.max(1, width),
      isDarkScreenshot: false, isScreenshot: false,
    };
  }
  let sum = 0; let bright = 0; let dark = 0;
  const lum: number[] = new Array(pixels.length);
  for (let i = 0; i < pixels.length; i++) {
    const p = pixels[i];
    const l = 0.2126 * p.r + 0.7152 * p.g + 0.0722 * p.b;
    lum[i] = l; sum += l;
    if (l > 200) bright++;
    if (l < 55) dark++;
  }
  const mean = sum / pixels.length;
  let variance = 0;
  for (const l of lum) variance += (l - mean) * (l - mean);
  variance /= pixels.length;
  const contrast = Math.min(1, Math.sqrt(variance) / 128);
  // Cheap edge proxy: mean absolute horizontal difference.
  let edgeSum = 0; let edgeN = 0;
  const stride = Math.max(1, Math.floor(width / 64));
  for (let y = 0; y < height; y += stride) {
    for (let x = stride; x < width; x += stride) {
      const a = lum[y * width + x] ?? mean;
      const b = lum[y * width + x - stride] ?? mean;
      edgeSum += Math.abs(a - b); edgeN++;
    }
  }
  const edgeDensity = edgeN ? Math.min(2, edgeSum / edgeN / 64) : 0;
  const aspect = height / Math.max(1, width);
  const tallPortrait = aspect > 1.2 && width >= 360;
  const isDarkScreenshot = tallPortrait && mean < 110 && dark / pixels.length > 0.45;
  return {
    meanLuminance: mean,
    contrast,
    edgeDensity,
    brightPixelRatio: bright / pixels.length,
    darkPixelRatio: dark / pixels.length,
    aspectRatio: aspect,
    isDarkScreenshot,
    isScreenshot: tallPortrait,
  };
}

/** Escalation driven by image quality + region confidence, not keywords. */
export function shouldEscalateQuality(
  quality: ImageQualitySignals,
  fieldConfidence: number,
  enginesAttempted: number,
  fieldsIncomplete: boolean
): { escalate: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (quality.isDarkScreenshot) reasons.push('dark-screenshot');
  if (fieldConfidence < 0.55 && quality.isScreenshot) reasons.push('low-region-confidence');
  if (fieldsIncomplete) reasons.push('incomplete-fields');
  if (quality.contrast < 0.25) reasons.push('low-contrast');
  const escalate = reasons.length > 0 && enginesAttempted < 2;
  return { escalate, reasons };
}
