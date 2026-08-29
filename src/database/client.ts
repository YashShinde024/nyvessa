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

  public async restoreDatabaseJson(jsonString: string): Promise<boolean> {
    try {
      const data = JSON.parse(jsonString);
      if (!data.transactions || !Array.isArray(data.transactions)) {
        throw new Error('Invalid backup schema');
      }

      await SQLiteEngine.transaction(async () => {
        // Clear existing transactions and insert imported
        await SQLiteEngine.run('DELETE FROM transactions;');

        for (const tx of data.transactions) {
          await TransactionRepository.createTransaction({
            id: tx.id,
            amount: tx.amount,
            type: tx.type,
            merchant: tx.merchant,
            categoryId: tx.categoryId,
            subcategoryId: tx.subcategoryId,
            accountId: tx.accountId,
            toAccountId: tx.toAccountId,
            paymentMethod: tx.paymentMethod,
            date: tx.date,
            time: tx.time,
            timestamp: tx.timestamp,
            referenceNumber: tx.referenceNumber,
            upiId: tx.upiId,
            notes: tx.notes,
            tags: tx.tags,
            source: tx.source,
          });
        }
      });

      return true;
    } catch (err) {
      console.error('Failed to restore database from backup JSON:', err);
      return false;
    }
  }

  public async clearAllData(): Promise<void> {
    await SQLiteEngine.resetDatabase();
  }
}

export const dbClient = new LocalDatabaseClient();
