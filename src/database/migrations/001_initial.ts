import { SCHEMA_V1_DDL } from '../schema';
import { SEED_ACCOUNTS, SEED_CATEGORIES, SEED_MERCHANT_RULES } from '../seeds';
import type { Database } from 'sql.js';

export interface Migration {
  version: number;
  name: string;
  up: (db: Database) => Promise<void> | void;
}

export const migration_001: Migration = {
  version: 1,
  name: 'initial_schema_and_seeds',
  up: (db: Database) => {
    // 1. Execute DDL statements
    db.run(SCHEMA_V1_DDL);

    // 2. Seed Default Categories if empty
    const catCheck = db.exec('SELECT COUNT(*) as count FROM categories');
    const catCount = (catCheck[0]?.values[0]?.[0] as number) || 0;
    if (catCount === 0) {
      const stmt = db.prepare(`
        INSERT INTO categories (id, name, parent_id, icon, color, type, is_default, subcategories_json, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const cat of SEED_CATEGORIES) {
        stmt.run([
          cat.id,
          cat.name,
          cat.parentId || null,
          cat.icon,
          cat.color,
          cat.type,
          cat.isDefault ? 1 : 0,
          JSON.stringify(cat.subcategories || []),
          cat.createdAt,
          cat.createdAt,
        ]);
      }
      stmt.free();
    }

    // 3. Seed Starter Accounts if empty
    const accCheck = db.exec('SELECT COUNT(*) as count FROM accounts');
    const accCount = (accCheck[0]?.values[0]?.[0] as number) || 0;
    if (accCount === 0) {
      const stmt = db.prepare(`
        INSERT INTO accounts (id, name, type, masked_identifier, bank_name, initial_balance_paise, balance_paise, currency, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const acc of SEED_ACCOUNTS) {
        stmt.run([
          acc.id,
          acc.name,
          acc.type,
          acc.maskedIdentifier || null,
          acc.bankName || null,
          0,
          0,
          acc.currency || 'INR',
          acc.isActive ? 1 : 0,
          acc.createdAt,
          acc.updatedAt,
        ]);
      }
      stmt.free();
    }

    // 4. Seed Default Merchant Rules if empty
    const ruleCheck = db.exec('SELECT COUNT(*) as count FROM merchant_rules');
    const ruleCount = (ruleCheck[0]?.values[0]?.[0] as number) || 0;
    if (ruleCount === 0) {
      const stmt = db.prepare(`
        INSERT OR IGNORE INTO merchant_rules (id, merchant_pattern, category_id, subcategory_id, confidence, match_count, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      let idx = 1;
      for (const r of SEED_MERCHANT_RULES) {
        stmt.run([
          `rule_seed_${idx++}`,
          r.pattern,
          r.categoryId,
          r.subcategory || null,
          1.0,
          1,
          Date.now(),
        ]);
      }
      stmt.free();
    }

    // ZERO fake transactions are seeded into production. Production starts clean.
  },
};
