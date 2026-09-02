/**
 * Document pipeline regression tests.
 * Run via: npx tsx scripts/run-document-tests.ts
 *
 * Records actual expected vs extracted — no invented accuracy percentages.
 */

import { classifyDocument } from './classifier';
import { reconstructStatementTable } from './layout';
import { extractStatementRows, buildBalanceValidation } from './statementExtractor';
import {
  TEXT_DOC_FIXTURES,
  MULTIPAGE_STATEMENT_PAGES,
  HINDI_STATEMENT_PAGES,
  MARATHI_STATEMENT_PAGES,
  DIFFICULT_STATEMENT_PAGES,
  buildFixtureDoc,
} from './fixtures';
import { ScannedDocument } from './types';
import { AmountNormalizer } from '../statement/amountNormalizer';
import { DateNormalizer } from '../statement/dateNormalizer';

export interface DocTestResult {
  suite: string;
  name: string;
  passed: boolean;
  message?: string;
  detail?: string;
}

function buildDoc(pagesLines: string[][]): ScannedDocument {
  const lines = pagesLines.flatMap((ls, p) => buildFixtureDoc(ls, p));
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

export function runDocumentTests(): { results: DocTestResult[]; allPassed: boolean } {
  const results: DocTestResult[] = [];

  const test = (suite: string, name: string, fn: () => void) => {
    try {
      fn();
      results.push({ suite, name, passed: true });
    } catch (err) {
      results.push({
        suite,
        name,
        passed: false,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const expect = (cond: unknown, msg: string): void => {
    if (!cond) throw new Error(msg);
  };
  const expectEq = (actual: unknown, expected: unknown, what: string): void => {
    if (String(actual) !== String(expected)) {
      throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    }
  };

  // ---------------- 1. Classifier ----------------
  for (const fixture of TEXT_DOC_FIXTURES) {
    test('Classifier', `classifies ${fixture.id} as ${fixture.kind}`, () => {
      const doc = buildDoc([fixture.lines]);
      const cls = classifyDocument(doc.pages.map((p) => p.lines));
      expectEq(cls.kind, fixture.kind, `classification of ${fixture.id}`);
      expect(cls.signals.length > 0, `no explainable signals for ${fixture.id}`);
    });
  }

  test('Classifier', 'Hindi/Marathi documents do not crash classification', () => {
    const doc = buildDoc([
      [
        'श्री साई रेस्टोरेंट',
        'जीएसटीआईएन: 27AABCS1429B1ZX',
        'Bill No: 1042',
        'Date: 18/08/2026',
        'एकूण रक्कम        704.00',
        'TOTAL PAYABLE     704.00',
      ],
    ]);
    const cls = classifyDocument(doc.pages.map((p) => p.lines));
    expect(['RECEIPT', 'INVOICE', 'GENERIC_FINANCIAL_DOCUMENT'].includes(cls.kind), `unexpected kind ${cls.kind}`);
  });

  // ---------------- 2. Amount parsing ----------------
  const amountCases: Array<[string, number]> = [
    ['₹1,299', 129900],
    ['1,299.00', 129900],
    ['1,29,900.00', 12990000],
    ['Rs 799', 79900],
    ['Rs. 799', 79900],
    ['INR 2,450', 245000],
    ['₹1,00,000.50', 10000050],
    ['450.00 DR', 45000],
    ['85,000.00 CR', 8500000],
    ['(1,500.00)', 150000],
  ];
  for (const [raw, expectedPaise] of amountCases) {
    test('Amount Parser', `parses "${raw}" -> ${expectedPaise / 100}`, () => {
      const res = AmountNormalizer.normalizeAmount(raw);
      expect(res.isValid, `invalid for ${raw}`);
      expectEq(res.amountPaise, expectedPaise, `paise for ${raw}`);
    });
  }

  // ---------------- 3. Date parsing ----------------
  const dateCases: Array<[string, string]> = [
    ['18/08/2026', '2026-08-18'],
    ['18-08-2026', '2026-08-18'],
    ['18.08.2026', '2026-08-18'],
    ['18/08/26', '2026-08-18'],
    ['2026-08-18', '2026-08-18'],
    ['18-AUG-2026', '2026-08-18'],
    ['04 Jan 26', '2026-01-04'],
  ];
  for (const [raw, expected] of dateCases) {
    test('Date Parser', `parses "${raw}" -> ${expected}`, () => {
      const res = DateNormalizer.normalizeDate(raw);
      expect(res.isValid, `invalid for ${raw}`);
      expectEq(res.date, expected, `date for ${raw}`);
    });
  }

  test('Date Parser', 'rejects impossible dates (32/13/2026 falls back invalid/ambiguous)', () => {
    const res = DateNormalizer.normalizeDate('32/13/2026');
    // JS Date parsing: 32/13 is not day/month-valid; normalizer must not silently accept it as a real date
    expect(res.isValid === false || res.isAmbiguous === true, 'impossible date must be flagged');
  });

  // ---------------- 4. Table reconstruction + row extraction ----------------
  test('Statement Extractor', 'separate Debit/Credit/Balance columns', () => {
    const doc = buildDoc([TEXT_DOC_FIXTURES[0].lines]);
    const { table, openingBalance, closingBalance } = reconstructStatementTable(doc);
    expect(table.columns.length >= 3, `expected >=3 columns, got ${table.columns.length}`);
    const roles = table.columns.map((c) => c.role);
    expect(roles.includes('date'), 'date column missing');
    expect(roles.includes('balance'), 'balance column missing');

    const out = extractStatementRows(table, openingBalance, closingBalance);
    expect(out.rows.length === 4, `expected 4 transaction rows, got ${out.rows.length}`);
    expectEq(out.rows[0].type, 'income', 'UPI/SWIGGY row 1: 450 deposit credited');
    expectEq(out.rows[1].type, 'income', 'salary credited');
    expectEq(out.rows[2].type, 'expense', 'AMAZON debit');
    expectEq(out.rows[3].type, 'expense', 'NEFT self transfer debit');
    expectEq(out.rows[1].amountPaise, 8500000, 'salary amount 85,000.00');
    expectEq(out.rows[3].amountPaise, 1000000, 'self transfer 10,000.00');
    expect(out.rows.every((r) => r.balanceAfterPaise !== undefined), 'balance column extracted for all rows');
  });

  test('Statement Extractor', 'multi-page: repeated headers removed, no duplicate rows', () => {
    const doc = buildDoc(MULTIPAGE_STATEMENT_PAGES);
    const { table } = reconstructStatementTable(doc);
    const out = extractStatementRows(table);
    expectEq(out.rows.length, 5, `expected 5 unique rows across 2 pages`);
    const texts = out.rows.map((r) => r.rawDescription);
    const unique = new Set(texts);
    expectEq(unique.size, texts.length, 'no duplicate descriptions across pages');
  });

  test('Statement Extractor', 'balance chain validates opening + credits - debits = closing', () => {
    const doc = buildDoc([TEXT_DOC_FIXTURES[0].lines]);
    const { table, openingBalance, closingBalance } = reconstructStatementTable(doc);
    const out = extractStatementRows(table, openingBalance, closingBalance);
    expectEq(openingBalance, 12100, 'opening balance parsed from Opening Balance line');
    expect(closingBalance !== undefined, 'closing balance present');
    expectEq(out.documentBalanceOk, true, 'document balance must validate');
    expect(out.chainResolvedCount >= 0, 'chain resolved count present');
  });

  test('Statement Extractor', 'mismatched balance does not silently modify values', () => {
    const doc = buildDoc([
      [
        'Statement of Account',
        'Date | Description | Amount | Balance',
        '01/08/2026 | SWIGGY | 500.00 | 1,000.00',
        '02/08/2026 | AMAZON | 200.00 | 999.00',
        'Opening Balance: 1,500.00',
        'Closing Balance: 999.00',
      ],
    ]);
    const { table, openingBalance, closingBalance } = reconstructStatementTable(doc);
    const out = extractStatementRows(table, openingBalance, closingBalance);
    expect(out.rows.length === 2, `two rows kept, got ${out.rows.length}`);
    // opening 1500 - 500 = 1000 (row1 ok), 1000 - 200 = 800 != 999 (row2 mismatch)
    expect(out.balanceMismatchRows >= 1, 'row-level mismatch must be flagged');
    expectEq(out.rows[1].balanceAfterPaise, 99900, 'balance value NOT modified to force the match');
    expectEq(out.documentBalanceOk, false, 'document-level balance flagged');
  });

  test('Statement Extractor', 'Dr/Cr suffix single-amount statements', () => {
    const doc = buildDoc([
      [
        'Bank Statement',
        'Txn Date | Narration | Amount',
        '01/08/2026 | UPI/SWIGGY | 450.00 Dr',
        '02/08/2026 | SALARY ACME | 85,000.00 Cr',
        '03/08/2026 | AMAZON REFUND | 1,200.00 Cr',
      ],
    ]);
    const { table } = reconstructStatementTable(doc);
    const out = extractStatementRows(table);
    expectEq(out.rows.length, 3, 'three rows');
    expectEq(out.rows[0].type, 'expense', 'Dr suffix = debit');
    expectEq(out.rows[1].type, 'income', 'Cr suffix = credit');
    expectEq(out.rows[2].type, 'income', 'Cr suffix = credit');
  });

  // ---------------- 5. Edge cases ----------------
  test('Statement Extractor', 'negative-sign single-amount statements', () => {
    const doc = buildDoc([
      [
        'Bank Statement',
        'Txn Date | Narration | Amount | Balance',
        '01/08/2026 | UPI SWIGGY | -450.00 | 12,550.00',
        '02/08/2026 | CASH DEPOSIT | 5,000.00 | 17,550.00',
      ],
    ]);
    const { table } = reconstructStatementTable(doc);
    const out = extractStatementRows(table, 13000);
    expectEq(out.rows.length, 2, 'two rows');
    expectEq(out.rows[0].type, 'expense', 'negative = debit');
    expectEq(out.rows[1].type, 'income', 'positive = credit (via balance chain)');
  });
  test('Statement Extractor', 'invoice-number-like tokens are not mistaken for dates', () => {
    const doc = buildDoc([
      [
        'TAX INVOICE',
        'Invoice No: INV/26/4488',
        'Date: 15/08/2026',
        'Total Due: 10,000.00',
      ],
    ]);
    const { table } = reconstructStatementTable(doc);
    expect(table.rows.length <= 2, `invoice header rows should be dropped, got ${table.rows.length}`);
  });

  test('Classifier', 'photo-of-statement OCR lines (degraded, no boxes) still classify', () => {
    const doc = buildDoc([
      [
        'STATEMENT OF ACCOUNT',
        'Txn Date | Narration | Withdrawal | Deposit | Balance',
        '01/08/2026 UPI SWIGGY 450.00 12,550.00',
        '02/08/2026 SALARY 85,000.00 97,550.00',
        '03/08/2026 AMAZON 2,499.00 95,051.00',
      ],
    ]);
    const cls = classifyDocument(doc.pages.map((p) => p.lines));
    expectEq(cls.kind, 'BANK_STATEMENT', 'photographed statement classification');
  });

  // ---------------- 6. Statement language / difficulty coverage ----------------
  test('Statement Extractor', 'Hindi statement rows extracted with Latin numerals intact', () => {
    const doc = buildDoc(HINDI_STATEMENT_PAGES);
    const cls = classifyDocument(doc.pages.map((p) => p.lines));
    expectEq(cls.kind, 'BANK_STATEMENT', 'Hindi statement classification');
    const { table, openingBalance, closingBalance } = reconstructStatementTable(doc);
    const out = extractStatementRows(table, openingBalance, closingBalance);
    expectEq(out.rows.length, 3, `expected 3 rows, got ${out.rows.length}`);
    expectEq(out.rows[0].amountPaise, 45000, 'UPI 450.00 deposit');
    expectEq(out.rows[1].amountPaise, 8500000, 'salary 85,000.00');
    expectEq(out.rows[2].amountPaise, 249900, 'Amazon 2,499.00 debit');
    expectEq(out.rows[0].type, 'income', 'deposit credited');
    expectEq(out.rows[2].type, 'expense', 'Amazon debited');
  });

  test('Statement Extractor', 'Marathi statement rows extracted', () => {
    const doc = buildDoc(MARATHI_STATEMENT_PAGES);
    const { table } = reconstructStatementTable(doc);
    const out = extractStatementRows(table);
    expectEq(out.rows.length, 3, `expected 3 rows, got ${out.rows.length}`);
    expectEq(out.rows[1].amountPaise, 8500000, 'salary amount intact');
  });

  test('Statement Extractor', 'difficult (garbled OCR) statement still reconstructs ledger', () => {
    const doc = buildDoc(DIFFICULT_STATEMENT_PAGES);
    const { table, openingBalance, closingBalance } = reconstructStatementTable(doc);
    expect(table.columns.length >= 3, `garbled headers must still yield columns, got ${table.columns.length}`);
    const out = extractStatementRows(table, openingBalance, closingBalance);
    expectEq(out.rows.length, 3, `expected 3 rows, got ${out.rows.length}`);
    expectEq(out.rows[1].amountPaise, 8500000, 'salary amount recovered from garble');
    // Balance chain: 12100 + 450 + 85000 - 2499 = 95051
    expectEq(out.documentBalanceOk, true, 'garbled statement balance validates');
  });

  test('Statement Extractor', 'wrapped narration continuation merges into prior row', () => {
    const doc = buildDoc([
      [
        'Bank Statement',
        'Txn Date | Narration | Amount | Balance',
        '01/08/2026 | UPI/PVR CINEMAS/mumbai | 620.00 | 9,380.00',
        'booking ref 8891 row G (no amount line — continuation)',
        '02/08/2026 | REFUND PVR | 620.00 | 10,000.00',
      ],
    ]);
    const { table } = reconstructStatementTable(doc);
    const out = extractStatementRows(table);
    expect(out.rows.length === 2, `continuation must not create a row, got ${out.rows.length}`);
  });

  const allPassed = results.every((r) => r.passed);
  return { results, allPassed };
}

export function formatDocumentResults(results: DocTestResult[]): string {
  const lines: string[] = [];
  let passed = 0;
  let failed = 0;
  for (const r of results) {
    if (r.passed) {
      passed++;
      lines.push(`  PASS  [${r.suite}] ${r.name}`);
    } else {
      failed++;
      lines.push(`  FAIL  [${r.suite}] ${r.name}${r.message ? ` — ${r.message}` : ''}`);
    }
  }
  lines.push('');
  lines.push(`Document pipeline: ${passed} passed, ${failed} failed, ${results.length} total`);
  return lines.join('\n');
}

export { buildBalanceValidation };
