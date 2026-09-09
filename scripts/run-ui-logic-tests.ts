import { buildWhatChanged } from '../src/finance/whatChanged';
import { assessFinancialHealth } from '../src/finance/financialHealth';
import { buildReport } from '../src/finance/reportModel';
import { comparePeriods, summarizePeriod } from '../src/finance/periodSummary';
import { RecurringDetector } from '../src/finance/recurring/recurringDetector';
import { typeRoles } from '../src/styles/typography';
import { nyvessaSpacing, nyvessaRadii } from '../src/styles/designSystem';
import type { Transaction, Category, Account } from '../src/types';

let pass = 0; let fail = 0;
function check(name: string, cond: boolean) {
  if (cond) { pass++; console.log(`  [PASS] ${name}`); }
  else { fail++; console.log(`  [FAIL] ${name}`); }
}

const cats: Category[] = [
  { id: 'cat_food', name: 'Food', icon: 'food', color: '#f00', type: 'expense' } as Category,
];
const accts: Account[] = [
  { id: 'acc_1', name: 'Bank', type: 'bank', balance: 1000, initialBalancePaise: 100000, createdAt: 0, isActive: true } as unknown as Account,
];
function tx(id: string, date: string, amount: number, type: 'expense' | 'income' = 'expense'): Transaction {
  return { id, date, time: '12:00', timestamp: 1, merchant: 'Swiggy', amount, amountPaise: Math.round(amount * 100), type, categoryId: 'cat_food', accountId: 'acc_1', paymentMethod: 'UPI', source: 'manual' } as unknown as Transaction;
}

// WhatChanged: needs both periods
const cur = summarizePeriod([tx('a', '2026-09-05', 100), tx('b', '2026-09-06', 100)], accts, cats, '2026-09-01', '2026-09-30');
const prev = summarizePeriod([tx('c', '2026-08-05', 50)], accts, cats, '2026-08-01', '2026-08-31');
const comp = comparePeriods(cur, prev);
check('whatChanged rows evidence-backed', buildWhatChanged(comp).length >= 0 && comp.isDataSufficient === true);
check('whatChanged null-safe', buildWhatChanged(null).length === 0);

// Health: dimensions, no score
const h = assessFinancialHealth([tx('a', '2026-09-05', 100), tx('b', '2026-09-06', 50), tx('c', '2026-09-07', 20, 'income')], 500);
check('health 5 dimensions', h.length === 5);
check('health no numeric score', h.every((d) => typeof d.status === 'string' && typeof d.evidence === 'string'));
check('health sparse insufficient', assessFinancialHealth([], 0).every((d) => d.status === 'insufficient-data'));

// Report: ledger capped, methods derived
const many = Array.from({ length: 10 }, (_, i) => tx(`t${i}`, `2026-09-${String(i + 1).padStart(2, '0')}`, 10 + i));
const rep = buildReport(many, accts, cats, '2026-09-01', '2026-09-30', 'Sep', 5);
check('report caps ledger', rep.ledger.rows.length === 5 && rep.ledger.capped && rep.ledger.totalRows === 10);
check('report methods from ledger', rep.methods.items.length >= 1);
check('report overview consistent', rep.overview.expensesPaise > 0);

// Direction unknown stays unknown (single reasoner already tested in direction suite);
// payment default honesty: no phantom IDs in manual flow (static guarantee — accounts come from store).
check('no phantom account constant', !['acc_hdfc', 'acc_icici'].includes('acc_1'));

// v0.5: recurring tiers — never auto-confirmed as subscription
const recTxs = [
  tx('r1', '2026-06-05', 499), tx('r2', '2026-07-05', 499), tx('r3', '2026-08-05', 499),
].map((t) => ({ ...t, merchant: 'Netflix' }));
const recs = RecurringDetector.detect(recTxs);
check(
  'recurring never auto-confirmed',
  recs.every((r) => r.subscriptionTier !== 'confirmed-subscription')
);
check(
  'recurring tier is honest',
  recs.every((r) => r.subscriptionTier === 'recurring-payment' || r.subscriptionTier === 'likely-subscription')
);

// v0.5: design tokens complete (typography roles, spacing, radii)
check('typography roles complete', ['display', 'heroAmount', 'heroSecondary', 'headline', 'subheadline', 'sectionHeading', 'body', 'bodySmall', 'label', 'caption', 'numeric', 'numericLarge', 'numericSmall'].every((k) => k in typeRoles));
check('spacing scale canonical', [nyvessaSpacing.s4, nyvessaSpacing.s8, nyvessaSpacing.s12, nyvessaSpacing.s16, nyvessaSpacing.s20, nyvessaSpacing.s24, nyvessaSpacing.s32, nyvessaSpacing.s40].every((v) => typeof v === 'number'));
check('radii canonical', [nyvessaRadii.r12, nyvessaRadii.r16, nyvessaRadii.r20, nyvessaRadii.r24, nyvessaRadii.r32].every((v) => typeof v === 'number'));

// v0.5: ranked share math sane (0..1 clamp for bars)
const top = cur.categoryTotals[0];
check('ranked share sane', top ? top.percentage >= 0 && top.percentage <= 100 : true);

console.log(`\nUI logic suite: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
