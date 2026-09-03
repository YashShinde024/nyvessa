import { SQLiteEngine } from './sqlite';
import { TransactionRepository } from './repositories/TransactionRepository';
import { AccountRepository } from './repositories/AccountRepository';
import { CategoryRepository } from './repositories/CategoryRepository';
import { BudgetRepository } from './repositories/BudgetRepository';

class LocalDatabaseClient {
  public async init(): Promise<void> {
    await SQLiteEngine.getDB();
  }

  public async exportDatabaseJson(): Promise<string> {
    const [accounts, categories, transactions, budgets] = await Promise.all([
      AccountRepository.getAccounts(true),
      CategoryRepository.getCategories(),
      TransactionRepository.getTransactions(),
      BudgetRepository.getBudgets(),
    ]);

    const backup = {
      version: 1,
      format: 'smartexpense_sqlite_export',
      exportedAt: Date.now(),
      accounts,
      categories,
      transactions,
      budgets,
    };
    return JSON.stringify(backup, null, 2);
  }

  // NOTE: the legacy restoreDatabaseJson() was removed (v0.2 hardening).
  // It wiped the transactions table on minimal validation and had no
  // callers. All restores go through BackupService.restoreValidatedBackup,
  // which validates before wiping, runs in one transaction, and keeps a
  // persisted safety snapshot with rollback.

  public async clearAllData(): Promise<void> {
    await SQLiteEngine.resetDatabase();
  }
}

export const dbClient = new LocalDatabaseClient();
