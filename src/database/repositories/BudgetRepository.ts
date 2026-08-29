import { Budget, BudgetPeriod } from '../../types';
import { toPaise, toRupees } from '../../utils/money';
import { SQLiteEngine } from '../sqlite';

interface SQLiteBudgetRow {
  id: string;
  name: string;
  amount_paise: number;
  period: string;
  category_id: string | null;
  start_date: string | null;
  end_date: string | null;
  is_active: number;
  created_at: number;
  updated_at: number;
}

function mapRowToBudget(row: SQLiteBudgetRow, spentPaise = 0): Budget {
  const amountPaise = row.amount_paise || 0;
  return {
    id: row.id,
    name: row.name,
    amount: toRupees(amountPaise),
    amountPaise,
    period: (row.period || 'monthly') as BudgetPeriod,
    categoryId: row.category_id || undefined,
    startDate: row.start_date || undefined,
    endDate: row.end_date || undefined,
    spentAmount: toRupees(spentPaise),
    spentAmountPaise: spentPaise,
    isActive: row.is_active === 1,
    createdAt: row.created_at || Date.now(),
    updatedAt: row.updated_at || Date.now(),
  };
}

export class BudgetRepository {
  /**
   * Retrieves all active budgets with dynamically calculated spending from transactions.
   */
  public static async getBudgets(): Promise<Budget[]> {
    const rows = await SQLiteEngine.query<SQLiteBudgetRow>(
      `SELECT * FROM budgets WHERE is_active = 1 ORDER BY created_at ASC`
    );

    const now = new Date();
    const currentYearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    const budgets: Budget[] = [];
    for (const row of rows) {
      let spentPaise = 0;
      if (row.category_id) {
        const spentRow = await SQLiteEngine.queryOne<{ total: number }>(
          `SELECT COALESCE(SUM(amount_paise), 0) as total FROM transactions 
           WHERE type = 'expense' AND category_id = ? AND transaction_date LIKE ?`,
          [row.category_id, `${currentYearMonth}%`]
        );
        spentPaise = spentRow?.total || 0;
      } else {
        const spentRow = await SQLiteEngine.queryOne<{ total: number }>(
          `SELECT COALESCE(SUM(amount_paise), 0) as total FROM transactions 
           WHERE type = 'expense' AND transaction_date LIKE ?`,
          [`${currentYearMonth}%`]
        );
        spentPaise = spentRow?.total || 0;
      }

      budgets.push(mapRowToBudget(row, spentPaise));
    }

    return budgets;
  }

  /**
   * Retrieves a single budget by ID.
   */
  public static async getBudget(id: string): Promise<Budget | null> {
    const row = await SQLiteEngine.queryOne<SQLiteBudgetRow>(
      `SELECT * FROM budgets WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!row) return null;

    const now = new Date();
    const currentYearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    let spentPaise = 0;
    if (row.category_id) {
      const spentRow = await SQLiteEngine.queryOne<{ total: number }>(
        `SELECT COALESCE(SUM(amount_paise), 0) as total FROM transactions 
         WHERE type = 'expense' AND category_id = ? AND transaction_date LIKE ?`,
        [row.category_id, `${currentYearMonth}%`]
      );
      spentPaise = spentRow?.total || 0;
    } else {
      const spentRow = await SQLiteEngine.queryOne<{ total: number }>(
        `SELECT COALESCE(SUM(amount_paise), 0) as total FROM transactions 
         WHERE type = 'expense' AND transaction_date LIKE ?`,
        [`${currentYearMonth}%`]
      );
      spentPaise = spentRow?.total || 0;
    }

    return mapRowToBudget(row, spentPaise);
  }

  /**
   * Creates a new budget.
   */
  public static async createBudget(
    input: Omit<Budget, 'id' | 'amountPaise' | 'spentAmount' | 'spentAmountPaise' | 'createdAt' | 'updatedAt'> & {
      id?: string;
    }
  ): Promise<Budget> {
    const now = Date.now();
    const id = input.id || `bgt_${now}_${Math.random().toString(36).substring(2, 6)}`;
    const amountPaise = toPaise(input.amount);

    const sql = `
      INSERT INTO budgets (
        id, name, amount_paise, period, category_id, start_date, end_date, is_active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const params = [
      id,
      input.name.trim(),
      amountPaise,
      input.period || 'monthly',
      input.categoryId || null,
      input.startDate || null,
      input.endDate || null,
      input.isActive ? 1 : 0,
      now,
      now,
    ];

    await SQLiteEngine.run(sql, params);

    const created = await this.getBudget(id);
    if (!created) throw new Error('Failed to create budget');
    return created;
  }

  /**
   * Updates an existing budget.
   */
  public static async updateBudget(
    id: string,
    updates: Partial<Omit<Budget, 'id' | 'createdAt'>>
  ): Promise<Budget | null> {
    const existing = await this.getBudget(id);
    if (!existing) return null;

    const fields: string[] = [];
    const params: (string | number | null)[] = [];

    if (updates.name !== undefined) {
      fields.push(`name = ?`);
      params.push(updates.name.trim());
    }
    if (updates.amount !== undefined) {
      fields.push(`amount_paise = ?`);
      params.push(toPaise(updates.amount));
    }
    if (updates.period !== undefined) {
      fields.push(`period = ?`);
      params.push(updates.period);
    }
    if (updates.categoryId !== undefined) {
      fields.push(`category_id = ?`);
      params.push(updates.categoryId || null);
    }
    if (updates.startDate !== undefined) {
      fields.push(`start_date = ?`);
      params.push(updates.startDate || null);
    }
    if (updates.endDate !== undefined) {
      fields.push(`end_date = ?`);
      params.push(updates.endDate || null);
    }
    if (updates.isActive !== undefined) {
      fields.push(`is_active = ?`);
      params.push(updates.isActive ? 1 : 0);
    }

    const now = Date.now();
    fields.push(`updated_at = ?`);
    params.push(now);

    params.push(id);

    const sql = `UPDATE budgets SET ${fields.join(', ')} WHERE id = ?`;
    await SQLiteEngine.run(sql, params);

    return this.getBudget(id);
  }

  /**
   * Deletes a budget by ID.
   */
  public static async deleteBudget(id: string): Promise<boolean> {
    await SQLiteEngine.run(`DELETE FROM budgets WHERE id = ?`, [id]);
    return true;
  }
}
