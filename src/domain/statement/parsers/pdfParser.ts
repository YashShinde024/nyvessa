import { NormalizedStatementTransaction } from '../types';
import { DateNormalizer } from '../dateNormalizer';
import { AmountNormalizer } from '../amountNormalizer';
import { MerchantNormalizer } from '../merchantNormalizer';
import { suggestCategoryForTransaction } from '../../parser/categorySuggester';
import { TransactionType } from '../../../types';

type PdfJsModule = typeof import('pdfjs-dist');
let pdfjsPromise: Promise<PdfJsModule> | null = null;

async function loadPdfjs(): Promise<PdfJsModule> {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const [pdfjsLib, workerUrl] = await Promise.all([
        import('pdfjs-dist'),
        // Bundle the worker locally so PDF parsing works fully offline
        import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
      ]);
      pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl.default;
      return pdfjsLib;
    })();
  }
  return pdfjsPromise;
}

export interface PdfParseResult {
  transactions: NormalizedStatementTransaction[];
  pageCount: number;
  extractedTextSample: string;
}

interface ExtractedTextItem {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export class PdfParser {
  /**
   * Parses text and tabular data from a PDF statement.
   */
  public static async parse(buffer: ArrayBuffer, fileName: string): Promise<PdfParseResult> {
    const pdfjsLib = await loadPdfjs();
    let pdfDocument: Awaited<ReturnType<typeof pdfjsLib.getDocument>['promise']>;
    try {
      const loadingTask = pdfjsLib.getDocument({
        data: new Uint8Array(buffer),
        useSystemFonts: true,
      });
      pdfDocument = await loadingTask.promise;
    } catch (err: any) {
      if (err?.name === 'PasswordException' || /password/i.test(err?.message || '')) {
        throw new Error(
          'This PDF statement is password-protected. Please remove the password or export as CSV/Excel.'
        );
      }
      throw new Error('Could not open PDF file. The file may be corrupted or in an unsupported format.');
    }

    const pageCount = pdfDocument.numPages;
    const allLines: string[] = [];

    for (let p = 1; p <= pageCount; p++) {
      const page = await pdfDocument.getPage(p);
      const textContent = await page.getTextContent();
      const items = textContent.items as any[];

      if (!items || items.length === 0) continue;

      // Group items by Y coordinate (within tolerance of 4 units) to reconstruct lines
      const lineMap = new Map<number, ExtractedTextItem[]>();

      for (const item of items) {
        if (!item.str || !item.str.trim()) continue;
        const y = Math.round(item.transform[5] / 4) * 4;
        const x = item.transform[4];

        if (!lineMap.has(y)) {
          lineMap.set(y, []);
        }
        lineMap.get(y)!.push({
          text: item.str,
          x,
          y,
          width: item.width || 0,
          height: item.height || 0,
        });
      }

      // Sort lines top to bottom (Y descending in PDF coordinates)
      const sortedY = Array.from(lineMap.keys()).sort((a, b) => b - a);

      for (const y of sortedY) {
        const lineItems = lineMap.get(y)!;
        // Sort items left to right
        lineItems.sort((a, b) => a.x - b.x);
        const combinedText = lineItems.map((i) => i.text.trim()).join('   ');
        if (combinedText) {
          allLines.push(combinedText);
        }
      }
    }

    if (allLines.length === 0) {
      throw new Error(
        'Statement could not be read reliably. The PDF appears to be a scanned image without selectable text. Try CSV, Excel, or screenshot capture.'
      );
    }

    const transactions = extractTransactionsFromPdfLines(allLines, fileName);

    if (transactions.length === 0) {
      throw new Error(
        'Statement could not be read reliably. No structured transaction rows were detected. Please try exporting as CSV or Excel.'
      );
    }

    return {
      transactions,
      pageCount,
      extractedTextSample: allLines.slice(0, 10).join('\n'),
    };
  }
}

/**
 * Extracts structured financial transactions from PDF text lines.
 */
function extractTransactionsFromPdfLines(
  lines: string[],
  fileName: string
): NormalizedStatementTransaction[] {
  const transactions: NormalizedStatementTransaction[] = [];

  // Common date regex patterns at start of line:
  // e.g. "12/08/2026", "12-Aug-2026", "2026-08-12", "04 Jan 2026"
  const dateStartRegex = /^(\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}[-/.\s][A-Za-z]{3}[-/.\s]\d{2,4}|\d{4}[-/.]\d{1,2}[-/.]\d{1,2})\b/;

  // Number / amount pattern e.g. "1,24,500.00", "349.00", "85,000", "150.00 Cr", "320.00 Dr"
  const amountPattern = /\b(?:\d{1,3}(?:,\d{2,3})*|\d+)(?:\.\d{1,2})?\s*(?:CR|DR)?\b/gi;

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx].trim();
    if (!line) continue;

    // Check if line starts with a date
    const dateMatch = line.match(dateStartRegex);
    if (!dateMatch) continue;

    const rawDate = dateMatch[1];
    const restOfLine = line.substring(dateMatch[0].length).trim();

    // Skip summary lines
    if (/OPENING BALANCE|CLOSING BALANCE|TOTAL|PAGE \d+|STATEMENT SUMMARY/i.test(restOfLine)) {
      continue;
    }

    // Find all amount-like numbers on this line
    const amountsFound = restOfLine.match(amountPattern) || [];
    if (amountsFound.length === 0) continue;

    // Filter amounts that are pure amounts (skip date fragments / IDs)
    const validAmounts = amountsFound.filter((a) => {
      const cleaned = a.replace(/[^0-9.]/g, '');
      const num = parseFloat(cleaned);
      if (isNaN(num) || num <= 0) return false;
      // Bare 4-digit numbers are ambiguous with years — but only treat them
      // as years when they are standalone (no decimals, no thousands
      // grouping). 2,024.00 and 20,24 are genuine amounts; 2024 alone is not.
      if (!cleaned.includes('.') && !cleaned.includes(',') && num >= 1900 && num <= 2100) {
        return false;
      }
      return true;
    });

    if (validAmounts.length === 0) continue;

    // Typically in Indian bank statements:
    // If 1 amount: it's the txn amount (debit/credit inferred from Dr/Cr or narration)
    // If 2 amounts: [Txn Amount, Balance]
    // If 3 amounts: [Debit, Credit, Balance] or [Withdrawal, Deposit, Balance]
    let txType: TransactionType = 'expense';
    let rawAmount = validAmounts[0];
    let balanceRaw: string | undefined = undefined;

    if (validAmounts.length >= 3) {
      // e.g. Withdrawal (Debit), Deposit (Credit), Balance
      const debitParsed = AmountNormalizer.normalizeAmount(validAmounts[0]);
      const creditParsed = AmountNormalizer.normalizeAmount(validAmounts[1]);

      if (debitParsed.isValid && debitParsed.amountPaise > 0) {
        txType = 'expense';
        rawAmount = validAmounts[0];
      } else if (creditParsed.isValid && creditParsed.amountPaise > 0) {
        txType = 'income';
        rawAmount = validAmounts[1];
      }
      balanceRaw = validAmounts[2];
    } else if (validAmounts.length === 2) {
      rawAmount = validAmounts[0];
      balanceRaw = validAmounts[1];
    }

    const amountRes = AmountNormalizer.normalizeAmount(rawAmount);
    if (!amountRes.isValid || amountRes.amountPaise <= 0) continue;

    if (amountRes.explicitType) {
      txType = amountRes.explicitType;
    } else {
      // Check line for Cr / Dr or Credit / Deposit / Salary keywords
      if (/\b(?:CR|CREDIT|DEPOSIT|SALARY|INTEREST|REFUND|RECVD)\b/i.test(line)) {
        txType = 'income';
      } else if (/\b(?:DR|DEBIT|WITHDRAWAL|PAID|PURCHASE|POS)\b/i.test(line)) {
        txType = 'expense';
      }
    }

    // Extract Narration / Description by stripping amounts and date
    let rawDesc = restOfLine;
    for (const amt of validAmounts) {
      rawDesc = rawDesc.replace(amt, ' ');
    }
    rawDesc = rawDesc.replace(/\s+/g, ' ').trim();

    // Normalize Date
    const dateRes = DateNormalizer.normalizeDate(rawDate);

    // Normalize Merchant & Narration
    const merchantRes = MerchantNormalizer.normalize(rawDesc, txType);
    if (merchantRes.inferredType) {
      txType = merchantRes.inferredType;
    }

    const catSuggestion = suggestCategoryForTransaction({
      merchant: merchantRes.merchant,
      rawText: rawDesc,
      type: txType,
    });

    const balanceRes = AmountNormalizer.normalizeAmount(balanceRaw);
    const txId = `stmt_pdf_${idx}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

    transactions.push({
      id: txId,
      rowIndex: idx,
      sourceFile: fileName,
      amount: amountRes.amountRupees,
      amountPaise: amountRes.amountPaise,
      type: txType,
      merchant: merchantRes.merchant,
      rawDescription: rawDesc,
      date: dateRes.date,
      time: dateRes.time,
      timestamp: dateRes.timestamp,
      isDateAmbiguous: dateRes.isAmbiguous,
      referenceNumber: merchantRes.referenceNumber,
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

  return transactions;
}
