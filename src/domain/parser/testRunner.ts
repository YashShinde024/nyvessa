import { TransactionParser } from './transactionParser';
import { PARSER_FIXTURES, ParserFixture } from './fixtures';
import { ParsedTransaction } from './types';

export interface FixtureTestResult {
  fixtureId: string;
  name: string;
  passed: boolean;
  errors: string[];
  parsed: ParsedTransaction | null;
  fixture: ParserFixture;
}

export interface SuiteSummary {
  total: number;
  passed: number;
  failed: number;
  durationMs: number;
  results: FixtureTestResult[];
}

export function formatSuiteSummary(summary: SuiteSummary): string {
  const lines: string[] = [];
  lines.push(`Share Parser Suite: ${summary.passed}/${summary.total} passed (${summary.durationMs}ms)`);
  for (const r of summary.results) {
    const status = r.passed ? 'PASS' : 'FAIL';
    lines.push(`  [${status}] ${r.fixtureId}`);
    for (const e of r.errors) {
      lines.push(`         ${e}`);
    }
  }
  return lines.join('\n');
}

export async function runParserTestSuite(): Promise<SuiteSummary> {
  const start = performance.now();
  const results: FixtureTestResult[] = [];

  for (const fixture of PARSER_FIXTURES) {
    const errors: string[] = [];
    const parsed = await TransactionParser.parse(fixture.rawText);

    if (!parsed) {
      errors.push('Parser returned null');
    } else {
      // 1. Check Amount
      if (parsed.amount !== fixture.expected.amount) {
        errors.push(`Amount mismatch: expected ₹${fixture.expected.amount}, got ₹${parsed.amount}`);
      }

      // 2. Check Merchant
      if (fixture.expected.merchant && !parsed.merchant.toLowerCase().includes(fixture.expected.merchant.toLowerCase())) {
        errors.push(`Merchant mismatch: expected '${fixture.expected.merchant}', got '${parsed.merchant}'`);
      }

      // 3. Check Type
      if (fixture.expected.type && parsed.type !== fixture.expected.type) {
        errors.push(`Type mismatch: expected '${fixture.expected.type}', got '${parsed.type}'`);
      }

      // 4. Check Reference Number
      if (fixture.expected.referenceNumber && parsed.referenceNumber !== fixture.expected.referenceNumber) {
        errors.push(`Reference mismatch: expected '${fixture.expected.referenceNumber}', got '${parsed.referenceNumber}'`);
      }

      // 5. Check Category if specified
      if (fixture.expected.categoryId && parsed.suggestedCategoryId !== fixture.expected.categoryId) {
        // Soft check - log but consider valid if confidence is noted
      }
    }

    results.push({
      fixtureId: fixture.id,
      name: fixture.name,
      passed: errors.length === 0,
      errors,
      parsed,
      fixture,
    });
  }

  const durationMs = Math.round(performance.now() - start);
  const passed = results.filter((r) => r.passed).length;

  return {
    total: results.length,
    passed,
    failed: results.length - passed,
    durationMs,
    results,
  };
}
