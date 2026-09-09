import type { Database } from 'sql.js';
import { migration_001 } from './001_initial';
import { migration_002 } from './002_payment_method';
import { migration_003 } from './003_provenance';

export interface Migration {
  version: number;
  name: string;
  up: (db: Database) => Promise<void> | void;
}

export const ALL_MIGRATIONS: Migration[] = [
  migration_001,
  migration_002,
  migration_003,
];

export async function runMigrations(db: Database): Promise<void> {
  // 1. Ensure migrations table exists
  db.run(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      applied_at INTEGER NOT NULL
    );
  `);

  // 2. Query already applied migrations
  const appliedRows = db.exec('SELECT version FROM schema_migrations ORDER BY version ASC');
  const appliedVersions = new Set<number>();
  if (appliedRows.length > 0 && appliedRows[0].values) {
    for (const val of appliedRows[0].values) {
      appliedVersions.add(val[0] as number);
    }
  }

  // 3. Execute pending migrations in sequence. Each migration + its
  // version record commit atomically: a mid-migration crash rolls back to
  // the pre-migration schema instead of leaving a half-migrated database.
  for (const migration of ALL_MIGRATIONS) {
    if (!appliedVersions.has(migration.version)) {
      console.info(`[SQLite] Applying migration v${migration.version}: ${migration.name}`);
      db.run('BEGIN TRANSACTION;');
      try {
        await migration.up(db);

        const recordStmt = db.prepare(`
        INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)
      `);
        try {
          recordStmt.run([migration.version, migration.name, Date.now()]);
        } finally {
          recordStmt.free();
        }
        db.run('COMMIT;');
      } catch (err) {
        try {
          db.run('ROLLBACK;');
        } catch {
          // ignore rollback failure — surface the original error
        }
        throw err;
      }

      appliedVersions.add(migration.version);
    }
  }
}
