import { OCR_FIXTURES, OcrFixture } from './fixtures';
import { parseReceipt, ParsedReceipt } from './receiptParser';

export interface OcrTestResult {
  fixtureId: string;
  fixtureName: string;
  scenario: string;
  passed: boolean;
  durationMs: number;
  extracted: {
    amount?: number;
    amountConfidence: number;
    merchant?: string;
    date?: string;
    time?: string;
    paymentMethod?: string;
    referenceNumber?: string;
    gstin?: string;
    invoiceNumber?: string;
    subtotal?: number;
    tax?: number;
    sourceType: string;
    overallConfidence: number;
  };
  expected: OcrFixture['expected'];
  errors: string[];
}

export interface OcrSuiteSummary {
  total: number;
  passed: number;
  failed: number;
  correct: number;
  incorrect: number;
  unknown: number;
  durationMs: number;
  results: OcrTestResult[];
}

function expectMerchantError(parsed: ParsedReceipt, expected?: string): string | null {
  if (!expected) return null;
  if (!parsed.merchant.value) return `Merchant: expected "${expected}", got none`;
  const a = parsed.merchant.value.toLowerCase().replace(/[^a-z]/g, '');
  const b = expected.toLowerCase().replace(/[^a-z]/g, '');
  if (!a.includes(b) && !b.includes(a)) {
    return `Merchant: expected "${expected}", got "${parsed.merchant.value}"`;
  }
  return null;
}

export async function runOcrTestSuite(): Promise<OcrSuiteSummary> {
  const suiteStartTime = performance.now();
  const results: OcrTestResult[] = [];
  let correct = 0;
  let incorrect = 0;
  let unknown = 0;

  for (const fixture of OCR_FIXTURES) {
    const testStart = performance.now();
    const errors: string[] = [];

    const parsed = parseReceipt(fixture.rawOcrText, { ocrConfidence: 0.85 });
    const exp = fixture.expected;

    // Total amount
    if (exp.unknownTotal) {
      if (parsed.total.value !== undefined && parsed.total.confidence > 0.5) {
        errors.push(`Total: expected uncertain/unknown, got ${parsed.total.value} (conf ${parsed.total.confidence.toFixed(2)})`);
      } else if (parsed.total.value === undefined) {
        unknown++;
      }
    } else if (exp.amount !== undefined) {
      if (parsed.total.value === undefined) {
        errors.push('Total: expected a value, got none');
        unknown++;
      } else if (Math.abs(parsed.total.value - exp.amount) > 0.01) {
        errors.push(`Total: expected ${exp.amount}, got ${parsed.total.value}`);
        incorrect++;
      } else {
        correct++;
      }
    }

    const merchantErr = expectMerchantError(parsed, exp.merchant);
    if (merchantErr) errors.push(merchantErr);

    if (exp.date && parsed.date.value !== exp.date) {
      errors.push(`Date: expected ${exp.date}, got ${parsed.date.value ?? 'none'}`);
    }
    if (exp.time && parsed.time.value !== exp.time) {
      errors.push(`Time: expected ${exp.time}, got ${parsed.time.value ?? 'none'}`);
    }
    if (exp.paymentMethod && parsed.paymentMethod.value !== exp.paymentMethod) {
      errors.push(`Payment: expected ${exp.paymentMethod}, got ${parsed.paymentMethod.value ?? 'none'}`);
    }
    if (exp.paymentApp && parsed.paymentApp.value !== exp.paymentApp) {
      errors.push(`PaymentApp: expected ${exp.paymentApp}, got ${parsed.paymentApp.value ?? 'none'}`);
    }
    if (exp.referenceNumber && parsed.referenceNumber.value !== exp.referenceNumber) {
      errors.push(`Reference: expected ${exp.referenceNumber}, got ${parsed.referenceNumber.value ?? 'none'}`);
    }
    if (exp.upiId && parsed.upiId.value !== exp.upiId) {
      errors.push(`UPI ID: expected ${exp.upiId}, got ${parsed.upiId.value ?? 'none'}`);
    }
    if (exp.gstin && parsed.gstin.value !== exp.gstin) {
      errors.push(`GSTIN: expected ${exp.gstin}, got ${parsed.gstin.value ?? 'none'}`);
    }
    if (exp.invoiceNumber && parsed.invoiceNumber.value !== exp.invoiceNumber) {
      errors.push(`Invoice: expected ${exp.invoiceNumber}, got ${parsed.invoiceNumber.value ?? 'none'}`);
    }
    if (exp.subtotal !== undefined) {
      if (parsed.subtotal.value === undefined || Math.abs(parsed.subtotal.value - exp.subtotal) > 0.01) {
        errors.push(`Subtotal: expected ${exp.subtotal}, got ${parsed.subtotal.value ?? 'none'}`);
      }
    }
    if (exp.tax !== undefined) {
      if (parsed.tax.value === undefined || Math.abs(parsed.tax.value - exp.tax) > 0.01) {
        errors.push(`Tax: expected ${exp.tax}, got ${parsed.tax.value ?? 'none'}`);
      }
    }

    const testDuration = Math.round(performance.now() - testStart);

    results.push({
      fixtureId: fixture.id,
      fixtureName: fixture.name,
      scenario: fixture.scenario,
      passed: errors.length === 0,
      durationMs: testDuration,
      extracted: {
        amount: parsed.total.value,
        amountConfidence: parsed.total.confidence,
        merchant: parsed.merchant.value,
        date: parsed.date.value,
        time: parsed.time.value,
        paymentMethod: parsed.paymentMethod.value,
        referenceNumber: parsed.referenceNumber.value,
        gstin: parsed.gstin.value,
        invoiceNumber: parsed.invoiceNumber.value,
        subtotal: parsed.subtotal.value,
        tax: parsed.tax.value,
        sourceType: parsed.sourceType,
        overallConfidence: parsed.overallConfidence,
      },
      expected: exp,
      errors,
    });
  }

  const totalDuration = Math.round(performance.now() - suiteStartTime);
  const passedCount = results.filter((r) => r.passed).length;

  return {
    total: results.length,
    passed: passedCount,
    failed: results.length - passedCount,
    correct,
    incorrect,
    unknown,
    durationMs: totalDuration,
    results,
  };
}

export function formatSuiteSummary(summary: OcrSuiteSummary): string {
  const lines: string[] = [];
  lines.push(`OCR Parser Suite: ${summary.passed}/${summary.total} passed (${summary.durationMs}ms)`);
  lines.push(`Field verdicts — correct: ${summary.correct}, incorrect: ${summary.incorrect}, unknown: ${summary.unknown}`);
  for (const r of summary.results) {
    const status = r.passed ? 'PASS' : 'FAIL';
    lines.push(`  [${status}] ${r.fixtureId} (${r.scenario}) — amount=${r.extracted.amount ?? '—'} merchant=${r.extracted.merchant ?? '—'}`);
    for (const e of r.errors) {
      lines.push(`         ${e}`);
    }
  }
  return lines.join('\n');
}
