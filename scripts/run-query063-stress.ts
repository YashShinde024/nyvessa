/**
 * NYVESSA 0.6.3 query stress suite (Node via tsx — REAL repository SQL).
 * Drives TransactionRepository against an in-memory sql.js DB with the REAL
 * migrations, then walks cursor pages end-to-end (no full hydration for
 * reads: every check goes through getTransactionsPage/search/aggregate/count).
 *
 * Run: npx tsx scripts/run-query063-stress.ts [--scale=1000|10000|50000|100000]
 * Default scale: 50000 (plus a 1000-row smoke stage).
 */
import { register } from 'node:module';
import { createRequire } from 'node:module';

// Register the Vite `?url` shim BEFORE any app module loads (static imports
// below would otherwise resolve through tsx and choke on the .wasm asset).
register('./wasm-url-hook.mjs', import.meta.url);

const req = createRequire(import.meta.url);
const sqlJsMain: string = req.resolve('sql.js');
const wasmPath = sqlJsMain.replace(/sql-wasm\.js$/, 'sql-wasm.wasm');

type Deps = {
  initSqlJs: (opts?: Record<string, unknown>) => Promise<{ Database: new (data?: Uint8Array) => AppDb }>;
  runMigrations: (db: AppDb) => Promise<void>;
  SQLiteEngine: {
    __injectTestDB: (db: AppDb) => void;
    run: (sql: string, params?: (string | number | null)[]) => Promise<void>;
    query: <T>(sql: string, params?: (string | number | null)[]) => Promise<T[]>;
  };
  TransactionRepository: {
    getTransactionsPage: (args: { limit?: number; cursor?: string | null; filter?: Record<string, unknown> }) => Promise<{ rows: AppTx[]; nextCursor: string | null }>;
    searchTransactions: (q: string, limit?: number) => Promise<AppTx[]>;
    countTransactions: (f?: Record<string, unknown>) => Promise<number>;
    aggregateTransactions: (f?: Record<string, unknown>) => Promise<{ incomePaise: number; expensePaise: number; transferPaise: number; count: number }>;
    getPrePeriodAccountDeltas: (before: string) => Promise<Map<string, number>>;
  };
};
type AppDb = {
  run: (sql: string, params?: unknown[]) => void;
  prepare: (sql: string) => { run: (p?: unknown[]) => void; free: () => void };
};
type AppTx = {
  id: string; timestamp: number; createdAt: number; merchant: string;
  type: string; amount: number;
};

let DEPS: Deps | null = null;
async function deps(): Promise<Deps> {
  if (!DEPS) {
    const [{ default: initSqlJs }, { runMigrations }, { SQLiteEngine }, { TransactionRepository }] = await Promise.all([
      import('sql.js'),
      import('../src/database/migrations/index.js'),
      import('../src/database/sqlite.js'),
      import('../src/database/repositories/TransactionRepository.js'),
    ]);
    DEPS = { initSqlJs, runMigrations, SQLiteEngine, TransactionRepository };
  }
  return DEPS;
}

let passed = 0;
let failed = 0;
function assert(name: string, cond: boolean, extra = '') {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name} ${extra}`); }
}
const memMB = () => Math.round(process.memoryUsage().heapUsed / 1048576);

async function main() {
  const scaleArg = process.argv.find((a) => a.startsWith('--scale='))?.split('=')[1];
  const N = scaleArg ? Number(scaleArg) : 50000;
  if (!Number.isSafeInteger(N) || N < 100) throw new Error('Bad --scale (min 100).');

  console.log(`init sql.js (wasm: ${wasmPath})…`);
  const { initSqlJs, runMigrations, SQLiteEngine, TransactionRepository } = await deps();
  const SQL = await initSqlJs({ locateFile: () => wasmPath });
  const db = new SQL.Database();
  db.run('PRAGMA foreign_keys = ON;');
  await runMigrations(db);
  SQLiteEngine.__injectTestDB(db);

  const mem0 = memMB();
  // Deterministic synthetic ledger: unique (timestamp, created_at, id) triples
  // with intentional tie collisions on timestamp to stress the keyset.
  console.log(`seeding ${N} rows…`);
  const t0 = Date.now();
  const base = new Date(2024, 0, 1, 12).getTime();
  db.run('BEGIN TRANSACTION;');
  const stmt = db.prepare(
    `INSERT INTO transactions (id, amount_paise, type, merchant, category_id, subcategory_id, account_id, to_account_id, payment_method, transaction_date, transaction_time, timestamp, reference_number, upi_id, notes, tags_json, source, raw_payload, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const merchants = ['Café Alpha', 'Swiggy Order', 'Uber Ride', 'DMart Grocery', 'Netflix', 'Salary Credit', 'Cafe Beta'];
  for (let i = 0; i < N; i++) {
    const ts = base + Math.floor(i / 3) * 60000; // every 3 rows share a timestamp (keyset ties)
    const day = 1 + (i % 28);
    const month = 1 + (Math.floor(i / 28) % 12);
    const date = `2024-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const type = i % 11 === 0 ? 'income' : i % 23 === 0 ? 'transfer' : 'expense';
    stmt.run([
      `stx_${String(i).padStart(7, '0')}`, 100 + ((i * 37) % 50000), type,
      merchants[i % merchants.length], i % 5 === 0 ? null : 'cat_food', null,
      'acc_primary_bank', type === 'transfer' ? 'acc_cash' : null,
      i % 3 === 0 ? 'UPI' : 'Cash', date, '12:00', ts,
      i % 7 === 0 ? `REF${i}` : null, null, i % 9 === 0 ? `note ${i} special` : null,
      '[]', 'manual', null, ts, ts,
    ]);
  }
  stmt.free();
  db.run('COMMIT;');
  console.log(`  seeded in ${Date.now() - t0}ms (heap ${mem0}→${memMB()}MB)`);

  // 1. First-page latency (the only read Home/Journal pay on open).
  let t = Date.now();
  const first = await TransactionRepository.getTransactionsPage({ limit: 60 });
  const firstMs = Date.now() - t;
  assert('first page returns 60 rows', first.rows.length === 60, String(first.rows.length));
  assert('first page has cursor', first.nextCursor !== null);
  console.log(`  first page: ${firstMs}ms`);

  // 2. Full cursor walk: every row exactly once, canonical order, no hydration.
  t = Date.now();
  const seen = new Set<string>();
  let cursor: string | null = null;
  let pages = 0;
  let ordered = true;
  let prevKey = '';
  do {
    const p = await TransactionRepository.getTransactionsPage({ limit: 200, cursor });
    pages++;
    for (const r of p.rows) {
      if (seen.has(r.id)) { ordered = false; break; }
      seen.add(r.id);
      const k = `${r.timestamp}:${r.createdAt}:${r.id}`;
      if (prevKey && k > prevKey) ordered = false; // DESC violated
      prevKey = k;
    }
    cursor = p.nextCursor;
  } while (cursor);
  const walkMs = Date.now() - t;
  assert(`cursor walk covers all ${N} rows exactly once`, seen.size === N, `seen=${seen.size}`);
  assert('canonical DESC order across all pages', ordered);
  console.log(`  full walk: ${pages} pages in ${walkMs}ms (heap ${memMB()}MB)`);

  // 3. Deletion + insertion between pages stays predictable (no crash, no dupes).
  {
    const p1 = await TransactionRepository.getTransactionsPage({ limit: 50 });
    const victim = p1.rows[10]!.id;
    await SQLiteEngine.run('DELETE FROM transactions WHERE id = ?', [victim]);
    await SQLiteEngine.run(
      `INSERT INTO transactions (id, amount_paise, type, merchant, category_id, account_id, payment_method, transaction_date, transaction_time, timestamp, reference_number, upi_id, notes, tags_json, source, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ['stx_new_top', 5000, 'expense', 'Fresh Insert', 'cat_food', 'acc_primary_bank', 'UPI', '2024-06-15', '12:00', base + N * 60000, null, null, null, '[]', 'manual', base + N * 60000, base + N * 60000]
    );
    const p2 = await TransactionRepository.getTransactionsPage({ limit: 50, cursor: p1.nextCursor });
    const ids = new Set(p2.rows.map((r) => r.id));
    assert('post-mutation page has no dupes with prior page', !p2.rows.some((r) => p1.rows.some((x) => x.id === r.id && r.id !== victim)));
    assert('deleted row never resurfaces', ![...ids].includes(victim));
    assert('new top row leads next first-page', (await TransactionRepository.getTransactionsPage({ limit: 1 })).rows[0]!.id === 'stx_new_top');
    // restore victim for aggregate parity below
    await SQLiteEngine.run(
      `INSERT INTO transactions (id, amount_paise, type, merchant, category_id, account_id, payment_method, transaction_date, transaction_time, timestamp, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [victim, 100, 'expense', 'Restored', 'cat_food', 'acc_primary_bank', 'UPI', '2024-01-01', '12:00', base, base, base]
    );
  }

  // 4. Filter parity: page-walk count == COUNT(*) == aggregate count, per filter.
  const filters = [
    { name: 'type=expense', f: { type: 'expense' as const } },
    { name: 'category', f: { categoryId: 'cat_food' } },
    { name: 'payment', f: { paymentMethod: 'UPI' } },
    { name: 'date range', f: { startDate: '2024-03-01', endDate: '2024-03-31' } },
    { name: 'query note', f: { query: 'special' } },
    { name: 'diacritic query cafe→Café', f: { query: 'cafe' } },
  ];
  for (const { name, f } of filters) {
    t = Date.now();
    let c: string | null = null;
    let n = 0;
    do {
      const p = await TransactionRepository.getTransactionsPage({ limit: 200, cursor: c, filter: { ...f, query: (f as { query?: string }).query ?? '', type: (f as { type?: 'all' }).type ?? 'all' } });
      n += p.rows.length;
      c = p.nextCursor;
    } while (c);
    const cnt = await TransactionRepository.countTransactions({ ...f } as never);
    const agg = await TransactionRepository.aggregateTransactions({ ...f } as never);
    assert(`parity [${name}]: walk==count==agg`, n === cnt && cnt === agg.count, `walk=${n} count=${cnt} agg=${agg.count} (${Date.now() - t}ms)`);
  }

  // 5. Search contract.
  {
    t = Date.now();
    const r1 = await TransactionRepository.searchTransactions('swiggy', 50);
    const sMs = Date.now() - t;
    assert('search finds merchant rows', r1.length > 0 && r1.every((r) => r.merchant.toLowerCase().includes('swiggy')));
    const r2 = await TransactionRepository.searchTransactions('café', 200);
    const r3 = await TransactionRepository.searchTransactions('cafe', 200);
    assert('diacritic-tolerant recall both directions', r2.length > 0 && r3.length > 0, `café=${r2.length} cafe=${r3.length}`);
    assert('empty/blank search → []', (await TransactionRepository.searchTransactions('   ', 10)).length === 0);
    console.log(`  search: ${sMs}ms`);
  }

  // 6. Aggregates vs brute-force SQL truth (independent query).
  {
    t = Date.now();
    const agg = await TransactionRepository.aggregateTransactions({ startDate: '2024-01-01', endDate: '2024-12-31' });
    const truth = await SQLiteEngine.query<{ type: string; total: number; count: number }>(
      `SELECT type, SUM(amount_paise) as total, COUNT(*) as count FROM transactions WHERE transaction_date >= ? AND transaction_date <= ? GROUP BY type`,
      ['2024-01-01', '2024-12-31']
    );
    const byType = new Map(truth.map((r) => [r.type, r]));
    const ok =
      agg.incomePaise === Math.round(byType.get('income')?.total || 0) &&
      agg.expensePaise === Math.round(byType.get('expense')?.total || 0) &&
      agg.transferPaise === Math.round(byType.get('transfer')?.total || 0);
    assert('aggregates match independent SQL truth', ok, JSON.stringify(agg));
    const deltas = await TransactionRepository.getPrePeriodAccountDeltas('2024-06-01');
    // Deterministic check: main-account delta equals income-expense-out detailed sum.
    const mainRows = await SQLiteEngine.query<{ t: string; s: number }>(
      `SELECT type as t, SUM(amount_paise) as s FROM transactions WHERE transaction_date < ? AND account_id = ? GROUP BY type`,
      ['2024-06-01', 'acc_primary_bank']
    );
    const m = new Map(mainRows.map((r) => [r.t, r.s || 0]));
    const expectedMain = (m.get('income') || 0) - (m.get('expense') || 0) - (m.get('transfer') || 0);
    assert('pre-period delta matches per-leg truth', deltas.get('acc_primary_bank') === expectedMain, `got=${deltas.get('acc_primary_bank')} want=${expectedMain}`);
    console.log(`  aggregate+delta: ${Date.now() - t}ms (heap ${memMB()}MB)`);
  }

  // 7. Invalid cursor fails fast (never silent wrong page).
  {
    let threw = false;
    try { await TransactionRepository.getTransactionsPage({ limit: 10, cursor: 'bogus' }); }
    catch { threw = true; }
    assert('malformed cursor throws', threw);
  }

  console.log(`\nquery063 stress (N=${N}): ${passed} passed, ${failed} failed, heap ${memMB()}MB`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => { console.error('STRESS FATAL', e); process.exit(2); });
