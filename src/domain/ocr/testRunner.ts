import { OCR_FIXTURES, OcrFixture } from './fixtures';
import { normalizeOcrText } from './ocrNormalizer';
import { TransactionParser } from '../parser/transactionParser';

export interface OcrTestResult {
  fixtureId: string;
  fixtureName: string;
  passed: boolean;
  durationMs: number;
  extracted: {
    amount: number;
    merchant: string;
    type?: string;
    categoryId?: string;
    referenceNumber?: string;
    paymentApp?: string;
    bank?: string;
  };
  expected: OcrFixture['expected'];
  errors: string[];
}

export interface OcrSuiteSummary {
  total: number;
  passed: number;
  failed: number;
  durationMs: number;
  results: OcrTestResult[];
}

export async function runOcrTestSuite(): Promise<OcrSuiteSummary> {
  const suiteStartTime = performance.now();
  const results: OcrTestResult[] = [];

  for (const fixture of OCR_FIXTURES) {
    const testStart = performance.now();
    const errors: string[] = [];

    // 1. Normalize OCR text
    const { normalizedText } = normalizeOcrText(fixture.rawOcrText);

    // 2. Parse transaction
    const parsed = await TransactionParser.parse(normalizedText);

    // 3. Verify Amount
    if (parsed.amount !== fixture.expected.amount) {
      errors.push(`Amount mismatch: expected ₹${fixture.expected.amount}, got ₹${parsed.amount}`);
    }

    // 4. Verify Merchant (fuzzy/substring or lowercase)
    const expectedMerch = fixture.expected.merchant.toLowerCase();
    const actualMerch = parsed.merchant.toLowerCase();
    if (!actualMerch.includes(expectedMerch) && !expectedMerch.includes(actualMerch)) {
      errors.push(`Merchant mismatch: expected "${fixture.expected.merchant}", got "${parsed.merchant}"`);
    }

    // 5. Verify Transaction Type if defined
    if (fixture.expected.type && parsed.type !== fixture.expected.type) {
      errors.push(`Type mismatch: expected ${fixture.expected.type}, got ${parsed.type}`);
    }

    // 6. Verify Category if defined
    if (fixture.expected.categoryId && parsed.suggestedCategoryId !== fixture.expected.categoryId) {
      errors.push(`Category mismatch: expected ${fixture.expected.categoryId}, got ${parsed.suggestedCategoryId}`);
    }

    // 7. Verify Reference Number if defined
    if (fixture.expected.referenceNumber && parsed.referenceNumber !== fixture.expected.referenceNumber) {
      errors.push(`Reference mismatch: expected ${fixture.expected.referenceNumber}, got ${parsed.referenceNumber}`);
    }

    const testDuration = Math.round(performance.now() - testStart);

    results.push({
      fixtureId: fixture.id,
      fixtureName: fixture.name,
      passed: errors.length === 0,
      durationMs: testDuration,
      extracted: {
        amount: parsed.amount,
        merchant: parsed.merchant,
        type: parsed.type,
        categoryId: parsed.suggestedCategoryId,
        referenceNumber: parsed.referenceNumber,
        paymentApp: parsed.paymentApp,
        bank: parsed.bank,
      },
      expected: fixture.expected,
      errors,
    });
  }

  const totalDuration = Math.round(performance.now() - suiteStartTime);
  const passedCount = results.filter((r) => r.passed).length;

  return {
    total: results.length,
    passed: passedCount,
    failed: results.length - passedCount,
    durationMs: totalDuration,
    results,
  };
}
