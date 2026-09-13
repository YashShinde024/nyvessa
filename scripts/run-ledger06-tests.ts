/**
 * NYVESSA 0.6 ledger invariants: opening + income − expense + transferNet = closing,
 * transfers net-neutral globally, source↓/dest↑ per account, lifecycle edges.
 * Run: npx tsx scripts/run-ledger06-tests.ts
 */
import { reconstructLedgerState, getOpeningBalance, getClosingBalance, type LedgerTransaction, type LedgerAccount } from '../src/finance/ledger';

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: string) {
  if (cond) { pass += 1; console.log(`  PASS ${name}`); }
  else { fail += 1; console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`); }
}

const A: LedgerAccount = { id: 'a' };
const B: LedgerAccount = { id: 'b' };

// 1. Basic invariant
{
  const txs: LedgerTransaction[] = [
    { type: 'income', accountId: 'a', date: '2026-09-01', amountPaise: 100000 },
    { type: 'expense', accountId: 'a', date: '2026-09-02', amountPaise: 40000 },
    { type: 'transfer', accountId: 'a', toAccountId: 'b', date: '2026-09-03', amountPaise: 10000 },
  ];
  const s = reconstructLedgerState(txs, [A, B], '2026-09-01', '2026-09-30');
  check('opening+income-expense=closing', s.openingPaise + s.incomePaise - s.expensePaise === s.closingPaise, JSON.stringify(s));
  check('transfer neutral', s.transferInPaise === s.transferOutPaise);
  const ca = getClosingBalance(A, txs, '2026-09-30');
  const cb = getClosingBalance(B, txs, '2026-09-30');
  check('source decreased', ca === 100000 - 40000 - 10000, String(ca));
  check('dest increased', cb === 10000, String(cb));
  check('aggregate closing', ca + cb === s.closingPaise, `${ca}+${cb} vs ${s.closingPaise}`);
}

// 2. Zero-value / huge / negative-balance / same-timestamp
{
  const txs: LedgerTransaction[] = [
    { type: 'expense', accountId: 'a', date: '2026-09-05', amountPaise: 0 },
    { type: 'expense', accountId: 'a', date: '2026-09-05', amountPaise: 500000000 },
    { type: 'income', accountId: 'a', date: '2026-09-05', amountPaise: 100 },
  ];
  const s = reconstructLedgerState(txs, [A], '2026-09-01', '2026-09-30');
  check('zero ignored, negative balance allowed', s.closingPaise === 100 - 500000000, String(s.closingPaise));
}

// 3. amount vs amountPaise contradiction prefers amountPaise (canonical documented)
{
  const txs: LedgerTransaction[] = [
    { type: 'income', accountId: 'a', date: '2026-09-01', amountPaise: 5000, amount: 999 },
  ];
  const s = reconstructLedgerState(txs, [A], '2026-09-01', '2026-09-30');
  check('amountPaise wins over amount', s.incomePaise === 5000, String(s.incomePaise));
}

// 4. Multiple transfers same day
{
  const txs: LedgerTransaction[] = [
    { type: 'transfer', accountId: 'a', toAccountId: 'b', date: '2026-09-10', amountPaise: 1000 },
    { type: 'transfer', accountId: 'a', toAccountId: 'b', date: '2026-09-10', amountPaise: 2000 },
    { type: 'transfer', accountId: 'b', toAccountId: 'a', date: '2026-09-10', amountPaise: 500 },
  ];
  const s = reconstructLedgerState(txs, [A, B], '2026-09-10', '2026-09-10');
  check('same-day multi-transfer neutral', s.transferInPaise === s.transferOutPaise && s.netFlowPaise === 0);
  check('opening untouched', getOpeningBalance(A, txs, '2026-09-10') === 0);
}

console.log(`\nledger06: ${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
