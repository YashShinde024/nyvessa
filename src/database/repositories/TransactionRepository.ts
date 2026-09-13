import { Transaction, TransactionFilter, TransactionType } from '../../types';
import { parseRupeesToPaise, toPaise, toRupees } from '../../utils/money';
import { normalizeSearchQuery } from '../../utils/search';
import { validateTransaction } from '../../domain/transactions/transactionValidator';
import { SQLiteEngine } from '../sqlite';

/** Canonical ledger ordering — every paged/read path must use this. */
export const TX_ORDER = 'timestamp DESC, created_at DESC, id DESC';
const TX_COLUMNS = `id, amount_paise, type, merchant, category_id, subcategory_id, account_id, to_account_id, payment_method, transaction_date, transaction_time, timestamp, reference_number, upi_id, notes, tags_json, source, raw_payload, created_at, updated_at`;

export { normalizeSearchQuery };

interface SQLiteTransactionRow {
  id: string;
  amount_paise: number;
  type: string;
  merchant: string;
  category_id: string | null;
  subcategory_id: string | null;
  account_id: string;
  to_account_id: string | null;
  payment_method: string;
  transaction_date: string;
  transaction_time: string;
  timestamp: number;
  reference_number: string | null;
  upi_id: string | null;
  notes: string | null;
  tags_json: string | null;
  source: string;
  raw_payload: string | null;
  created_at: number;
  updated_at: number;
}

function mapRowToTransaction(row: SQLiteTransactionRow): Transaction {
  let tags: string[] = [];
  try {
    if (row.tags_json) {
      tags = JSON.parse(row.tags_json);
    }
  } catch {
    tags = [];
  }

  const amountPaise = row.amount_paise || 0;

  return {
    id: row.id,
    amount: toRupees(amountPaise),
    amountPaise,
    type: row.type as Transaction['type'],
    merchant: row.merchant || '',
    categoryId: row.category_id || '',
    subcategoryId: row.subcategory_id || undefined,
    accountId: row.account_id,
    toAccountId: row.to_account_id || undefined,
    paymentMethod: (row.payment_method || 'Other') as Transaction['paymentMethod'],
    date: row.transaction_date,
    time: row.transaction_time || '12:00',
    timestamp: row.timestamp || Date.now(),
    referenceNumber: row.reference_number || undefined,
    upiId: row.upi_id || undefined,
    notes: row.notes || undefined,
    tags,
    source: (row.source || 'manual') as Transaction['source'],
    rawPayload: row.raw_payload || undefined,
    createdAt: row.created_at || Date.now(),
    updatedAt: row.updated_at || Date.now(),
  };
}

export class TransactionRepository {
  /**
   * Single WHERE builder for every filtered read path (0.6.3).
   * getTransactions / getTransactionsPage / countTransactions /
   * aggregateTransactions share identical filter semantics — a filter can
   * never mean one thing for listing and another for counts/totals.
   * Search matches BOTH the normalized query (diacritic/case/space
   * tolerant) and the raw lowered query, because stored values are only
   * LOWER()ed in SQLite (no diacritic folding): "cafe" must still find
   * a stored "Café", and "café" must still find "cafe".
   */
  private static buildFilterWhere(f?: TransactionFilter): { clause: string; params: (string | number)[] } {
    const where: string[] = ['1=1'];
    const params: (string | number)[] = [];
    if (!f) return { clause: where.join(' AND '), params };
    if (f.type && f.type !== 'all') { where.push('type = ?'); params.push(f.type); }
    if (f.categoryId) { where.push('category_id = ?'); params.push(f.categoryId); }
    if (f.accountId) { where.push('(account_id = ? OR to_account_id = ?)'); params.push(f.accountId, f.accountId); }
    if (f.paymentMethod) { where.push('payment_method = ?'); params.push(f.paymentMethod); }
    if (f.startDate) { where.push('transaction_date >= ?'); params.push(f.startDate); }
    if (f.endDate) { where.push('transaction_date <= ?'); params.push(f.endDate); }
    if (f.minAmount !== undefined) {
      const p = parseRupeesToPaise(f.minAmount);
      if (p === null) throw new Error('Invalid minAmount filter.');
      where.push('amount_paise >= ?'); params.push(p);
    }
    if (f.maxAmount !== undefined) {
      const p = parseRupeesToPaise(f.maxAmount);
      if (p === null) throw new Error('Invalid maxAmount filter.');
      where.push('amount_paise <= ?'); params.push(p);
    }
    if (f.query && f.query.trim()) {
      const norm = normalizeSearchQuery(f.query);
      const raw = f.query.trim().toLowerCase();
      const cols = '(LOWER(merchant) LIKE ? OR LOWER(notes) LIKE ? OR LOWER(reference_number) LIKE ? OR LOWER(upi_id) LIKE ?)';
      if (norm && raw !== norm) {
        where.push(`(${cols} OR ${cols})`);
        const n = `%${norm}%`;
        const r = `%${raw}%`;
        params.push(n, n, n, n, r, r, r, r);
      } else if (norm) {
        where.push(cols);
        const n = `%${norm}%`;
        params.push(n, n, n, n);
      }
    }
    return { clause: where.join(' AND '), params };
  }

  /**
   * Retrieves all transactions matching optional filters, sorted by timestamp DESC.
   */
  public static async getTransactions(filter?: TransactionFilter): Promise<Transaction[]> {
    const { clause, params } = this.buildFilterWhere(filter);
    const sql = `SELECT ${TX_COLUMNS} FROM transactions WHERE ${clause} ORDER BY ${TX_ORDER}`;
    const rows = await SQLiteEngine.query<SQLiteTransactionRow>(sql, params);
    return rows.map(mapRowToTransaction);
  }

  /**
   * Cursor pagination (0.6 canonical). Keyset on (timestamp, created_at, id) —
   * stable under concurrent inserts, no OFFSET skips/dupes.
   * Cursor shape: `${timestamp}:${createdAt}:${id}` from the last row.
   */
  public static async getTransactionsPage(args: {
    limit?: number;
    cursor?: string | null;
    filter?: TransactionFilter;
  } = {}): Promise<{ rows: Transaction[]; nextCursor: string | null; total?: number }> {
    const limit = Math.min(Math.max(1, args.limit ?? 50), 200);
    const { clause: base, params: baseParams } = this.buildFilterWhere(args.filter);
    const where: string[] = [base];
    const params: (string | number)[] = [...baseParams];
    if (args.cursor) {
      const [ts, ca, id] = args.cursor.split(':');
      const tsN = Number(ts);
      const caN = Number(ca);
      if (!Number.isFinite(tsN) || !Number.isFinite(caN) || !id) throw new Error('Invalid page cursor.');
      where.push('((timestamp < ?) OR (timestamp = ? AND created_at < ?) OR (timestamp = ? AND created_at = ? AND id < ?))');
      params.push(tsN, tsN, caN, tsN, caN, id);
    }
    const clause = where.join(' AND ');
    const rows = await SQLiteEngine.query<SQLiteTransactionRow>(
      `SELECT ${TX_COLUMNS} FROM transactions WHERE ${clause} ORDER BY ${TX_ORDER} LIMIT ?`,
      [...params, limit + 1]
    );
    const hasMore = rows.length > limit;
    const page = (hasMore ? rows.slice(0, limit) : rows).map(mapRowToTransaction);
    const last = hasMore ? page[page.length - 1] : null;
    return {
      rows: page,
      nextCursor: last ? `${last.timestamp}:${last.createdAt}:${last.id}` : null,
    };
  }

  /** Targeted single-row read. */
  public static async getTransactionById(id: string): Promise<Transaction | null> {
    return this.getTransaction(id);
  }

  /**
   * Repository-side search (0.6): normalized + raw-lowered matching, same
   * recall contract as the shared filter builder. Empty query → []. No full-load.
   */
  public static async searchTransactions(query: string, limit = 50): Promise<Transaction[]> {
    const norm = normalizeSearchQuery(query || '');
    if (!norm) return [];
    const raw = (query || '').trim().toLowerCase();
    const cols = '(LOWER(merchant) LIKE ? OR LOWER(notes) LIKE ? OR LOWER(reference_number) LIKE ? OR LOWER(upi_id) LIKE ?)';
    const n = `%${norm}%`;
    const args: (string | number)[] = raw !== norm
      ? [n, n, n, n, `%${raw}%`, `%${raw}%`, `%${raw}%`, `%${raw}%`]
      : [n, n, n, n];
    const where = raw !== norm ? `(${cols} OR ${cols})` : cols;
    const rows = await SQLiteEngine.query<SQLiteTransactionRow>(
      `SELECT ${TX_COLUMNS} FROM transactions WHERE ${where} ORDER BY ${TX_ORDER} LIMIT ?`,
      [...args, Math.min(Math.max(1, limit), 200)]
    );
    return rows.map(mapRowToTransaction);
  }

  public static async countTransactions(filter?: TransactionFilter): Promise<number> {
    const { clause, params } = this.buildFilterWhere(filter);
    const row = await SQLiteEngine.queryOne<{ count: number }>(
      `SELECT COUNT(*) as count FROM transactions WHERE ${clause}`, params
    );
    return row?.count ?? 0;
  }

  /** Single-pass aggregates in paise — no float sums. Same filter contract as listing. */
  public static async aggregateTransactions(filter?: TransactionFilter): Promise<{ incomePaise: number; expensePaise: number; transferPaise: number; count: number }> {
    const { clause, params } = this.buildFilterWhere(filter);
    const rows = await SQLiteEngine.query<{ type: string; total: number; count: number }>(
      `SELECT type, SUM(amount_paise) as total, COUNT(*) as count FROM transactions WHERE ${clause} GROUP BY type`, params
    );
    let incomePaise = 0;
    let expensePaise = 0;
    let transferPaise = 0;
    let count = 0;
    for (const r of rows) {
      count += r.count || 0;
      if (r.type === 'income') incomePaise += Math.round(r.total || 0);
      else if (r.type === 'expense') expensePaise += Math.round(r.total || 0);
      else if (r.type === 'transfer') transferPaise += Math.round(r.total || 0);
    }
    return { incomePaise, expensePaise, transferPaise, count };
  }

  /**
   * Per-account net ledger delta from every leg strictly before `beforeDate`.
   * One row per touched account — never hydrates transaction history.
   * Leg semantics mirror periodSummary.reconstructPeriodBalances:
   * income +p to account, expense −p from account, transfer −p source / +p dest.
   */
  public static async getPrePeriodAccountDeltas(beforeDate: string): Promise<Map<string, number>> {
    const rows = await SQLiteEngine.query<{ acct: string | null; delta: number }>(
      `SELECT acct, SUM(delta) as delta FROM (
         SELECT account_id AS acct,
           CASE WHEN type = 'income' THEN amount_paise
                WHEN type = 'expense' THEN -amount_paise
                WHEN type = 'transfer' THEN -amount_paise
                ELSE 0 END AS delta
         FROM transactions WHERE transaction_date < ?
         UNION ALL
         SELECT to_account_id AS acct, amount_paise AS delta
         FROM transactions
         WHERE type = 'transfer' AND to_account_id IS NOT NULL AND transaction_date < ?
       ) WHERE acct IS NOT NULL GROUP BY acct`,
      [beforeDate, beforeDate]
    );
    const out = new Map<string, number>();
    for (const r of rows || []) {
      if (r && typeof r.acct === 'string') out.set(r.acct, Math.round(r.delta || 0));
    }
    return out;
  }

  /**
   * Retrieves the most recent transactions (SQL LIMIT — no full-table scan).
   */
  public static async getRecentTransactions(limit = 10): Promise<Transaction[]> {
    const rows = await SQLiteEngine.query<SQLiteTransactionRow>(
      `SELECT ${TX_COLUMNS} FROM transactions ORDER BY ${TX_ORDER} LIMIT ?`,
      [limit]
    );
    return rows.map(mapRowToTransaction);
  }

  /**
   * Retrieves a single transaction by ID.
   */
  public static async getTransaction(id: string): Promise<Transaction | null> {
    const row = await SQLiteEngine.queryOne<SQLiteTransactionRow>(
      `SELECT ${TX_COLUMNS} FROM transactions WHERE id = ? LIMIT 1`,
      [id]
    );
    return row ? mapRowToTransaction(row) : null;
  }

  /**
   * Creates a new transaction and persists to SQLite.
   */
  public static async createTransaction(
    input: Omit<Transaction, 'id' | 'amountPaise' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<Transaction> {
    const now = Date.now();
    // Canonical validation — single + bulk + updates share these semantics.
    const v = validateTransaction({
      amount: input.amount,
      type: input.type,
      merchant: input.merchant,
      categoryId: input.categoryId,
      accountId: input.accountId,
      toAccountId: input.toAccountId,
      paymentMethod: input.paymentMethod,
      date: input.date,
      time: input.time,
      referenceNumber: input.referenceNumber,
      source: input.source,
    });
    if (!v.ok) throw new Error(v.errors[0]);
    if (!input.merchant || !input.merchant.trim()) throw new Error('Merchant is required.');
    const amountPaise = v.amountPaise as number;
    const id = input.id || `tx_${now}_${Math.random().toString(36).substring(2, 7)}`;
    const tagsJson = JSON.stringify(input.tags || []);

    const sql = `
      INSERT INTO transactions (
        id, amount_paise, type, merchant, category_id, subcategory_id,
        account_id, to_account_id, payment_method, transaction_date, transaction_time,
        timestamp, reference_number, upi_id, notes, tags_json, source, raw_payload,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const params = [
      id,
      amountPaise,
      input.type,
      input.merchant.trim(),
      input.categoryId || null,
      input.subcategoryId || null,
      input.accountId,
      input.toAccountId || null,
      input.paymentMethod || 'Other',
      input.date,
      input.time || '12:00',
      input.timestamp || now,
      input.referenceNumber || null,
      input.upiId || null,
      input.notes || null,
      tagsJson,
      input.source || 'manual',
      input.rawPayload || null,
      now,
      now,
    ];

    await SQLiteEngine.run(sql, params);

    // If expense and merchant exists, update smart learning rule
    if (input.type === 'expense' && input.merchant && input.categoryId) {
      await this.recordMerchantCategoryLearning(input.merchant, input.categoryId, input.subcategoryId);
    }

    const created = await this.getTransaction(id);
    if (!created) {
      throw new Error('Failed to retrieve transaction after insert');
    }
    return created;
  }

  /**
   * Batch creates multiple transactions in a single SQLite transaction with optional progress callbacks.
   */
  public static async createTransactionsBatch(
    inputs: (Omit<Transaction, 'id' | 'amountPaise' | 'createdAt' | 'updatedAt'> & {
      id?: string;
      amountPaise?: number;
    })[],
    onProgress?: (current: number, total: number) => void
  ): Promise<Transaction[]> {
    if (!inputs || inputs.length === 0) return [];

    const db = await SQLiteEngine.getDB();
    const createdIds: string[] = [];
    const now = Date.now();

    const insertSql = `
      INSERT INTO transactions (
        id, amount_paise, type, merchant, category_id, subcategory_id,
        account_id, to_account_id, payment_method, transaction_date, transaction_time,
        timestamp, reference_number, upi_id, notes, tags_json, source, raw_payload,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    await SQLiteEngine.transaction(async () => {
      const stmt = db.prepare(insertSql);
      try {
        for (let i = 0; i < inputs.length; i++) {
          const input = inputs[i];
          // Bulk import uses the SAME canonical validation as single creation.
          const v = validateTransaction({
            amount: input.amount,
            amountPaise: input.amountPaise,
            type: input.type,
            merchant: input.merchant,
            categoryId: input.categoryId,
            accountId: input.accountId,
            toAccountId: input.toAccountId,
            paymentMethod: input.paymentMethod,
            date: input.date,
            time: input.time,
            referenceNumber: input.referenceNumber,
            source: input.source,
          });
          if (!v.ok) throw new Error(`Row ${i + 1}: ${v.errors[0]}`);
          if (!input.merchant || !input.merchant.trim()) throw new Error(`Row ${i + 1}: Merchant is required.`);
          const id = input.id || `tx_${now}_${i}_${Math.random().toString(36).substring(2, 6)}`;
          const amountPaise = v.amountPaise as number;
          const tagsJson = JSON.stringify(input.tags || []);

          stmt.run([
            id,
            amountPaise,
            input.type,
            input.merchant.trim(),
            input.categoryId || null,
            input.subcategoryId || null,
            input.accountId,
            input.toAccountId || null,
            input.paymentMethod || 'Other',
            input.date,
            input.time || '12:00',
            input.timestamp || now,
            input.referenceNumber || null,
            input.upiId || null,
            input.notes || null,
            tagsJson,
            input.source || 'statement',
            input.rawPayload || null,
            now,
            now,
          ]);

          createdIds.push(id);

          if (onProgress && (i % 25 === 0 || i === inputs.length - 1)) {
            onProgress(i + 1, inputs.length);
          }
        }
      } finally {
        stmt.free();
      }

      // Record learned merchant rules in batch
      for (const input of inputs) {
        if (input.type === 'expense' && input.merchant && input.categoryId) {
          const pattern = input.merchant.toLowerCase().trim();
          if (pattern.length >= 2) {
            try {
              const existing = db.prepare(`SELECT id, match_count FROM merchant_rules WHERE merchant_pattern = ? LIMIT 1`);
              existing.bind([pattern]);
              let matchId: string | null = null;
              let matchCount = 0;
              if (existing.step()) {
                const row = existing.getAsObject() as unknown as { id?: unknown; match_count?: unknown };
                matchId = typeof row.id === 'string' ? row.id : null;
                matchCount = typeof row.match_count === 'number' ? row.match_count : 1;
              }
              existing.free();

              if (matchId) {
                const updateStmt = db.prepare(
                  `UPDATE merchant_rules SET category_id = ?, subcategory_id = ?, match_count = ?, updated_at = ? WHERE id = ?`
                );
                updateStmt.run([input.categoryId, input.subcategoryId || null, matchCount + 1, now, matchId]);
                updateStmt.free();
              } else {
                const ruleId = `rule_${now}_${Math.random().toString(36).substring(2, 6)}`;
                const insertStmt = db.prepare(
                  `INSERT INTO merchant_rules (id, merchant_pattern, category_id, subcategory_id, confidence, match_count, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?)`
                );
                insertStmt.run([ruleId, pattern, input.categoryId, input.subcategoryId || null, 1.0, 1, now]);
                insertStmt.free();
              }
            } catch {
              // Ignore learning failures during bulk import
            }
          }
        }
      }
    });

    // Targeted fetch: only the rows we just inserted (never a full-table scan)
    const results: Transaction[] = [];
    const CHUNK = 200;
    for (let i = 0; i < createdIds.length; i += CHUNK) {
      const chunk = createdIds.slice(i, i + CHUNK);
      const placeholders = chunk.map(() => '?').join(',');
      const rows = await SQLiteEngine.query<SQLiteTransactionRow>(
        `SELECT ${TX_COLUMNS} FROM transactions WHERE id IN (${placeholders})`,
        chunk
      );
      results.push(...rows.map(mapRowToTransaction));
    }
    return results;
  }

  /**
   * Updates an existing transaction.
   */
  public static async updateTransaction(
    id: string,
    updates: Partial<Omit<Transaction, 'id' | 'createdAt'>>
  ): Promise<Transaction | null> {
    const existing = await this.getTransaction(id);
    if (!existing) return null;

    // Validate resulting type/account combination before writing.
    const nextType = updates.type ?? existing.type;
    const nextAccountId = updates.accountId ?? existing.accountId;
    const nextToAccountId = updates.toAccountId !== undefined ? updates.toAccountId : existing.toAccountId;
    if (nextType === 'transfer') {
      if (!nextToAccountId || nextToAccountId === nextAccountId) {
        throw new Error('Transfer requires a distinct destination account');
      }
    } else if (nextToAccountId) {
      throw new Error('Only transfers may carry toAccountId');
    }
    if (updates.amount !== undefined || updates.amountPaise !== undefined) {
      const p =
        updates.amountPaise !== undefined
          ? Math.round(updates.amountPaise)
          : toPaise(updates.amount as number);
      if (!Number.isFinite(p) || p <= 0) throw new Error('Transaction amount must be positive');
    }

    const fields: string[] = [];
    const params: (string | number | null)[] = [];

    if (updates.amount !== undefined || updates.amountPaise !== undefined) {
      fields.push(`amount_paise = ?`);
      params.push(
        updates.amountPaise !== undefined ? Math.round(updates.amountPaise) : toPaise(updates.amount as number)
      );
    }
    if (updates.type !== undefined) {
      fields.push(`type = ?`);
      params.push(updates.type);
    }
    if (updates.merchant !== undefined) {
      fields.push(`merchant = ?`);
      params.push(updates.merchant.trim());
    }
    if (updates.categoryId !== undefined) {
      fields.push(`category_id = ?`);
      params.push(updates.categoryId || null);
    }
    if (updates.subcategoryId !== undefined) {
      fields.push(`subcategory_id = ?`);
      params.push(updates.subcategoryId || null);
    }
    if (updates.accountId !== undefined) {
      fields.push(`account_id = ?`);
      params.push(updates.accountId);
    }
    if (updates.toAccountId !== undefined) {
      fields.push(`to_account_id = ?`);
      params.push(updates.toAccountId || null);
    }
    if (updates.paymentMethod !== undefined) {
      fields.push(`payment_method = ?`);
      params.push(updates.paymentMethod);
    }
    if (updates.date !== undefined) {
      fields.push(`transaction_date = ?`);
      params.push(updates.date);
    }
    if (updates.time !== undefined) {
      fields.push(`transaction_time = ?`);
      params.push(updates.time);
    }
    if (updates.timestamp !== undefined) {
      fields.push(`timestamp = ?`);
      params.push(updates.timestamp);
    }
    if (updates.referenceNumber !== undefined) {
      fields.push(`reference_number = ?`);
      params.push(updates.referenceNumber || null);
    }
    if (updates.upiId !== undefined) {
      fields.push(`upi_id = ?`);
      params.push(updates.upiId || null);
    }
    if (updates.notes !== undefined) {
      fields.push(`notes = ?`);
      params.push(updates.notes || null);
    }
    if (updates.tags !== undefined) {
      fields.push(`tags_json = ?`);
      params.push(JSON.stringify(updates.tags || []));
    }
    if (updates.source !== undefined) {
      fields.push(`source = ?`);
      params.push(updates.source);
    }

    const now = Date.now();
    fields.push(`updated_at = ?`);
    params.push(now);

    params.push(id);

    const sql = `UPDATE transactions SET ${fields.join(', ')} WHERE id = ?`;
    await SQLiteEngine.run(sql, params);

    return this.getTransaction(id);
  }

  /**
   * Deletes a transaction by ID.
   */
  public static async deleteTransaction(id: string): Promise<boolean> {
    const existing = await this.getTransaction(id);
    if (!existing) return false;

    await SQLiteEngine.run(`DELETE FROM transactions WHERE id = ?`, [id]);
    return true;
  }

  /**
   * Checks SQLite for an existing transaction that might be a duplicate based on
   * reference number or exact (amount + merchant + date) matching.
   */
  public static async findPossibleDuplicate(params: {
    referenceNumber?: string;
    amountPaise?: number;
    amount?: number;
    merchant?: string;
    date?: string;
  }): Promise<Transaction | null> {
    // 1. Match by Reference Number / UTR
    if (params.referenceNumber && params.referenceNumber.trim()) {
      const refMatch = await SQLiteEngine.queryOne<SQLiteTransactionRow>(
        `SELECT ${TX_COLUMNS} FROM transactions WHERE reference_number = ? LIMIT 1`,
        [params.referenceNumber.trim()]
      );
      if (refMatch) return mapRowToTransaction(refMatch);
    }

    // 2. Match by Amount + Merchant + Date (exact, case-insensitive merchant).
    const amountPaise = params.amountPaise !== undefined ? params.amountPaise : (params.amount !== undefined ? parseRupeesToPaise(params.amount) ?? undefined : undefined);
    if (amountPaise && params.merchant && params.date) {
      const cleanMerchant = params.merchant.trim().toLowerCase();
      const similar = await SQLiteEngine.queryOne<SQLiteTransactionRow>(
        `SELECT ${TX_COLUMNS} FROM transactions
         WHERE amount_paise = ?
         AND LOWER(TRIM(merchant)) = ?
         AND transaction_date = ?
         LIMIT 1`,
        [amountPaise, cleanMerchant, params.date]
      );
      if (similar) return mapRowToTransaction(similar);
    }

    // NOTE: step 3 (amount+date only) was removed — it flagged any two
    // legitimate same-amount/same-day purchases (e.g. ₹450 Swiggy + ₹450 Uber)
    // as duplicates. Callers needing fuzzy OCR-noise matching should compare
    // merchant similarity explicitly instead of blanket amount+date matching.

    return null;
  }

  /**
   * Helper queries by Date Range.
   */
  public static async getTransactionsByDateRange(startDate: string, endDate: string): Promise<Transaction[]> {
    return this.getTransactions({ startDate, endDate });
  }

  /**
   * Helper queries by Category.
   */
  public static async getTransactionsByCategory(categoryId: string): Promise<Transaction[]> {
    return this.getTransactions({ categoryId });
  }

  /**
   * Helper queries by Account.
   */
  public static async getTransactionsByAccount(accountId: string): Promise<Transaction[]> {
    return this.getTransactions({ accountId });
  }

  /**
   * Returns total income in Paise for a given date range (or all time if omitted).
   */
  public static async getIncomeTotalPaise(startDate?: string, endDate?: string): Promise<number> {
    let sql = `SELECT COALESCE(SUM(amount_paise), 0) as total FROM transactions WHERE type = 'income'`;
    const params: string[] = [];
    if (startDate) {
      sql += ` AND transaction_date >= ?`;
      params.push(startDate);
    }
    if (endDate) {
      sql += ` AND transaction_date <= ?`;
      params.push(endDate);
    }
    const row = await SQLiteEngine.queryOne<{ total: number }>(sql, params);
    return row?.total || 0;
  }

  /**
   * Returns total expenses in Paise for a given date range (or all time if omitted).
   */
  public static async getExpenseTotalPaise(startDate?: string, endDate?: string): Promise<number> {
    let sql = `SELECT COALESCE(SUM(amount_paise), 0) as total FROM transactions WHERE type = 'expense'`;
    const params: string[] = [];
    if (startDate) {
      sql += ` AND transaction_date >= ?`;
      params.push(startDate);
    }
    if (endDate) {
      sql += ` AND transaction_date <= ?`;
      params.push(endDate);
    }
    const row = await SQLiteEngine.queryOne<{ total: number }>(sql, params);
    return row?.total || 0;
  }

  /**
   * Returns total transfers in Paise for a given date range (or all time if omitted).
   */
  public static async getTransferTotalPaise(startDate?: string, endDate?: string): Promise<number> {
    let sql = `SELECT COALESCE(SUM(amount_paise), 0) as total FROM transactions WHERE type = 'transfer'`;
    const params: string[] = [];
    if (startDate) {
      sql += ` AND transaction_date >= ?`;
      params.push(startDate);
    }
    if (endDate) {
      sql += ` AND transaction_date <= ?`;
      params.push(endDate);
    }
    const row = await SQLiteEngine.queryOne<{ total: number }>(sql, params);
    return row?.total || 0;
  }

  /**
   * Records or updates deterministic merchant auto-categorization learning rule.
   */
  public static async recordMerchantCategoryLearning(
    merchant: string,
    categoryId: string,
    subcategoryId?: string
  ): Promise<void> {
    const pattern = merchant.toLowerCase().trim();
    if (!pattern || pattern.length < 2) return;

    const existing = await SQLiteEngine.queryOne<{ id: string; match_count: number }>(
      `SELECT id, match_count FROM merchant_rules WHERE merchant_pattern = ? LIMIT 1`,
      [pattern]
    );

    const now = Date.now();
    if (existing) {
      await SQLiteEngine.run(
        `UPDATE merchant_rules SET category_id = ?, subcategory_id = ?, match_count = ?, updated_at = ? WHERE id = ?`,
        [categoryId, subcategoryId || null, (existing.match_count || 1) + 1, now, existing.id]
      );
    } else {
      const id = `rule_${now}_${Math.random().toString(36).substring(2, 6)}`;
      await SQLiteEngine.run(
        `INSERT INTO merchant_rules (id, merchant_pattern, category_id, subcategory_id, confidence, match_count, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [id, pattern, categoryId, subcategoryId || null, 1.0, 1, now]
      );
    }
  }

  /**
   * Suggests category from learned merchant rules.
   *
   * Exact matches are trusted. Substring matching is bounded: the stored
   * pattern must be at least 4 characters so a short or OCR-noisy pattern
   * (e.g. "in", "pay") can never hijack an unrelated merchant.
   */
  public static async getLearnedCategory(merchant: string): Promise<string | null> {
    const pattern = merchant.toLowerCase().trim();
    if (!pattern) return null;

    // 1. Exact match
    const exact = await SQLiteEngine.queryOne<{ category_id: string }>(
      `SELECT category_id FROM merchant_rules WHERE merchant_pattern = ? LIMIT 1`,
      [pattern]
    );
    if (exact) return exact.category_id;

    // 2. Bounded substring search (min pattern length guards against
    // unsafe fuzzy replacements on weak matches)
    const MIN_PATTERN_LENGTH = 4;
    const partial = await SQLiteEngine.queryOne<{ category_id: string }>(
      `SELECT category_id FROM merchant_rules
       WHERE LENGTH(merchant_pattern) >= ${MIN_PATTERN_LENGTH}
         AND (? LIKE '%' || merchant_pattern || '%' OR merchant_pattern LIKE '%' || ? || '%')
       ORDER BY match_count DESC LIMIT 1`,
      [pattern, pattern]
    );
    return partial?.category_id || null;
  }
}
