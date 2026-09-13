/**
 * NYVESSA 0.6.3 backup/restore validation suite (pure, Node via tsx).
 * BackupValidator is side-effect free — every pre-commit rule is pinned here.
 * Crypto round-trips need WebCrypto + device keystore → reported NOT RUN.
 * Run: npx tsx scripts/run-backup063-tests.ts
 */
import { BackupValidator } from '../src/domain/backup/backupValidator';

let passed = 0;
let failed = 0;
function assert(name: string, cond: boolean, extra = '') {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name} ${extra}`); }
}

const acc = (id: string, type = 'bank') => ({ id, name: id, type });
const cat = (id: string, type = 'expense') => ({ id, name: id, type });
function pkg(over: Record<string, unknown> = {}, dataOver: Record<string, unknown> = {}) {
  return {
    formatVersion: 1,
    schemaVersion: 1,
    appVersion: '2.1.0',
    createdAt: 1,
    createdAtIso: '2026-09-01T00:00:00.000Z',
    currency: 'INR',
    data: {
      transactions: [],
      accounts: [acc('a1')],
      categories: [cat('c1')],
      budgets: [],
      merchantRules: [],
      ...dataOver,
    },
    ...over,
  };
}
const tx = (over: Record<string, unknown> = {}) => ({
  id: 't1',
  amount: 100,
  amountPaise: 10000,
  type: 'expense',
  merchant: 'M',
  categoryId: 'c1',
  accountId: 'a1',
  paymentMethod: 'UPI',
  date: '2026-09-02',
  time: '12:00',
  source: 'manual',
  ...over,
});

console.log('Valid + malformed envelopes:');
assert('minimal valid package passes', BackupValidator.validate(pkg({ data: { ...pkg().data, transactions: [tx()] } })).isValid);
assert('non-object fails', BackupValidator.validate(null).isValid === false);
assert('missing data fails', BackupValidator.validate({ formatVersion: 1 }).isValid === false);
assert('newer formatVersion fails', BackupValidator.validate(pkg({ formatVersion: 99 })).isValid === false);
assert('newer schemaVersion fails', BackupValidator.validate(pkg({ schemaVersion: 99 })).isValid === false);
assert('legacy formatVersion 0 fails', BackupValidator.validate(pkg({ formatVersion: 0 })).isValid === false);

console.log('Duplicates (never silently overwrite):');
{
  const r = BackupValidator.validate(pkg({}, { transactions: [tx({ id: 'dup' }), tx({ id: 'dup' })] }));
  assert('duplicate tx ids fail', r.isValid === false && r.errors.some((e) => e.includes('Duplicate transaction')));
  const r2 = BackupValidator.validate(pkg({}, { accounts: [acc('a1'), acc('a1')], transactions: [] }));
  assert('duplicate account ids fail', r2.isValid === false);
  const r3 = BackupValidator.validate(pkg({}, { categories: [cat('c1'), cat('c1')], transactions: [] }));
  assert('duplicate category ids fail', r3.isValid === false);
}

console.log('Dangling references:');
{
  const base = pkg().data;
  assert('unknown account fails', BackupValidator.validate(pkg({}, { ...base, transactions: [tx({ accountId: 'ghost' })] })).isValid === false);
  assert('unknown category fails', BackupValidator.validate(pkg({}, { ...base, transactions: [tx({ categoryId: 'ghost' })] })).isValid === false);
  assert('unknown toAccount fails', BackupValidator.validate(pkg({}, { ...base, transactions: [tx({ type: 'transfer', toAccountId: 'ghost' })] })).isValid === false);
  assert('budget unknown category fails', BackupValidator.validate(pkg({}, { ...base, budgets: [{ id: 'b1', amount: 10, amountPaise: 1000, period: 'monthly', categoryId: 'ghost' }] })).isValid === false);
  assert('rule unknown category fails', BackupValidator.validate(pkg({}, { ...base, merchantRules: [{ id: 'r1', merchantPattern: 'x', categoryId: 'ghost' }] })).isValid === false);
}

console.log('Allowlist + amount discipline:');
{
  const base = pkg().data;
  assert('bad tx type fails', BackupValidator.validate(pkg({}, { ...base, transactions: [tx({ type: 'gift' })] })).isValid === false);
  assert('bad date fails', BackupValidator.validate(pkg({}, { ...base, transactions: [tx({ date: '09/02/2026' })] })).isValid === false);
  assert('bad payment method fails', BackupValidator.validate(pkg({}, { ...base, transactions: [tx({ paymentMethod: 'Crypto' })] })).isValid === false);
  assert('bad source fails', BackupValidator.validate(pkg({}, { ...base, transactions: [tx({ source: 'scraped' })] })).isValid === false);
  assert('bad account type fails', BackupValidator.validate(pkg({}, { ...base, accounts: [acc('a1', 'mattress')] })).isValid === false);
  assert('bad category type fails', BackupValidator.validate(pkg({}, { ...base, categories: [cat('c1', 'asset')] })).isValid === false);
  assert('bad budget period fails', BackupValidator.validate(pkg({}, { ...base, budgets: [{ id: 'b1', amount: 10, amountPaise: 1000, period: 'fortnightly' }] })).isValid === false);
  assert('zero-amount budget fails', BackupValidator.validate(pkg({}, { ...base, budgets: [{ id: 'b1', amount: 0, amountPaise: 0, period: 'monthly' }] })).isValid === false);
  assert('negative amount fails (not warned)', BackupValidator.validate(pkg({}, { ...base, transactions: [tx({ amount: -5, amountPaise: -500 })] })).isValid === false);
  const zero = BackupValidator.validate(pkg({}, { ...base, transactions: [tx({ amount: 0, amountPaise: 0 })] }));
  assert('zero amount warns but stays valid', zero.isValid === true && zero.warnings.length > 0);
}

console.log('Paise canonical + float-drift guard:');
{
  const base = pkg().data;
  const contra = BackupValidator.validate(pkg({}, { ...base, transactions: [tx({ amount: 999, amountPaise: 5000, type: 'income' })] }));
  assert('amountPaise wins over amount', contra.isValid === true && contra.preview?.totalIncomePaise === 5000, String(contra.preview?.totalIncomePaise));
  // 19.99 * 100 in binary float is 1998.999… — strict parse must yield 1999.
  const drift = BackupValidator.validate(pkg({}, { ...base, transactions: [tx({ amount: 19.99, amountPaise: undefined, type: 'income' })] }));
  assert('float amount parses drift-free', drift.isValid === true && drift.preview?.totalIncomePaise === 1999, String(drift.preview?.totalIncomePaise));
  const unreadable = BackupValidator.validate(pkg({}, { ...base, transactions: [tx({ amount: 'lots', amountPaise: undefined })] }));
  assert('unreadable amount fails', unreadable.isValid === false);
}

console.log(`\nbackup063: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
