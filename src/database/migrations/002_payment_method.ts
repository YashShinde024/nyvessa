import type { Database } from 'sql.js';
import { Migration } from './index';

/**
 * Migration 002 (v0.3, Phase 6):
 * Legacy rows created before the payment-method audit defaulted unknown
 * payment activity to 'UPI' (DDL DEFAULT 'UPI'). Demote rows with no UPI
 * evidence to 'Other' and set the table default to 'Other' so future
 * unknowns are never silently reported as UPI.
 *
 * A row keeps 'UPI' only when positive evidence exists: upi_id, a UPI/VPA
 * token in reference/notes/raw_payload/merchant, or a UPI-rail source
 * (upi_share / screenshot). Manual rows keep their label — the user picked
 * it explicitly.
 */
export const migration_002: Migration = {
  version: 2,
  name: 'payment_method_unknown_not_upi',
  up: (db: Database) => {
    // 1. Corrected table: identical to the V1 transactions DDL except the
    //    payment_method default. SQLite cannot ALTER a CHECK/DEFAULT in place.
    db.run(`
      CREATE TABLE transactions_v2 (
        id TEXT PRIMARY KEY NOT NULL,
        amount_paise INTEGER NOT NULL,
        type TEXT CHECK(type IN ('expense', 'income', 'transfer')) NOT NULL,
        merchant TEXT NOT NULL,
        category_id TEXT REFERENCES categories(id) ON DELETE RESTRICT,
        subcategory_id TEXT,
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        to_account_id TEXT REFERENCES accounts(id) ON DELETE RESTRICT,
        payment_method TEXT CHECK(payment_method IN ('UPI', 'Card', 'Cash', 'Bank', 'Other')) NOT NULL DEFAULT 'Other',
        transaction_date TEXT NOT NULL, -- YYYY-MM-DD
        transaction_time TEXT NOT NULL, -- HH:mm:ss or HH:mm
        timestamp INTEGER NOT NULL,     -- Epoch ms for ordering
        reference_number TEXT,
        upi_id TEXT,
        notes TEXT,
        tags_json TEXT DEFAULT '[]',
        source TEXT CHECK(source IN ('manual', 'upi_share', 'screenshot', 'statement')) NOT NULL DEFAULT 'manual',
        raw_payload TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);

    // 2. Copy rows, demoting suspect UPI labels.
    db.run(`
      INSERT INTO transactions_v2
        (id, amount_paise, type, merchant, category_id, subcategory_id, account_id,
         to_account_id, payment_method, transaction_date, transaction_time, timestamp,
         reference_number, upi_id, notes, tags_json, source, raw_payload,
         created_at, updated_at)
      SELECT
        id, amount_paise, type, merchant, category_id, subcategory_id, account_id,
        to_account_id,
        CASE
          WHEN upi_id IS NOT NULL AND upi_id != '' THEN 'UPI'
          WHEN reference_number IS NOT NULL AND (
                reference_number LIKE '%@%'
             OR reference_number LIKE '%UPI%'
             OR reference_number LIKE '%upi%') THEN 'UPI'
          WHEN notes IS NOT NULL AND (
                notes LIKE '%UPI%' OR notes LIKE '%upi%' OR notes LIKE '%VPA%') THEN 'UPI'
          WHEN raw_payload IS NOT NULL AND (
                raw_payload LIKE '%UPI%' OR raw_payload LIKE '%upi%' OR raw_payload LIKE '%@%') THEN 'UPI'
          WHEN merchant LIKE '%UPI%' OR merchant LIKE '%upi%' THEN 'UPI'
          WHEN source IN ('upi_share', 'screenshot') THEN 'UPI'
          ELSE 'Other'
        END,
        transaction_date, transaction_time, timestamp,
        reference_number, upi_id, notes, tags_json, source, raw_payload,
        created_at, updated_at
      FROM transactions;
    `);

    // 3. Swap tables (inside the migration runner's own transaction).
    db.run('DROP TABLE transactions;');
    db.run('ALTER TABLE transactions_v2 RENAME TO transactions;');

    // 4. Recreate the exact performance indexes the old table carried.
    db.run('CREATE INDEX IF NOT EXISTS idx_tx_timestamp ON transactions(timestamp DESC);');
    db.run('CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(transaction_date);');
    db.run('CREATE INDEX IF NOT EXISTS idx_tx_type ON transactions(type);');
    db.run('CREATE INDEX IF NOT EXISTS idx_tx_category ON transactions(category_id);');
    db.run('CREATE INDEX IF NOT EXISTS idx_tx_account ON transactions(account_id);');
    db.run('CREATE INDEX IF NOT EXISTS idx_tx_merchant ON transactions(merchant);');
  },
};
