import { Account } from '../../types';
import { toPaise, toRupees } from '../../utils/money';
import { SQLiteEngine } from '../sqlite';

interface SQLiteAccountRow {
  id: string;
  name: string;
  type: string;
  masked_identifier: string | null;
  bank_name: string | null;
  initial_balance_paise: number;
  balance_paise: number;
  currency: string;
  is_active: number;
  created_at: number;
  updated_at: number;
}

function mapRowToAccount(row: SQLiteAccountRow, derivedBalancePaise?: number): Account {
  // balance_paise column is a legacy write-only cache. Ledger-derived value
  // always wins; raw column is never trusted as authoritative state.
  const balancePaise = derivedBalancePaise !== undefined ? derivedBalancePaise : (row.initial_balance_paise || 0);

  return {
    id: row.id,
    name: row.name,
    type: row.type as Account['type'],
    maskedIdentifier: row.masked_identifier || undefined,
    accountNumberMask: row.masked_identifier || undefined,
    bankName: row.bank_name || undefined,
    balance: toRupees(balancePaise),
    balancePaise,
    initialBalancePaise: row.initial_balance_paise || 0,
    currency: row.currency || 'INR',
    isActive: row.is_active === 1,
    createdAt: row.created_at || Date.now(),
    updatedAt: row.updated_at || Date.now(),
  };
}

export class AccountRepository {
  /**
   * Retrieves all accounts with derived, authoritative balances from the ledger.
   */
  public static async getAccounts(includeInactive = false): Promise<Account[]> {
    let sql = `SELECT * FROM accounts`;
    if (!includeInactive) {
      sql += ` WHERE is_active = 1`;
    }
    sql += ` ORDER BY created_at ASC`;

    const rows = await SQLiteEngine.query<SQLiteAccountRow>(sql);
    if (rows.length === 0) return [];

    // Single aggregated ledger pass — replaces N×4 per-account SUM queries.
    const ids = rows.map((r) => r.id);
    const placeholders = ids.map(() => '?').join(',');
    const legs = await SQLiteEngine.query<{ account_id: string; to_account_id: string | null; type: string; total: number }>(
      `SELECT account_id, to_account_id, type, COALESCE(SUM(amount_paise),0) as total
       FROM transactions
       WHERE account_id IN (${placeholders}) OR to_account_id IN (${placeholders})
       GROUP BY account_id, to_account_id, type`,
      [...ids, ...ids]
    );
    const byAccount = new Map<string, number>();
    for (const row of rows) byAccount.set(row.id, row.initial_balance_paise || 0);
    for (const leg of legs) {
      const p = leg.total || 0;
      if (leg.type === 'income' && leg.account_id && byAccount.has(leg.account_id)) {
        byAccount.set(leg.account_id, (byAccount.get(leg.account_id) || 0) + p);
      } else if (leg.type === 'expense' && leg.account_id && byAccount.has(leg.account_id)) {
        byAccount.set(leg.account_id, (byAccount.get(leg.account_id) || 0) - p);
      } else if (leg.type === 'transfer') {
        if (leg.account_id && byAccount.has(leg.account_id)) {
          byAccount.set(leg.account_id, (byAccount.get(leg.account_id) || 0) - p);
        }
        if (leg.to_account_id && byAccount.has(leg.to_account_id)) {
          byAccount.set(leg.to_account_id, (byAccount.get(leg.to_account_id) || 0) + p);
        }
      }
    }
    return rows.map((row) => mapRowToAccount(row, byAccount.get(row.id) ?? row.initial_balance_paise ?? 0));
  }

  /**
   * Retrieves a single account by ID with its authoritative balance.
   */
  public static async getAccount(id: string): Promise<Account | null> {
    const row = await SQLiteEngine.queryOne<SQLiteAccountRow>(
      `SELECT * FROM accounts WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!row) return null;

    const derivedPaise = await this.deriveAccountBalancePaise(row.id, row.initial_balance_paise || 0);
    return mapRowToAccount(row, derivedPaise);
  }

  /**
   * Calculates the authoritative ledger balance for an account in integer Paise:
   * Balance = initial_balance
   *         + SUM(income into account)
   *         - SUM(expense from account)
   *         + SUM(transfers into account)
   *         - SUM(transfers from account)
   */
  public static async deriveAccountBalancePaise(accountId: string, initialBalancePaise = 0): Promise<number> {
    // 1. Income into this account
    const incomeRow = await SQLiteEngine.queryOne<{ total: number }>(
      `SELECT COALESCE(SUM(amount_paise), 0) as total FROM transactions WHERE type = 'income' AND account_id = ?`,
      [accountId]
    );
    const income = incomeRow?.total || 0;

    // 2. Expense from this account
    const expenseRow = await SQLiteEngine.queryOne<{ total: number }>(
      `SELECT COALESCE(SUM(amount_paise), 0) as total FROM transactions WHERE type = 'expense' AND account_id = ?`,
      [accountId]
    );
    const expense = expenseRow?.total || 0;

    // 3. Transfers IN to this account
    const transferInRow = await SQLiteEngine.queryOne<{ total: number }>(
      `SELECT COALESCE(SUM(amount_paise), 0) as total FROM transactions WHERE type = 'transfer' AND to_account_id = ?`,
      [accountId]
    );
    const transferIn = transferInRow?.total || 0;

    // 4. Transfers OUT from this account
    const transferOutRow = await SQLiteEngine.queryOne<{ total: number }>(
      `SELECT COALESCE(SUM(amount_paise), 0) as total FROM transactions WHERE type = 'transfer' AND account_id = ?`,
      [accountId]
    );
    const transferOut = transferOutRow?.total || 0;

    return initialBalancePaise + income - expense + transferIn - transferOut;
  }

  /**
   * Creates a new account.
   */
  public static async createAccount(
    input: Omit<Account, 'id' | 'balancePaise' | 'createdAt' | 'updatedAt'> & { initialBalance?: number; id?: string }
  ): Promise<Account> {
    const now = Date.now();
    const id = input.id || `acc_${now}_${Math.random().toString(36).substring(2, 6)}`;
    const rawInitial = input.initialBalance ?? input.balance ?? 0;
    if (!Number.isFinite(rawInitial)) throw new Error('Initial balance must be a finite number');
    const initialPaise = toPaise(rawInitial);
    if (!Number.isFinite(initialPaise) || initialPaise < 0) {
      throw new Error('Initial balance must be zero or positive');
    }
    if (!input.name || !input.name.trim()) throw new Error('Account name is required');

    const sql = `
      INSERT INTO accounts (
        id, name, type, masked_identifier, bank_name, initial_balance_paise, balance_paise,
        currency, is_active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const params = [
      id,
      input.name.trim(),
      input.type,
      input.maskedIdentifier || input.accountNumberMask || null,
      input.bankName || null,
      initialPaise,
      initialPaise,
      input.currency || 'INR',
      (input.isActive ?? true) ? 1 : 0,
      now,
      now,
    ];

    await SQLiteEngine.run(sql, params);

    const created = await this.getAccount(id);
    if (!created) throw new Error('Failed to create account');
    return created;
  }

  /**
   * Updates account details.
   */
  public static async updateAccount(
    id: string,
    updates: Partial<Omit<Account, 'id' | 'createdAt'>> & { initialBalance?: number }
  ): Promise<Account | null> {
    const existing = await this.getAccount(id);
    if (!existing) return null;

    const fields: string[] = [];
    const params: (string | number | null)[] = [];

    if (updates.name !== undefined) {
      fields.push(`name = ?`);
      params.push(updates.name.trim());
    }
    if (updates.type !== undefined) {
      fields.push(`type = ?`);
      params.push(updates.type);
    }
    if (updates.maskedIdentifier !== undefined) {
      fields.push(`masked_identifier = ?`);
      params.push(updates.maskedIdentifier || null);
    }
    if (updates.bankName !== undefined) {
      fields.push(`bank_name = ?`);
      params.push(updates.bankName || null);
    }
    if (updates.initialBalance !== undefined) {
      // Changing the starting balance rewrites historical reconstruction.
      // Callers must surface an explicit "Change starting balance" warning.
      if (!Number.isFinite(updates.initialBalance)) throw new Error('Initial balance must be a finite number');
      const p = toPaise(updates.initialBalance);
      if (!Number.isFinite(p) || p < 0) throw new Error('Initial balance must be zero or positive');
      fields.push(`initial_balance_paise = ?`);
      params.push(p);
    }
    if (updates.currency !== undefined) {
      fields.push(`currency = ?`);
      params.push(updates.currency);
    }
    if (updates.isActive !== undefined) {
      fields.push(`is_active = ?`);
      params.push(updates.isActive ? 1 : 0);
    }

    const now = Date.now();
    fields.push(`updated_at = ?`);
    params.push(now);

    params.push(id);

    const sql = `UPDATE accounts SET ${fields.join(', ')} WHERE id = ?`;
    await SQLiteEngine.run(sql, params);

    return this.getAccount(id);
  }

  /**
   * Deactivates an account safely so existing transaction history remains intact.
   */
  public static async deactivateAccount(id: string): Promise<boolean> {
    return (await this.updateAccount(id, { isActive: false })) !== null;
  }

  /**
   * Deletes an account only if zero transactions reference it.
   */
  public static async deleteAccount(id: string): Promise<{ success: boolean; error?: string }> {
    const txCountRow = await SQLiteEngine.queryOne<{ count: number }>(
      `SELECT COUNT(*) as count FROM transactions WHERE account_id = ? OR to_account_id = ?`,
      [id, id]
    );

    if (txCountRow && txCountRow.count > 0) {
      // Deactivate instead of hard deleting to preserve historical data
      await this.deactivateAccount(id);
      return {
        success: false,
        error: `Account has ${txCountRow.count} transaction(s). It has been deactivated instead of deleted to protect historical records.`,
      };
    }

    await SQLiteEngine.run(`DELETE FROM accounts WHERE id = ?`, [id]);
    return { success: true };
  }
}
