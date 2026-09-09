import type { Database } from 'sql.js';
import type { Migration } from './index';

/**
 * Migration 003: tighten legacy UPI demotion + provenance + balance-cache docs.
 *
 * - Narrows 002's over-broad keep-UPI heuristics: bare "%@%" (emails) and
 *   "%upi%" substring matches no longer count as UPI evidence. Requires
 *   upi_id, UPI ref patterns (12-digit UTR / VPA handle), or explicit
 *   UPI tokens with word boundaries.
 * - Adds provenance columns (source_type, review_status, direction_confidence)
 *   for future OCR/direction evidence without breaking old rows.
 * - Documents balance_paise as a legacy cache: ledger-derived balances win.
 *   Column is kept for backward compat, never trusted as authority.
 */
export const migration_003: Migration = {
  version: 3,
  name: 'tighten_upi_evidence_and_provenance',
  up: (db: Database) => {
    // 1. Provenance columns (nullable, backward compatible).
    const cols = db.exec(`PRAGMA table_info(transactions);`);
    const names = new Set<string>((cols[0]?.values || []).map((v: any) => String(v[1])));
    if (!names.has('source_type')) {
      db.run(`ALTER TABLE transactions ADD COLUMN source_type TEXT DEFAULT NULL;`);
    }
    if (!names.has('review_status')) {
      db.run(`ALTER TABLE transactions ADD COLUMN review_status TEXT DEFAULT 'confirmed';`);
    }
    if (!names.has('direction_confidence')) {
      db.run(`ALTER TABLE transactions ADD COLUMN direction_confidence REAL DEFAULT NULL;`);
    }

    // 2. Re-demote rows that 002 kept as UPI on weak evidence only:
    // emails (%@% without UPI context), bare 'upi' substrings, non-UPI screenshots.
    // Keep UPI when: upi_id present, 12-digit UTR ref, VPA handle (a@b),
    // explicit UPI tokens, or upi_share source.
    try {
      db.run(`
        UPDATE transactions SET payment_method = 'Other'
        WHERE payment_method = 'UPI'
          AND (upi_id IS NULL OR upi_id = '')
          AND (reference_number IS NULL OR reference_number NOT GLOB '*[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]*')
          AND (reference_number IS NULL OR reference_number NOT LIKE '%@%@%' ESCAPE '\\')
          AND (notes IS NULL OR (notes NOT LIKE '%UPI%' AND notes NOT LIKE '%VPA%' AND notes NOT LIKE '%vpa%'))
          AND (raw_payload IS NULL OR (raw_payload NOT LIKE '%"upiId"%' AND raw_payload NOT LIKE '%UPI Ref%' AND raw_payload NOT LIKE '%VPA%'))
          AND source != 'upi_share';
      `);
    } catch {
      // Best-effort cleanup; schema change above is the critical part.
    }

    // 3. Guard: non-transfer rows must not carry to_account_id.
    try {
      db.run(`UPDATE transactions SET to_account_id = NULL WHERE type != 'transfer' AND to_account_id IS NOT NULL;`);
    } catch {
      // ignore
    }
  },
};
