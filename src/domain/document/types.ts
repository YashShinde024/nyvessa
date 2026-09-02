/**
 * Universal Financial Document Scanner — domain types.
 *
 * Sits alongside (not replacing) the receipt OCR pipeline in src/domain/ocr
 * and the structured statement import pipeline in src/domain/statement.
 *
 * Coordinate convention: every line/cell position is normalized to the page
 * box (0..1), origin top-left, so text-PDF items and native OCR boxes share
 * one table-reconstruction model.
 */

import { TransactionType } from '../../types';
import { StatementParseResult, StatementParseSummary } from '../statement/types';

export type DocumentKind =
  | 'RECEIPT'
  | 'BANK_STATEMENT'
  | 'CREDIT_CARD_STATEMENT'
  | 'PAYMENT_SCREENSHOT'
  | 'INVOICE'
  | 'GENERIC_FINANCIAL_DOCUMENT';

/** Page-level failure record (kept even when some pages succeed). */
export interface DocumentPageError {
  page: number;
  code: string;
  message: string;
}

export interface DocCell {
  text: string;
  x0: number;
  x1: number;
}

export interface DocLine {
  text: string;
  cells?: DocCell[]; // word/item-level boxes when the source provides them
  x0: number; // 0..1 page fraction
  x1: number;
  y0: number;
  y1: number;
  page: number;
}

export interface DocPage {
  index: number; // 0-based
  lines: DocLine[];
  source: 'text' | 'ocr';
  lineCount: number;
  charCount: number;
}

export interface ScannedDocument {
  pages: DocPage[];
  pageCount: number;
  ocrPageCount: number;
  textPageCount: number;
  allLines: DocLine[];
  rawText: string;
  pageErrors: DocumentPageError[];
  processingMs: number;
}

// ---------------- Table model (Statement -> pages -> rows -> cells) ----------------

export type ColumnRole =
  | 'date'
  | 'description'
  | 'debit'
  | 'credit'
  | 'amount'
  | 'balance'
  | 'reference'
  | 'other';

export interface ColumnSpec {
  index: number;
  role: ColumnRole;
  label: string; // raw header text
  x0: number;
  x1: number;
}

export interface TableCell {
  text: string;
  x0: number;
  x1: number;
  role: ColumnRole | null;
  columnIndex: number | null;
}

export interface TableRow {
  page: number;
  y0: number;
  y1: number;
  cells: TableCell[];
  rawText: string;
}

export interface StatementTable {
  columns: ColumnSpec[];
  headerRow: TableRow | null;
  rows: TableRow[]; // data rows only; header/footer/non-transaction rows removed
  pageCount: number;
  headerConfidence: number;
}

// ---------------- Row-level extraction ----------------

export type DirectionSource =
  | 'columns' // explicit Debit/Credit columns
  | 'suffix' // "450.00 Dr" / "450.00 Cr"
  | 'sign' // leading negative / parentheses
  | 'balance_chain' // resolved via running balance arithmetic
  | 'keyword' // narration keywords (withdrawal, deposit, salary...)
  | 'unknown';

export type RowIssue =
  | 'balance_mismatch'
  | 'direction_uncertain'
  | 'date_invalid'
  | 'date_missing'
  | 'amount_missing'
  | 'duplicate_row';

export interface StatementRowExtraction {
  row: TableRow;
  dateRaw?: string;
  date?: string; // YYYY-MM-DD
  time: string;
  timestamp: number;
  isDateAmbiguous?: boolean;
  rawDescription: string;
  merchant: string;
  debitPaise?: number;
  creditPaise?: number;
  amountPaise: number;
  balanceAfterPaise?: number;
  referenceNumber?: string;
  type: TransactionType;
  directionSource: DirectionSource;
  confidence: number; // 0..1 row-level
  issues: RowIssue[];
}

export interface BalanceValidationResult {
  openingBalancePaise?: number;
  closingBalancePaise?: number;
  computedClosingPaise?: number; // opening + credits - debits
  documentBalanceOk: boolean | null; // null when opening/closing unavailable
  mismatchPaise?: number;
  mismatchedRowCount: number;
  chainResolvedRows: number; // rows whose direction was resolved/confirmed by the balance chain
}

export interface StatementExtraction {
  kind: ExtractedDocumentKind;
  rows: StatementRowExtraction[];
  balance: BalanceValidationResult;
  documentConfidence: number;
  droppedRowCount: number; // header/footer/non-transaction rows ignored
  pageErrors: DocumentPageError[];
  warnings: string[];
}

export type ExtractedDocumentKind =
  | 'BANK_STATEMENT'
  | 'CREDIT_CARD_STATEMENT'
  | 'INVOICE'
  | 'GENERIC_FINANCIAL_DOCUMENT';

// ---------------- Classifier ----------------

export interface ClassificationSignal {
  name: string;
  weight: number;
  matchCount: number;
}

export interface DocumentClassification {
  kind: DocumentKind;
  confidence: number; // 0..1
  signals: ClassificationSignal[];
  lineCount: number;
  dateRowCount: number; // rows whose first token parses as a date
  amountTokenCount: number;
}

// ---------------- Pipeline outcome ----------------

export type ScanStage =
  | 'preparing'
  | 'loading_document'
  | 'reading_page'
  | 'ocr_page'
  | 'understanding_layout'
  | 'classifying'
  | 'extracting_transactions'
  | 'validating_balances'
  | 'checking_duplicates'
  | 'complete'
  | 'error';

export interface ScanProgress {
  stage: ScanStage;
  message: string;
  /** Real, derived progress only (pages done / pages total). Never fabricated. */
  progress: number; // 0..1, -1 when unknown
  pageIndex?: number;
  pageCount?: number;
}

export interface DocumentScanError {
  code: DocumentErrorCode;
  message: string; // user-friendly
  technical?: string; // DEV diagnostics only
  canRetry: boolean;
}

export interface ReceiptScanOutcome {
  kind: 'receipt_like';
  documentKind: DocumentKind;
  classification: DocumentClassification;
  scanned: ScannedDocument;
}

export interface StatementScanOutcome {
  kind: 'statement';
  documentKind: ExtractedDocumentKind;
  classification: DocumentClassification;
  scanned: ScannedDocument;
  parseResult: StatementParseResult;
  summary: StatementParseSummary;
  extraction: StatementExtraction;
}

export interface ErrorScanOutcome {
  kind: 'error';
  error: DocumentScanError;
  classification?: DocumentClassification;
}

export type ScanOutcome = ReceiptScanOutcome | StatementScanOutcome | ErrorScanOutcome;

export type DocumentErrorCode =
  | 'CANCELLED'
  | 'INVALID_IMAGE'
  | 'UNSUPPORTED_FILE'
  | 'PERMISSION_DENIED'
  | 'NATIVE_PLUGIN_UNAVAILABLE'
  | 'MLKIT_FAILURE'
  | 'PDF_EXTRACTION_FAILURE'
  | 'NO_TEXT'
  | 'LOW_CONFIDENCE'
  | 'PARSER_FAILURE'
  | 'TIMEOUT'
  | 'FAILED';

export interface DocumentScanOptions {
  onProgress?: (progress: ScanProgress) => void;
  signal?: AbortSignal;
  /** Force classification hint (e.g. user explicitly imports a "statement"). */
  hint?: 'statement' | 'receipt' | 'auto';
  sourceName?: string;
  /** Native OCR preprocessing mode: screenshots skip grayscale/threshold/rotation. */
  ocrMode?: 'receipt' | 'screenshot';
}
