/**
 * NYVESSA 0.6.3 date/time boundary regression suite (pure, Node via tsx).
 * Financial dates are LOCAL calendar dates — no UTC paths may shift them.
 * Run: npx tsx scripts/run-date063-tests.ts
 */
import { parseLocalDate, monthRangeLocal, localDateISO, localDatePlusDays, daysBetweenLocalDates, isISODate } from '../src/utils/dates';
import { getPeriodDateRange } from '../src/finance/calculations/periods';
import { shiftMonthRange, summarizePeriod } from '../src/finance/periodSummary';
import type { Account, Category, Transaction } from '../src/types';

let passed = 0;
let failed = 0;
function assert(name: string, cond: boolean, extra = '') {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name} ${extra}`); }
}

console.log('Strict local parsing:');
assert('leap day 2024-02-29 valid', parseLocalDate('2024-02-29')?.getDate() === 29);
assert('non-leap 2023-02-29 rejected', parseLocalDate('2023-02-29') === null);
assert('2026-02-29 rejected (2026 not leap)', parseLocalDate('2026-02-29') === null);
assert('month 13 rejected', parseLocalDate('2026-13-01') === null);
assert('day 32 rejected', parseLocalDate('2026-01-32') === null);
assert('garbage rejected', parseLocalDate('not-a-date') === null);
assert('datetime rejected (date-only contract)', parseLocalDate('2026-09-01T00:00:00') === null);
assert('isISODate shape only', isISODate('2026-9-1') === false && isISODate('2026-09-01') === true);

console.log('Month ranges (local calendar):');
assert('feb 2024 ends 29', monthRangeLocal('2024-02-15').end === '2024-02-29');
assert('feb 2026 ends 28', monthRangeLocal('2026-02-15').end === '2026-02-28');
assert('december ends 31', monthRangeLocal('2025-12-01').end === '2025-12-31');
assert('january starts 01', monthRangeLocal('2026-01-20').start === '2026-01-01');

console.log('Period ranges from fixed reference dates:');
{
  const ref = new Date(2026, 2, 15, 12); // 15 Mar 2026, noon local — TZ-immune
  const last = getPeriodDateRange('last_month', undefined, ref);
  assert('last_month of Mar 2026 is Feb (28d)', last.startDate === '2026-02-01' && last.endDate === '2026-02-28', JSON.stringify(last));
  const refLeap = new Date(2024, 2, 15, 12);
  const lastLeap = getPeriodDateRange('last_month', undefined, refLeap);
  assert('last_month of Mar 2024 is Feb (29d leap)', lastLeap.startDate === '2024-02-01' && lastLeap.endDate === '2024-02-29', JSON.stringify(lastLeap));
  const jan = getPeriodDateRange('last_month', undefined, new Date(2026, 0, 10, 12));
  assert('last_month of Jan 2026 wraps to Dec 2025', jan.startDate === '2025-12-01' && jan.endDate === '2025-12-31', JSON.stringify(jan));
  const d30 = getPeriodDateRange('last_30_days', undefined, ref);
  assert('last_30_days spans month boundary', d30.startDate === '2026-02-14' && d30.endDate === '2026-03-15', JSON.stringify(d30));
  const shift = shiftMonthRange('2026-03-01', '2026-03-31', 1);
  assert('shiftMonthRange back 1 from Mar = Feb 2026', shift.start === '2026-02-01' && shift.end === '2026-02-28', JSON.stringify(shift));
  const shiftLeap = shiftMonthRange('2024-03-01', '2024-03-31', 1);
  assert('shiftMonthRange back 1 from Mar 2024 = Feb 29d', shiftLeap.start === '2024-02-01' && shiftLeap.end === '2024-02-29', JSON.stringify(shiftLeap));
}

console.log('Day arithmetic:');
assert('plus days over month end', localDatePlusDays(new Date(2026, 0, 31, 12), 1) === '2026-02-01');
assert('minus days over year start', localDatePlusDays(new Date(2026, 0, 1, 12), -1) === '2025-12-31');
assert('plus days over leap day', localDatePlusDays(new Date(2024, 1, 28, 12), 1) === '2024-02-29');
assert('daysBetween across DST window', daysBetweenLocalDates('2026-03-07', '2026-03-09') === 2);
assert('localDateISO round-trips', localDateISO(parseLocalDate('2026-09-13')!) === '2026-09-13');

console.log('Ledger boundaries (midnight/month/year):');
{
  const acc: Account = {
    id: 'a1', name: 'B', type: 'bank', balance: 0, balancePaise: 0,
    initialBalancePaise: 0, currency: 'INR', isActive: true, createdAt: 0, updatedAt: 0,
  };
  const cat: Category = { id: 'c1', name: 'Food', icon: 'x', color: 'y', type: 'expense', isDefault: true, subcategories: [], createdAt: 0 };
  const mk = (id: string, paise: number, date: string, type: Transaction['type'] = 'expense'): Transaction =>
    ({ id, amount: paise / 100, amountPaise: paise, type, merchant: 'M', categoryId: 'c1', accountId: 'a1', date, time: '12:00', timestamp: 1, source: 'manual', createdAt: 1, updatedAt: 1 }) as Transaction;
  const sep = summarizePeriod(
    [mk('a', 1000, '2026-08-31'), mk('b', 2000, '2026-09-01')],
    [acc], [cat], '2026-09-01', '2026-09-30'
  );
  assert('midnight boundary: Sep 01 in, Aug 31 out', sep.expensePaise === 2000 && sep.transactionCount === 1, `${sep.expensePaise}/${sep.transactionCount}`);
  assert('aug leg becomes opening, not income', sep.openingBalancePaise === -1000, String(sep.openingBalancePaise));
  const yr = summarizePeriod(
    [mk('c', 500, '2025-12-31'), mk('d', 700, '2026-01-01')],
    [acc], [cat], '2026-01-01', '2026-01-31'
  );
  assert('year transition: Jan counts, Dec prior', yr.expensePaise === 700 && yr.openingBalancePaise === -500, `${yr.expensePaise}/${yr.openingBalancePaise}`);
  const leap = summarizePeriod(
    [mk('e', 2900, '2024-02-29')],
    [acc], [cat], '2024-02-01', '2024-02-29'
  );
  assert('leap day leg lands in Feb 2024', leap.expensePaise === 2900 && leap.transactionCount === 1, `${leap.expensePaise}/${leap.transactionCount}`);
  const empty = summarizePeriod([], [acc], [cat], '2026-09-01', '2026-09-30');
  assert('empty period zeroed', empty.incomePaise === 0 && empty.openingBalancePaise === 0 && empty.savingsRate === null);
}

console.log(`\ndate063: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
