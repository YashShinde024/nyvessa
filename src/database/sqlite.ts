/**
 * SQLite Database Connection & Execution Engine
 * Powered by WebAssembly SQLite (sql.js) + IndexedDB Local Persistence.
 * 100% offline, zero server calls.
 */

import initSqlJs, { Database, SqlJsStatic } from 'sql.js';
import sqlWasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { loadSQLiteBinary, saveSQLiteBinary, clearSQLiteBinary, saveQuarantineBinary } from './indexedDbStorage';
import { runMigrations } from './migrations';

let SQL: SqlJsStatic | null = null;
let dbInstance: Database | null = null;
let initPromise: Promise<Database> | null = null;
let saveDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let isDirty = false;
let flushHooksInstalled = false;

/**
 * Initializes sql.js with local WASM and fallback resolvers.
 */
async function getSqlJsStatic(): Promise<SqlJsStatic> {
  if (SQL) return SQL;

  const loaders = [
    // 1. Vite bundled asset URL
    () => initSqlJs({ locateFile: () => sqlWasmUrl }),
    // 2. Static public directory URL
    () => initSqlJs({ locateFile: (file) => `/${file}` }),
    () => initSqlJs({ locateFile: () => '/sql-wasm.wasm' }),
    // 3. Fallback to official sql.js org cdn
    () => initSqlJs({ locateFile: (file) => `https://sql.js.org/dist/${file}` }),
  ];

  let lastErr: unknown = null;
  for (const load of loaders) {
    try {
      SQL = await load();
      return SQL;
    } catch (err) {
      lastErr = err;
    }
  }

  console.error('Failed to load SQL.js WASM:', lastErr);
  throw new Error('SQLite initialization failed. Please ensure WebAssembly is supported.');
}

/**
 * Installs one-time hooks that flush pending DB writes before the app is hidden or killed.
 */
function installFlushHooks(): void {
  if (flushHooksInstalled || typeof document === 'undefined') return;
  flushHooksInstalled = true;
  const flushIfDirty = () => {
    if (isDirty && dbInstance) {
      try {
        const binary = dbInstance.export();
        void saveSQLiteBinary(binary).then(
          () => {
            isDirty = false;
          },
          () => {
            // best effort on hide — stays dirty for the next flush
          }
        );
      } catch {
        // best effort on hide
      }
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushIfDirty();
  });
  window.addEventListener('pagehide', flushIfDirty);
  window.addEventListener('beforeunload', flushIfDirty);
}

export class SQLiteEngine {
  /**
   * Safe initialization of SQLite database.
   * Loads existing binary from IndexedDB if available, or creates a new SQLite DB and runs migrations.
   */
  public static async getDB(): Promise<Database> {
    if (dbInstance) return dbInstance;
    if (initPromise) return initPromise;

    initPromise = (async () => {
      try {
        const sqlStatic = await getSqlJsStatic();
        const existingBinary = await loadSQLiteBinary();

        if (existingBinary && existingBinary.length > 0) {
          try {
            dbInstance = new sqlStatic.Database(existingBinary);
          } catch (corruptErr) {
            console.warn('Existing SQLite binary could not be opened, re-creating database:', corruptErr);
            // Quarantine first: the unreadable blob may still be recoverable
            // by future tooling — never let the re-created empty DB clobber it.
            try {
              await saveQuarantineBinary(existingBinary);
            } catch (quarantineErr) {
              console.error('Failed to quarantine corrupt SQLite binary:', quarantineErr);
            }
            dbInstance = new sqlStatic.Database();
          }
        } else {
          dbInstance = new sqlStatic.Database();
        }

        // Enable foreign key constraints
        dbInstance.run('PRAGMA foreign_keys = ON;');

        // Run versioned migrations & seeds
        await runMigrations(dbInstance);

        // Save initial state to IndexedDB
        isDirty = false;
        await SQLiteEngine.persist(true);
        installFlushHooks();
        return dbInstance;
      } catch (err) {
        initPromise = null;
        console.error('Fatal SQLite initialization error:', err);
        throw err;
      }
    })();

    return initPromise;
  }

  /**
   * Persists SQLite binary state to local IndexedDB.
   * Debounced so bursts of writes only pay a single full-database export.
   */
  public static async persist(immediate = false): Promise<void> {
    if (!dbInstance) return;

    const doSave = async () => {
      if (!dbInstance) return;
      try {
        const binary = dbInstance.export();
        await saveSQLiteBinary(binary);
        // Only mark clean after the write actually landed — a failed save
        // must retry on the next write/flush instead of going silent.
        isDirty = false;
      } catch (e) {
        console.error('Failed to export & save SQLite database:', e);
      }
    };

    if (immediate) {
      if (saveDebounceTimer) clearTimeout(saveDebounceTimer);
      await doSave();
    } else {
      isDirty = true;
      if (saveDebounceTimer) clearTimeout(saveDebounceTimer);
      saveDebounceTimer = setTimeout(() => {
        saveDebounceTimer = null;
        void doSave();
      }, 500);
    }
  }

  /**
   * Executes a statement (INSERT / UPDATE / DELETE / DDL) with parameters.
   * Persists immediately so a kill/crash right after commit cannot lose data.
   * Bulk paths should use transaction() which persists once for the batch.
   */
  public static async run(sql: string, params: (string | number | null | undefined)[] = []): Promise<void> {
    const db = await this.getDB();
    const sanitizedParams = params.map(p => (p === undefined ? null : p));
    const stmt = db.prepare(sql);
    try {
      stmt.run(sanitizedParams);
    } finally {
      stmt.free();
    }
    await this.persist(true);
  }

  /**
   * Executes a SELECT query and returns mapped object rows.
   */
  public static async query<T = Record<string, unknown>>(
    sql: string,
    params: (string | number | null | undefined)[] = []
  ): Promise<T[]> {
    const db = await this.getDB();
    const sanitizedParams = params.map(p => (p === undefined ? null : p));
    const stmt = db.prepare(sql);
    const results: T[] = [];
    try {
      stmt.bind(sanitizedParams);
      while (stmt.step()) {
        const row = stmt.getAsObject() as unknown as T;
        results.push(row);
      }
    } finally {
      stmt.free();
    }
    return results;
  }

  /**
   * Executes a SELECT query expecting at most 1 row.
   */
  public static async queryOne<T = Record<string, unknown>>(
    sql: string,
    params: (string | number | null | undefined)[] = []
  ): Promise<T | null> {
    const rows = await this.query<T>(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  /**
   * Executes multiple operations within a SQLite transaction.
   */
  public static async transaction<T>(callback: () => Promise<T> | T): Promise<T> {
    const db = await this.getDB();
    db.run('BEGIN TRANSACTION;');
    try {
      const result = await callback();
      db.run('COMMIT;');
      await this.persist(true);
      return result;
    } catch (err) {
      try {
        db.run('ROLLBACK;');
      } catch {
        // ignore rollback failure
      }
      throw err;
    }
  }

  /**
   * Exports the entire SQLite binary as Uint8Array for backups.
   */
  public static async exportDatabase(): Promise<Uint8Array> {
    const db = await this.getDB();
    return db.export();
  }

  /**
   * Restores database from SQLite binary.
   */
  public static async restoreDatabase(binary: Uint8Array): Promise<void> {
    const sqlStatic = await getSqlJsStatic();
    const newDb = new sqlStatic.Database(binary);
    newDb.run('PRAGMA foreign_keys = ON;');
    await runMigrations(newDb);
    
    if (dbInstance) {
      try {
        dbInstance.close();
      } catch {
        // ignore
      }
    }

    dbInstance = newDb;
    await saveSQLiteBinary(binary);
  }
  /**
   * Test-only injection for tsx stress suites (`scripts/run-query063-*`).
   * Lets Node drive the REAL repository SQL against an in-memory sql.js
   * database without the Vite `?url` wasm pipeline or IndexedDB.
   * NEVER called by app code — grep must show only scripts/ callers.
   */
  public static __injectTestDB(db: Database): void {
    if (dbInstance) {
      try { dbInstance.close(); } catch { /* ignore */ }
    }
    dbInstance = db;
    initPromise = Promise.resolve(db);
  }

  /**
   * Clears all data and re-initializes schema and default seeds.
   */
  public static async resetDatabase(): Promise<void> {
    if (dbInstance) {
      try {
        dbInstance.close();
      } catch {
        // ignore
      }
      dbInstance = null;
    }
    initPromise = null;
    await clearSQLiteBinary();
    await this.getDB();
  }
}
