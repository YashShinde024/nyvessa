import { SQLiteEngine } from '../../database/sqlite';
import { AccountRepository } from '../../database/repositories/AccountRepository';
import { CategoryRepository } from '../../database/repositories/CategoryRepository';
import { TransactionRepository } from '../../database/repositories/TransactionRepository';
import { BudgetRepository } from '../../database/repositories/BudgetRepository';
import { useAppStore } from '../../store/useAppStore';
import {
  BackupPackage,
  BackupMerchantRule,
  CURRENT_BACKUP_FORMAT_VERSION,
  CURRENT_SCHEMA_VERSION,
  APP_VERSION,
} from './types';

interface SQLiteMerchantRuleRow {
  id: string;
  merchant_pattern: string;
  category_id: string;
  subcategory_id: string | null;
  confidence: number;
}

export class BackupSerializer {
  /**
   * Serializes the complete application state into a versioned BackupPackage object.
   * Preserves raw initial_balance_paise per account (not the derived balance)
   * so restore cannot double-count the opening balance against the ledger.
   */
  public static async serialize(): Promise<BackupPackage> {
    // 1. Fetch SQLite data
    const [accounts, categories, transactions, budgets, ruleRows, rawAccountRows] = await Promise.all([
      AccountRepository.getAccounts(true),
      CategoryRepository.getCategories(),
      TransactionRepository.getTransactions(),
      BudgetRepository.getBudgets(),
      SQLiteEngine.query<SQLiteMerchantRuleRow>(
        `SELECT id, merchant_pattern, category_id, subcategory_id, confidence FROM merchant_rules`
      ),
      SQLiteEngine.query<{ id: string; initial_balance_paise: number }>(
        `SELECT id, initial_balance_paise FROM accounts`
      ),
    ]);

    const merchantRules: BackupMerchantRule[] = ruleRows.map((r) => ({
      id: r.id,
      merchantPattern: r.merchant_pattern,
      categoryId: r.category_id,
      subcategoryId: r.subcategory_id || undefined,
      confidence: r.confidence || 1.0,
    }));

    const initialById = new Map((rawAccountRows || []).map((r) => [r.id, r.initial_balance_paise || 0]));
    const accountsWithInitial = accounts.map((a) => ({
      ...a,
      initialBalancePaise: initialById.has(a.id) ? initialById.get(a.id)! : undefined,
    }));

    // 2. Extract app settings
    const settings = useAppStore.getState().settings;

    // 3. Compute metadata
    let earliestDate: string | null = null;
    let latestDate: string | null = null;
    let totalExpensePaise = 0;
    let totalIncomePaise = 0;

    for (const tx of transactions) {
      if (tx.type === 'expense') {
        totalExpensePaise += tx.amountPaise ?? Math.round(tx.amount * 100);
      } else if (tx.type === 'income') {
        totalIncomePaise += tx.amountPaise ?? Math.round(tx.amount * 100);
      }

      if (tx.date) {
        if (!earliestDate || tx.date < earliestDate) {
          earliestDate = tx.date;
        }
        if (!latestDate || tx.date > latestDate) {
          latestDate = tx.date;
        }
      }
    }

    const now = Date.now();

    const backupPackage: BackupPackage = {
      formatVersion: CURRENT_BACKUP_FORMAT_VERSION,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      appVersion: APP_VERSION,
      createdAt: now,
      createdAtIso: new Date(now).toISOString(),
      currency: settings.currency || 'INR',
      data: {
        transactions,
        accounts: accountsWithInitial,
        categories,
        budgets,
        merchantRules,
      },
      userPreferences: {
        currency: settings.currency || 'INR',
        currencySymbol: settings.currencySymbol || '₹',
        monthlyIncome: settings.monthlyIncome || 0,
        monthlyBudget: settings.monthlyBudget || 0,
        theme: settings.theme || 'dark',
        smartCategoryLearning: settings.smartCategoryLearning ?? true,
        maskSensitiveData: settings.maskSensitiveData ?? true,
        hapticsEnabled: settings.hapticsEnabled ?? true,
      },
      metadata: {
        transactionCount: transactions.length,
        accountCount: accounts.length,
        categoryCount: categories.length,
        budgetCount: budgets.length,
        dateRange: {
          earliest: earliestDate,
          latest: latestDate,
        },
        totalExpensePaise,
        totalIncomePaise,
        clientIdentifier: 'Nyvessa Financial Mobile Client',
      },
    };

    return backupPackage;
  }

  /**
   * Serializes the backup package to a clean, canonical JSON string.
   */
  public static async serializeToString(): Promise<string> {
    const pkg = await this.serialize();
    return JSON.stringify(pkg, null, 2);
  }
}
