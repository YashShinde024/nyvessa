/**
 * PDF loader — page-by-page, memory-bounded.
 *
 * Strategy per page (never OCR-first):
 *   1. probe selectable text (pdf.js getTextContent)
 *   2. if usable text exists -> DocLine layout directly from text items
 *   3. if text is missing/garbled -> render ONLY that page at OCR resolution
 *      and run native ML Kit OCR (one page bitmap at a time, recycled)
 *
 * pdf.js worker runs locally (offline). Page bitmaps are released immediately.
 */

import { DocLine, DocumentPageError, ScanProgress, ScannedDocument } from './types';

type PdfJsModule = typeof import('pdfjs-dist');
let pdfjsPromise: Promise<PdfJsModule> | null = null;

const MIN_TEXT_CHARS_PER_PAGE = 40; // below this a page is considered image-only
const OCR_RENDER_SCALE = 2.0; // ~144dpi for A4 — enough for 8pt text, bounded memory
const MAX_RENDER_DIM = 2200;

async function loadPdfjs(): Promise<PdfJsModule> {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const [pdfjsLib, workerUrl] = await Promise.all([
        import('pdfjs-dist'),
        import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
      ]);
      pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl.default;
      return pdfjsLib;
    })();
  }
  return pdfjsPromise;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, 0));
}

/** Converts pdf.js text items of one page into normalized DocLines with cells. */
function textItemsToLines(items: any[]): DocLine[] {
  interface Item {
    text: string;
    x0: number;
    x1: number;
    y0: number;
    y1: number;
  }
  const pageItems: Item[] = [];
  let pageW = 0;
  let pageH = 0;

  for (const item of items) {
    if (!item.str || !item.str.trim()) continue;
    const tr = item.transform as number[];
    const x = tr[4];
    const y = tr[5];
    const w = item.width || 0;
    const h = item.height || 0;
    pageW = Math.max(pageW, x + w);
    pageH = Math.max(pageH, y + h);
    pageItems.push({ text: item.str, x0: x, x1: x + w, y0: y, y1: y + h });
  }
  if (pageItems.length === 0) return [];
  // pdf.js y origin is bottom-left; flip to top-left page fractions.
  const H = pageH || 842;
  const W = pageW || 595;

  // Group into visual rows by y proximity
  const sorted = [...pageItems].sort((a, b) => b.y0 - a.y0 || a.x0 - b.x0);
  const rows: Item[][] = [];
  let current: Item[] = [];
  let currentY: number | null = null;
  for (const it of sorted) {
    if (currentY === null || Math.abs(it.y0 - currentY) <= Math.max(3, H * 0.004)) {
      current.push(it);
      currentY = currentY === null ? it.y0 : currentY;
    } else {
      rows.push(current);
      current = [it];
      currentY = it.y0;
    }
  }
  if (current.length > 0) rows.push(current);

  const lines: DocLine[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.x0 - b.x0);
    // Each pdf.js item is a cell (word/column fragment) with its own x-span;
    // merge adjacent items only when they touch (same word split by the PDF).
    const cells: Array<{ text: string; x0: number; x1: number }> = [];
    for (const it of row) {
      const text = it.text.replace(/\s+/g, ' ').trim();
      if (!text) continue;
      const prev = cells[cells.length - 1];
      if (prev && it.x0 - prev.x1 < 0.004 * W) {
        prev.text += text;
        prev.x1 = it.x1;
      } else {
        cells.push({ text, x0: it.x0, x1: it.x1 });
      }
    }
    if (cells.length === 0) continue;
    const text = cells.map((c) => c.text).join(' ');
    lines.push({
      text,
      cells: cells.map((c) => ({ text: c.text, x0: c.x0 / W, x1: c.x1 / W })),
      x0: cells[0].x0 / W,
      x1: cells[cells.length - 1].x1 / W,
      y0: 1 - Math.max(...row.map((r) => r.y1)) / H,
      y1: 1 - Math.min(...row.map((r) => r.y0)) / H,
      page: -1, // set by caller
    });
  }
  return lines;
}

function isTextUsable(lines: DocLine[]): boolean {
  const chars = lines.reduce((n, l) => n + l.text.length, 0);
  if (chars < MIN_TEXT_CHARS_PER_PAGE) return false;
  // Garble detection: usable text should contain digits and separators
  const hasDigits = lines.some((l) => /\d/.test(l.text));
  const hasSeparators = lines.some((l) => /[,.\-:/$₹]/.test(l.text));
  return hasDigits || hasSeparators;
}

export interface PdfLoadResult extends ScannedDocument {
  cancelled: boolean;
}

export async function loadPdfDocument(
  data: Uint8Array,
  opts: {
    ocrPage?: (pageCanvas: HTMLCanvasElement, pageIndex: number) => Promise<{ lines: Array<{ text: string; x0: number; x1: number; y0: number; y1: number }>; text: string }>;
    onProgress?: (p: ScanProgress) => void;
    signal?: AbortSignal;
  } = {}
): Promise<PdfLoadResult> {
  const { ocrPage, onProgress, signal } = opts;
  const pdfjsLib = await loadPdfjs();

  let pdfDocument: Awaited<ReturnType<typeof pdfjsLib.getDocument>['promise']>;
  let loadingTask: ReturnType<typeof pdfjsLib.getDocument>;
  try {
    loadingTask = pdfjsLib.getDocument({ data, useSystemFonts: true });
    pdfDocument = await loadingTask.promise;
  } catch (err: any) {
    if (err?.name === 'PasswordException' || /password/i.test(err?.message || '')) {
      throw new Error('This PDF is password-protected. Remove the password or export as CSV.');
    }
    throw new Error('Could not open PDF file. The file may be corrupted or unsupported.');
  }

  const pageCount = pdfDocument.numPages;
  const pages: ScannedDocument['pages'] = [];
  const pageErrors: DocumentPageError[] = [];
  let ocrPageCount = 0;
  let textPageCount = 0;

  onProgress?.({
    stage: 'loading_document',
    message: `Opening PDF (${pageCount} page${pageCount === 1 ? '' : 's'})...`,
    progress: 0,
    pageCount,
  });

  for (let p = 1; p <= pageCount; p++) {
    if (signal?.aborted) {
      loadingTask.destroy?.();
      return { cancelled: true, pages: [], pageCount: 0, ocrPageCount: 0, textPageCount: 0, allLines: [], rawText: '', pageErrors: [], processingMs: 0 };
    }

    onProgress?.({
      stage: 'reading_page',
      message: `Reading page ${p} of ${pageCount}...`,
      progress: (p - 1) / Math.max(1, pageCount),
      pageIndex: p,
      pageCount,
    });

    let page: Awaited<ReturnType<typeof pdfDocument.getPage>> | null = null;
    let pageWasOcr = false;
    try {
      page = await pdfDocument.getPage(p);
      const textContent = await page.getTextContent();
      const items = (textContent.items as any[]) || [];
      let lines = textItemsToLines(items);

      if (!isTextUsable(lines)) {
        lines = [];
        // Scanned page -> render at bounded resolution and OCR it
        if (!ocrPage) {
          pageErrors.push({ page: p, code: 'NO_TEXT', message: 'Page has no selectable text and OCR is unavailable in this context.' });
          page.cleanup?.();
          continue;
        }
        onProgress?.({
          stage: 'ocr_page',
          message: `Scanning page ${p} of ${pageCount}...`,
          progress: (p - 1) / Math.max(1, pageCount),
          pageIndex: p,
          pageCount,
        });

        const viewport = page.getViewport({ scale: OCR_RENDER_SCALE });
        const scaleAdj = Math.min(1, MAX_RENDER_DIM / Math.max(viewport.width, viewport.height));
        const finalViewport = page.getViewport({ scale: OCR_RENDER_SCALE * scaleAdj });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(finalViewport.width);
        canvas.height = Math.ceil(finalViewport.height);
        const ctx = canvas.getContext('2d', { willReadFrequently: false });
        if (!ctx) throw new Error('Canvas 2D unavailable for PDF page render');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas: canvas as any, canvasContext: ctx as any, viewport: finalViewport }).promise;

        // Fire-and-forget yield keeps the UI thread responsive between pages
        await sleep(0);

        const ocrRes = await ocrPage(canvas, p - 1);
        canvas.width = 0;
        canvas.height = 0;
        lines = ocrRes.lines.map((l) => ({ ...l, page: p - 1 }));
        ocrPageCount += 1;
        pageWasOcr = true;
        page.cleanup?.();
      } else {
        textPageCount += 1;
        page.cleanup?.();
      }

      for (const l of lines) l.page = p - 1;
      pages.push({
        index: p - 1,
        lines,
        source: pageWasOcr ? 'ocr' : 'text',
        lineCount: lines.length,
        charCount: lines.reduce((n, l) => n + l.text.length, 0),
      });
    } catch (err: any) {
      pageErrors.push({
        page: p,
        code: 'PDF_EXTRACTION_FAILURE',
        message: err?.message || 'Page could not be processed',
      });
      try { page?.cleanup?.(); } catch { /* ignore */ }
    }
  }

  try { loadingTask.destroy(); } catch { /* ignore */ }

  const allLines = pages.flatMap((pg) => pg.lines);
  const rawText = pages
    .map((pg) => pg.lines.map((l) => l.text).join('\n'))
    .join('\n');

  return {
    cancelled: false,
    pages,
    pageCount: pages.length,
    ocrPageCount,
    textPageCount,
    allLines,
    rawText,
    pageErrors,
    processingMs: 0,
  };
}
