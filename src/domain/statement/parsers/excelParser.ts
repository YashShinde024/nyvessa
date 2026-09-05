import { ColumnMapping, NormalizedStatementTransaction, SheetInfo } from '../types';
import { DateNormalizer } from '../dateNormalizer';
import { AmountNormalizer } from '../amountNormalizer';
import { MerchantNormalizer } from '../merchantNormalizer';
import { suggestCategoryForTransaction } from '../../parser/categorySuggester';
import { detectCsvColumns } from './csvParser';
import { TransactionType } from '../../../types';

type XLSXModule = typeof import('xlsx');
let xlsxModulePromise: Promise<XLSXModule> | null = null;
function loadXLSX(): Promise<XLSXModule> {
  if (!xlsxModulePromise) {
    xlsxModulePromise = import('xlsx');
  }
  return xlsxModulePromise;
}

export interface ExcelParseResult {
  transactions: NormalizedStatementTransaction[];
  sheets: SheetInfo[];
  selectedSheet: string;
  detectedColumns: ColumnMapping;
  rawHeaders: string[];
  sampleRows: Record<string, string | number>[];
  requiresMapping: boolean;
}

export class ExcelParser {
  /**
   * Inspects and lists all worksheets in an Excel file (.xlsx, .xls).
   */
  public static async inspectSheets(
    buffer: ArrayBuffer,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    workbook?: { SheetNames: string[]; Sheets: Record<string, any> }
  ): Promise<SheetInfo[]> {
    const XLSX = await loadXLSX();
    const wb = workbook ?? XLSX.read(buffer, { type: 'array', cellDates: true });
    const sheetInfos: SheetInfo[] = [];

    for (const sheetName of wb.SheetNames) {
      const sheet = wb.Sheets[sheetName];
      if (!sheet) continue;

      const rawData: (string | number)[][] = XLSX.utils.sheet_to_json(sheet, {
        header: 1,
        blankrows: false,
        raw: false,
      });

      const rowCount = rawData.length;
      let columnNames: string[] = [];
      let isLikelyStatement = false;

      if (rowCount > 0) {
        // Find possible header row
        for (let i = 0; i < Math.min(rawData.length, 20); i++) {
          const row = rawData[i];
          if (!row || row.length < 2) continue;

          const rowStr = row.map((c) => String(c || '').toLowerCase());
          const hasDate = rowStr.some((c) => /date|txn/i.test(c));
          const hasAmount = rowStr.some((c) => /debit|credit|amount|withdrawal|deposit/i.test(c));

          if (hasDate && hasAmount) {
            columnNames = row.map((c) => String(c || '').trim());
            isLikelyStatement = true;
            break;
          }
        }

        if (columnNames.length === 0 && rawData[0]) {
          columnNames = rawData[0].map((c) => String(c || '').trim());
        }
      }

      sheetInfos.push({
        name: sheetName,
        rowCount,
        columnNames,
        isLikelyStatement,
      });
    }

    return sheetInfos;
  }

  /**
   * Parses a specific or default sheet from an Excel file into normalized transactions.
   */
  public static async parse(
    buffer: ArrayBuffer,
    fileName: string,
    targetSheetName?: string,
    customMapping?: ColumnMapping,
    onProgress?: (current: number, total: number) => void
  ): Promise<ExcelParseResult> {
    const XLSX = await loadXLSX();
    // Single parse: reuse workbook for sheet inspection (was parsed twice).
    const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
    const sheetInfos = await this.inspectSheets(buffer, workbook);

    if (sheetInfos.length === 0) {
      throw new Error('No worksheets found in this Excel workbook.');
    }

    // Select sheet: specified -> first likely statement sheet -> first sheet
    let chosenSheetName = targetSheetName;
    if (!chosenSheetName || !workbook.Sheets[chosenSheetName]) {
      const likely = sheetInfos.find((s) => s.isLikelyStatement);
      chosenSheetName = likely ? likely.name : sheetInfos[0].name;
    }

    const sheet = workbook.Sheets[chosenSheetName];
    if (!sheet) {
      throw new Error(`Worksheet "${chosenSheetName}" could not be opened.`);
    }

    const rawRows: (string | number)[][] = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      blankrows: false,
      raw: false,
    });

    if (!rawRows || rawRows.length === 0) {
      throw new Error(`Worksheet "${chosenSheetName}" contains no data rows.`);
    }

    // 1. Locate header row
    const { headerIndex, headers } = findExcelHeaderRow(rawRows);
    if (headerIndex === -1 || headers.length === 0) {
      throw new Error('Could not identify table headers in the chosen worksheet.');
    }

    const mapping = customMapping || detectCsvColumns(headers);
    const dataRows = rawRows.slice(headerIndex + 1);
    const transactions: NormalizedStatementTransaction[] = [];
    const sampleRows: Record<string, string | number>[] = [];

    const dateColIdx = headers.findIndex((h) => cleanHeader(h) === cleanHeader(mapping.dateColumn));
    const descColIdx = headers.findIndex((h) => cleanHeader(h) === cleanHeader(mapping.descriptionColumn));
    const debitColIdx = mapping.debitColumn
      ? headers.findIndex((h) => cleanHeader(h) === cleanHeader(mapping.debitColumn!))
      : -1;
    const creditColIdx = mapping.creditColumn
      ? headers.findIndex((h) => cleanHeader(h) === cleanHeader(mapping.creditColumn!))
      : -1;
    const amountColIdx = mapping.amountColumn
      ? headers.findIndex((h) => cleanHeader(h) === cleanHeader(mapping.amountColumn!))
      : -1;
    const typeColIdx = mapping.typeColumn
      ? headers.findIndex((h) => cleanHeader(h) === cleanHeader(mapping.typeColumn!))
      : -1;
    const refColIdx = mapping.referenceColumn
      ? headers.findIndex((h) => cleanHeader(h) === cleanHeader(mapping.referenceColumn!))
      : -1;
    const balanceColIdx = mapping.balanceColumn
      ? headers.findIndex((h) => cleanHeader(h) === cleanHeader(mapping.balanceColumn!))
      : -1;

    for (let rIdx = 0; rIdx < dataRows.length; rIdx++) {
      if (onProgress && (rIdx % 200 === 0 || rIdx === dataRows.length - 1)) {
        onProgress(rIdx + 1, dataRows.length);
      }
      const row = dataRows[rIdx];
      if (!row || row.length === 0 || row.every((c) => c === null || c === undefined || String(c).trim() === '')) {
        continue;
      }

      const rawDate = dateColIdx >= 0 ? row[dateColIdx] : '';
      const rawDesc = descColIdx >= 0 ? String(row[descColIdx] || '') : '';
      const rawDebit = debitColIdx >= 0 ? row[debitColIdx] : '';
      const rawCredit = creditColIdx >= 0 ? row[creditColIdx] : '';
      const rawAmount = amountColIdx >= 0 ? row[amountColIdx] : '';
      const rawType = typeColIdx >= 0 ? String(row[typeColIdx] || '') : '';
      const rawRef = refColIdx >= 0 ? String(row[refColIdx] || '') : '';
      const rawBalance = balanceColIdx >= 0 ? row[balanceColIdx] : '';

      // Skip summary / subtotal rows
      if (
        /TOTAL|SUBTOTAL|OPENING BALANCE|CLOSING BALANCE|BROUGHT FORWARD|CARRIED FORWARD/i.test(
          rawDesc || ''
        )
      ) {
        continue;
      }

      // Normalize Date
      const dateRes = DateNormalizer.normalizeDate(rawDate);
      if (!dateRes.isValid && !rawDate) {
        continue;
      }

      // Determine Amount & Type
      let txType: TransactionType = 'expense';
      let amountRupees = 0;
      let amountPaise = 0;

      if (debitColIdx >= 0 || creditColIdx >= 0) {
        const debitRes = AmountNormalizer.normalizeAmount(rawDebit);
        const creditRes = AmountNormalizer.normalizeAmount(rawCredit);

        if (debitRes.isValid && debitRes.amountPaise > 0) {
          txType = 'expense';
          amountRupees = debitRes.amountRupees;
          amountPaise = debitRes.amountPaise;
        } else if (creditRes.isValid && creditRes.amountPaise > 0) {
          txType = 'income';
          amountRupees = creditRes.amountRupees;
          amountPaise = creditRes.amountPaise;
        }
      } else if (amountColIdx >= 0) {
        const amountRes = AmountNormalizer.normalizeAmount(rawAmount);
        if (amountRes.isValid) {
          amountRupees = amountRes.amountRupees;
          amountPaise = amountRes.amountPaise;

          if (amountRes.explicitType) {
            txType = amountRes.explicitType;
          } else if (rawType) {
            if (/CR|CREDIT|DEPOSIT|IN/i.test(rawType)) txType = 'income';
            else if (/DR|DEBIT|WITHDRAWAL|OUT/i.test(rawType)) txType = 'expense';
          }
        }
      }

      if (amountPaise <= 0) continue;

      // Normalize Merchant & Narration
      const merchantRes = MerchantNormalizer.normalize(rawDesc, txType);
      if (merchantRes.inferredType) {
        txType = merchantRes.inferredType;
      }

      const finalRef = rawRef ? rawRef.trim() : merchantRes.referenceNumber;

      // Suggest Category
      const catSuggestion = suggestCategoryForTransaction({
        merchant: merchantRes.merchant,
        rawText: rawDesc,
        type: txType,
      });

      const balanceRes = AmountNormalizer.normalizeAmount(rawBalance);

      if (sampleRows.length < 5) {
        const sampleObj: Record<string, string | number> = {};
        headers.forEach((h, i) => {
          sampleObj[h] = row[i] !== undefined ? String(row[i]) : '';
        });
        sampleRows.push(sampleObj);
      }

      const txId = `stmt_xls_${rIdx}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

      transactions.push({
        id: txId,
        rowIndex: rIdx,
        sourceFile: fileName,
        sheetName: chosenSheetName,
        amount: amountRupees,
        amountPaise,
        type: txType,
        merchant: merchantRes.merchant,
        rawDescription: rawDesc,
        date: dateRes.date,
        time: dateRes.time,
        timestamp: dateRes.timestamp,
        isDateAmbiguous: dateRes.isAmbiguous,
        referenceNumber: finalRef,
        balanceAfter: balanceRes.isValid ? balanceRes.amountRupees : undefined,
        balanceAfterPaise: balanceRes.isValid ? balanceRes.amountPaise : undefined,
        categoryId: catSuggestion.categoryId,
        subcategoryId: catSuggestion.subcategoryId,
        categoryName: catSuggestion.categoryName,
        paymentMethod: merchantRes.paymentMethod,
        isTransferSuspect: merchantRes.isTransferSuspect,
        transferReason: merchantRes.transferReason,
        duplicateStatus: 'new',
        duplicateScore: 0,
        selected: true,
      });
    }

    const requiresMapping =
      !mapping.dateColumn || !mapping.descriptionColumn || (!mapping.debitColumn && !mapping.amountColumn);

    return {
      transactions,
      sheets: sheetInfos,
      selectedSheet: chosenSheetName,
      detectedColumns: mapping,
      rawHeaders: headers,
      sampleRows,
      requiresMapping,
    };
  }
}

function cleanHeader(h: string): string {
  return (h || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function findExcelHeaderRow(rows: (string | number)[][]): { headerIndex: number; headers: string[] } {
  for (let i = 0; i < Math.min(rows.length, 25); i++) {
    const row = rows[i];
    if (!row || row.length < 2) continue;

    const rowClean = row.map((c) => cleanHeader(String(c || '')));
    const hasDate = rowClean.some((c) => /^(date|txndate|transactiondate|valuedate|postingdate)$/.test(c));
    const hasDesc = rowClean.some((c) => /^(narration|description|particulars|details|remarks)$/.test(c));
    const hasAmount = rowClean.some((c) => /^(debit|withdrawal|credit|deposit|amount|balance)$/.test(c));

    if (hasDate && (hasDesc || hasAmount)) {
      return {
        headerIndex: i,
        headers: row.map((c) => String(c || '').trim()),
      };
    }
  }

  return {
    headerIndex: 0,
    headers: (rows[0] || []).map((c) => String(c || '').trim()),
  };
}
