import { DocumentErrorCode } from './types';

export class DocumentError extends Error {
  code: DocumentErrorCode;
  technical?: string;
  canRetry: boolean;

  constructor(code: DocumentErrorCode, message: string, canRetry = false, technical?: string) {
    super(message);
    this.name = 'DocumentError';
    this.code = code;
    this.canRetry = canRetry;
    this.technical = technical;
  }
}

/**
 * Maps raw native/parser failures into the canonical document error taxonomy.
 * Never converts everything into "no text found".
 */
export function toDocumentError(err: unknown): DocumentError {
  if (err instanceof DocumentError) return err;

  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (lower.includes('cancel')) {
    return new DocumentError('CANCELLED', 'Scan cancelled.', false, raw);
  }
  if (lower.includes('password')) {
    return new DocumentError('PDF_EXTRACTION_FAILURE', 'This PDF is password-protected. Export an unlocked copy or use CSV.', false, raw);
  }
  if (lower.includes('permission')) {
    return new DocumentError('PERMISSION_DENIED', 'Storage permission is needed to read this document.', true, raw);
  }
  if (lower.includes('could not decode') || lower.includes('invalid base64') || lower.includes('invalid image') || lower.includes('failed to load image')) {
    return new DocumentError('INVALID_IMAGE', 'That image could not be read. Try a different photo.', true, raw);
  }
  if (lower.includes('plugin') || lower.includes('unavailable')) {
    return new DocumentError('NATIVE_PLUGIN_UNAVAILABLE', 'On-device scanning is unavailable in this environment.', false, raw);
  }
  if (lower.includes('mlkit') || lower.includes('ocr engine failed') || lower.includes('play services')) {
    return new DocumentError('MLKIT_FAILURE', 'On-device text recognition failed. Check Google Play Services and retry.', true, raw);
  }
  if (lower.includes('pdf') && (lower.includes('corrupt') || lower.includes('could not open') || lower.includes('parse'))){
    return new DocumentError('PDF_EXTRACTION_FAILURE', 'This PDF could not be opened. It may be corrupted or unsupported.', false, raw);
  }
  if (lower.includes('timeout') || lower.includes('timed out')) {
    return new DocumentError('TIMEOUT', 'Scanning took too long. Try again with a clearer document.', true, raw);
  }
  if (lower.includes('no readable text') || lower.includes('no text')) {
    return new DocumentError('NO_TEXT', 'No readable text found. Try a brighter, sharper photo.', true, raw);
  }
  return new DocumentError('FAILED', "Couldn't process this document. Try again or enter details manually.", true, raw);
}
