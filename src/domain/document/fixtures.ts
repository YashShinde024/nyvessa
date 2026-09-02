/**
 * Document pipeline fixtures — synthetic financial documents used by the
 * regression test runner (scripts/run-document-tests.ts). These are DEV
 * fixtures only; they are never rendered in production UI.
 *
 * Text fixtures simulate the layout of positioned text lines so the
 * classifier and table reconstructor are exercised end-to-end.
 */

import { ColumnRole, DocLine, ScannedDocument } from './types';
import { matchHeaderRole } from './layout';

export interface TextDocFixture {
  id: string;
  name: string;
  kind: string;
  lines: string[]; // plain lines (x positions auto-assigned)
}

/**
 * Builds a positioned ScannedDocument from fixture lines.
 *
 * Table lines use "|" column delimiters; the HEADER line's roles are derived
 * from its labels (Date/Description/Withdrawal/Deposit/Amount/Balance) and
 * data rows are positionally aligned to them — mirroring how real positioned
 * text behaves.
 */
const COL_X: Record<ColumnRole, number> = {
  date: 0.04,
  description: 0.16,
  debit: 0.5,
  credit: 0.63,
  amount: 0.5,
  balance: 0.76,
  reference: 0.66,
  other: 0.4,
};

function isFixtureHeader(text: string): boolean {
  const parts = text.split('|').map((s) => s.trim()).filter(Boolean);
  if (parts.length < 2) return false;
  let matched = 0;
  for (const p of parts) {
    if (matchHeaderRole(p)) matched += 1;
  }
  return matched >= 2 && !/\d{2}[-/.]\d{2}[-/.]\d{2,4}/.test(parts[0]);
}

export function buildFixtureDoc(lines: string[], page = 0): DocLine[] {
  const out: DocLine[] = [];
  let headerRoles: Array<ColumnRole | null> | null = null;

  lines.forEach((text, i) => {
    if (text.includes('|')) {
      const parts = text.split('|').map((s) => s.trim());
      if (isFixtureHeader(text)) {
        headerRoles = parts.map((p) => (p ? matchHeaderRole(p) : null));
        const cells = parts
          .map((p, idx) => ({ p, idx }))
          .filter(({ p }) => p)
          .map(({ p, idx }) => {
            const role = (headerRoles as Array<ColumnRole | null>)[idx];
            const x0 = role && role !== 'other' ? COL_X[role] : 0.3 + idx * 0.1;
            return { text: p, x0, x1: x0 + Math.max(0.03, 0.012 * p.length) };
          });
        const x0 = Math.min(...cells.map((c) => c.x0));
        const x1 = Math.max(...cells.map((c) => c.x1));
        out.push({ text: cells.map((c) => c.text).join(' '), cells, x0, x1, y0: 0.1 + i * 0.018, y1: 0.1 + i * 0.018 + 0.015, page });
        return;
      }
      if (headerRoles) {
        const cells = parts
          .map((p, idx) => ({ p, idx }))
          .filter(({ p }) => p)
          .map(({ p, idx }) => {
            const role = (headerRoles as Array<ColumnRole | null>)[idx];
            const x0 = role && role !== 'other' ? COL_X[role] : 0.3 + idx * 0.1;
            return { text: p, x0, x1: x0 + Math.max(0.03, 0.012 * p.length) };
          });
        const x0 = Math.min(...cells.map((c) => c.x0));
        const x1 = Math.max(...cells.map((c) => c.x1));
        out.push({ text: cells.map((c) => c.text).join(' '), cells, x0, x1, y0: 0.1 + i * 0.018, y1: 0.1 + i * 0.018 + 0.015, page });
        return;
      }
    }
    // Plain line (receipt/screenshot/metadata): single cell
    out.push({
      text,
      cells: [{ text, x0: 0.04, x1: 0.04 + Math.max(0.03, 0.012 * text.length) }],
      x0: 0.04,
      x1: 0.04 + Math.max(0.03, 0.012 * text.length),
      y0: 0.1 + i * 0.018,
      y1: 0.1 + i * 0.018 + 0.015,
      page,
    });
  });

  return out;
}

export function linesToDocLines(lines: string[], page = 0): DocLine[] {
  return buildFixtureDoc(lines, page);
}

export const TEXT_DOC_FIXTURES: TextDocFixture[] = [
  {
    id: 'bank_statement_hdfc',
    name: 'HDFC-style bank statement',
    kind: 'BANK_STATEMENT',
    lines: [
      'HDFC Bank Limited',
      'Account Statement',
      'Account No: XXXXXXX1234  IFSC: HDFC0000123',
      'Statement Period: 01/08/2026 to 31/08/2026',
      'Opening Balance: 12,100.00',
      'Date | Description | Withdrawal | Deposit | Balance',
      '01/08/2026 | UPI/412890123456/SWIGGY/swiggy@icici | | 450.00 | 12,550.00',
      '02/08/2026 | SALARY ACME CORP | | 85,000.00 | 97,550.00',
      '03/08/2026 | AMAZON PAY INDIA | 2,499.00 | | 95,051.00',
      '05/08/2026 | NEFT/SELF TRANSFER/OWN A/C | 10,000.00 | | 85,051.00',
      'Page 1 of 1',
      'Closing Balance: 85,051.00',
    ],
  },
  {
    id: 'payment_screenshot_gpay',
    name: 'GPay-style payment screenshot',
    kind: 'PAYMENT_SCREENSHOT',
    lines: [
      'Payment successful',
      '₹1,299.00',
      'Paid to Swiggy',
      'Aug 30, 2026, 7:42 PM',
      'UPI transaction ID: 412890123456',
      'Google Pay UPI',
      'Bank: HDFC Bank',
    ],
  },
  {
    id: 'receipt_restaurant',
    name: 'Restaurant receipt',
    kind: 'RECEIPT',
    lines: [
      'SHREE SAI RESTAURANT',
      'GSTIN: 27AABCS1429B1ZX',
      'Bill No: 1042',
      'Date: 18/08/2026 8:45 PM',
      'Item Total           640.00',
      'CGST                 32.00',
      'SGST                 32.00',
      'Sub Total            704.00',
      'TOTAL PAYABLE        704.00',
      'UPI Paid',
      'Thank You Visit Again',
    ],
  },
  {
    id: 'invoice_gst',
    name: 'GST tax invoice',
    kind: 'INVOICE',
    lines: [
      'TAX INVOICE',
      'Acme Traders Pvt Ltd',
      'Invoice No: INV/26/4488',
      'GSTIN: 29AABCM5678K1Z9',
      'Date: 15-08-2026',
      'HSN 8517  QTY 2',
      'CGST 9%        450.00',
      'SGST 9%        450.00',
      'Grand Total    10,000.00',
    ],
  },
];

/** Simulated multi-page statement: page 2 repeats header + continues rows. */
export const MULTIPAGE_STATEMENT_PAGES: string[][] = [
  [
    'HDFC Bank Limited',
    'Account Statement',
    'Account No: XXXXXXX1234',
    'Date | Description | Withdrawal | Deposit | Balance',
    '01/08/2026 | UPI/SWIGGY/swiggy@icici | | 450.00 | 12,550.00',
    '02/08/2026 | SALARY ACME CORP | | 85,000.00 | 97,550.00',
    '03/08/2026 | AMAZON PAY | 2,499.00 | | 95,051.00',
    'Page 1 of 2',
  ],
  [
    'HDFC Bank Limited',
    'Account Statement',
    'Account No: XXXXXXX1234',
    'Date | Description | Withdrawal | Deposit | Balance',
    '04/08/2026 | JIO RECHARGE | 399.00 | | 94,652.00',
    '05/08/2026 | NEFT SELF TRANSFER | 10,000.00 | | 84,652.00',
    'Page 2 of 2',
    'Closing Balance: 84,652.00',
  ],
];

/** Devanagari (Hindi) statement — mixed-script narrations with Latin numerals. */
export const HINDI_STATEMENT_PAGES: string[][] = [
  [
    'एचडीएफसी बैंक लिमिटेड',
    'खाता विवरण (Account Statement)',
    'खाता संख्या: XXXXXXX1234',
    'Date | Description | Withdrawal | Deposit | Balance',
    '01/08/2026 | यूपीआई/स्विगी/swiggy@icici | | 450.00 | 12,550.00',
    '02/08/2026 | वेतन एसीएमई कॉर्प | | 85,000.00 | 97,550.00',
    '03/08/2026 | अमेज़न पे इंडिया | 2,499.00 | | 95,051.00',
    'पृष्ठ 1 / 1',
    'अंतिम शेष (Closing Balance): 95,051.00',
  ],
];

/** Marathi statement — Devanagari narration variants. */
export const MARATHI_STATEMENT_PAGES: string[][] = [
  [
    'एचडीएफसी बँक लिमिटेड',
    'खाते विवरण (Statement of Account)',
    'खाते क्रमांक: XXXXXXX1234',
    'Date | Description | Withdrawal | Deposit | Balance',
    '01/08/2026 | यूपीआय/स्विगी swiggy@icici | | 450.00 | 12,550.00',
    '02/08/2026 | पगार एसीएमई कॉर्प | | 85,000.00 | 97,550.00',
    '03/08/2026 | ॲमेझॉन पे इंडिया | 2,499.00 | | 95,051.00',
    'Closing Balance: 95,051.00',
  ],
];

/**
 * Difficult statement: OCR-style garble (skewed thermal/photographed pages)
 * — misspelled headers ("Batance", "Cred1t"), dropped separators, noise.
 * The pipeline must still recover the ledger structure deterministically.
 */
export const DIFFICULT_STATEMENT_PAGES: string[][] = [
  [
    'STATEMENT 0F ACCOUNT',
    'Acc0unt N0: XXXXXXX1234  IFSC HDEO000123',
    'Opening Batance: 12,100.00',
    'Txn Date | Narration | Withdrawat | Deposit | Batance',
    '01/08/2026 | UP1/SWIGGY/swiggy@icici | | 450.00 | 12,550.00',
    '02/08/2026 | SALARY ACME C0RP | | 85,000.00 | 97,550.00',
    '03/08/2026 | AMAZ0N PAY INDIA | 2,499.00 | | 95,051.00',
    'Page 1 of 1',
    'Closing Balance: 95,051.00',
  ],
];

export function buildDocFromFixture(fixture: TextDocFixture): DocLine[] {
  return linesToDocLines(fixture.lines);
}

export function buildDocFromPages(pages: string[][]): DocLine[] {
  return pages.flatMap((lines, p) => linesToDocLines(lines, p));
}

/** Groups flat DocLines into a ScannedDocument keyed by page index. */
export function toScannedDocument(lines: DocLine[]): ScannedDocument {
  const pageIndexes = Array.from(new Set(lines.map((l) => l.page))).sort((a, b) => a - b);
  const pages = pageIndexes.map((index) => {
    const pageLines = lines.filter((l) => l.page === index);
    return {
      index,
      lines: pageLines,
      source: 'text' as const,
      lineCount: pageLines.length,
      charCount: pageLines.reduce((n, l) => n + l.text.length, 0),
    };
  });
  return {
    pages,
    pageCount: pages.length,
    ocrPageCount: 0,
    textPageCount: pages.length,
    allLines: lines,
    rawText: lines.map((l) => l.text).join('\n'),
    pageErrors: [],
    processingMs: 0,
  };
}
