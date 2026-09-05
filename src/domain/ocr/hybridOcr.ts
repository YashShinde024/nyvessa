/**
 * Hybrid on-device OCR architecture (JS orchestration side).
 *
 *   IMAGE → screenshot/photo detect → quality analysis → ML Kit fast pass
 *   → financial-field confidence gate → GOOD → Review
 *   → WEAK → enhanced preprocessing + second OCR → still weak →
 *     PaddleOCR-mobile ONNX fallback (when packaged) → field-level fusion
 *     → semantic validation → Review
 *
 * Constraints: fully local, no cloud; PP-OCR *mobile* models only;
 * bounded passes for mid-range devices. ML Kit is NOT removed.
 */

export type OcrStage = 'fast' | 'enhanced' | 'onnx-fallback' | 'fused';

export interface QualityGateResult {
  /** 0..1 financial-field confidence (currency/amount + anchors). */
  fieldConfidence: number;
  needsEscalation: boolean;
  reasons: string[];
}

/** Financial-field confidence: currency/amount + payment/date/reference anchors. */
export function financialFieldConfidence(text: string): QualityGateResult {
  const t = text || '';
  const reasons: string[] = [];
  let score = 0;
  if (/₹|\bINR\b|\bRs\.?\b/i.test(t)) {
    score += 0.35;
  } else {
    reasons.push('no currency anchor');
  }
  if (/\b(?:PAID TO|SENT TO|RECEIVED FROM|TOTAL|AMOUNT|GRAND TOTAL|AMOUNT PAID)\b/i.test(t)) {
    score += 0.25;
  } else {
    reasons.push('no amount label/anchor');
  }
  if (/\b\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?\b/.test(t)) {
    score += 0.15;
  } else {
    reasons.push('no numeric candidate');
  }
  if (/\b(?:DATE|DT|\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}|UPI|UTR|TXN|REF)\b/i.test(t)) {
    score += 0.15;
  } else {
    reasons.push('no date/reference anchor');
  }
  if (t.split(/\r?\n/).filter((l) => l.trim().length > 1).length >= 4) {
    score += 0.1;
  } else {
    reasons.push('too few text lines');
  }
  score = Math.min(1, score);
  return { fieldConfidence: score, needsEscalation: score < 0.72, reasons };
}

/** Escalation decision with bounded budgets (mid-range device safe). */
export function shouldEscalateToOnnx(gate: QualityGateResult, passesUsed: number): boolean {
  if (!gate.needsEscalation) return false;
  if (passesUsed >= 3) return false; // bound total work
  return true;
}
