/**
 * Phase 5 — Historical period accounting suite (periodSummary).
 *
 * The v0.2 bug: historical opening/closing balances were derived from
 * TODAY'S balances minus period net flow, which is invalid for any past
 * period (edits/deletions/late-added accounts poison it). v0.3 reconstructs
 * opening = state immediately before the period start, from each account's
 * initial seed + its own pre-period legs. These tests pin that contract.
 */
import { summarizePeriod, comparePeriods, shiftMonthRange } from '../src/finance/periodSummary';
import type { Transaction, Account, Category } from '../src/types';
import { toPaise } from '../src/utils/money';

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

function acct(id: string, initialPaise: number, createdAt = 0): Account {
  return {
    id, name: id, type: 'bank', balance: 0, balancePaise: 0,
    initialBalancePaise: initialPaise, currency: 'INR', isActive: true, createdAt, updatedAt: createdAt,
  };
}
function tx(
  id: string, type: Transaction['type'], amountPaise: number, date: string,
  accountId: string, opts: Partial<Transaction> = {}
): Transaction {
  return {
    id, amount: amountPaise / 100, amountPaise, type, merchant: id, categoryId: 'c',
    accountId, date, time: '12:00', timestamp: new Date(`${date}T12:00:00`).getTime(),
    paymentMethod: 'Other', source: 'manual', createdAt: 0, updatedAt: 0, ...opts,
  };
}
const CATS: Category[] = [{
  id: 'c', name: 'Test', icon: 'x', color: '#000000', type: 'expense', isDefault: true, subcategories: [], createdAt: 0,
}];

const A1 = acct('a1', toPaise(1000), new Date('2025-01-01T00:00:00').getTime());
const A2 = acct('a2', toPaise(500), new Date('2025-01-01T00:00:00').getTime());

function run(transactions: Transaction[], accounts: Account[], start: string, end: string) {
  return summarizePeriod(transactions, accounts, CATS, start, end);
}

// ---------------- 1. Empty period, no history: opening = closing = seeds ----
{
  const s = run([], [A1], '2026-08-01', '2026-08-31');
  check('empty-period-seed-opening', s.openingBalancePaise === toPaise(1000), `got ${s.openingBalancePaise}`);
  check('empty-period-seed-closing', s.closingBalancePaise === toPaise(1000), `got ${s.closingBalancePaise}`);
}

// ---------------- 2. Income before the period -------------------------------
{
  const s = run([tx('i1', 'income', toPaise(200), '2026-07-15', 'a1')], [A1], '2026-08-01', '2026-08-31');
  check('pre-period-income-opening', s.openingBalancePaise === toPaise(1200), `got ${s.openingBalancePaise}`);
  check('pre-period-income-closing', s.closingBalancePaise === toPaise(1200), `got ${s.closingBalancePaise}`);
  check('pre-period-income-excluded', s.incomePaise === 0);
}

// ---------------- 3. Expense before the period ------------------------------
{
  const s = run([tx('e1', 'expense', toPaise(300), '2026-07-20', 'a1')], [A1], '2026-08-01', '2026-08-31');
  check('pre-period-expense-opening', s.openingBalancePaise === toPaise(700), `got ${s.openingBalancePaise}`);
}

// ---------------- 4. Transfer before the period: globally neutral -----------
{
  const s = run(
    [tx('t1', 'transfer', toPaise(400), '2026-07-10', 'a1', { toAccountId: 'a2' })],
    [A1, A2], '2026-08-01', '2026-08-31'
  );
  // Net worth unchanged: 1000 + 500 seeds, transfer only moved money between.
  check('pre-period-transfer-opening', s.openingBalancePaise === toPaise(1500), `got ${s.openingBalancePaise}`);
}

// ---------------- 5. THE v0.2 REGRESSION: historical month must NOT read today's balance ----
{
  // Ledger: seed 1000; Jul income 500; Aug income 300. Today's balance 1800.
  // v0.2 would compute Aug opening as 1800 − 300 = 1500. Correct is 1500 ONLY
  // by coincidence here — the poison case: Sep opening must be 1800, Aug 1500.
  const txns = [
    tx('i-jul', 'income', toPaise(500), '2026-07-05', 'a1'),
    tx('i-aug', 'income', toPaise(300), '2026-08-05', 'a1'),
  ];
  const aug = run(txns, [A1], '2026-08-01', '2026-08-31');
  const sep = run(txns, [A1], '2026-09-01', '2026-09-30');
  check('hist-aug-opening', aug.openingBalancePaise === toPaise(1500), `got ${aug.openingBalancePaise}`);
  check('hist-aug-closing', aug.closingBalancePaise === toPaise(1800), `got ${aug.closingBalancePaise}`);
  check('hist-sep-opening', sep.openingBalancePaise === toPaise(1800), `got ${sep.openingBalancePaise}`);
  // Editing/deleting the Aug income must move the Aug opening, NOT break Jul.
  const edited = txns.map((t) => (t.id === 'i-aug' ? { ...t, amountPaise: toPaise(700) } : t));
  const aug2 = run(edited, [A1], '2026-08-01', '2026-08-31');
  check('hist-aug-edit-opening', aug2.openingBalancePaise === toPaise(1500), `got ${aug2.openingBalancePaise}`);
  check('hist-aug-edit-closing', aug2.closingBalancePaise === toPaise(2200), `got ${aug2.closingBalancePaise}`);
}

// ---------------- 6. Transfers DURING the period: neutral globally, legs move ----
{
  const txns = [
    tx('t-aug', 'transfer', toPaise(250), '2026-08-10', 'a1', { toAccountId: 'a2' }),
    tx('e-aug', 'expense', toPaise(100), '2026-08-15', 'a2'),
  ];
  const s = run(txns, [A1, A2], '2026-08-01', '2026-08-31');
  check('in-period-transfer-opening', s.openingBalancePaise === toPaise(1500), `got ${s.openingBalancePaise}`);
  check('in-period-transfer-closing', s.closingBalancePaise === toPaise(1400), `got ${s.closingBalancePaise}`);
  check('in-period-transfer-counted', s.transferPaise === toPaise(250));
  check('in-period-transfer-not-expense', s.expensePaise === toPaise(100), `got ${s.expensePaise}`);
  check('closing-identity', s.closingBalancePaise === s.openingBalancePaise + s.incomePaise - s.expensePaise,
    `open=${s.openingBalancePaise} in=${s.incomePaise} ex=${s.expensePaise} close=${s.closingBalancePaise}`);
}

// ---------------- 7. Account created INSIDE the period ----------------------
{
  const createdMid = acct('a3', toPaise(900), new Date('2026-08-05T00:00:00').getTime());
  const s = run([], [A1, createdMid], '2026-08-01', '2026-08-31');
  // Opening excludes the mid-month seed; closing includes it.
  check('created-inside-opening', s.openingBalancePaise === toPaise(1000), `got ${s.openingBalancePaise}`);
  check('created-inside-closing', s.closingBalancePaise === toPaise(1900), `got ${s.closingBalancePaise}`);
}

// ---------------- 8. Current-month vs future empty period -------------------
{
  const txns = [tx('i-sep', 'income', toPaise(120), '2026-09-03', 'a1')];
  const current = run(txns, [A1], '2026-09-01', '2026-09-30');
  check('current-month-closing-identity',
    current.closingBalancePaise === current.openingBalancePaise + toPaise(120));
  const future = run(txns, [A1], '2026-12-01', '2026-12-31');
  check('future-period-opening-equals-final', future.openingBalancePaise === toPaise(1120), `got ${future.openingBalancePaise}`);
  check('future-period-closing-equals-opening', future.closingBalancePaise === future.openingBalancePaise);
}

// ---------------- 9. Deletion semantics: removing a tx shifts the ledger ----
{
  const full = [
    tx('i1', 'income', toPaise(500), '2026-08-01', 'a1'),
    tx('i2', 'income', toPaise(200), '2026-09-01', 'a1'),
  ];
  const withBoth = run(full, [A1], '2026-09-01', '2026-09-30');
  const withoutI1 = run(full.filter((t) => t.id !== 'i1'), [A1], '2026-09-01', '2026-09-30');
  check('deletion-opens-opening', withBoth.openingBalancePaise === toPaise(1500)
    && withoutI1.openingBalancePaise === toPaise(1000),
    `with=${withBoth.openingBalancePaise} without=${withoutI1.openingBalancePaise}`);
}

// ---------------- 10. Comparison + month-shift helpers ----------------------
{
  const aug = run([tx('e', 'expense', toPaise(100), '2026-08-10', 'a1')], [A1], '2026-08-01', '2026-08-31');
  const sep = run([tx('e', 'expense', toPaise(200), '2026-09-10', 'a1')], [A1], '2026-09-01', '2026-09-30');
  const cmp = comparePeriods(sep, aug);
  check('compare-sufficient', cmp.isDataSufficient === true);
  check('compare-spending-up-100', cmp.spendingPctChange === 100, `got ${cmp.spendingPctChange}`);
  const prev = shiftMonthRange('2026-09-15', '2026-09-30', 1);
  check('shift-prev-month', prev.start === '2026-08-01' && prev.end === '2026-08-31', JSON.stringify(prev));
  const yearBack = shiftMonthRange('2026-01-15', '2026-01-31', 1);
  check('shift-year-rollover', yearBack.start === '2025-12-01' && yearBack.end === '2025-12-31', JSON.stringify(yearBack));
}

console.log(failed === 0 ? `All ${passed} period-accounting checks passed` : `${failed} FAILED, ${passed} passed`);
if (failed > 0) process.exit(1);
