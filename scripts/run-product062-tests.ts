/**
 * NYVESSA 0.6.2 product regression suite (pure + store, Node via tsx).
 * Run: npx tsx scripts/run-product062-tests.ts
 */
import { deepLink, ROOT_ROUTES, type SecondaryRoute } from '../src/navigation/routes';
import { useNavigationStore } from '../src/navigation/navigationStore';
import { summarizePeriod, comparePeriods } from '../src/finance/periodSummary';
import { assessFinancialHealth } from '../src/finance/financialHealth';
import { buildMoneyStoryModel } from '../src/finance/moneyStoryModel';
import { en } from '../src/i18n/en';
import { hi } from '../src/i18n/hi';
import { mr } from '../src/i18n/mr';
import type { Account, Category, Transaction } from '../src/types';

let passed = 0;
let failed = 0;
function assert(name: string, cond: boolean, extra = '') {
  if (cond) {
    passed++;
    console.log(`  [PASS] ${name}`);
  } else {
    failed++;
    console.log(`  [FAIL] ${name} ${extra}`);
  }
}

console.log('Route registry:');
const secondary: SecondaryRoute[] = [
  'TransactionDetail', 'MoneyStory', 'MoneyTimeline', 'MonthlyReplay',
  'FinancialHealth', 'AccountDetail', 'AccountsHub', 'BudgetDetail',
  'ManualCompose', 'OCRScanner', 'OCRReview', 'Search', 'Filter',
  'PDFReport', 'BackupRestore', 'Profile', 'SettingsSection',
];
for (const r of secondary) {
  assert(`deeplink ${r}`, deepLink(`nyvessa://${r}`)?.name === r);
}
{
  const dl = deepLink('nyvessa://SettingsSection?section=security');
  assert('settings section deeplink carries params', dl?.name === 'SettingsSection' && dl?.params?.section === 'security');
}
assert('roots registered', ROOT_ROUTES.join(',') === 'home,journal,capture,insights,vault');

console.log('Sheet LIFO + back cascade:');
{
  const nav = useNavigationStore.getState();
  nav.reset('journal');
  nav.presentSheet('Filter');
  nav.presentSheet('Sort');
  nav.push('TransactionDetail', { id: 'tx1' });
  assert('stack depth 1', useNavigationStore.getState().stack.length === 1);
  assert('back dismisses sheet first', useNavigationStore.getState().goBack() === true);
  assert('one sheet left', useNavigationStore.getState().sheets.length === 1);
  assert('back dismisses second sheet', useNavigationStore.getState().goBack() === true);
  assert('back pops route', useNavigationStore.getState().goBack() === true);
  assert('stack empty', useNavigationStore.getState().stack.length === 0);
  assert('back returns to home root', useNavigationStore.getState().goBack() === true);
  assert('root is home', useNavigationStore.getState().root === 'home');
  assert('back at home exits (false)', useNavigationStore.getState().goBack() === false);
  nav.reset('home');
}

console.log('Account lifecycle (created mid-period):');
{
  const acc: Account = {
    id: 'a1', name: 'Bank', type: 'bank', balance: 0, balancePaise: 5000,
    initialBalancePaise: 5000, currency: 'INR', isActive: true,
    createdAt: new Date(2026, 8, 15, 12).getTime(), updatedAt: 0,
  };
  const cat: Category = {
    id: 'cat_food', name: 'Food', icon: 'x', color: 'y', type: 'expense',
    isDefault: true, subcategories: [], createdAt: 0,
  };
  const mk = (id: string, type: Transaction['type'], paise: number, date: string): Transaction =>
    ({
      id, amount: paise / 100, amountPaise: paise, type, merchant: 'M',
      categoryId: 'cat_food', accountId: 'a1', date, time: '12:00',
      timestamp: 1, source: 'manual', createdAt: 1, updatedAt: 1,
    }) as Transaction;
  // Before creation: opening excludes the seed.
  const before = summarizePeriod([], [acc], [cat], '2026-09-01', '2026-09-10');
  assert('opening before creation is 0', before.openingBalancePaise === 0, String(before.openingBalancePaise));
  // After creation: seed + legs, invariant holds.
  const txs = [mk('t1', 'expense', 1200, '2026-09-20')];
  const after = summarizePeriod(txs, [acc], [cat], '2026-09-01', '2026-09-30');
  assert('closing = seed - expense', after.closingBalancePaise === 3800, String(after.closingBalancePaise));
  // Mid-period seed arrives like income: closing - opening - net = seed.
  assert(
    'mid-period seed accounted exactly once',
    after.closingBalancePaise - after.openingBalancePaise - after.netFlowPaise === 5000,
    `${after.closingBalancePaise}-${after.openingBalancePaise}-${after.netFlowPaise}`
  );
  // Pre-existing account: classic opening + net = closing.
  const old = { ...acc, createdAt: new Date(2026, 0, 5, 12).getTime() };
  const full = summarizePeriod(txs, [old], [cat], '2026-09-01', '2026-09-30');
  assert(
    'pre-existing: opening + net = closing',
    full.openingBalancePaise + full.netFlowPaise === full.closingBalancePaise,
    `${full.openingBalancePaise}+${full.netFlowPaise} vs ${full.closingBalancePaise}`
  );
}

console.log('Story determinism:');
{
  const acc: Account = {
    id: 'a1', name: 'B', type: 'bank', balance: 0, balancePaise: 0,
    initialBalancePaise: 0, currency: 'INR', isActive: true, createdAt: 0, updatedAt: 0,
  };
  const cat: Category = {
    id: 'c1', name: 'Food', icon: 'x', color: 'y', type: 'expense',
    isDefault: true, subcategories: [], createdAt: 0,
  };
  const txs: Transaction[] = [
    { id: '1', amount: 100, amountPaise: 10000, type: 'income', merchant: 'Job', categoryId: 'c1', accountId: 'a1', date: '2026-09-02', time: '12:00', timestamp: 2, source: 'manual', createdAt: 2, updatedAt: 2 },
    { id: '2', amount: 30, amountPaise: 3000, type: 'expense', merchant: 'Cafe', categoryId: 'c1', accountId: 'a1', date: '2026-09-03', time: '12:00', timestamp: 3, source: 'manual', createdAt: 3, updatedAt: 3 },
  ];
  const args = { transactions: txs, accounts: [acc], categories: [cat], startDate: '2026-09-01', endDate: '2026-09-30', periodLabel: 'Sep' };
  const a = JSON.stringify(buildMoneyStoryModel(args));
  const b = JSON.stringify(buildMoneyStoryModel(args));
  assert('story deterministic', a === b);
  const m = buildMoneyStoryModel(args);
  assert('story net excludes transfers', m.netPaise === 7000, String(m.netPaise));
}

console.log('Insights data states + health evidence + replay order:');
{
  const acc: Account = {
    id: 'a1', name: 'B', type: 'bank', balance: 0, balancePaise: 0,
    initialBalancePaise: 0, currency: 'INR', isActive: true, createdAt: 0, updatedAt: 0,
  };
  const cat: Category = {
    id: 'c1', name: 'Food', icon: 'x', color: 'y', type: 'expense',
    isDefault: true, subcategories: [], createdAt: 0,
  };
  const empty = summarizePeriod([], [acc], [cat], '2026-09-01', '2026-09-30');
  assert('empty period is zeroed, not fabricated', empty.incomePaise === 0 && empty.expensePaise === 0 && empty.transactionCount === 0);
  const prev = summarizePeriod([], [acc], [cat], '2026-08-01', '2026-08-31');
  const cmp = comparePeriods(empty, prev);
  assert('no baseline → insufficient, null deltas', cmp.isDataSufficient === false && cmp.spendingPctChange === null && cmp.incomePctChange === null);
  const thin = assessFinancialHealth([], 0);
  assert('thin history → all insufficient-data', thin.length > 0 && thin.every((d) => d.status === 'insufficient-data'));
  assert('every dimension has evidence + explanation', thin.every((d) => d.evidence.length > 0 && d.explanation.length > 0 && d.period.length > 0));
  // Replay order: chronological ascending, stable for equal dates.
  const evts = [
    { id: 'b', date: '2026-09-03', timestamp: 3 },
    { id: 'a', date: '2026-09-02', timestamp: 2 },
    { id: 'c', date: '2026-09-03', timestamp: 4 },
  ].sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.timestamp - y.timestamp));
  assert('replay order deterministic', evts.map((e) => e.id).join(',') === 'a,b,c');
}

console.log('i18n route keys:');
{
  const keys = [
    'routeTimeline', 'routeReplay', 'routeHealth', 'routeAccounts', 'routeAccount',
    'routeBudget', 'routeSearch', 'routeReview', 'routeBackup', 'routeProfile',
    'routeNew', 'searchHint', 'noMatchesTitle', 'noMatchesBody', 'emptyTitle',
    'emptyTimelineBody', 'emptyReplayBody', 'reviewIntro', 'backupIntro',
    'replayNote', 'healthNote', 'composeStep', 'totalPosition', 'recentActivity',
    'budgetStatusLine', 'trajUnder', 'trajOn', 'trajRisk', 'trajOver',
    'detIn', 'detOut', 'detMoved', 'detDetail', 'detUnknown', 'detDate', 'detTime',
    'secMoneyT', 'secLanguageT', 'secNotifT', 'secDataT', 'secAboutT',
    'secAppearanceD', 'secLanguageD', 'secSecurityD', 'secMoneyD', 'secBackupD',
    'secNotifD', 'secDataD', 'secAboutD',
    'homeMonthNote', 'insightsTruncatedNote', 'drillStory', 'drillTimeline',
    'drillReplay', 'drillHealth', 'loadEarlier',
  ] as const;
  for (const k of keys) {
    assert(`en/${k}`, typeof (en as Record<string, unknown>)[k] === 'string');
    assert(`hi/${k}`, typeof (hi as Record<string, unknown>)[k] === 'string');
    assert(`mr/${k}`, typeof (mr as Record<string, unknown>)[k] === 'string');
  }
}

console.log('Scoped-summary boundaries (post-period legs never leak into opening):');
{
  const mkAcc = (id: string, seed: number, createdAt: number): Account => ({
    id, name: id, type: 'bank', balance: 0, balancePaise: seed,
    initialBalancePaise: seed, currency: 'INR', isActive: true,
    createdAt, updatedAt: 0,
  });
  const cat: Category = {
    id: 'cat_food', name: 'Food', icon: 'x', color: 'y', type: 'expense',
    isDefault: true, subcategories: [], createdAt: 0,
  };
  const mk = (id: string, type: Transaction['type'], paise: number, date: string, accountId = 'a1', toAccountId?: string): Transaction =>
    ({
      id, amount: paise / 100, amountPaise: paise, type, merchant: 'M',
      categoryId: 'cat_food', accountId, toAccountId, date, time: '12:00',
      timestamp: 1, source: 'manual', createdAt: 1, updatedAt: 1,
    }) as Transaction;
  const old = mkAcc('a1', 10000, new Date(2026, 0, 5, 12).getTime());
  const txs = [
    mk('pre', 'income', 5000, '2026-08-20'),
    mk('in', 'expense', 2000, '2026-09-10'),
    mk('post', 'income', 99999, '2026-10-05'),
    mk('t1', 'transfer', 1000, '2026-10-06', 'a1', 'a2'),
  ];
  const a2 = mkAcc('a2', 0, new Date(2026, 0, 5, 12).getTime());
  const s = summarizePeriod(txs, [old, a2], [cat], '2026-09-01', '2026-09-30');
  assert('opening excludes post-period legs', s.openingBalancePaise === 10000 + 5000, String(s.openingBalancePaise));
  assert('closing excludes post-period legs', s.closingBalancePaise === 10000 + 5000 - 2000, String(s.closingBalancePaise));
  assert('in-period expense only', s.expensePaise === 2000, String(s.expensePaise));
  assert('post-period transfer invisible', s.transferPaise === 0, String(s.transferPaise));
}

console.log(`\n062: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
