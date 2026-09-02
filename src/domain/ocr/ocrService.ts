import { preprocessImageForOcr } from './preprocessor';
import { normalizeOcrText } from './ocrNormalizer';
import { OcrInput, OcrResult, OcrProgressCallback, OcrTransactionResult, OcrErrorCode } from './types';
import { finalizeReceiptForReview } from '../document/receiptFinalizer';
import { getNativePlugin, isAndroidNativeReady, describePluginMissingReason } from '../../native/nativeBridge';

export class OcrError extends Error {
  code: OcrErrorCode;
  retryable: boolean;

  constructor(code: OcrErrorCode, message: string, retryable = false) {
    super(message);
    this.name = 'OcrError';
    this.code = code;
    this.retryable = retryable;
  }
}

const NATIVE_OCR_TIMEOUT_MS = 40_000;
const MAX_OCR_IMAGE_BYTES = 15 * 1024 * 1024;

function pluginUnavailableError(): OcrError {
  return new OcrError(
    'unavailable',
    `Receipt scanning is unavailable: ${describePluginMissingReason()}`,
    false
  );
}

function friendlyError(err: unknown): OcrError {
  if (err instanceof OcrError) return err;

  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (lower.includes('could not decode') || lower.includes('invalid base64') || lower.includes('invalid image')) {
    return new OcrError('invalid_image', 'That image could not be read. Try a different photo of the receipt.', true);
  }
  if (lower.includes('permission')) {
    return new OcrError('failed', 'Storage permission is needed to read the receipt image.', true);
  }
  if (lower.includes('timeout') || lower.includes('timed out')) {
    return new OcrError('timeout', 'Scanning took too long. Try again with a clearer photo.', true);
  }
  if (lower.includes('ocr failed')) {
    return new OcrError('failed', 'On-device scanning failed unexpectedly. Try again or enter details manually.', true);
  }
  return new OcrError('failed', "Couldn't read this receipt. Try a clearer image or enter the details manually.", true);
}

class OcrServiceSingleton {
  /**
   * Runs on-device OCR via the native ML Kit pipeline. No web fallback OCR:
   * tesseract.js was removed to keep the bundle lean and OCR fully native
   * on Android.
   */
  public async recognizeText(
    input: OcrInput,
    onProgress?: OcrProgressCallback
  ): Promise<OcrResult> {
    const startTime = performance.now();
    const native = getNativePlugin();

    if (!native || !isAndroidNativeReady()) {
      throw pluginUnavailableError();
    }

    onProgress?.({
      stage: 'preprocessing',
      progress: 0.2,
      message: 'Preparing receipt image...',
    });

    let dataUrl: string | undefined;
    try {
      if (typeof input === 'string') {
        // Already an encoded image (data URL or remote); pass through as-is
        dataUrl = input;
      } else {
        if (input.size > MAX_OCR_IMAGE_BYTES) {
          throw new OcrError('too_large', 'This image is too large. Try a smaller photo of the receipt.');
        }
        // Android WebView file inputs expose only Blobs to JS — no content://
        // URI is reachable, and Capacitor Filesystem also transports base64.
        // The smallest reliable payload is therefore: resize to OCR-friendly
        // resolution → single JPEG encode → one Base64 trip. The native side
        // decodes exactly once and owns all further preprocessing.
        dataUrl = await preprocessImageForOcr(input);
      }
    } catch (err) {
      throw friendlyError(err);
    }

    onProgress?.({
      stage: 'recognizing',
      progress: 0.5,
      message: 'Reading receipt on-device (multi-pass ML Kit)...',
    });

    let nativeResult: Awaited<ReturnType<typeof native.ocrReceipt>>;
    try {
      nativeResult = await Promise.race([
        native.ocrReceipt({ base64: dataUrl!, maxDim: 2048 }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new OcrError('timeout', 'Scanning took too long. Try again.', true)), NATIVE_OCR_TIMEOUT_MS)
        ),
      ]);
    } catch (err) {
      throw friendlyError(err);
    }

    const rawText = (nativeResult.text || '').trim();
    const ocrConfidence = typeof nativeResult.confidence === 'number' ? nativeResult.confidence : 0.5;

    if (!rawText) {
      throw new OcrError(
        'no_text',
        "No readable text found in this image. Try a brighter, sharper photo or enter the details manually.",
        true
      );
    }

    onProgress?.({
      stage: 'parsing',
      progress: 0.85,
      message: 'Extracting financial details...',
    });

    const { normalizedText, lines } = normalizeOcrText(rawText);
    const processingTimeMs = Math.round(performance.now() - startTime);

    onProgress?.({
      stage: 'complete',
      progress: 1.0,
      message: 'Extraction complete',
    });

    return {
      rawText,
      normalizedText,
      lines,
      confidence: Math.round(ocrConfidence * 100),
      processingTimeMs,
      usedDevanagari: nativeResult.usedDevanagari,
      // When the file-URI path was used there is no in-memory dataUrl; the
      // review thumbnail is generated from the source blob downstream.
      imagePreviewUri: dataUrl,
      imageDimensions: undefined,
    };
  }

  /**
   * High-level workflow: Image -> native OCR -> receipt parser -> confidence
   * engine -> SQLite duplicate check -> Review store. OCR logic never touches
   * the database layer directly; only via TransactionRepository duplicate API.
   */
  public async processScreenshot(
    input: OcrInput,
    onProgress?: OcrProgressCallback
  ): Promise<OcrTransactionResult> {
    let ocrResult: OcrResult | null = null;
    try {
      ocrResult = await this.recognizeText(input, onProgress);
    } catch (err) {
      const ocrErr = friendlyError(err);
      if (import.meta.env.DEV) {
        // eslint-disable-next-line no-console
        console.warn('OCR failed:', ocrErr.code, ocrErr.message);
      }
      return {
        success: false,
        ocrResult: null,
        parsedTransaction: null,
        extractedTransaction: null,
        isDuplicate: false,
        errorCode: ocrErr.code,
        error: ocrErr.message,
        canRetry: ocrErr.retryable,
      };
    }

    return this.finalizeOcr(ocrResult, input);
  }

  /**
   * URI-transport OCR entry point (Android content/file URI). Used by the
   * native Share Sheet image flow: the receiving Activity forwards the shared
   * content URI directly — no base64, no canvas, no re-encode. Native side
   * decodes once via OcrEngine.decodeScaledUri (with EXIF rotation).
   */
  public async processImageUri(
    uri: string,
    onProgress?: OcrProgressCallback
  ): Promise<OcrTransactionResult> {
    const native = getNativePlugin();
    if (!native || !isAndroidNativeReady()) {
      return {
        success: false,
        ocrResult: null,
        parsedTransaction: null,
        extractedTransaction: null,
        isDuplicate: false,
        errorCode: 'unavailable',
        error: pluginUnavailableError().message,
        canRetry: false,
      };
    }

    const startTime = performance.now();
    onProgress?.({ stage: 'recognizing', progress: 0.4, message: 'Reading shared image on-device...' });

    let nativeResult: Awaited<ReturnType<typeof native.ocrReceipt>>;
    try {
      nativeResult = await Promise.race([
        native.ocrReceipt({ uri, maxDim: 2048 }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new OcrError('timeout', 'Scanning took too long. Try again.', true)), NATIVE_OCR_TIMEOUT_MS)
        ),
      ]);
    } catch (err) {
      const ocrErr = friendlyError(err);
      return {
        success: false,
        ocrResult: null,
        parsedTransaction: null,
        extractedTransaction: null,
        isDuplicate: false,
        errorCode: ocrErr.code,
        error: ocrErr.message,
        canRetry: ocrErr.retryable,
      };
    }

    const rawText = (nativeResult.text || '').trim();
    if (!rawText) {
      return {
        success: false,
        ocrResult: null,
        parsedTransaction: null,
        extractedTransaction: null,
        isDuplicate: false,
        errorCode: 'no_text',
        error: "No readable payment details found in this image. Open Nyvessa and scan the receipt, or enter the details manually.",
        canRetry: false,
      };
    }

    onProgress?.({ stage: 'parsing', progress: 0.8, message: 'Extracting financial details...' });

    const ocrConfidence = typeof nativeResult.confidence === 'number' ? nativeResult.confidence : 0.5;
    const { normalizedText, lines } = normalizeOcrText(rawText);
    const ocrResult: OcrResult = {
      rawText,
      normalizedText,
      lines,
      confidence: Math.round(ocrConfidence * 100),
      processingTimeMs: Math.round(performance.now() - startTime),
      usedDevanagari: nativeResult.usedDevanagari,
      imagePreviewUri: undefined,
      imageDimensions: undefined,
    };

    onProgress?.({ stage: 'complete', progress: 1, message: 'Extraction complete' });
    return this.finalizeOcr(ocrResult);
  }

  /**
   * Shared post-OCR pipeline: parse -> categorize -> duplicate check ->
   * Review store. Delegates to the canonical receipt finalizer (also used by
   * the universal document scanner) so the two pipelines cannot diverge.
   */
  private async finalizeOcr(
    ocrResult: OcrResult,
    thumbnailSource?: OcrInput
  ): Promise<OcrTransactionResult> {
    const finalize = await finalizeReceiptForReview({
      rawText: ocrResult.rawText,
      ocrConfidence: ocrResult.confidence / 100,
      usedDevanagari: ocrResult.usedDevanagari,
      processingMs: ocrResult.processingTimeMs,
      sourceType: 'receipt',
      appSource: 'Scan',
      thumbnailSource: ocrResult.imagePreviewUri ?? (thumbnailSource !== undefined && typeof thumbnailSource !== 'string' ? thumbnailSource : null),
    });

    if (!finalize.success) {
      return {
        success: false,
        ocrResult,
        parsedTransaction: null,
        extractedTransaction: null,
        isDuplicate: false,
        errorCode: finalize.errorCode === 'no_text' ? 'no_text' : 'low_confidence',
        error: finalize.error,
        canRetry: finalize.canRetry,
      };
    }

    return {
      success: true,
      ocrResult,
      parsedTransaction: null,
      extractedTransaction: finalize.extracted ?? null,
      isDuplicate: !!finalize.extracted?.isDuplicate,
      duplicateMessage: finalize.extracted?.duplicateMessage,
    };
  }

  /**
   * Kept for API compatibility. Native recognizers are process-lifetime
   * singletons initialized lazily on first OCR request (never at app start).
   */
  public async terminate(): Promise<void> {
    // no-op
  }
}

export const OcrService = new OcrServiceSingleton();
