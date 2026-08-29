import { ColumnMapping, NormalizedStatementTransaction } from '../types';
import { DateNormalizer } from '../dateNormalizer';
import { AmountNormalizer } from '../amountNormalizer';
import { MerchantNormalizer } from '../merchantNormalizer';
import { suggestCategoryForTransaction } from '../../parser/categorySuggester';
import { TransactionType } from '../../../types';

export interface CsvParseResult {
  transactions: NormalizedStatementTransaction[];
  detectedColumns: ColumnMapping;
  rawHeaders: string[];
  sampleRows: Record<string, string | number>[];
  requiresMapping: boolean;
}

export class CsvParser {
  /**
   * Parses raw CSV text or File into normalized statement transactions.
   */
  public static async parse(
    csvText: string,
    fileName: string,
    customMapping?: ColumnMapping
  ): Promise<CsvParseResult> {
    // Lazy-load papaparse so it stays out of the startup bundle
    const { default: Papa } = await import('papaparse');
    const parsed = Papa.parse<string[]>(csvText.trim(), {
      header: false,
      skipEmptyLines: true,
      dynamicTyping: false,
    });

    const rawRows = (parsed.data as unknown) as string[][];
    if (!rawRows || rawRows.length === 0) {
      throw new Error('CSV statement contains no readable data.');
    }

    // 1. Locate the header row index (skip bank header preambles)
    const { headerIndex, headers } = findHeaderRow(rawRows);
    if (headerIndex === -1 || headers.length === 0) {
      throw new Error('Could not identify table headers in the CSV file. Please check column format.');
    }

    // 2. Detect column mappings if not explicitly provided
    const mapping = customMapping || detectCsvColumns(headers);

    // 3. Extract and normalize rows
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
      const row = dataRows[rIdx];
      if (!row || row.length === 0 || row.every((c) => !c || !c.trim())) continue;

      const rawDate = dateColIdx >= 0 ? row[dateColIdx] : '';
      const rawDesc = descColIdx >= 0 ? row[descColIdx] : '';
      const rawDebit = debitColIdx >= 0 ? row[debitColIdx] : '';
      const rawCredit = creditColIdx >= 0 ? row[creditColIdx] : '';
      const rawAmount = amountColIdx >= 0 ? row[amountColIdx] : '';
      const rawType = typeColIdx >= 0 ? row[typeColIdx] : '';
      const rawRef = refColIdx >= 0 ? row[refColIdx] : '';
      const rawBalance = balanceColIdx >= 0 ? row[balanceColIdx] : '';

      // Skip summary / subtotal rows
      if (
        /TOTAL|SUBTOTAL|OPENING BALANCE|CLOSING BALANCE|BROUGHT FORWARD|CARRIED FORWARD/i.test(
          rawDesc || ''
        )
      ) {
        continue;
      }

      // 1. Normalize Date
      const dateRes = DateNormalizer.normalizeDate(rawDate);
      if (!dateRes.isValid && !rawDate) {
        continue; // Skip lines with no valid date
      }

      // 2. Determine Amount & Transaction Type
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

      if (amountPaise <= 0) {
        continue; // Skip lines with no amount
      }

      // 3. Normalize Merchant & Narration
      const merchantRes = MerchantNormalizer.normalize(rawDesc, txType);
      if (merchantRes.inferredType) {
        txType = merchantRes.inferredType;
      }

      const finalRef = rawRef ? String(rawRef).trim() : merchantRes.referenceNumber;

      // 4. Suggest Category
      const catSuggestion = suggestCategoryForTransaction({
        merchant: merchantRes.merchant,
        rawText: rawDesc,
        type: txType,
      });

      // 5. Balance Normalization
      const balanceRes = AmountNormalizer.normalizeAmount(rawBalance);

      // Record sample row for mapping preview
      if (sampleRows.length < 5) {
        const sampleObj: Record<string, string | number> = {};
        headers.forEach((h, i) => {
          sampleObj[h] = row[i] || '';
        });
        sampleRows.push(sampleObj);
      }

      const txId = `stmt_csv_${rIdx}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

      transactions.push({
        id: txId,
        rowIndex: rIdx,
        sourceFile: fileName,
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

    const requiresMapping = !mapping.dateColumn || !mapping.descriptionColumn || (!mapping.debitColumn && !mapping.amountColumn);

    return {
      transactions,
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

function findHeaderRow(rows: string[][]): { headerIndex: number; headers: string[] } {
  for (let i = 0; i < Math.min(rows.length, 25); i++) {
    const row = rows[i];
    if (!row || row.length < 2) continue;

    const rowClean = row.map(cleanHeader);
    const hasDate = rowClean.some((c) => /^(date|txndate|transactiondate|valuedate|postingdate|transdate)$/.test(c));
    const hasDesc = rowClean.some((c) => /^(narration|description|particulars|details|remarks|transactiondetails)$/.test(c));
    const hasAmount = rowClean.some((c) => /^(debit|withdrawal|credit|deposit|amount|dramount|cramount|balance)$/.test(c));

    if (hasDate && (hasDesc || hasAmount)) {
      return {
        headerIndex: i,
        headers: row.map((c) => (c || '').trim()),
      };
    }
  }

  // Fallback to first row
  return {
    headerIndex: 0,
    headers: (rows[0] || []).map((c) => (c || '').trim()),
  };
}

export function detectCsvColumns(headers: string[]): ColumnMapping {
  let dateColumn = '';
  let descriptionColumn = '';
  let debitColumn: string | undefined = undefined;
  let creditColumn: string | undefined = undefined;
  let amountColumn: string | undefined = undefined;
  let typeColumn: string | undefined = undefined;
  let referenceColumn: string | undefined = undefined;
  let balanceColumn: string | undefined = undefined;

  for (const h of headers) {
    const c = cleanHeader(h);

    if (!dateColumn && /^(date|txndate|transactiondate|valuedate|postingdate|transdate)$/.test(c)) {
      dateColumn = h;
    } else if (!descriptionColumn && /^(narration|description|particulars|details|remarks|transactiondetails|beneficiary)$/.test(c)) {
      descriptionColumn = h;
    } else if (!debitColumn && /^(debit|withdrawal|withdrawals|dr|dramount|debitamount|debitinr|paidout)$/.test(c)) {
      debitColumn = h;
    } else if (!creditColumn && /^(credit|deposit|deposits|cr|cramount|creditamount|creditinr|received)$/.test(c)) {
      creditColumn = h;
    } else if (!amountColumn && /^(amount|txnamount|transactionamount|netamount|totalamount)$/.test(c)) {
      amountColumn = h;
    } else if (!typeColumn && /^(type|txntype|drcr|crdr|dc|trantype)$/.test(c)) {
      typeColumn = h;
    } else if (!referenceColumn && /^(chqrefno|refno|reference|ref|utr|rrn|chequeno|txnid|transactionid|refid)$/.test(c)) {
      referenceColumn = h;
    } else if (!balanceColumn && /^(balance|closingbalance|runningbalance|availbalance|bal)$/.test(c)) {
      balanceColumn = h;
    }
  }

  // Fallbacks if not exact match
  if (!dateColumn) {
    const found = headers.find((h) => /date/i.test(h));
    if (found) dateColumn = found;
  }
  if (!descriptionColumn) {
    const found = headers.find((h) => /desc|narrat|detail|particular/i.test(h));
    if (found) descriptionColumn = found;
  }

  const signConvention = debitColumn && creditColumn ? 'separate_columns' : 'signed_positive_credit';

  return {
    dateColumn,
    descriptionColumn,
    debitColumn,
    creditColumn,
    amountColumn,
    typeColumn,
    referenceColumn,
    balanceColumn,
    signConvention,
  };
}
