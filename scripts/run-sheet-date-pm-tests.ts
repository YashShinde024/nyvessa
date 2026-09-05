/**
 * Phase 8 / 6 / 7 — Sheet geometry, payment-method defaulting, and
 * local-calendar date boundary suites.
 */
import { computeSheetMaxHeight, SHEET_SIZE_FRACTIONS } from '../src/utils/sheetMetrics';
import { localDateISO, localDatePlusDays, isISODate } from '../src/utils/dates';
import { MerchantNormalizer } from '../src/domain/statement/merchantNormalizer';
import { detectTransactionType } from '../src/domain/parser/typeDetector';

let failed = 0;
let passed = 0;
function check(id: string, cond: boolean, detail = '') {
  if (!cond) {
    failed++;
    console.log(`  [FAIL] ${id} ${detail}`);
  } else {
    passed++;
    console.log(`  [PASS] ${id}`);
  }
}

// ---------------- Sheet geometry (Phase 8) -----------------------------------
{
  // Normal phone: 800px visual viewport, 24px gesture bar, 48px clearance.
  // review fraction 0.85 of usable (728) = 618.
  const h = computeSheetMaxHeight({ viewportH: 800, keyboardInset: 300, safeBottom: 24, sizeFraction: 0.85 });
  check('sheet-normal', h === 618, `got ${h}`);

  // Keyboard open on Android WebView: visual viewport ALREADY excludes the
  // IME, so passing keyboardInset must not shrink the budget again.
  const withKb = computeSheetMaxHeight({ viewportH: 500, keyboardInset: 300, safeBottom: 24, sizeFraction: 0.85 });
  const withoutKb = computeSheetMaxHeight({ viewportH: 500, keyboardInset: 0, safeBottom: 24, sizeFraction: 0.85 });
  check('sheet-no-double-subtract', withKb === withoutKb, `${withKb} vs ${withoutKb}`);

  // Very short viewport: never returns more than usable, never negative.
  const tiny = computeSheetMaxHeight({ viewportH: 200, keyboardInset: 0, safeBottom: 24, sizeFraction: 0.94, minHeight: 280 });
  check('sheet-short-viewport', tiny === 200 - 24 - 48, `got ${tiny}`);

  // Floor never exceeds usable height.
  const floored = computeSheetMaxHeight({ viewportH: 300, keyboardInset: 0, safeBottom: 0, sizeFraction: 0.4, minHeight: 600 });
  check('sheet-floor-clamped', floored === 300 - 48, `got ${floored}`);

  // Tall device: fraction honoured.
  const tall = computeSheetMaxHeight({ viewportH: 2400, keyboardInset: 0, safeBottom: 24, sizeFraction: 0.68 });
  check('sheet-tall-fraction', tall === Math.floor((2400 - 24 - 48) * 0.68), `got ${tall}`);

  // Zero/negative usable → 0, never a giant sheet.
  check('sheet-degenerate', computeSheetMaxHeight({ viewportH: 40, keyboardInset: 0, safeBottom: 100, sizeFraction: 0.9 }) === 0);

  // Fractions map sanity.
  check('sheet-fractions', SHEET_SIZE_FRACTIONS.review === 0.85 && SHEET_SIZE_FRACTIONS.full === 0.94);
}

// ---------------- Local calendar dates (Phase 7) ------------------------------
{
  // 00:30 local on Jan 1 — the local date is Jan 1 no matter what the UTC
  // offset is. toISOString() would misdate this in IST (UTC still Dec 31);
  // localDateISO must always report the local calendar date.
  const d = new Date(2026, 0, 1, 0, 30, 0);
  check('local-midnight-date', localDateISO(d) === '2026-01-01', `got ${localDateISO(d)}`);

  // Month rollover: Jan 31 + 1 day = Feb 1.
  check('local-month-rollover', localDatePlusDays(new Date(2026, 0, 31), 1) === '2026-02-01');
  // Year rollover: Dec 31 + 1 = next Jan 1.
  check('local-year-rollover', localDatePlusDays(new Date(2025, 11, 31), 1) === '2026-01-01');
  // Leap Feb: Feb 28 2028 + 1 = Feb 29.
  check('local-leap-day', localDatePlusDays(new Date(2028, 1, 28), 1) === '2028-02-29');
  check('iso-shape', isISODate('2026-09-06') && !isISODate('2026-9-6') && !isISODate('06-09-2026'));
}

// ---------------- Payment-method defaulting (Phase 6) ------------------------
{
  const r1 = MerchantNormalizer.normalize('');
  check('pm-empty-other', r1.paymentMethod === 'Other', `got ${r1.paymentMethod}`);

  const r2 = MerchantNormalizer.normalize('RANDOM NARRATION 12345 NO RAIL');
  check('pm-unknown-other', r2.paymentMethod === 'Other', `got ${r2.paymentMethod}`);

  const r3 = MerchantNormalizer.normalize('UPI/423910284729/Swiggy Bangalore/swiggy@icici/UPI');
  check('pm-upi-evidence', r3.paymentMethod === 'UPI' && r3.merchant.toLowerCase().includes('swiggy'), `got ${r3.paymentMethod} ${r3.merchant}`);

  const r4 = MerchantNormalizer.normalize('POS 4012398412 RELIANCE SMART MUMBAI IN');
  check('pm-card-evidence', r4.paymentMethod === 'Card', `got ${r4.paymentMethod}`);

  const r5 = MerchantNormalizer.normalize('NEFT-CR-HDFC0001234-ACME CORP SALARY-AUG26');
  check('pm-bank-evidence', r5.paymentMethod === 'Bank', `got ${r5.paymentMethod}`);

  const r6 = MerchantNormalizer.normalize('ATM-WDL-SBI-KORAMANGALA-0129');
  check('pm-cash-evidence', r6.paymentMethod === 'Cash', `got ${r6.paymentMethod}`);
}

// ---------------- Direction adapter: unknown never becomes income (Phase 1) --
{
  const cases: Array<[string, string]> = [
    ['Payment successful ₹1,299', 'not-income'],
    ['UPI payment successful', 'not-income'],
    ['भुगतान सफल', 'not-income'],
    ['Paid', 'not-income'],
    ['Sent', 'not-income'],
    ['Transaction successful', 'not-income'],
  ];
  for (const [text, label] of cases) {
    const res = detectTransactionType(text);
    check(`dir-unknown-${label}-${text.slice(0, 12).replace(/\s+/g, '_')}`,
      res.type !== 'income' && res.confidence === 'unknown',
      `got ${res.type}/${res.confidence}`);
  }
  // Positive controls still work.
  check('dir-income-control', detectTransactionType('Received from Rahul').type === 'income');
  check('dir-expense-control', detectTransactionType('Paid to Rahul').type === 'expense');
}

console.log(failed === 0 ? `All ${passed} sheet/date/payment-method checks passed` : `${failed} FAILED, ${passed} passed`);
if (failed > 0) process.exit(1);
