/**
 * Native document OCR bridge (ML Kit, on-device only).
 *
 * Returns per-line bounding boxes (page-fraction coordinates) required for
 * table reconstruction. Falls back to ocrReceipt (text-only) on older plugin
 * builds so layout reconstruction still gets text, just without positions.
 */

import { getNativePlugin, isAndroidNativeReady } from '../../native/nativeBridge';
import { DocLine, DocumentPageError } from './types';

export interface NativeDocOcrResult {
  lines: DocLine[];
  rawText: string;
  confidence: number;
  usedDevanagari: boolean;
  processingMs: number;
  degraded: boolean; // true when only text (no boxes) was available
}

const NATIVE_TIMEOUT_MS = 45_000;

export async function ocrDocumentImage(
  input: { base64?: string; uri?: string; maxDim?: number; mode?: 'receipt' | 'screenshot' },
  page: number
): Promise<NativeDocOcrResult> {
  const native = getNativePlugin();
  if (!native || !isAndroidNativeReady()) {
    const err = new Error('NATIVE_PLUGIN_UNAVAILABLE: on-device OCR plugin not registered');
    throw err;
  }

  const run = async (): Promise<{
    text?: string;
    lines?: string[];
    boxes?: Array<{ text: string; x0: number; x1: number; y0: number; y1: number }>;
    confidence?: number;
    usedDevanagari?: boolean;
    processingMs?: number;
  }> => {
    const anyNative = native as unknown as {
      ocrDocument?: (opts: { uri?: string; base64?: string; maxDim?: number; mode?: 'receipt' | 'screenshot' }) => Promise<{
        text?: string;
        lines?: string[];
        boxes?: Array<{ text: string; x0: number; x1: number; y0: number; y1: number }>;
        confidence?: number;
        usedDevanagari?: boolean;
        processingMs?: number;
      }>;
      ocrReceipt: (opts: { uri?: string; base64?: string; maxDim?: number; mode?: 'receipt' | 'screenshot' }) => Promise<{
        text?: string;
        confidence?: number;
        usedDevanagari?: boolean;
        processingMs?: number;
      }>;
    };
    if (typeof anyNative.ocrDocument === 'function') {
      return anyNative.ocrDocument({ base64: input.base64, uri: input.uri, maxDim: input.maxDim ?? 2048, mode: input.mode ?? 'receipt' });
    }
    const fallback = await anyNative.ocrReceipt({ base64: input.base64, uri: input.uri, maxDim: input.maxDim ?? 2048, mode: input.mode ?? 'receipt' });
    const lines = (fallback.text || '')
      .split('\n')
      .map((t) => t.trim())
      .filter(Boolean);
    return { ...fallback, lines } as any;
  };

  const result = await Promise.race([
    run(),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('timeout: native OCR timed out')), NATIVE_TIMEOUT_MS)
    ),
  ]);

  const text = (result.text || '').trim();
  const boxes = result.boxes ?? [];

  // Group ML Kit line boxes into visual rows (vertical overlap), each line
  // becoming a cell — this preserves the column structure ML Kit saw.
  const lines: DocLine[] = [];
  if (boxes.length > 0) {
    const sorted = [...boxes].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
    let bucket: typeof sorted = [];
    let bucketY0 = 0;
    let bucketY1 = 0;
    const flush = () => {
      if (bucket.length === 0) return;
      const cells = bucket
        .sort((a, b) => a.x0 - b.x0)
        .map((b) => ({ text: b.text, x0: b.x0, x1: b.x1 }))
        .filter((c) => c.text.trim().length > 0);
      if (cells.length > 0) {
        lines.push({
          text: cells.map((c) => c.text).join(' '),
          cells,
          x0: cells[0].x0,
          x1: cells[cells.length - 1].x1,
          y0: bucketY0,
          y1: bucketY1,
          page,
        });
      }
      bucket = [];
    };
    for (const b of sorted) {
      if (bucket.length === 0) {
        bucket = [b];
        bucketY0 = b.y0;
        bucketY1 = b.y1;
        continue;
      }
      const overlap =
        Math.min(bucketY1, b.y1) - Math.max(bucketY0, b.y0);
      const minH = Math.min(bucketY1 - bucketY0, b.y1 - b.y0);
      if (overlap > 0.4 * Math.max(minH, 0.0001)) {
        bucket.push(b);
        bucketY0 = Math.min(bucketY0, b.y0);
        bucketY1 = Math.max(bucketY1, b.y1);
      } else {
        flush();
        bucket = [b];
        bucketY0 = b.y0;
        bucketY1 = b.y1;
      }
    }
    flush();
  } else if (text) {
    // degraded: rebuild pseudo-lines from raw text (no positional info)
    text.split('\n').forEach((t, i) => {
      const trimmed = t.trim();
      if (trimmed) lines.push({ text: trimmed, x0: 0, x1: 1, y0: i, y1: i + 1, page });
    });
  }

  return {
    lines,
    rawText: text,
    confidence: typeof result.confidence === 'number' ? result.confidence : 0.5,
    usedDevanagari: !!result.usedDevanagari,
    processingMs: result.processingMs ?? 0,
    degraded: boxes.length === 0,
  };
}

export function isNativeDocumentOcrAvailable(): boolean {
  return isAndroidNativeReady();
}

export function nativeUnavailablePageError(page: number): DocumentPageError {
  return {
    page,
    code: 'NATIVE_PLUGIN_UNAVAILABLE',
    message: 'On-device OCR is not available for this page',
  };
}
