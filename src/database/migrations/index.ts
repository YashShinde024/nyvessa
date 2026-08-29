import type { Database } from 'sql.js';
import { migration_001, Migration } from './001_initial';

export const ALL_MIGRATIONS: Migration[] = [
  migration_001,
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

  // 3. Execute pending migrations in sequence
  for (const migration of ALL_MIGRATIONS) {
    if (!appliedVersions.has(migration.version)) {
      console.info(`[SQLite] Applying migration v${migration.version}: ${migration.name}`);
      await migration.up(db);
      
      const recordStmt = db.prepare(`
        INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)
      `);
      recordStmt.run([migration.version, migration.name, Date.now()]);
      recordStmt.free();
      
      appliedVersions.add(migration.version);
    }
  }
}
