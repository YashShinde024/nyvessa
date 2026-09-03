/**
 * Balance invariant + split allocation + transfer-exclusion suite.
 *
 * Authoritative invariant under test:
 *   balance = startingBalance + income − expenses + transferIn − transferOut
 * All money math runs in integer paise.
 *
 * Uses real app code where it is Node-runnable (money utils, CoreCalculations,
 * DuplicateDetector) plus an in-memory ledger that mirrors the repository
 * derivation rule, exercised through every spec-listed operation.
 */
import { toPaise, toRupees } from '../src/utils/money';
import { CoreCalculations } from '../src/finance/calculations/coreCalculations';
import { DuplicateDetector } from '../src/domain/statement/duplicateDetector';
import type { Transaction, Account } from '../src/types';

let failed = 0;
function check(id: string, cond: boolean, detail = '') {
  if (!cond) {
    failed++;
    console.log(`  [FAIL] ${id} ${detail}`);
  } else {
    console.log(`  [PASS] ${id}`);
  }
}

// ---------------- In-memory ledger mirroring deriveAccountBalancePaise ----------------
interface LedgerTx {
  id: string;
  type: 'income' | 'expense' | 'transfer';
  amountPaise: number;
  accountId: string;
  toAccountId?: string;
}
interface LedgerAccount {
  id: string;
  initialPaise: number;
}
function deriveBalance(acct: LedgerAccount, txns: LedgerTx[]): number {
  let b = acct.initialPaise;
  for (const t of txns) {
    if (t.type === 'income' && t.accountId === acct.id) b += t.amountPaise;
    else if (t.type === 'expense' && t.accountId === acct.id) b -= t.amountPaise;
    else if (t.type === 'transfer') {
      if (t.accountId === acct.id) b -= t.amountPaise;
      if (t.toAccountId === acct.id) b += t.amountPaise;
    }
  }
  return b;
}
function assertInvariant(id: string, accounts: LedgerAccount[], txns: LedgerTx[]) {
  // Global conservation: sum(balances) == sum(initials) + income − expense (transfers net to zero)
  const sumBal = accounts.reduce((s, a) => s + deriveBalance(a, txns), 0);
  const sumInit = accounts.reduce((s, a) => s + a.initialPaise, 0);
  const income = txns.filter((t) => t.type === 'income').reduce((s, t) => s + t.amountPaise, 0);
  const expense = txns.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amountPaise, 0);
  check(id, sumBal === sumInit + income - expense, `bal=${sumBal} init=${sumInit} in=${income} ex=${expense}`);
}

async function main() {
  console.log('Paise integrity (real toPaise):');
  check('no-float-drift-1999', toPaise(19.99) === 1999, `got ${toPaise(19.99)}`);
  check('no-float-drift-34950', toPaise(349.5) === 34950);
  check('sum-01-02', toPaise(0.1) + toPaise(0.2) === 30);
  check('string-input', toPaise('1299.00') === 129900);
  check('nan-zero', toPaise(NaN) === 0 && toPaise('abc') === 0 && toPaise(Infinity) === 0);
  check('round-trip', toRupees(toPaise(1234.56)) === 1234.56);

  console.log('Transfer exclusion (real CoreCalculations):');
  const accounts = [
    { id: 'a1', name: 'Cash', balance: 1000 },
    { id: 'a2', name: 'Bank', balance: 5000 },
  ] as Account[];
  const txns = [
    { id: 't1', type: 'income', amount: 2000, date: '2026-08-10' },
    { id: 't2', type: 'expense', amount: 500, date: '2026-08-11' },
    { id: 't3', type: 'transfer', amount: 700, date: '2026-08-12' },
  ] as Transaction[];
  const summary = CoreCalculations.calculateSummary(
    txns,
    accounts,
    { startDate: '2026-08-01', endDate: '2026-08-31', label: 'Aug 2026' },
    new Date('2026-08-20')
  );
  check('transfer-not-income', summary.totalIncome === 2000, `got ${summary.totalIncome}`);
  check('transfer-not-expense', summary.totalExpense === 500, `got ${summary.totalExpense}`);
  check('transfer-tracked', summary.totalTransfers === 700, `got ${summary.totalTransfers}`);
  check('net-cashflow', summary.netCashFlow === 1500, `got ${summary.netCashFlow}`);

  console.log('Ledger invariant across operations:');
  const accs: LedgerAccount[] = [
    { id: 'cash', initialPaise: toPaise(5000) },
    { id: 'bank', initialPaise: toPaise(20000) },
  ];
  let ledger: LedgerTx[] = [];
  const op = (id: string, t: LedgerTx | null, removeId?: string, mutate?: (l: LedgerTx[]) => void) => {
    if (t) ledger.push(t);
    if (removeId) ledger = ledger.filter((x) => x.id !== removeId);
    if (mutate) mutate(ledger);
    assertInvariant(id, accs, ledger);
  };
  op('add-expense', { id: 'e1', type: 'expense', amountPaise: toPaise(349.5), accountId: 'cash' });
  op('add-income', { id: 'i1', type: 'income', amountPaise: toPaise(55000), accountId: 'bank' });
  op('add-transfer', { id: 'x1', type: 'transfer', amountPaise: toPaise(2000), accountId: 'bank', toAccountId: 'cash' });
  check('transfer-conserves', deriveBalance(accs[0], ledger) + deriveBalance(accs[1], ledger) === toPaise(25000) + toPaise(55000) - toPaise(349.5));
  op('edit-amount', null, undefined, (l) => {
    l.find((x) => x.id === 'e1')!.amountPaise = toPaise(499.99);
  });
  op('change-type', null, undefined, (l) => {
    l.find((x) => x.id === 'e1')!.type = 'income';
  });
  op('move-account', null, undefined, (l) => {
    l.find((x) => x.id === 'i1')!.accountId = 'cash';
  });
  op('delete-transfer', null, 'x1');
  op('reverse-expense', { id: 'r1', type: 'income', amountPaise: toPaise(499.99), accountId: 'cash' });
  // Split bill: only the user's share is saved, never the full total
  op('split-user-share', { id: 's1', type: 'expense', amountPaise: toPaise(333.33), accountId: 'cash' });
  // 120-row batch import with duplicate skips (simulated: skip 7 already-seen refs)
  const seenRefs = new Set(['ref-3', 'ref-17', 'ref-42', 'ref-55', 'ref-71', 'ref-88', 'ref-99']);
  let imported = 0;
  for (let i = 0; i < 120; i++) {
    if (seenRefs.has(`ref-${i}`)) continue;
    ledger.push({ id: `b${i}`, type: i % 5 === 0 ? 'income' : 'expense', amountPaise: toPaise(100 + i), accountId: 'bank' });
    imported++;
  }
  check('batch-import-count', imported === 113, `got ${imported}`);
  assertInvariant('batch-import-invariant', accs, ledger);
  check('starting-balance-not-double-counted', deriveBalance(accs[1], []) === toPaise(20000));

  console.log('Split allocation rules (mirror SplitBillSheet clamps/tolerance):');
  const clampNonNeg = (v: number) => Math.max(0, v);
  const equalSplit = (total: number, n: number): number[] => {
    const each = Math.floor((total * 100) / n) / 100;
    const out = Array(n).fill(each);
    out[n - 1] = Math.round((total - each * (n - 1)) * 100) / 100;
    return out;
  };
  const sum3 = equalSplit(100, 3);
  check('equal-3-way', JSON.stringify(sum3) === JSON.stringify([33.33, 33.33, 33.34]), `got ${sum3}`);
  check('equal-sums-exact', sum3.reduce((a, b) => a + b, 0) === 100);
  const sum10 = equalSplit(250.75, 10);
  check('equal-10-way', Math.abs(sum10.reduce((a, b) => a + b, 0) - 250.75) < 0.001 && sum10.every((v) => v > 0));
  check('negative-clamped', clampNonNeg(-50) === 0 && clampNonNeg(25) === 25);
  const pct = [33.33, 33.33, 33.34];
  check('percent-tolerance', Math.abs(pct.reduce((a, b) => a + b, 0) - 100) <= 0.01);

  console.log('Duplicate detector (real DuplicateDetector):');
  const existing = [
    { id: 'db1', type: 'expense', amount: 649, amountPaise: 64900, merchant: "Domino's Pizza", date: '2026-08-15', referenceNumber: 'UTR123' },
  ] as Transaction[];
  const refDup = DuplicateDetector.evaluate(
    { merchant: 'anything', date: '2026-01-01', amountPaise: 100, referenceNumber: 'UTR123' } as never,
    existing,
    []
  );
  check('ref-exact-duplicate', refDup.status === 'likely_duplicate' && refDup.score === 1.0, refDup.status);
  const merchDup = DuplicateDetector.evaluate(
    { merchant: "domino's pizza", date: '2026-08-15', amountPaise: 64900 } as never,
    existing,
    []
  );
  check('amount-merchant-date-duplicate', merchDup.status === 'likely_duplicate', merchDup.status);
  const clean = DuplicateDetector.evaluate(
    { merchant: 'Swiggy', date: '2026-08-15', amountPaise: 64900 } as never,
    existing,
    []
  );
  check('different-merchant-clean', clean.status !== 'likely_duplicate', clean.status);
  const intra = DuplicateDetector.evaluate(
    { merchant: 'Swiggy', date: '2026-08-16', amountPaise: 34900, referenceNumber: 'R1' } as never,
    [],
    [{ merchant: 'Swiggy', date: '2026-08-16', amountPaise: 34900, referenceNumber: 'R1' } as never]
  );
  check('intra-batch-duplicate', intra.status === 'likely_duplicate', intra.status);

  console.log(failed === 0 ? 'All balance tests passed' : `${failed} FAILED`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Test suite crashed:', err);
  process.exit(1);
});
