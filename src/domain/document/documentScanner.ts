/**
 * Universal Financial Document Scanner — orchestration.
 *
 * INPUT
 *   -> Document Loader (image native-URI/base64, PDF page-by-page)
 *   -> Layout-Aware Text Extraction (text PDF items OR native ML Kit boxes)
 *   -> Document Type Classifier (deterministic, explainable)
 *   -> Document-Specific Extractor (receipt fields | statement table)
 *   -> Financial Normalizer (paise amounts, ISO dates, merchant cleanup)
 *   -> Validation / Confidence (balance chain, field + row + document)
 *   -> Review (review store for single transactions, statement preview for tables)
 *
 * Everything stays on-device. No cloud, no uploads.
 */

import { classifyDocument } from './classifier';
import { reconstructStatementTable } from './layout';
import { extractStatementRows, buildBalanceValidation } from './statementExtractor';
import { loadPdfDocument } from './pdfLoader';
import { ocrDocumentImage } from './nativeDocumentOcr';
import { finalizeReceiptForReview } from './receiptFinalizer';
import { DocumentError, toDocumentError } from './errors';
import {
  DocLine,
  DocumentScanOptions,
  DocumentKind,
  ScanOutcome,
  ScanProgress,
  ScannedDocument,
  StatementRowExtraction,
} from './types';
import { preprocessImageForOcr, analyzeImageMode } from '../ocr/preprocessor';
import { StatementService } from '../statement/statementService';
import {
  NormalizedStatementTransaction,
  StatementFileType,
} from '../statement/types';
import { suggestCategoryForTransaction } from '../parser/categorySuggester';
import { MerchantNormalizer } from '../statement/merchantNormalizer';
import { localDateISO } from '../../utils/dates';
import { getNativePlugin } from '../../native/nativeBridge';
import { Filesystem } from '@capacitor/filesystem';
import { PaymentMethod, TransactionType } from '../../types';

function isDev(): boolean {
  try {
    return Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV);
  } catch {
    return false;
  }
}

function detectInputKind(input: File | Blob | string): 'pdf' | 'image' | 'uri' | 'unsupported' {
  if (typeof input === 'string') {
    return 'uri'; // content/file URI from the Android share sheet
  }
  const name = (input as File).name || '';
  const type = (input as Blob).type || '';
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (type === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (type.startsWith('image/') || ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'heic'].includes(ext)) {
    return 'image';
  }
  return 'unsupported';
}

const MAX_URI_PDF_BYTES = 50 * 1024 * 1024; // matches FileValidator safety limit

/**
 * Cheap deterministic screenshot detection. Payment/banking app screenshots
 * must NEVER be binarized; native OCR runs in "screenshot" mode (single pass,
 * no grayscale/threshold/rotation rescue) for these inputs.
 */
const SCREENSHOT_NAME_RE = /screen[\s_-]?(shot|record|capture)/i;

function looksLikeScreenshot(name?: string | null): boolean {
  return Boolean(name && SCREENSHOT_NAME_RE.test(name));
}

/**
 * Resolves a content:// URI into PDF bytes via Capacitor Filesystem (single
 * bounded base64 trip, documented transport exception for the share path).
 */
async function readUriAsPdfBytes(uri: string): Promise<Uint8Array> {
  const native = getNativePlugin() as unknown as {
    inspectUri?: (opts: { uri: string }) => Promise<{ mime?: string; name?: string; size?: number }>;
  };
  if (typeof native?.inspectUri === 'function') {
    try {
      const info = await native.inspectUri({ uri });
      if (info?.mime && !info.mime.includes('pdf') && !(info.name || '').toLowerCase().endsWith('.pdf')) {
        throw new DocumentError('UNSUPPORTED_FILE', 'The shared file is not a PDF.', false, `mime=${info.mime}`);
      }
      if (typeof info?.size === 'number' && info.size > MAX_URI_PDF_BYTES) {
        throw new DocumentError('UNSUPPORTED_FILE', 'This PDF is too large to scan (50 MB limit).', false);
      }
    } catch (err) {
      if (err instanceof DocumentError) throw err;
      // Metadata unavailable — proceed and let the PDF loader fail cleanly.
    }
  }
  const res = await Filesystem.readFile({ path: uri });
  const bin = atob(String(res.data));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function docFromPages(pages: ScannedDocument['pages'], processingMs: number): ScannedDocument {
  const allLines: DocLine[] = pages.flatMap((p) => p.lines);
  return {
    pages,
    pageCount: pages.length,
    ocrPageCount: pages.filter((p) => p.source === 'ocr').length,
    textPageCount: pages.filter((p) => p.source === 'text').length,
    allLines,
    rawText: pages.map((p) => p.lines.map((l) => l.text).join('\n')).join('\n'),
    pageErrors: [],
    processingMs,
  };
}

/** Canvas -> single bounded JPEG base64 trip (documented exception, §4). */
async function canvasToBase64Jpeg(canvas: HTMLCanvasElement): Promise<string> {
  return canvas.toDataURL('image/jpeg', 0.92);
}

function progress(progress: ScanProgress, onProgress?: (p: ScanProgress) => void): void {
  onProgress?.(progress);
}

// ---------------- Statement row -> NormalizedStatementTransaction ----------------

function toNormalizedTransaction(
  row: StatementRowExtraction,
  sourceFile: string,
  index: number,
  documentKind: string,
): NormalizedStatementTransaction {
  const merchantRes = row.rawDescription;
  const railEvidence = MerchantNormalizer.normalize(row.rawDescription, row.type as TransactionType);
  const cat = suggestCategoryForTransaction({
    merchant: row.merchant,
    rawText: row.rawDescription,
    type: row.type,
  });
  const id = `stmt_doc_${row.row.page}_${row.row.y0.toFixed(4)}_${index}_${Math.random().toString(36).substring(2, 8)}`;

  return {
    id,
    rowIndex: index,
    sourceFile,
    amount: row.amountPaise / 100,
    amountPaise: row.amountPaise,
    type: row.type as TransactionType,
    merchant: row.merchant || merchantRes || 'Unspecified Transaction',
    rawDescription: row.rawDescription,
    date: row.date ?? localDateISO(),
    time: row.time,
    timestamp: row.timestamp,
    isDateAmbiguous: row.isDateAmbiguous,
    referenceNumber: row.referenceNumber,
    balanceAfter: row.balanceAfterPaise !== undefined ? row.balanceAfterPaise / 100 : undefined,
    balanceAfterPaise: row.balanceAfterPaise,
    categoryId: cat.categoryId,
    subcategoryId: cat.subcategoryId,
    categoryName: cat.categoryName,
    // Preserve rail evidence from the narration normalizer. Unknown stays
    // Other — never silently reported as UPI/Bank without evidence.
    paymentMethod: railEvidence.paymentMethod ?? ('Other' as PaymentMethod),
    duplicateStatus: 'new',
    duplicateScore: 0,
    selected: row.confidence >= 0.45 && !row.issues.includes('balance_mismatch') && row.issues.includes('direction_uncertain') === false,
    ...(isTransferish(row) ? { isTransferSuspect: true, transferReason: 'Transfer-like narration' } : {}),
  } as NormalizedStatementTransaction & { sourceKind?: string };
}

function isTransferish(row: StatementRowExtraction): boolean {
  return row.type === 'transfer' || row.issues.includes('direction_uncertain');
}

// ---------------- Public API ----------------

/** PDF page-loop shared by file and content-URI paths. */
async function scanPdfBytes(
  bytes: Uint8Array,
  ctx: {
    checkCancelled: () => void;
    onProgress?: (p: ScanProgress) => void;
    abortSignal?: AbortSignal;
  }
): Promise<ScannedDocument> {
  const started = performance.now();
  const result = await loadPdfDocument(bytes, {
    signal: ctx.abortSignal,
    onProgress: ctx.onProgress,
    ocrPage: async (canvas, pageIndex) => {
      ctx.checkCancelled();
      const base64 = await canvasToBase64Jpeg(canvas);
      ctx.checkCancelled();
      const res = await ocrDocumentImage({ base64, maxDim: 2048 }, pageIndex);
      ctx.checkCancelled();
      return { lines: res.lines.map((l) => ({ ...l, page: pageIndex })), text: res.rawText };
    },
  });
  if (result.cancelled) throw new DocumentError('CANCELLED', 'Scan cancelled.');
  if (result.pages.length === 0) {
    const firstErr = result.pageErrors[0];
    throw new DocumentError(
      firstErr?.code === 'NO_TEXT' ? 'NO_TEXT' : 'PDF_EXTRACTION_FAILURE',
      firstErr?.code === 'NO_TEXT'
        ? 'No text could be read from this PDF. Try a clearer scan or export as CSV.'
        : 'The PDF could not be read. It may be corrupted or unsupported.',
      true,
      firstErr?.message
    );
  }
  return { ...result, processingMs: Math.round(performance.now() - started) };
}

export class DocumentScannerService {
  private static lastAbort: AbortController | null = null;

  public static cancelActiveScan(): void {
    this.lastAbort?.abort();
    this.lastAbort = null;
  }

  /**
   * Scans a financial document (PDF, image, or shared content URI) fully
   * on-device and returns either a receipt-like transaction or a statement
   * preview, or a structured error. Never writes to the database directly.
   */
  public static async scan(
    input: File | Blob | string,
    options: DocumentScanOptions = {}
  ): Promise<ScanOutcome> {
    const started = performance.now();
    const { onProgress, signal } = options;
    const abort = new AbortController();
    this.lastAbort = abort;
    if (signal) {
      signal.addEventListener('abort', () => abort.abort(), { once: true });
    }
    const checkCancelled = () => {
      if (abort.signal.aborted) throw new DocumentError('CANCELLED', 'Scan cancelled.');
    };

    try {
      const inputKind = detectInputKind(input);
      if (inputKind === 'unsupported') {
        throw new DocumentError(
          'UNSUPPORTED_FILE',
          'Unsupported document. Scan a receipt, statement, invoice, or payment screenshot (image or PDF).',
          false
        );
      }

      progress(
        { stage: 'preparing', message: 'Preparing document...', progress: -1 },
        onProgress
      );

      // 1. Document loader
      let scanned: ScannedDocument;
      if (inputKind === 'pdf') {
        const buffer = await (input as File | Blob).arrayBuffer();
        checkCancelled();
        scanned = await scanPdfBytes(new Uint8Array(buffer), { checkCancelled, onProgress, abortSignal: abort.signal });
      } else if (inputKind === 'uri') {
        const uri = input as string;
        const looksPdf = /\.pdf($|\?|#)/i.test(uri);
        let isPdfUri = looksPdf;
        if (!isPdfUri) {
          const native = getNativePlugin() as unknown as {
            inspectUri?: (opts: { uri: string }) => Promise<{ mime?: string; name?: string }>;
          };
          if (typeof native?.inspectUri === 'function') {
            try {
              const info = await native.inspectUri({ uri });
              isPdfUri = !!info?.mime?.includes('pdf') || !!(info?.name || '').toLowerCase().endsWith('.pdf');
            } catch {
              // fall back to extension heuristic
            }
          }
        }
        checkCancelled();
        if (isPdfUri) {
          const bytes = await readUriAsPdfBytes(uri);
          checkCancelled();
          scanned = await scanPdfBytes(bytes, { checkCancelled, onProgress, abortSignal: abort.signal });
        } else {
          // URI path: filename heuristic first, then pixel analysis via
          // thumbnail decode (mirrors the Blob path). Dark gallery shares
          // named IMG_* carry no filename signal — luminance catches them.
          let screenshotMode = looksLikeScreenshot(uri);
          const nativeBridge = getNativePlugin() as unknown as {
            inspectUri?: (opts: { uri: string }) => Promise<{ name?: string }>;
            readUriThumbnail?: (opts: { uri: string; maxDim?: number }) => Promise<{ base64?: string }>;
          };
          if (typeof nativeBridge?.inspectUri === 'function') {
            try {
              const info = await nativeBridge.inspectUri({ uri });
              if (!screenshotMode) screenshotMode = looksLikeScreenshot(info?.name);
            } catch {
              // heuristic only
            }
          }
          if (!screenshotMode && typeof nativeBridge?.readUriThumbnail === 'function') {
            try {
              const thumb = await nativeBridge.readUriThumbnail({ uri, maxDim: 512 });
              if (thumb?.base64) {
                const blob = await (await fetch(`data:image/jpeg;base64,${thumb.base64}`)).blob();
                const mode = await analyzeImageMode(blob);
                screenshotMode = mode.isDarkScreenshot;
              }
            } catch {
              // heuristic only — native pipeline re-detects luminance anyway
            }
          }
          const ocr = await ocrDocumentImage({ uri, maxDim: 2048, mode: screenshotMode ? 'screenshot' : 'receipt' }, 0);
          checkCancelled();
          scanned = docFromPages(
            [
              {
                index: 0,
                lines: ocr.lines,
                source: 'ocr',
                lineCount: ocr.lines.length,
                charCount: ocr.lines.reduce((n, l) => n + l.text.length, 0),
              },
            ],
            Math.round(performance.now() - started)
          );
        }
      } else {
        // Image: bounded base64 (camera/gallery), single encode — native side
        // decodes once and owns all preprocessing. Screenshot routing uses
        // two signals: filename ("Screenshot_*") and pixel analysis (dark
        // background + bright text contrast). Dark payment/banking UI
        // screenshots picked from the gallery (IMG_*.jpg) carry no filename
        // signal — the luminance detector catches them. Anything ambiguous
        // keeps the receipt ladder; the native pipeline additionally runs its
        // own measured dark candidates for weak first passes.
        const screenshotMode =
          options.ocrMode === 'screenshot' || looksLikeScreenshot((input as File).name) ||
          (await (async () => {
            try {
              const mode = await analyzeImageMode(input as Blob);
              return mode.isDarkScreenshot;
            } catch {
              return false;
            }
          })());
        const ocr = await ocrDocumentImage(
          {
            base64: await preprocessImageForOcr(input as Blob),
            maxDim: 2048,
            mode: screenshotMode ? 'screenshot' : 'receipt',
          },
          0
        );
        checkCancelled();
        scanned = docFromPages(
          [
            {
              index: 0,
              lines: ocr.lines,
              source: 'ocr',
              lineCount: ocr.lines.length,
              charCount: ocr.lines.reduce((n, l) => n + l.text.length, 0),
            },
          ],
          Math.round(performance.now() - started)
        );
        scanned.pageErrors = [];
      }

      if (scanned.allLines.length === 0) {
        if (scanned.pageErrors.length > 0 && scanned.pageErrors.some((e) => e.code === 'MLKIT_FAILURE')) {
          throw new DocumentError('MLKIT_FAILURE', 'On-device text recognition failed. Retry or update Google Play Services.', true);
        }
        throw new DocumentError(
          'NO_TEXT',
          'No readable text found. Try a brighter, sharper photo of the document.',
          true
        );
      }

      // 2. Classification
      progress(
        { stage: 'classifying', message: 'Identifying document type...', progress: 0.55 },
        onProgress
      );
      const classification = classifyDocument(scanned.pages.map((p) => p.lines));

      const forcedStatement = options.hint === 'statement';
      const statementKinds: DocumentKind[] = ['BANK_STATEMENT', 'CREDIT_CARD_STATEMENT', 'GENERIC_FINANCIAL_DOCUMENT'];

      // 3. Layout understanding (needed to decide statement vs single transaction)
      progress(
        { stage: 'understanding_layout', message: 'Understanding document layout...', progress: 0.6 },
        onProgress
      );
      const { table, openingBalance, closingBalance } = reconstructStatementTable(scanned);
      const statementLike =
        forcedStatement || (statementKinds.includes(classification.kind) && table.rows.length >= 2);

      if (statementLike) {
        return await this.buildStatementOutcome(
          scanned,
          classification,
          table,
          openingBalance,
          closingBalance,
          options,
          Math.round(performance.now() - started)
        );
      }

      // 4. Receipt / payment screenshot / invoice path
      progress(
        { stage: 'extracting_transactions', message: 'Extracting transaction details...', progress: 0.8 },
        onProgress
      );
      const sourceType =
        classification.kind === 'PAYMENT_SCREENSHOT'
          ? 'payment_screenshot'
          : classification.kind === 'RECEIPT' || classification.kind === 'INVOICE'
            ? 'receipt'
            : 'document';

      const finalize = await finalizeReceiptForReview({
        rawText: scanned.rawText,
        ocrConfidence: Math.max(0.35, classification.confidence * 0.85),
        sourceType,
        appSource: 'Scan',
        documentKind: classification.kind,
        classificationConfidence: classification.confidence,
        docLines: scanned.allLines,
        thumbnailSource:
          inputKind === 'image' && input instanceof Blob ? input : undefined,
      });

      if (!finalize.success) {
        if (finalize.errorCode === 'no_text') {
          return {
            kind: 'error',
            error: {
              code: 'NO_TEXT',
              message: finalize.error ?? 'No readable financial details found.',
              canRetry: true,
            },
            classification,
          };
        }
        return {
          kind: 'error',
          error: {
            code: 'LOW_CONFIDENCE',
            message: finalize.error ?? "Couldn't confidently extract details.",
            canRetry: true,
          },
          classification,
        };
      }

      progress({ stage: 'complete', message: 'Extraction complete', progress: 1 }, onProgress);
      return {
        kind: 'receipt_like',
        documentKind: classification.kind,
        classification,
        scanned,
      };
    } catch (err) {
      const docErr = toDocumentError(err);
      if (isDev() && docErr.technical) {
        // eslint-disable-next-line no-console
        console.warn(`[DocumentScanner] ${docErr.code}: ${docErr.technical}`);
      }
      if (docErr.code === 'CANCELLED') {
        return {
          kind: 'error',
          error: { code: 'CANCELLED', message: 'Scan cancelled.', canRetry: false },
        };
      }
      return {
        kind: 'error',
        error: { code: docErr.code, message: docErr.message, technical: docErr.technical, canRetry: docErr.canRetry },
      };
    } finally {
      if (this.lastAbort) this.lastAbort = null;
    }
  }

  private static async buildStatementOutcome(
    scanned: ScannedDocument,
    classification: ReturnType<typeof classifyDocument>,
    table: ReturnType<typeof reconstructStatementTable>['table'],
    openingBalance?: number,
    closingBalance?: number,
    options: DocumentScanOptions = {},
    processingMs = 0
  ): Promise<ScanOutcome> {
    const { onProgress } = options;

    progress(
      { stage: 'extracting_transactions', message: 'Extracting transactions...', progress: 0.75 },
      onProgress
    );

    const extraction = extractStatementRows(table, openingBalance, closingBalance);

    progress(
      { stage: 'validating_balances', message: 'Validating balances...', progress: 0.85 },
      onProgress
    );

    if (extraction.rows.length === 0) {
      // Not actually a table — fall back to receipt-like handling
      const finalize = await finalizeReceiptForReview({
        rawText: scanned.rawText,
        ocrConfidence: Math.max(0.35, classification.confidence * 0.85),
        sourceType: 'document',
        appSource: 'Scan',
        documentKind: classification.kind,
        docLines: scanned.allLines,
      });
      if (finalize.success) {
        progress({ stage: 'complete', message: 'Extraction complete', progress: 1 }, onProgress);
        return { kind: 'receipt_like', documentKind: classification.kind, classification, scanned };
      }
      return {
        kind: 'error',
        error: {
          code: 'LOW_CONFIDENCE',
          message:
            'No structured transactions or receipt details could be extracted from this document.',
          canRetry: true,
        },
        classification,
      };
    }

    // Map rows to the normalized statement model used by the review/import UI
    const sourceName = options.sourceName || 'Scanned document';
    const transactions = extraction.rows.map((row, i) =>
      toNormalizedTransaction(row, sourceName, i, classification.kind)
    );

    // 5. Duplicates + learned categories + summary via the shared statement service
    progress(
      { stage: 'checking_duplicates', message: 'Checking for duplicates...', progress: 0.92 },
      onProgress
    );
    const { result } = await StatementService.processParsedTransactions(transactions, {
      sourceName,
      fileType: 'pdf' as StatementFileType,
      documentKind: classification.kind,
    });

    progress({ stage: 'complete', message: 'Extraction complete', progress: 1 }, onProgress);

    return {
      kind: 'statement',
      documentKind: classification.kind === 'CREDIT_CARD_STATEMENT' ? 'CREDIT_CARD_STATEMENT' : 'BANK_STATEMENT',
      classification,
      scanned,
      parseResult: result,
      summary: result.summary,
      extraction: {
        kind: classification.kind === 'CREDIT_CARD_STATEMENT' ? 'CREDIT_CARD_STATEMENT' : 'BANK_STATEMENT',
        rows: extraction.rows,
        balance: buildBalanceValidation(openingBalance, closingBalance, extraction),
        documentConfidence: classification.confidence,
        droppedRowCount: extraction.droppedRowCount,
        pageErrors: scanned.pageErrors,
        warnings: extraction.documentBalanceOk === false
          ? [`Balance validation failed: opening + credits − debits does not match closing (diff ₹${((extraction.mismatchPaise ?? 0) / 100).toFixed(2)}). Rows were not modified.`]
          : [],
      },
    };
  }
}
