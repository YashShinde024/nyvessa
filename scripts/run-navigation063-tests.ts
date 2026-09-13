/**
 * NYVESSA 0.6.3 navigation edge suite (pure + store, Node via tsx).
 * Run: npx tsx scripts/run-navigation063-tests.ts
 */
import { deepLink } from '../src/navigation/routes';
import { useNavigationStore } from '../src/navigation/navigationStore';

let passed = 0;
let failed = 0;
function assert(name: string, cond: boolean, extra = '') {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name} ${extra}`); }
}

console.log('Deep-link edges:');
assert('unknown path → null', deepLink('nyvessa://Nope') === null);
assert('empty path → null', deepLink('') === null);
assert('garbage → null', deepLink('::::') === null);
assert('case-insensitive route', deepLink('nyvessa://transactiondetail?id=x')?.name === 'TransactionDetail');
assert('params decoded', deepLink('nyvessa://Search?q=caf%C3%A9')?.params?.q === 'café');
assert('settings section params survive', deepLink('nyvessa://SettingsSection?section=backup')?.params?.section === 'backup');
assert('root deeplink has no params requirement', deepLink('nyvessa://journal')?.name === 'journal');

console.log('Stack/sheet cascade (ROOT→SECONDARY→SHEET→NESTED):');
{
  const nav = useNavigationStore.getState();
  nav.reset('home');
  nav.push('TransactionDetail', { id: 'tx1' });
  nav.presentSheet('Filter');
  nav.presentSheet('Sort');
  const s = useNavigationStore.getState();
  assert('stack depth 1, sheets depth 2', s.stack.length === 1 && s.sheets.length === 2);
  assert('current route is top of stack', useNavigationStore.getState().currentRoute().name === 'TransactionDetail');
  assert('back closes nested sheet', useNavigationStore.getState().goBack() === true);
  assert('back closes parent sheet', useNavigationStore.getState().goBack() === true);
  assert('sheets drained', useNavigationStore.getState().sheets.length === 0);
  assert('back pops secondary', useNavigationStore.getState().goBack() === true);
  assert('stack empty, root home', useNavigationStore.getState().stack.length === 0 && useNavigationStore.getState().root === 'home');
  assert('back at home root exits (false)', useNavigationStore.getState().goBack() === false);
}

console.log('Replace / reset / root-switch:');
{
  const nav = useNavigationStore.getState();
  nav.reset('journal');
  nav.push('Search');
  nav.replace('Filter');
  assert('replace swaps top (no growth)', useNavigationStore.getState().stack.length === 1 && useNavigationStore.getState().currentRoute().name === 'Filter');
  nav.push('TransactionDetail', { id: 'a' });
  nav.push('TransactionDetail', { id: 'b' });
  assert('same route pushes twice (distinct keys)', (() => {
    const st = useNavigationStore.getState().stack;
    return st.length === 3 && st[1]!.key !== st[2]!.key;
  })());
  nav.goRoot('vault');
  assert('goRoot clears stack', useNavigationStore.getState().stack.length === 0 && useNavigationStore.getState().root === 'vault');
  nav.presentSheet('X');
  nav.goRoot('home');
  assert('goRoot preserves sheet layer (modal above root switch)', useNavigationStore.getState().sheets.length === 1);
  nav.reset('home');
  assert('reset drains everything', useNavigationStore.getState().stack.length === 0 && useNavigationStore.getState().sheets.length === 0);
}

console.log('Invalid-param surfaces never crash the store:');
{
  const nav = useNavigationStore.getState();
  nav.reset('home');
  nav.push('TransactionDetail'); // no id — view renders null/unavailable, store stays valid
  assert('paramless push still pops cleanly', useNavigationStore.getState().goBack() === true);
  nav.deepLinkTo({ key: 'k', name: 'SettingsSection', params: { section: 'nope' } });
  assert('unknown section param still a valid entry', useNavigationStore.getState().currentRoute().name === 'SettingsSection');
  nav.reset('home');
}

console.log(`\nnavigation063: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
