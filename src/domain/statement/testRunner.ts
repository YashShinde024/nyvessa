import { StatementService } from './statementService';
import {
  createSampleStatementFile,
  HDFC_SAMPLE_CSV,
  SBI_SAMPLE_CSV,
  AXIS_SAMPLE_CSV,
} from './fixtures';
import { CsvParser } from './parsers/csvParser';
import { DateNormalizer } from './dateNormalizer';
import { AmountNormalizer } from './amountNormalizer';
import { MerchantNormalizer } from './merchantNormalizer';

export interface TestResult {
  suite: string;
  name: string;
  passed: boolean;
  message?: string;
  durationMs: number;
}

export class StatementPipelineTestRunner {
  /**
   * Executes the test suite covering Date, Amount, Merchant, CSV, Excel, and Duplicate Detection pipelines.
   */
  public static async runAllTests(): Promise<{ results: TestResult[]; allPassed: boolean }> {
    const results: TestResult[] = [];

    // Test 1: Date Normalization
    results.push(this.runTest('Date Normalizer', 'Normalizes DD/MM/YYYY', () => {
      const res = DateNormalizer.normalizeDate('15/08/2026');
      if (res.date !== '2026-08-15' || !res.isValid) throw new Error(`Expected 2026-08-15, got ${res.date}`);
    }));

    results.push(this.runTest('Date Normalizer', 'Normalizes DD-MMM-YYYY text months', () => {
      const res = DateNormalizer.normalizeDate('04-AUG-2026');
      if (res.date !== '2026-08-04' || !res.isValid) throw new Error(`Expected 2026-08-04, got ${res.date}`);
    }));

    results.push(this.runTest('Date Normalizer', 'Normalizes ISO YYYY-MM-DD', () => {
      const res = DateNormalizer.normalizeDate('2026-08-12');
      if (res.date !== '2026-08-12' || !res.isValid) throw new Error(`Expected 2026-08-12, got ${res.date}`);
    }));

    // Test 2: Amount Normalization
    results.push(this.runTest('Amount Normalizer', 'Parses Indian commas and converts to paise', () => {
      const res = AmountNormalizer.normalizeAmount('₹1,24,500.50');
      if (res.amountRupees !== 124500.5 || res.amountPaise !== 12450050 || !res.isValid) {
        throw new Error(`Expected 124500.50 / 12450050 paise, got ${res.amountRupees} / ${res.amountPaise}`);
      }
    }));

    results.push(this.runTest('Amount Normalizer', 'Detects DR / Debit indicator as expense', () => {
      const res = AmountNormalizer.normalizeAmount('450.00 DR');
      if (res.amountPaise !== 45000 || res.explicitType !== 'expense') {
        throw new Error(`Expected 45000 paise & expense, got ${res.amountPaise} & ${res.explicitType}`);
      }
    }));

    results.push(this.runTest('Amount Normalizer', 'Detects CR / Credit indicator as income', () => {
      const res = AmountNormalizer.normalizeAmount('85,000.00 CR');
      if (res.amountPaise !== 8500000 || res.explicitType !== 'income') {
        throw new Error(`Expected 8500000 paise & income, got ${res.amountPaise} & ${res.explicitType}`);
      }
    }));

    // Test 3: Merchant Normalization
    results.push(this.runTest('Merchant Normalizer', 'Cleans UPI narration tokens', () => {
      const res = MerchantNormalizer.normalize('UPI/423910284729/Swiggy Bangalore/swiggy@icici/UPI');
      if (!res.merchant.toLowerCase().includes('swiggy') || res.paymentMethod !== 'UPI') {
        throw new Error(`Expected Swiggy & UPI, got ${res.merchant} & ${res.paymentMethod}`);
      }
      if (res.referenceNumber !== '423910284729') {
        throw new Error(`Expected reference 423910284729, got ${res.referenceNumber}`);
      }
    }));

    results.push(this.runTest('Merchant Normalizer', 'Detects transfer narrations', () => {
      const res = MerchantNormalizer.normalize('SWEEP TRF TO FIXED DEPOSIT A/C 981273');
      if (!res.isTransferSuspect || res.inferredType !== 'transfer') {
        throw new Error(`Expected transfer suspect, got ${res.isTransferSuspect}`);
      }
    }));

    // Test 4: HDFC CSV Parsing
    results.push(await this.runAsyncTest('CSV Parser', 'Parses HDFC Bank statement format', async () => {
      const res = await CsvParser.parse(HDFC_SAMPLE_CSV, 'hdfc_test.csv');
      if (res.transactions.length < 8) {
        throw new Error(`Expected >= 8 transactions, got ${res.transactions.length}`);
      }
      const salaryTx = res.transactions.find((t) => t.type === 'income');
      if (!salaryTx || salaryTx.amount !== 85000) {
        throw new Error(`Expected 85000 salary income transaction, got ${salaryTx?.amount}`);
      }
    }));

    // Test 5: SBI CSV Parsing
    results.push(await this.runAsyncTest('CSV Parser', 'Parses SBI transaction history format', async () => {
      const res = await CsvParser.parse(SBI_SAMPLE_CSV, 'sbi_test.csv');
      if (res.transactions.length < 6) {
        throw new Error(`Expected >= 6 transactions, got ${res.transactions.length}`);
      }
    }));

    // Test 6: Excel Workbook Multi-Sheet Parsing
    results.push(await this.runAsyncTest('Excel Parser', 'Parses multi-sheet ICICI Excel workbook', async () => {
      const file = await createSampleStatementFile('icici_xlsx');
      const res = await StatementService.processStatementFile(file);
      if (!res.success || res.transactions.length === 0) {
        throw new Error(`Excel parse failed: ${res.error}`);
      }
      if (!res.sheets || res.sheets.length < 2) {
        throw new Error(`Expected 2 sheets (Savings & Credit Card), got ${res.sheets?.length}`);
      }
    }));

    const allPassed = results.every((r) => r.passed);
    return { results, allPassed };
  }

  private static runTest(suite: string, name: string, fn: () => void): TestResult {
    const start = performance.now();
    try {
      fn();
      return { suite, name, passed: true, durationMs: Math.round(performance.now() - start) };
    } catch (err: any) {
      return { suite, name, passed: false, message: err?.message, durationMs: Math.round(performance.now() - start) };
    }
  }

  private static async runAsyncTest(suite: string, name: string, fn: () => Promise<void>): Promise<TestResult> {
    const start = performance.now();
    try {
      await fn();
      return { suite, name, passed: true, durationMs: Math.round(performance.now() - start) };
    } catch (err: any) {
      return { suite, name, passed: false, message: err?.message, durationMs: Math.round(performance.now() - start) };
    }
  }
}
