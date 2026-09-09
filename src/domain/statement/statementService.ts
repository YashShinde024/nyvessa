import { FileValidator } from './fileValidator';
import { DuplicateDetector } from './duplicateDetector';
import {
  ColumnMapping,
  NormalizedStatementTransaction,
  StatementParseResult,
  StatementParseSummary,
  StatementFileType,
} from './types';
import { TransactionRepository } from '../../database/repositories/TransactionRepository';
import { Transaction } from '../../types';
import { MerchantIdentity } from '../../finance/categorization/merchantIdentity';

export class StatementService {
  /**
   * Complete local pipeline:
   * File -> Validate -> Parse -> Normalize -> Category Rules -> Duplicate Evaluation -> Summary
   */
  public static async processStatementFile(
    file: File,
    options?: {
      targetSheet?: string;
      customMapping?: ColumnMapping;
      onProgress?: (current: number, total: number, stage: string) => void;
    }
  ): Promise<StatementParseResult> {
    // 1. File Validation & Format Detection
    const validation = await FileValidator.validateFile(file);
    if (!validation.valid || validation.fileType === 'unknown') {
      return {
        success: false,
        fileName: file?.name || 'unknown',
        fileType: 'unknown',
        fileSizeBytes: file?.size || 0,
        transactions: [],
        summary: createEmptySummary(),
        error: validation.error || 'Unsupported statement format.',
      };
    }

    const fileType = validation.fileType;
    const fileName = file.name;
    const fileSizeBytes = file.size;

    try {
      let rawTransactions: NormalizedStatementTransaction[] = [];
      let sheets: any[] | undefined = undefined;
      let selectedSheet: string | undefined = undefined;
      let detectedColumns: ColumnMapping | undefined = undefined;
      let rawHeaders: string[] | undefined = undefined;
      let sampleRows: Record<string, string | number>[] | undefined = undefined;
      let requiresColumnMapping = false;

      // 2. Dispatch to specific format parser (parsers are lazy-loaded to keep startup light)
      if (fileType === 'csv') {
        options?.onProgress?.(5, 100, 'Reading CSV');
        const text = await file.text();
        const { CsvParser } = await import('./parsers/csvParser');
        const csvRes = await CsvParser.parse(text, fileName, options?.customMapping);
        rawTransactions = csvRes.transactions;
        detectedColumns = csvRes.detectedColumns;
        rawHeaders = csvRes.rawHeaders;
        sampleRows = csvRes.sampleRows;
        requiresColumnMapping = csvRes.requiresMapping;
        options?.onProgress?.(50, 100, 'Normalizing rows');
      } else if (fileType === 'xlsx' || fileType === 'xls') {
        options?.onProgress?.(5, 100, 'Reading workbook');
        const buffer = await file.arrayBuffer();
        const { ExcelParser } = await import('./parsers/excelParser');
        const excelRes = await ExcelParser.parse(
          buffer,
          fileName,
          options?.targetSheet,
          options?.customMapping,
          (c, t) => options?.onProgress?.(5 + Math.round((c / Math.max(1, t)) * 45), 100, 'Parsing sheet')
        );
        rawTransactions = excelRes.transactions;
        sheets = excelRes.sheets;
        selectedSheet = excelRes.selectedSheet;
        detectedColumns = excelRes.detectedColumns;
        rawHeaders = excelRes.rawHeaders;
        sampleRows = excelRes.sampleRows;
        requiresColumnMapping = excelRes.requiresMapping;
      } else if (fileType === 'pdf') {
        const buffer = await file.arrayBuffer();
        const { PdfParser } = await import('./parsers/pdfParser');
        const pdfRes = await PdfParser.parse(buffer, fileName);
        rawTransactions = pdfRes.transactions;
      }

      if (rawTransactions.length === 0) {
        return {
          success: false,
          fileName,
          fileType,
          fileSizeBytes,
          sheets,
          selectedSheet,
          detectedColumns,
          rawHeaders,
          sampleRows,
          transactions: [],
          summary: createEmptySummary(),
          error:
            'No valid transactions were found in this statement. Please check the file format or column mappings.',
        };
      }

      // 3-5. Enrich with learned categories, evaluate duplicates, build summary
      const { result } = await StatementService.processParsedTransactions(rawTransactions, {
        sourceName: fileName,
        fileType,
      }, (c, t) => options?.onProgress?.(50 + Math.round((c / Math.max(1, t)) * 50), 100, 'Checking duplicates'));
      return {
        ...result,
        sheets,
        selectedSheet,
        detectedColumns,
        requiresColumnMapping,
        rawHeaders,
        sampleRows,
      };
    } catch (err: any) {
      if (import.meta.env.DEV) {
        console.error('Error processing statement file:', err?.message || err);
      }
      return {
        success: false,
        fileName,
        fileType,
        fileSizeBytes,
        transactions: [],
        summary: createEmptySummary(),
        error:
          err?.message ||
          'Failed to process statement. The file may be corrupt or encrypted.',
      };
    }
  }

  /**
   * Shared enrichment pipeline used by BOTH file imports and the document
   * scanner (OCR statements): learned category rules, duplicate evaluation
   * against SQLite + intra-batch, and summary generation. Single source of
   * truth so OCR-sourced and file-sourced rows cannot diverge.
   */
  public static async processParsedTransactions(
    rawTransactions: NormalizedStatementTransaction[],
    meta: {
      sourceName: string;
      fileType: StatementFileType;
      documentKind?: string;
      fileSizeBytes?: number;
    },
    onProgress?: (current: number, total: number) => void
  ): Promise<{ result: StatementParseResult }> {
    try {
      // 3. Enrich with learned merchant rules from SQLite
      // Batch the lookups with progress so large statements don't freeze UI.
      for (let i = 0; i < rawTransactions.length; i++) {
        const tx = rawTransactions[i];
        if (tx.merchant) {
          const learnedCat = await TransactionRepository.getLearnedCategory(tx.merchant);
          if (learnedCat) {
            tx.categoryId = learnedCat;
            tx.isCategoryAutoLearned = true;
          }
        }
        if (onProgress && (i % 100 === 0 || i === rawTransactions.length - 1)) {
          onProgress(i + 1, rawTransactions.length);
          // Yield to UI thread every batch so progress paints.
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      // 4. Duplicate Detection — indexed, not O(N*M).
      // Build lookup maps from existing DB once, then evaluate each
      // candidate with hash lookups + bounded merchant similarity.
      const existingDbTransactions = await TransactionRepository.getTransactions();
      const processedTransactions: NormalizedStatementTransaction[] = [];

      const refIndex = new Map<string, number>();
      const paiseDateIndex = new Map<string, number[]>();
      const normRef = (r?: string) => (r ? r.trim().toLowerCase().replace(/[\s\-_./]+/g, '') : '');
      existingDbTransactions.forEach((ex, idx) => {
        const ref = normRef(ex.referenceNumber);
        if (ref) refIndex.set(ref, idx);
        const key = `${ex.amountPaise}|${ex.date}`;
        const arr = paiseDateIndex.get(key);
        if (arr) arr.push(idx);
        else paiseDateIndex.set(key, [idx]);
      });
      const seenRefs = new Set<string>();
      const seenRows = new Set<string>();

      for (let i = 0; i < rawTransactions.length; i++) {
        const tx = rawTransactions[i];
        const dupEval = DuplicateDetector.evaluateIndexed(
          tx,
          existingDbTransactions,
          refIndex,
          paiseDateIndex,
          seenRefs,
          seenRows
        );

        tx.duplicateStatus = dupEval.status;
        tx.duplicateScore = dupEval.score;
        tx.duplicateReason = dupEval.reason;
        tx.matchedExistingTxId = dupEval.matchedExistingTxId;

        // Auto-select non-duplicates by default; leave likely duplicates unselected for user safety
        tx.selected = dupEval.status === 'new';

        processedTransactions.push(tx);
        // Track intra-batch keys for subsequent rows.
        const r = normRef(tx.referenceNumber);
        if (r) seenRefs.add(r);
        seenRows.add(`${tx.amountPaise}|${tx.date}|${MerchantIdentity.normalize(tx.merchant)}`);
        if (onProgress && (i % 100 === 0 || i === rawTransactions.length - 1)) {
          onProgress(i + 1, rawTransactions.length);
          if (i % 500 === 0) await new Promise((r2) => setTimeout(r2, 0));
        }
      }

      // 5. Generate Summary
      const summary = computeSummary(processedTransactions);

      const result: StatementParseResult = {
        success: true,
        fileName: meta.sourceName,
        fileType: meta.fileType,
        fileSizeBytes: meta.fileSizeBytes ?? 0,
        transactions: processedTransactions,
        summary,
        documentKind: meta.documentKind,
      };
      return { result };
    } catch (err: any) {
      if (import.meta.env.DEV) {
        console.error('Error enriching parsed statement transactions:', err?.message || err);
      }
      return {
        result: {
          success: false,
          fileName: meta.sourceName,
          fileType: meta.fileType,
          fileSizeBytes: meta.fileSizeBytes ?? 0,
          transactions: [],
          summary: createEmptySummary(),
          error: err?.message || 'Failed to process statement transactions.',
        },
      };
    }
  }

  /**
   * Reparses an Excel file with a different worksheet selected.
   */
  public static async switchSheet(
    file: File,
    sheetName: string,
    customMapping?: ColumnMapping
  ): Promise<StatementParseResult> {
    return this.processStatementFile(file, { targetSheet: sheetName, customMapping });
  }

  /**
   * Reparses with custom user-configured column mappings.
   */
  public static async applyCustomMapping(
    file: File,
    mapping: ColumnMapping,
    sheetName?: string
  ): Promise<StatementParseResult> {
    return this.processStatementFile(file, { targetSheet: sheetName, customMapping: mapping });
  }

  /**
   * Performs bulk insertion into SQLite with progress reporting.
   */
  public static async importToDatabase(
    transactions: NormalizedStatementTransaction[],
    targetAccountId: string,
    onProgress?: (current: number, total: number) => void
  ): Promise<{ importedCount: number; errorCount: number }> {
    const selected = transactions.filter((t) => t.selected);
    if (selected.length === 0) {
      return { importedCount: 0, errorCount: 0 };
    }

    const txInputs = selected.map((t) => ({
      amount: t.amount,
      amountPaise: t.amountPaise,
      type: t.type,
      merchant: t.merchant,
      categoryId: t.categoryId,
      subcategoryId: t.subcategoryId,
      accountId: targetAccountId,
      paymentMethod: t.paymentMethod,
      date: t.date,
      time: t.time || '12:00',
      timestamp: t.timestamp || new Date(`${t.date}T${t.time || '12:00'}:00`).getTime() || Date.now(),
      referenceNumber: t.referenceNumber,
      notes: t.rawDescription !== t.merchant ? t.rawDescription : undefined,
      source: 'statement' as const,
      rawPayload: JSON.stringify({
        sourceFile: t.sourceFile,
        sheet: t.sheetName,
        balanceAfter: t.balanceAfter,
        rawDescription: t.rawDescription,
        duplicateStatus: t.duplicateStatus,
      }),
    }));

    const result = await TransactionRepository.createTransactionsBatch(txInputs, onProgress);
    return {
      importedCount: result.length,
      errorCount: selected.length - result.length,
    };
  }
}

export function computeSummary(transactions: NormalizedStatementTransaction[]): StatementParseSummary {
  let expensesCount = 0;
  let incomeCount = 0;
  let transfersCount = 0;
  let likelyDuplicatesCount = 0;
  let possibleDuplicatesCount = 0;
  let totalExpensePaise = 0;
  let totalIncomePaise = 0;
  let selectedCount = 0;

  for (const t of (transactions || [])) {
    if (!t) continue;
    if (t.selected) selectedCount++;

    if (t.type === 'expense') {
      expensesCount++;
      totalExpensePaise += t.amountPaise || 0;
    } else if (t.type === 'income') {
      incomeCount++;
      totalIncomePaise += t.amountPaise || 0;
    } else if (t.type === 'transfer') {
      transfersCount++;
    }

    if (t.duplicateStatus === 'likely_duplicate') {
      likelyDuplicatesCount++;
    } else if (t.duplicateStatus === 'possible_duplicate') {
      possibleDuplicatesCount++;
    }
  }

  return {
    totalFound: transactions.length,
    selectedCount,
    expensesCount,
    incomeCount,
    transfersCount,
    duplicatesCount: likelyDuplicatesCount + possibleDuplicatesCount,
    likelyDuplicatesCount,
    possibleDuplicatesCount,
    totalExpensePaise,
    totalIncomePaise,
    totalExpenseRupees: totalExpensePaise / 100,
    totalIncomeRupees: totalIncomePaise / 100,
  };
}

function createEmptySummary(): StatementParseSummary {
  return {
    totalFound: 0,
    selectedCount: 0,
    expensesCount: 0,
    incomeCount: 0,
    transfersCount: 0,
    duplicatesCount: 0,
    likelyDuplicatesCount: 0,
    possibleDuplicatesCount: 0,
    totalExpensePaise: 0,
    totalIncomePaise: 0,
    totalExpenseRupees: 0,
    totalIncomeRupees: 0,
  };
}
