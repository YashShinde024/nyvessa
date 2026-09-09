/**
 * Money Story + Financial Health invariant suite (v0.5.x).
 * Pure domain — runs in Node via tsx, no browser/device needed.
 */
import { buildMoneyStoryModel } from '../src/finance/moneyStoryModel';
import { assessFinancialHealth } from '../src/finance/financialHealth';
import { destinationForMessage } from '../src/domain/notifications/scheduler';
import { normalizeSearchQuery } from '../src/utils/search';
import type { Account, Category, Transaction } from '../src/types';

let passed = 0;
let failed = 0;
function assert(suite: string, name: string, cond: boolean, extra = '') {
  if (cond) {
    passed++;
    console.log(`  [PASS] ${name}`);
  } else {
    failed++;
    console.log(`  [FAIL] ${name} ${extra}`);
  }
}

const acc: Account = {
  id: 'a1', name: 'HDFC', type: 'bank', balance: 0, balancePaise: 0,
  initialBalancePaise: 1000000, currency: 'INR', isActive: true,
  createdAt: new Date(2026, 0, 1).getTime(), updatedAt: Date.now(),
};
const cat: Category = {
  id: 'cat_food', name: 'Food', icon: 'x', color: 'y', type: 'expense',
  isDefault: true, subcategories: [], createdAt: 0,
};
function tx(partial: Partial<Transaction> & { id: string }): Transaction {
  return {
    amount: 0, amountPaise: 0, type: 'expense', merchant: 'M', categoryId: 'cat_food',
    accountId: 'a1', date: '2026-09-10', time: '12:00', timestamp: 1,
    source: 'manual', createdAt: 1, updatedAt: 1, ...partial,
  } as Transaction;
}

console.log('Money Story invariants:');
const m = buildMoneyStoryModel({
  transactions: [
    tx({ id: 't1', type: 'income', merchant: 'Salary', amountPaise: 5000000, date: '2026-09-05', categoryId: '' }),
    tx({ id: 't2', type: 'expense', merchant: 'Swiggy', amountPaise: 34950, date: '2026-09-10' }),
    tx({ id: 't3', type: 'expense', merchant: 'Uber', amountPaise: 18500, date: '2026-09-11' }),
    tx({ id: 't4', type: 'transfer', merchant: 'Self', amountPaise: 1000000, date: '2026-09-12', toAccountId: 'a2', categoryId: '' }),
  ],
  accounts: [acc],
  categories: [cat],
  startDate: '2026-09-01',
  endDate: '2026-09-30',
  periodLabel: 'September',
  keyChange: 'Spending is down 5% compared to last month.',
});
assert('story', 'opening = initial (no prior legs)', m.openingPaise === 1000000, `got ${m.openingPaise}`);
assert('story', 'income paise exact', m.incomePaise === 5000000, `got ${m.incomePaise}`);
assert('story', 'expense paise exact', m.expensePaise === 53450, `got ${m.expensePaise}`);
assert('story', 'transfer tracked separately', m.transferPaise === 1000000, `got ${m.transferPaise}`);
assert('story', 'net excludes transfers', m.netPaise === 5000000 - 53450, `got ${m.netPaise}`);
assert('story', 'opening + net + transfer legs = closing', m.openingPaise + m.netPaise + m.transferInPaise - m.transferOutPaise === m.closingPaise, `${m.openingPaise}+${m.netPaise}+${m.transferInPaise}-${m.transferOutPaise} vs ${m.closingPaise}`);
assert('story', 'largest ranked desc', m.largest[0].merchant === 'Salary' && m.largest.length === 3, JSON.stringify(m.largest.map((x) => x.merchant)));
assert('story', 'top categories food-only', m.topCategories.length === 1 && m.topCategories[0].amountPaise === 53450);
assert('story', 'sufficient + key change kept', m.sufficient && m.keyChange !== null);

const empty = buildMoneyStoryModel({
  transactions: [], accounts: [acc], categories: [cat],
  startDate: '2026-09-01', endDate: '2026-09-30', periodLabel: 'September',
});
assert('story', 'zero-data insufficient, never fabricated', !empty.sufficient && empty.netPaise === 0);

console.log('Financial Health honesty:');
const thin = assessFinancialHealth([], 0);
assert('health', 'thin history all insufficient', thin.every((d) => d.status === 'insufficient-data'));
assert('health', 'every dimension explains itself', thin.every((d) => d.explanation.length > 10 && d.period === 'last 28 days'));
const many: Transaction[] = [];
for (let i = 1; i <= 8; i++) {
  many.push(tx({ id: `i${i}`, type: 'income', merchant: 'Salary', amountPaise: 2000000, date: `2026-09-0${Math.min(i, 9)}`, categoryId: '' }));
  many.push(tx({ id: `e${i}`, type: 'expense', merchant: 'Food', amountPaise: 100000, date: `2026-09-${String(10 + i).padStart(2, '0')}` }));
}
const rich = assessFinancialHealth(many, 100000);
const cash = rich.find((d) => d.id === 'cash-stability')!;
assert('health', 'positive cashflow healthy with evidence', cash.status === 'healthy' && cash.evidence.includes('in vs'));
assert('health', 'rich model explains every axis', rich.every((d) => d.explanation.length > 10 && d.period.length > 0));

console.log('Notification deep-link continuity:');
assert('notif', 'logging tap routes to capture', destinationForMessage('en-log-01') === 'capture');
assert('notif', 'spending tap routes to insights', destinationForMessage('en-spend-01') === 'insights');
assert('notif', 'budget tap routes to insights', destinationForMessage('en-budget-01') === 'insights');
assert('notif', 'balance tap routes to home', destinationForMessage('en-balance-01') === 'dashboard');
assert('notif', 'unknown id falls back to home', destinationForMessage('???') === 'dashboard');

console.log('Search normalization:');
assert('search', 'case + spacing tolerant', normalizeSearchQuery('  SWIGGY  Limited ') === 'swiggy limited');
assert('search', 'diacritics stripped', normalizeSearchQuery('caf\u00e9') === 'cafe');

console.log(`\nStory+Health: ${passed} passed, ${failed} failed, ${passed + failed} total`);
if (failed > 0) process.exit(1);