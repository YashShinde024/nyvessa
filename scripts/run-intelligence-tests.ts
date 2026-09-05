/**
 * Money-intelligence + sheets + PDF regression suite (Phase 20).
 *
 * Covers: FinancialPeriodSummary aggregation & edge cases, comparePeriods,
 * Money Pulse guards, recurring feedback, merchant memory, inbox builder,
 * Wrapped builder (+personality/habits/compare gating), sheet usable-height
 * math, PDF totals/date-range/transfer-exclusion/logo/no-remote-fonts, and
 * OCR direction regression pins.
 *
 * Pure domain code only — no React, no device needed. Run with tsx.
 */
import { summarizePeriod, comparePeriods } from '../src/finance/periodSummary';
import { buildMoneyPulse } from '../src/finance/moneyPulse';
import {
  setRecurringFeedback,
  getRecurringFeedback,
  isRecurringSuggestible,
} from '../src/finance/recurringFeedback';
import {
  recordMerchantChoice,
  suggestMerchantCategory,
  ignoreMerchant,
} from '../src/finance/merchantMemory';
import { buildInbox, inboxHeadline } from '../src/domain/inbox/inboxBuilder';
import { buildWrappedStory } from '../src/domain/wrapped/wrappedBuilder';
import { computeSheetMaxHeight } from '../src/utils/sheetMetrics';
import { PdfReportGenerator } from '../src/services/pdfReportGenerator';
import {
  detectPaymentDirection,
  classifyReceiptSource,
} from '../src/domain/ocr/receiptParser';
import type { Transaction, Account, Category } from '../src/types';

// ---- Minimal localStorage polyfill (Node has none; app code guards it) ----
const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: (i: number) => [...mem.keys()][i] ?? null,
  get length() {
    return mem.size;
  },
} as Storage;

let failed = 0;
function check(id: string, cond: boolean, detail = '') {
  if (!cond) {
    failed++;
    console.log(`  [FAIL] ${id} ${detail}`);
  } else {
    console.log(`  [PASS] ${id}`);
  }
}

let txSeq = 0;
function tx(partial: Partial<Transaction> & { date: string; amount: number; type: 'expense' | 'income' | 'transfer' }): Transaction {
  txSeq++;
  return {
    id: `tx-${txSeq}`,
    amountPaise: Math.round(partial.amount * 100),
    merchant: 'Test Merchant',
    categoryId: 'cat_food',
    accountId: 'acc1',
    paymentMethod: 'UPI',
    time: '12:00',
    timestamp: Date.parse(partial.date),
    source: 'manual',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...partial,
  } as Transaction;
}
const accs: Account[] = [
  { id: 'acc1', name: 'Main', type: 'bank', balance: 50000, balancePaise: 5000000, initialBalancePaise: 20000000, currency: 'INR', isActive: true, createdAt: 0, updatedAt: 0 },
];
const cats: Category[] = [
  { id: 'cat_food', name: 'Food', icon: 'x', color: '#fff', type: 'expense', isDefault: true, subcategories: [], createdAt: 0 },
  { id: 'cat_salary', name: 'Salary', icon: 'x', color: '#fff', type: 'income', isDefault: true, subcategories: [], createdAt: 0 },
];

// ---------------- Period summary ----------------
function summarySuite() {
  console.log('PeriodSummary Suite:');
  const txs = [
    tx({ date: '2026-09-05', amount: 349, type: 'expense', merchant: 'Swiggy' }),
    tx({ date: '2026-09-06', amount: 50000, type: 'income', merchant: 'Acme', categoryId: 'cat_salary' }),
    tx({ date: '2026-09-07', amount: 5000, type: 'transfer', merchant: 'Self' }),
    tx({ date: '2026-08-01', amount: 99999, type: 'expense', merchant: 'Outside' }),
  ];
  const s = summarizePeriod(txs, accs, cats, '2026-09-01', '2026-09-30');
  check('income', s.income === 50000, `got ${s.income}`);
  check('expense', s.expense === 349, `got ${s.expense}`);
  check('transfer-separate', s.transfer === 5000, `got ${s.transfer}`);
  check('netflow', s.netFlow === 50000 - 349, `got ${s.netFlow}`);
  check('transfer-excluded-from-expense', s.expensePaise === 34900);
  check('range-excludes-august', s.transactionCount === 3, `got ${s.transactionCount}`);
  check('counts', s.expenseCount === 1 && s.incomeCount === 1);
  // Correct period accounting: opening = initial + pre-period legs,
  // closing = opening + in-period legs. Never today's balance.
  // initial 200000 − Aug expense 99999 = 100001 opening;
  // 100001 + 50000 − 349 − 5000 (one-sided transfer leg) = 144652 closing.
  check('closing', s.closingBalance === 144652, `got ${s.closingBalance}`);
  check('closing-paise', s.closingBalancePaise === 14465200);
  check('opening', s.openingBalance === 100001, `got ${s.openingBalance}`);
  check('opening-paise', s.openingBalancePaise === 10000100);
  check('close-minus-open-equals-flow-plus-edge', s.closingBalancePaise - s.openingBalancePaise === 4965100 - 500000);
  check('largest', s.largestTransaction?.merchant === 'Swiggy');
  check('savings-rate', s.savingsRate !== null && Math.abs(s.savingsRate - (50000 - 349) / 50000) < 1e-9);
  check('merchant-totals', s.merchantTotals.length === 1 && s.merchantTotals[0].merchant === 'Swiggy');

  const empty = summarizePeriod([], accs, cats, '2026-09-01', '2026-09-30');
  check('empty-zeroes', empty.income === 0 && empty.expense === 0 && empty.netFlow === 0);
  check('empty-no-largest', empty.largestTransaction === null);
  check('empty-no-savings-rate', empty.savingsRate === null);

  const onlyIncome = summarizePeriod([tx({ date: '2026-09-05', amount: 1000, type: 'income' })], accs, cats, '2026-09-01', '2026-09-30');
  check('only-income', onlyIncome.income === 1000 && onlyIncome.expense === 0 && onlyIncome.netFlow === 1000);
  check('only-income-rate-1', onlyIncome.savingsRate === 1);

  const onlyExpense = summarizePeriod([tx({ date: '2026-09-05', amount: 250, type: 'expense' })], accs, cats, '2026-09-01', '2026-09-30');
  check('only-expense-rate-null', onlyExpense.savingsRate === null);

  const zeroNet = summarizePeriod(
    [tx({ date: '2026-09-05', amount: 700, type: 'income' }), tx({ date: '2026-09-06', amount: 700, type: 'expense' })],
    accs, cats, '2026-09-01', '2026-09-30'
  );
  check('zero-net-flow', zeroNet.netFlow === 0 && zeroNet.savingsRate === 0);

  const transfersOnly = summarizePeriod(
    [tx({ date: '2026-09-05', amount: 9000, type: 'transfer' })],
    accs, cats, '2026-09-01', '2026-09-30'
  );
  check('transfers-only', transfersOnly.transfer === 9000 && transfersOnly.expense === 0 && transfersOnly.income === 0);

  const refund = summarizePeriod(
    [tx({ date: '2026-09-05', amount: 649, type: 'income', merchant: 'Refund' })],
    accs, cats, '2026-09-01', '2026-09-30'
  );
  check('refund-is-income', refund.income === 649 && refund.expense === 0);
}

// ---------------- Historical period accounting (Phase 5) ----------------
function periodAccountingSuite() {
  console.log('PeriodAccounting Suite:');
  const A = (id: string, initialPaise: number, createdAt: number): Account => ({
    id, name: id, type: 'bank', balance: 0, balancePaise: 0,
    initialBalancePaise: initialPaise, currency: 'INR', isActive: true,
    createdAt, updatedAt: createdAt,
  });
  const T = (date: string, amount: number, type: 'expense' | 'income' | 'transfer', accountId = 'a', extra: Partial<Transaction> = {}) =>
    tx({ date, amount, type, accountId, ...extra });

  // Past month, fully reconstructable ledger.
  {
    const accounts = [A('a', 1000000, 0)]; // ₹10,000 seed, ancient
    const txs = [
      T('2026-07-10', 2000, 'income'),
      T('2026-07-11', 500, 'expense'),
      T('2026-08-05', 300, 'expense'),
      T('2026-08-20', 1000, 'income'),
    ];
    const aug = summarizePeriod(txs, accounts, cats, '2026-08-01', '2026-08-31');
    check('past-opening', aug.openingBalance === 10000 + 2000 - 500, `got ${aug.openingBalance}`);
    check('past-closing', aug.closingBalance === 10000 + 2000 - 500 + 1000 - 300, `got ${aug.closingBalance}`);
    check('past-close-open-delta', aug.closingBalancePaise - aug.openingBalancePaise === 100000 - 30000);
  }

  // Future empty period: opening == closing == full history state.
  {
    const accounts = [A('a', 1000000, 0)];
    const txs = [T('2026-07-10', 2000, 'income'), T('2026-07-11', 500, 'expense')];
    const fut = summarizePeriod(txs, accounts, cats, '2027-01-01', '2027-01-31');
    check('future-open', fut.openingBalance === 11500, `got ${fut.openingBalance}`);
    check('future-flat', fut.closingBalance === fut.openingBalance && fut.transactionCount === 0);
  }

  // Transfers during period: two-legged neutrality (global unchanged).
  {
    const accounts = [A('a', 1000000, 0), A('b', 500000, 0)];
    const txs = [T('2026-09-10', 3000, 'transfer', 'a', { toAccountId: 'b' })];
    const s = summarizePeriod(txs, accounts, cats, '2026-09-01', '2026-09-30');
    check('transfer-neutral', s.closingBalance === s.openingBalance, `open ${s.openingBalance} close ${s.closingBalance}`);
    check('transfer-open-sums-seeds', s.openingBalance === 15000, `got ${s.openingBalance}`);
    check('transfer-volume-tracked', s.transfer === 3000);
  }

  // Transfer before period moves money between accounts, not net worth.
  {
    const accounts = [A('a', 1000000, 0), A('b', 0, 0)];
    const txs = [T('2026-08-10', 4000, 'transfer', 'a', { toAccountId: 'b' })];
    const s = summarizePeriod(txs, accounts, cats, '2026-09-01', '2026-09-30');
    check('transfer-before-neutral', s.openingBalance === 10000 && s.closingBalance === 10000, `got ${s.openingBalance}/${s.closingBalance}`);
  }

  // Income/expense before period shift opening, not in-period totals.
  {
    const accounts = [A('a', 0, 0)];
    const txs = [
      T('2026-08-01', 5000, 'income'),
      T('2026-08-02', 1500, 'expense'),
      T('2026-09-05', 200, 'expense'),
    ];
    const s = summarizePeriod(txs, accounts, cats, '2026-09-01', '2026-09-30');
    check('before-shifts-opening', s.openingBalance === 3500, `got ${s.openingBalance}`);
    check('before-closing', s.closingBalance === 3300, `got ${s.closingBalance}`);
    check('before-period-count', s.transactionCount === 1);
  }

  // Edits: corrected amount recomputes both ends identically.
  {
    const accounts = [A('a', 1000000, 0)];
    const mk = (amt: number) => summarizePeriod([T('2026-09-05', amt, 'expense')], accounts, cats, '2026-09-01', '2026-09-30');
    check('edit-recomputes', mk(349).closingBalance - mk(999).closingBalance === 650);
  }

  // Deletions: removing a tx restores its legs.
  {
    const accounts = [A('a', 1000000, 0)];
    const withTx = summarizePeriod([T('2026-09-05', 349, 'expense')], accounts, cats, '2026-09-01', '2026-09-30');
    const withoutTx = summarizePeriod([], accounts, cats, '2026-09-01', '2026-09-30');
    check('delete-restores', withoutTx.closingBalance - withTx.closingBalance === 349);
  }

  // Reversals: income then matching refund-expense nets to zero flow.
  {
    const accounts = [A('a', 0, 0)];
    const s = summarizePeriod([
      T('2026-09-05', 649, 'income', 'a', { merchant: 'Store' }),
      T('2026-09-06', 649, 'expense', 'a', { merchant: 'Store refund' }),
    ], accounts, cats, '2026-09-01', '2026-09-30');
    check('reversal-nets-zero', s.netFlow === 0 && s.closingBalance === s.openingBalance);
  }

  // Multiple accounts, one created mid-period.
  {
    const midCreate = new Date('2026-09-15T00:00:00').getTime();
    const accounts = [A('a', 1000000, 0), { ...A('b', 500000, midCreate) }];
    const txs = [T('2026-09-20', 1000, 'income', 'b')];
    const s = summarizePeriod(txs, accounts, cats, '2026-09-01', '2026-09-30');
    check('mid-create-opening', s.openingBalance === 10000, `got ${s.openingBalance}`);
    check('mid-create-closing', s.closingBalance === 10000 + 5000 + 1000, `got ${s.closingBalance}`);
  }

  // Account created after the period contributes nothing.
  {
    const later = new Date('2026-10-05T00:00:00').getTime();
    const accounts = [A('a', 1000000, 0), { ...A('b', 500000, later) }];
    const s = summarizePeriod([], accounts, cats, '2026-09-01', '2026-09-30');
    check('late-create-excluded', s.openingBalance === 10000 && s.closingBalance === 10000);
  }

  // Current balance stays separate: future-dated txs do not leak into close.
  {
    const accounts = [A('a', 1000000, 0)];
    const txs = [
      T('2026-09-05', 100, 'expense'),
      T('2026-10-05', 777, 'expense'),
    ];
    const s = summarizePeriod(txs, accounts, cats, '2026-09-01', '2026-09-30');
    check('future-excluded', s.closingBalance === 10000 - 100 && s.expense === 100, `got ${s.closingBalance}/${s.expense}`);
  }
}

// ---------------- Large dataset ----------------
function largeDatasetSuite() {
  console.log('LargeDataset Suite:');
  // Large dataset guard: 100k txs aggregate correctly and fast.
  const big: Transaction[] = [];
  for (let i = 0; i < 100000; i++) {
    big.push(tx({
      date: `2026-09-${String((i % 28) + 1).padStart(2, '0')}`,
      amount: 10,
      type: i % 10 === 0 ? 'income' : 'expense',
      merchant: `M${i % 50}`,
    }));
  }
  const t0 = Date.now();
  const bigSum = summarizePeriod(big, accs, cats, '2026-09-01', '2026-09-30');
  const ms = Date.now() - t0;
  check('big-count', bigSum.transactionCount === 100000, `got ${bigSum.transactionCount}`);
  check('big-expense', bigSum.expense === 90000 * 10, `got ${bigSum.expense}`);
  check('big-fast', ms < 5000, `${ms}ms`);
}

// ---------------- Compare ----------------
function compareSuite() {
  console.log('Compare Suite:');
  const mk = (exp: number, inc: number, n: number) =>
    summarizePeriod(
      Array.from({ length: n }, (_, i) =>
        tx({ date: `2026-09-${String(i + 1).padStart(2, '0')}`, amount: exp / n, type: 'expense' })
      ).concat(inc > 0 ? [tx({ date: '2026-09-15', amount: inc, type: 'income' })] : []),
      accs, cats, '2026-09-01', '2026-09-30'
    );
  const cur = mk(1100, 0, 5);
  const prev = mk(1000, 0, 5);
  const cmp = comparePeriods(cur, prev);
  check('spend-up-10', cmp.spendingPctChange !== null && Math.abs(cmp.spendingPctChange - 10) < 0.5, `got ${cmp.spendingPctChange}`);
  check('sufficient', cmp.isDataSufficient === true);
  const thin = comparePeriods(cur, summarizePeriod([], accs, cats, '2026-08-01', '2026-08-31'));
  check('insufficient-prev', thin.isDataSufficient === false && thin.spendingPctChange === null);
}

// ---------------- Pulse ----------------
function pulseSuite() {
  console.log('Pulse Suite:');
  check('pulse-empty', buildMoneyPulse([], null).length === 0);
  const one = [tx({ date: '2026-09-20', amount: 100, type: 'expense' })];
  check('pulse-thin', buildMoneyPulse(one, null).length === 0);
  const twoWeeks = [
    tx({ date: '2026-09-18', amount: 1000, type: 'expense' }),
    tx({ date: '2026-09-10', amount: 2000, type: 'expense' }),
  ];
  const p = buildMoneyPulse(twoWeeks, null, new Date('2026-09-20T12:00:00'));
  check('pulse-wow-down', p.some((x) => /50% lower/.test(x.text)), JSON.stringify(p.map((x) => x.text)));
  check('pulse-cap-3', buildMoneyPulse(twoWeeks, null).length <= 3);
}

// ---------------- Feedback + memory ----------------
function feedbackSuite() {
  console.log('Feedback/Memory Suite:');
  setRecurringFeedback('Netflix', 'never');
  check('never-sticks', getRecurringFeedback('Netflix') === 'never');
  check('not-suggestible', isRecurringSuggestible('Netflix') === false);
  setRecurringFeedback('Netflix', 'confirmed');
  check('confirm-overwrites', getRecurringFeedback('Netflix') === 'confirmed');
  check('unknown-null', getRecurringFeedback('Nope-xyz') === null);

  recordMerchantChoice('Amazon', 'cat_shopping');
  recordMerchantChoice('Amazon', 'cat_shopping');
  const sug = suggestMerchantCategory('  amazon ');
  check('memory-suggests', sug?.categoryId === 'cat_shopping', JSON.stringify(sug));
  check('memory-conf-capped', (sug?.confidence || 0) <= 0.95);
  ignoreMerchant('Amazon');
  check('memory-ignore', suggestMerchantCategory('Amazon') === null);
  check('memory-unknown', suggestMerchantCategory('zzz-nope') === null);
}

// ---------------- Inbox ----------------
function inboxSuite() {
  console.log('Inbox Suite:');
  check('inbox-empty', buildInbox({ ocrPending: 0, statementPending: 0, duplicates: [], categorySuggestions: [], recurringSuggestions: [], uncertainDirection: [], backupWarning: null }).length === 0);
  check('headline-null', inboxHeadline(0) === null);
  check('headline-1', inboxHeadline(1) === '1 item needs your attention');
  check('headline-5', inboxHeadline(5) === '5 items need your attention');
  const items = buildInbox({
    ocrPending: 2,
    statementPending: 3,
    duplicates: [{ id: 'a', merchant: 'Swiggy', amount: 349 }],
    categorySuggestions: [{ transactionId: 't1', merchant: 'Amazon', suggestedCategoryName: 'Shopping' }],
    recurringSuggestions: [{ merchant: 'Netflix', amount: 649, interval: 'monthly' }],
    uncertainDirection: [{ id: 'u1', merchant: 'X', amount: 10 }],
    backupWarning: 'No backup yet.',
  });
  const kinds = items.map((i) => i.kind);
  for (const k of ['ocr-review', 'statement-review', 'duplicate', 'category-suggestion', 'recurring-suggestion', 'uncertain-direction', 'backup-warning'] as const) {
    check(`inbox-has-${k}`, kinds.includes(k));
  }
  const many = buildInbox({
    ocrPending: 0, statementPending: 0,
    duplicates: Array.from({ length: 9 }, (_, i) => ({ id: `d${i}`, merchant: 'M', amount: i })),
    categorySuggestions: [], recurringSuggestions: [], uncertainDirection: [], backupWarning: null,
  });
  check('inbox-dup-cap-5', many.filter((i) => i.kind === 'duplicate').length === 5);
}

// ---------------- Wrapped ----------------
function wrappedSuite() {
  console.log('Wrapped Suite:');
  const none = buildWrappedStory('2026-09',
    summarizePeriod([], accs, cats, '2026-09-01', '2026-09-30'), null, []);
  check('wrapped-no-data', none.eligible === false);

  const thin = [tx({ date: '2026-09-05', amount: 100, type: 'expense' })];
  const thinStory = buildWrappedStory('2026-09',
    summarizePeriod(thin, accs, cats, '2026-09-01', '2026-09-30'), null, thin);
  check('wrapped-thin', thinStory.eligible === false);

  const txs: Transaction[] = [];
  const merchants = ['Swiggy', 'Swiggy', 'Uber', 'Amazon', 'Swiggy', 'Netflix', 'Swiggy'];
  merchants.forEach((m, i) => {
    txs.push(tx({ date: `2026-09-${String(i + 3).padStart(2, '0')}`, amount: 300 + i * 50, type: 'expense', merchant: m, time: '19:30' }));
  });
  txs.push(tx({ date: '2026-09-15', amount: 60000, type: 'income', merchant: 'Acme', categoryId: 'cat_salary' }));
  const cur = summarizePeriod(txs, accs, cats, '2026-09-01', '2026-09-30');
  const story = buildWrappedStory('2026-09', cur, null, txs);
  check('wrapped-eligible', story.eligible === true);
  // No previous month → compare card correctly omitted (9 cards).
  check('wrapped-9-without-compare', story.cards.length === 9, `got ${story.cards.length}`);
  check('wrapped-ids', ['month', 'biggest-spend', 'distribution', 'top-merchant', 'biggest-tx', 'flow', 'habit', 'personality', 'summary'].every((id, i) => story.cards[i]?.id === id));
  // With sufficient prior data → compare card appears (10 cards).
  const prevTxs = [3, 10, 17, 24].map((d) =>
    tx({ date: `2026-08-${String(d).padStart(2, '0')}`, amount: 900, type: 'expense', merchant: `Old${d}` }));
  const prev = summarizePeriod(prevTxs, accs, cats, '2026-08-01', '2026-08-31');
  const story2 = buildWrappedStory('2026-09', cur, prev, txs);
  check('wrapped-10-with-compare', story2.cards.length === 10 && story2.cards[7]?.id === 'compare',
    `got ${story2.cards.length}`);
  check('wrapped-share', story.share !== null && story.share.topMerchant === 'Swiggy');
  check('wrapped-personality', story.personality !== null && typeof story.personalityWhy === 'string');

  // Planner branch: high savings.
  const rich = txs.concat([tx({ date: '2026-09-20', amount: 200000, type: 'income', merchant: 'Bonus', categoryId: 'cat_salary' })]);
  const richStory = buildWrappedStory('2026-09',
    summarizePeriod(rich, accs, cats, '2026-09-01', '2026-09-30'), null, rich);
  check('wrapped-planner', richStory.personality === 'Planner');

  // Weekend warrior branch.
  const wknd = [6, 7, 13, 14, 20, 21].map((d) =>
    tx({ date: `2026-09-${String(d).padStart(2, '0')}`, amount: 500, type: 'expense', merchant: `Shop${d}` }));
  const wkStory = buildWrappedStory('2026-09',
    summarizePeriod(wknd, accs, cats, '2026-09-01', '2026-09-30'), null, wknd);
  check('wrapped-weekend', wkStory.personality === 'Weekend Warrior');
}

// ---------------- Sheets ----------------
function sheetSuite() {
  console.log('SheetMetrics Suite:');
  check('short-screen', computeSheetMaxHeight({ viewportH: 568, keyboardInset: 0, safeBottom: 20, sizeFraction: 0.85 }) === 425);
  const tall = computeSheetMaxHeight({ viewportH: 900, keyboardInset: 0, safeBottom: 20, sizeFraction: 0.85 });
  check('tall-screen', tall === Math.floor((900 - 20 - 48) * 0.85), `got ${tall}`);
  const kb = computeSheetMaxHeight({ viewportH: 500, keyboardInset: 300, safeBottom: 20, sizeFraction: 0.85 });
  check('keyboard-single-subtract', kb === 367, `got ${kb}`); // vv height already excludes IME: no double count
  check('floor-never-exceeds-usable', computeSheetMaxHeight({ viewportH: 200, keyboardInset: 0, safeBottom: 20, sizeFraction: 0.85 }) === 132);
  check('zero-usable', computeSheetMaxHeight({ viewportH: 40, keyboardInset: 0, safeBottom: 20, sizeFraction: 0.85 }) === 0);
  check('fraction-clamped', computeSheetMaxHeight({ viewportH: 800, keyboardInset: 0, safeBottom: 0, sizeFraction: 5 }) <= 800 - 48);
}

// ---------------- PDF ----------------
async function pdfSuite() {
  console.log('PDF Suite:');
  const txs = [
    tx({ date: '2026-09-05', amount: 349, type: 'expense', merchant: 'Swiggy' }),
    tx({ date: '2026-09-06', amount: 50000, type: 'income', merchant: 'Acme', categoryId: 'cat_salary' }),
    tx({ date: '2026-09-07', amount: 5000, type: 'transfer', merchant: 'Self' }),
  ];
  const params = {
    startDate: '2026-09-01',
    endDate: '2026-09-30',
    periodLabel: 'September 2026',
    transactions: txs,
    categories: cats,
    accounts: accs,
    currency: 'INR',
    userName: 'Test',
  };
  PdfReportGenerator.__setLogoForTests('data:image/png;base64,iVBORw0KGgo=');
  const html = await PdfReportGenerator.generateReportHtmlAsync(params);
  PdfReportGenerator.__setLogoForTests(undefined);
  check('pdf-has-income', html.includes('50,000'));
  check('pdf-has-expense', html.includes('349'));
  check('pdf-logo-embedded', html.includes('data:image/png;base64,iVBORw0KGgo='));
  check('pdf-no-relative-logo', !html.includes('src="brand/nyvessa-wordmark.png"'));
  check('pdf-no-remote-fonts', !/fonts\.googleapis|@import\s+url\(http/i.test(html));
  check('pdf-ledger-totals', html.includes('Period totals'));
  check('pdf-transfers-row', /Transfers/.test(html));
  // Transfers excluded: expense line must show 349, never 5,349.
  check('pdf-transfer-excluded', !html.includes('5,349') && html.includes('349'));
  // Date range: August tx must not leak in.
  const html2 = PdfReportGenerator.generateReportHtml({
    ...params,
    transactions: [...txs, tx({ date: '2026-08-01', amount: 777777, type: 'expense', merchant: 'Outside' })],
  });
  check('pdf-date-range', !html2.includes('777,777') && !html2.includes('Outside'));
}

// ---------------- OCR direction pins ----------------
function directionSuite() {
  console.log('Direction Suite:');
  const cases: Array<[string, string, 'expense' | 'income' | 'unknown' | 'transfer']> = [
    ['paid-to', 'Paid to Swiggy\n₹349', 'expense'],
    ['sent-to', 'Sent to Rahul\n₹500', 'expense'],
    ['received-from', 'Received from Priya\n₹1200', 'income'],
    ['credited', 'Amount credited ₹12000 salary', 'income'],
    ['bare-success', 'Payment successful\n₹1299', 'unknown'],
    ['bare-txn', 'Transaction successful', 'unknown'],
    ['hindi-sent', 'पैसे भेजे\n₹500', 'expense'],
    ['hindi-got', 'पैसे मिले\n₹500', 'income'],
    ['hinglish-sent', 'paise bheje 500 to Rahul', 'expense'],
    ['hinglish-got', 'paise mile 500', 'income'],
  ];
  for (const [id, text, want] of cases) {
    check(`dir-${id}`, detectPaymentDirection(text) === want, `got ${detectPaymentDirection(text)}`);
  }
  check('classify-dark', classifyReceiptSource(['Payment Successful', 'Paid to X', 'UPI Ref 123']) === 'payment_screenshot');
  check('classify-receipt', classifyReceiptSource(['GSTIN 29ABCDE1234F1Z5', 'CGST 9%', 'Thank you visit again']) === 'receipt');
}

async function main() {
  summarySuite();
  largeDatasetSuite();
  periodAccountingSuite();
  compareSuite();
  pulseSuite();
  feedbackSuite();
  inboxSuite();
  wrappedSuite();
  sheetSuite();
  await pdfSuite();
  directionSuite();
  console.log(failed === 0 ? 'All intelligence suites passed' : `${failed} FAILED`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Test suite crashed:', err);
  process.exit(1);
});
