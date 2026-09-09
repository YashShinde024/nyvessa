import { ParsedTransaction } from '../parser/types';
import { ExtractedTransaction } from '../../types';

export type OcrInput = File | Blob | string;

export type OcrErrorCode =
  | 'unavailable'
  | 'invalid_image'
  | 'too_large'
  | 'no_text'
  | 'timeout'
  | 'failed'
  | 'low_confidence'
  | 'parser_failure';

export interface OcrProcessingProgress {
  stage: 'idle' | 'preprocessing' | 'recognizing' | 'parsing' | 'complete' | 'error';
  progress: number; // 0 to 1
  message: string;
}

export type OcrProgressCallback = (progress: OcrProcessingProgress) => void;

export interface OcrResult {
  rawText: string;
  normalizedText: string;
  lines: string[];
  confidence: number; // 0 to 100 (internal heuristic, not surfaced raw to users)
  processingTimeMs: number;
  usedDevanagari?: boolean;
  imagePreviewUri?: string;
  imageDimensions?: { width: number; height: number };
  /**
   * UX-only flag: engines disagreed or a fallback ran weak. Review shows
   * "Some details needed a closer check." Never carries engine names.
   */
  needsCloserCheck?: boolean;
  /** True when the on-device fallback engine contributed to this result. */
  fallbackUsed?: boolean;
  /** Structured v0.4 telemetry — DEV diagnostics only, never user copy. */
  telemetry?: OcrTelemetry;
}

/**
 * Structured OCR telemetry / debug object (v0.4 spec).
 * Persisted only in-memory for the Review sheet + DEV panel.
 */
export interface OcrTelemetry {
  sourceType: 'screenshot' | 'photo' | 'document' | 'unknown';
  darkScreenshot: boolean;
  regionsDetected: string[];
  preprocessingVariants: string[];
  enginesAttempted: string[];
  processingMs: number;
  candidateCount: number;
  fieldCandidates: Record<string, Array<{ value: string | number; confidence: number; source: string }>>;
  fieldConfidence: Record<string, number>;
  directionEvidence: string[];
  agreementScore: number; // 0..1 cross-engine field agreement
  fallbackStatus: 'ok' | 'weak' | 'failed' | 'not-attempted';
}

export interface OcrTransactionResult {
  success: boolean;
  ocrResult: OcrResult | null;
  parsedTransaction: ParsedTransaction | null;
  extractedTransaction: ExtractedTransaction | null;
  isDuplicate: boolean;
  duplicateMessage?: string;
  errorCode?: OcrErrorCode;
  canRetry?: boolean;
  error?: string;
}
