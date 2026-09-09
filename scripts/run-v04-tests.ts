import { localDateISO, parseLocalDate, isTodayLocal, isYesterdayLocal, daysBetweenLocalDates } from '../src/utils/dates';
import { fuseAmountField } from '../src/domain/ocr/fieldFusion';
import { formatMoney, formatCompactMoney } from '../src/utils/formatters';
import { buildReport } from '../src/finance/reportModel';
import { analyzeImageQuality, shouldEscalateQuality } from '../src/domain/ocr/engineAdapter';
import { buildWhatChanged } from '../src/finance/whatChanged';
import { assessFinancialHealth } from '../src/finance/financialHealth';

let pass = 0; let fail = 0;
function check(name: string, cond: boolean) {
  if (cond) { pass++; console.log(`  [PASS] ${name}`); }
  else { fail++; console.log(`  [FAIL] ${name}`); }
}

// Dates: local calendar, no UTC shift
const today = localDateISO();
check('isTodayLocal(today)', isTodayLocal(today));
check('parseLocalDate round-trip', parseLocalDate(today)?.toDateString() !== undefined);
check('parseLocalDate rejects bad', parseLocalDate('2026-13-99') === null);
check('daysBetween 7', daysBetweenLocalDates('2026-09-01', '2026-09-08') === 7);
const y = new Date(); y.setDate(y.getDate() - 1);
import { localDatePlusDays } from '../src/utils/dates';
check('isYesterdayLocal', isYesterdayLocal(localDatePlusDays(new Date(), -1)));

// Fusion: material disagreement caps confidence
const disagree = fuseAmountField([
  { value: 799, confidence: 0.9, source: 'a' },
  { value: 7990, confidence: 0.9, source: 'b' },
]);
check('fusion disagreement capped<=0.45', disagree.confidence <= 0.45 && disagree.value !== undefined);
const agree = fuseAmountField([
  { value: 1299, confidence: 0.8, source: 'a' },
  { value: 1299, confidence: 0.85, source: 'b' },
]);
check('fusion consensus high', (agree.value ?? 0) === 1299 && agree.confidence > 0.8);

// Currency canonical helpers exist and match legacy
check('formatMoney matches formatINR', formatMoney(124500) === (await import('../src/utils/formatters')).formatINR(124500));
check('formatCompactMoney non-empty', formatCompactMoney(125000).length > 0);

// Report model derives from ledger
const rep = buildReport([], [], [], '2026-09-01', '2026-09-30', 'Sep 2026');
check('empty report zero', rep.overview.incomePaise === 0 && rep.ledger.totalRows === 0);

// Engine quality: dark tall pixels escalate
const dark = analyzeImageQuality(
  Array.from({ length: 400 * 800 }, () => ({ r: 12, g: 14, b: 18 })),
  400, 800
);
check('dark screenshot detected', dark.isDarkScreenshot === true);
const esc = shouldEscalateQuality(dark, 0.3, 1, true);
check('dark escalates', esc.escalate === true);

// WhatChanged guards
check('whatChanged null-safe', buildWhatChanged(null).length === 0);
// Health never invents score
const h = assessFinancialHealth([], 0);
check('health insufficient-data', h.length === 5 && h.every((x) => x.status === 'insufficient-data'));

console.log(`\nv0.4 suite: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
