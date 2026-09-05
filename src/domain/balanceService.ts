import { AccountRepository } from '../database/repositories/AccountRepository';
import { TransactionRepository } from '../database/repositories/TransactionRepository';
import { SQLiteEngine } from '../database/sqlite';
import { toRupees } from '../utils/money';
import { localDateISO } from '../utils/dates';

export interface FinancialOverview {
  totalBalance: number; // In Rupees
  totalBalancePaise: number;
  monthlyIncome: number;
  monthlyIncomePaise: number;
  monthlyExpenses: number;
  monthlyExpensesPaise: number;
  netSavings: number;
  netSavingsPaise: number;
  monthlyBudget: number;
  budgetSpentPercentage: number;
}

export interface CategorySpendingSummary {
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  categoryIcon: string;
  amount: number;
  amountPaise: number;
  percentage: number;
  transactionCount: number;
}

export class BalanceService {
  /**
   * Calculates overall net worth across all active accounts.
   */
  public static async calculateTotalNetWorth(): Promise<{ balance: number; balancePaise: number }> {
    const accounts = await AccountRepository.getAccounts(false);
    const totalPaise = accounts.reduce((sum, acc) => sum + acc.balancePaise, 0);
    return {
      balance: toRupees(totalPaise),
      balancePaise: totalPaise,
    };
  }

  /**
   * Calculates complete financial metrics for a specific month (defaults to current month).
   */
  public static async getFinancialOverview(yearMonth?: string): Promise<FinancialOverview> {
    // LOCAL calendar month — toISOString() would derive the UTC month, which
    // is the previous local month until 05:30 IST (Phase 7 fix).
    const targetMonth = yearMonth || localDateISO().substring(0, 7); // 'YYYY-MM'
    const [yearStr, monthStr] = targetMonth.split('-');
    const now = new Date();
    const year = parseInt(yearStr, 10) || now.getFullYear();
    const month = parseInt(monthStr, 10) || (now.getMonth() + 1);
    const lastDay = new Date(year, month, 0).getDate();

    const startOfMonth = `${targetMonth}-01`;
    const endOfMonth = `${targetMonth}-${String(lastDay).padStart(2, '0')}`;

    // 1. Total Net Worth
    const { balance, balancePaise } = await this.calculateTotalNetWorth();

    // 2. Monthly Income
    const incomePaise = await TransactionRepository.getIncomeTotalPaise(startOfMonth, endOfMonth);

    // 3. Monthly Expense (transfers are strictly excluded)
    const expensePaise = await TransactionRepository.getExpenseTotalPaise(startOfMonth, endOfMonth);

    // 4. Net Savings
    const netSavingsPaise = incomePaise - expensePaise;

    // 5. Budget calculation (fetch overall budget if defined in SQLite)
    const budgetRow = await SQLiteEngine.queryOne<{ amount_paise: number }>(
      `SELECT amount_paise FROM budgets WHERE category_id IS NULL AND is_active = 1 LIMIT 1`
    );
    const monthlyBudgetPaise = budgetRow?.amount_paise || 0;
    const budgetSpentPercentage = monthlyBudgetPaise > 0
      ? Math.min(100, Math.round((expensePaise / monthlyBudgetPaise) * 100))
      : 0;

    return {
      totalBalance: balance,
      totalBalancePaise: balancePaise,
      monthlyIncome: toRupees(incomePaise),
      monthlyIncomePaise: incomePaise,
      monthlyExpenses: toRupees(expensePaise),
      monthlyExpensesPaise: expensePaise,
      netSavings: toRupees(netSavingsPaise),
      netSavingsPaise: netSavingsPaise,
      monthlyBudget: toRupees(monthlyBudgetPaise),
      budgetSpentPercentage,
    };
  }

  /**
   * Calculates category-wise expense breakdown for a given month.
   */
  public static async getCategorySpendingBreakdown(yearMonth?: string): Promise<CategorySpendingSummary[]> {
    const targetMonth = yearMonth || localDateISO().substring(0, 7);
    const sql = `
      SELECT 
        c.id as category_id,
        c.name as category_name,
        c.color as category_color,
        c.icon as category_icon,
        COALESCE(SUM(t.amount_paise), 0) as total_paise,
        COUNT(t.id) as tx_count
      FROM categories c
      JOIN transactions t ON t.category_id = c.id
      WHERE t.type = 'expense' AND t.transaction_date LIKE ?
      GROUP BY c.id
      ORDER BY total_paise DESC
    `;

    interface CategorySpendingRow {
      category_id: string;
      category_name: string;
      category_color: string;
      category_icon: string;
      total_paise: number;
      tx_count: number;
    }

    const rows = await SQLiteEngine.query<CategorySpendingRow>(sql, [`${targetMonth}%`]);
    const overallExpensePaise = rows.reduce((sum, r) => sum + r.total_paise, 0);

    return rows.map((r) => {
      const amountPaise = r.total_paise;
      const percentage = overallExpensePaise > 0 ? Math.round((amountPaise / overallExpensePaise) * 100) : 0;
      return {
        categoryId: r.category_id,
        categoryName: r.category_name,
        categoryColor: r.category_color,
        categoryIcon: r.category_icon,
        amount: toRupees(amountPaise),
        amountPaise,
        percentage,
        transactionCount: r.tx_count,
      };
    });
  }
}
