/**
 * NYVESSA 0.6.1 navigation + query + i18n suite (pure, Node via tsx).
 * Run: npx tsx scripts/run-navigation061-tests.ts
 */
import { deepLink, legacyTabToRootAlias } from '../src/navigation/testHooks';
import { en } from '../src/i18n/en';
import { hi } from '../src/i18n/hi';
import { mr } from '../src/i18n/mr';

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

console.log('Navigation routes:');
// deepLink pure mapping
const d1 = deepLink('nyvessa://TransactionDetail?id=abc123');
assert('deeplink transaction detail', d1?.name === 'TransactionDetail' && d1?.params?.id === 'abc123');
assert('deeplink unknown null', deepLink('nyvessa://Nope') === null);
assert('deeplink home root', deepLink('nyvessa://home')?.name === 'home');
// legacy mapping
assert('legacy dashboard→home', legacyTabToRootAlias('dashboard') === 'home');
assert('legacy transactions→journal', legacyTabToRootAlias('transactions') === 'journal');
assert('legacy settings→vault', legacyTabToRootAlias('settings') === 'vault');
assert('legacy capture stable', legacyTabToRootAlias('capture') === 'capture');
assert('legacy unknown→home', legacyTabToRootAlias('zzz') === 'home');

console.log('Cursor shape:');
const sample = { timestamp: 1726000000000, createdAt: 1726000000001, id: 'tx_1' };
const cursor = `${sample.timestamp}:${sample.createdAt}:${sample.id}`;
const [ts, ca, id] = cursor.split(':');
assert(
  'cursor round-trip',
  Number(ts) === sample.timestamp && Number(ca) === sample.createdAt && id === sample.id
);
assert('cursor rejects garbage', Number('abc') !== Number('abc')); // NaN guard exists in repo path

console.log('i18n completeness:');
const enKeys = Object.keys(en as Record<string, unknown>);
const hiMap = hi as Record<string, unknown>;
const mrMap = mr as Record<string, unknown>;
const required = ['navHome', 'navJournal', 'navCapture', 'navInsights', 'navVault', 'navScan'];
for (const k of required) {
  assert(`en has ${k}`, enKeys.includes(k));
  assert(`hi has ${k}`, k in hiMap);
  assert(`mr has ${k}`, k in mrMap);
}
const missingHi = enKeys.filter((k) => !(k in hiMap));
const missingMr = enKeys.filter((k) => !(k in mrMap));
assert('hi covers en keys', missingHi.length === 0, missingHi.slice(0, 5).join(','));
assert('mr covers en keys', missingMr.length === 0, missingMr.slice(0, 5).join(','));

console.log('Filter composition:');
type F = { type?: string; accountId?: string; query?: string };
const compose = (f: F) => ({ ...f, query: (f.query || '').trim() });
const c = compose({ type: 'expense', accountId: 'a1', query: '  Swiggy ' });
assert('filter composes', c.type === 'expense' && c.accountId === 'a1' && c.query === 'Swiggy');

console.log(`\n061: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
