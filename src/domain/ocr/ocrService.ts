import { preprocessImageForOcr } from './preprocessor';
import { normalizeOcrText } from './ocrNormalizer';
import { routeHybridOcr } from './hybridRouter';
import type { HybridEngineText } from './hybridRouter';
import type { SpatialLine } from './regions';
import { OcrInput, OcrResult, OcrProgressCallback, OcrTransactionResult, OcrErrorCode, OcrProcessingProgress } from './types';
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

const MAX_OCR_IMAGE_BYTES = 15 * 1024 * 1024;
// Transport timeouts live in the hybrid router (45s race per route).

/**
 * Bounded result cache (§13): repeat scans of the same image (retry taps,
 * review re-opens) reuse the last extraction instead of re-running OCR.
 * Keyed by input identity (URI / size+name+lastModified / short text hash),
 * capped at 20 entries FIFO. Never caches failures.
 */
const OCR_CACHE_MAX = 20;
const ocrCache = new Map<string, OcrResult>();

function cacheKeyFor(input: OcrInput): string | null {
  try {
    if (typeof input === 'string') {
      return input.startsWith('data:') ? `text:${input.length}:${input.slice(0, 64)}` : `uri:${input}`;
    }
    const f = input as File;
    if (typeof f.size === 'number' && (f.name || (f as Blob).type)) {
      return `blob:${f.size}:${f.name || ''}:${(f as File).lastModified || 0}`;
    }
    return null;
  } catch {
    return null;
  }
}

function getCached(input: OcrInput): OcrResult | null {
  const k = cacheKeyFor(input);
  if (!k) return null;
  return ocrCache.get(k) ?? null;
}

function setCached(input: OcrInput, result: OcrResult): void {
  const k = cacheKeyFor(input);
  if (!k) return;
  if (ocrCache.has(k)) ocrCache.delete(k);
  ocrCache.set(k, result);
  while (ocrCache.size > OCR_CACHE_MAX) {
    const oldest = ocrCache.keys().next().value;
    if (oldest === undefined) break;
    ocrCache.delete(oldest);
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new OcrError('failed', 'Scan cancelled.', false);
  }
}

/**
 * Transient cross-engine extras from the hybrid router (Paddle texts, line
 * boxes), keyed by OcrResult identity. Never persisted, never serialized —
 * consumed once by finalizeOcr. WeakMap-keyed so concurrent scans can't
 * cross-contaminate.
 */
interface RouteExtras {
  paddleTexts: HybridEngineText[];
  docLines: SpatialLine[];
  needsCloserCheck: boolean;
  fallbackUsed: boolean;
}
const routeExtras = new WeakMap<object, RouteExtras>();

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
    onProgress?: OcrProgressCallback,
    opts?: { signal?: AbortSignal }
  ): Promise<OcrResult> {
    throwIfAborted(opts?.signal);
    // Repeat scans reuse the cached extraction — no re-run, no re-encode.
    const cached = getCached(input);
    if (cached) {
      onProgress?.({ stage: 'complete', progress: 1.0, message: 'Extraction complete' });
      return cached;
    }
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
      message: 'Reading receipt on-device…',
    });

    let routed: Awaited<ReturnType<typeof routeHybridOcr>>;
    try {
      throwIfAborted(opts?.signal);
      routed = await routeHybridOcr({ base64: dataUrl! }, 'receipt', (stage, progress, message) =>
        onProgress?.({ stage: stage as OcrProcessingProgress['stage'], progress, message })
      );
    } catch (err) {
      throw friendlyError(err);
    }
    throwIfAborted(opts?.signal);

    const rawText = routed.text.trim();
    const ocrConfidence = routed.confidence01;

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

    if (import.meta.env.DEV) {
      // DEV-only: engine routing facts. Never log image text (PII).
      // eslint-disable-next-line no-console
      console.log(
        `[ocr] engine=${routed.engine} fallbackUsed=${routed.fallbackUsed} ` +
          `escalation=${routed.escalationScore.toFixed(2)} ms=${routed.processingMs}`
      );
    }

    const result: OcrResult = {
      rawText,
      normalizedText,
      lines,
      confidence: Math.round(ocrConfidence * 100),
      processingTimeMs,
      usedDevanagari: routed.usedDevanagari,
      needsCloserCheck: routed.needsCloserCheck || undefined,
      fallbackUsed: routed.fallbackUsed || undefined,
      // When the file-URI path was used there is no in-memory dataUrl; the
      // review thumbnail is generated from the source blob downstream.
      imagePreviewUri: dataUrl,
      imageDimensions: undefined,
    };
    routeExtras.set(result, {
      paddleTexts: routed.paddleTexts,
      docLines: routed.boxes,
      needsCloserCheck: routed.needsCloserCheck,
      fallbackUsed: routed.fallbackUsed,
    });
    setCached(input, result);
    return result;
  }

  /**
   * High-level workflow: Image -> native OCR -> receipt parser -> confidence
   * engine -> SQLite duplicate check -> Review store. OCR logic never touches
   * the database layer directly; only via TransactionRepository duplicate API.
   */
  public async processScreenshot(
    input: OcrInput,
    onProgress?: OcrProgressCallback,
    opts?: { signal?: AbortSignal }
  ): Promise<OcrTransactionResult> {
    let ocrResult: OcrResult | null = null;
    try {
      ocrResult = await this.recognizeText(input, onProgress, opts);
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
    onProgress?: OcrProgressCallback,
    opts?: { signal?: AbortSignal }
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
    onProgress?.({ stage: 'recognizing', progress: 0.4, message: 'Reading shared image on-device…' });

    let routed: Awaited<ReturnType<typeof routeHybridOcr>>;
    try {
      if (opts?.signal?.aborted) {
        return {
          success: false,
          ocrResult: null,
          parsedTransaction: null,
          extractedTransaction: null,
          isDuplicate: false,
          errorCode: 'failed',
          error: 'Scan cancelled.',
          canRetry: false,
        };
      }
      // Shared images are overwhelmingly payment screenshots (digital UI,
      // dark mode). Screenshot routing preserves them: no binarization, no
      // rotation rescue. Receipt photos via Scan use receipt mode above.
      routed = await routeHybridOcr({ uri }, 'screenshot', (stage, progress, message) =>
        onProgress?.({ stage: stage as OcrProcessingProgress['stage'], progress, message })
      );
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

    const rawText = routed.text.trim();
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

    onProgress?.({ stage: 'parsing', progress: 0.8, message: 'Extracting financial details…' });

    const ocrConfidence = routed.confidence01;
    const { normalizedText, lines } = normalizeOcrText(rawText);
    const ocrResult: OcrResult = {
      rawText,
      normalizedText,
      lines,
      confidence: Math.round(ocrConfidence * 100),
      processingTimeMs: Math.round(performance.now() - startTime),
      usedDevanagari: routed.usedDevanagari,
      needsCloserCheck: routed.needsCloserCheck || undefined,
      fallbackUsed: routed.fallbackUsed || undefined,
      imagePreviewUri: undefined,
      imageDimensions: undefined,
    };

    onProgress?.({ stage: 'complete', progress: 1, message: 'Extraction complete' });
    if (import.meta.env.DEV) {
      // eslint-disable-next-line no-console
      console.log(
        `[ocr] engine=${routed.engine} fallbackUsed=${routed.fallbackUsed} ` +
          `escalation=${routed.escalationScore.toFixed(2)} ms=${routed.processingMs}`
      );
    }
    return this.finalizeOcr(ocrResult, undefined, {
      paddleTexts: routed.paddleTexts,
      docLines: routed.boxes,
      needsCloserCheck: routed.needsCloserCheck,
      fallbackUsed: routed.fallbackUsed,
    });
  }

  /**
   * Shared post-OCR pipeline: parse -> categorize -> duplicate check ->
   * Review store. Delegates to the canonical receipt finalizer (also used by
   * the universal document scanner) so the two pipelines cannot diverge.
   */
  private async finalizeOcr(
    ocrResult: OcrResult,
    thumbnailSource?: OcrInput,
    extra?: { paddleTexts: HybridEngineText[]; docLines: SpatialLine[]; needsCloserCheck: boolean; fallbackUsed: boolean }
  ): Promise<OcrTransactionResult> {
    const stashed = routeExtras.get(ocrResult);
    if (stashed) routeExtras.delete(ocrResult);
    const paddleTexts = extra?.paddleTexts ?? stashed?.paddleTexts ?? [];
    const docLines = extra?.docLines ?? stashed?.docLines;
    const needsCloserCheck =
      extra?.needsCloserCheck ?? stashed?.needsCloserCheck ?? ocrResult.needsCloserCheck ?? false;
    const fallbackUsed =
      extra?.fallbackUsed ?? stashed?.fallbackUsed ?? ocrResult.fallbackUsed ?? false;
    const finalize = await finalizeReceiptForReview({
      rawText: ocrResult.rawText,
      ocrConfidence: ocrResult.confidence / 100,
      usedDevanagari: ocrResult.usedDevanagari,
      processingMs: ocrResult.processingTimeMs,
      sourceType: 'receipt',
      appSource: 'Scan',
      thumbnailSource: ocrResult.imagePreviewUri ?? (thumbnailSource !== undefined && typeof thumbnailSource !== 'string' ? thumbnailSource : null),
      docLines,
      altTexts: paddleTexts.map((p) => ({ engine: p.engine, text: p.text, confidence: p.confidence })),
      needsCloserCheck,
      fallbackUsed,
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
