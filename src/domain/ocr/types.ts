import { ParsedTransaction } from '../parser/types';
import { ExtractedTransaction } from '../../types';

export type OcrInput = File | Blob | string;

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
  confidence: number; // 0 to 100
  processingTimeMs: number;
  imagePreviewUri?: string;
  imageDimensions?: { width: number; height: number };
}

export interface OcrTransactionResult {
  success: boolean;
  ocrResult: OcrResult | null;
  parsedTransaction: ParsedTransaction | null;
  extractedTransaction: ExtractedTransaction | null;
  isDuplicate: boolean;
  duplicateMessage?: string;
  error?: string;
}
