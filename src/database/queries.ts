import { Account, Budget, Category, Transaction, TransactionFilter } from '../types';
import { TransactionRepository } from './repositories/TransactionRepository';
import { AccountRepository } from './repositories/AccountRepository';
import { CategoryRepository } from './repositories/CategoryRepository';
import { BudgetRepository } from './repositories/BudgetRepository';

export type { TransactionFilter };

export const dbQueries = {
  // --- TRANSACTIONS ---
  async getTransactions(filter?: TransactionFilter): Promise<Transaction[]> {
    return TransactionRepository.getTransactions(filter);
  },

  async getTransactionById(id: string): Promise<Transaction | null> {
    return TransactionRepository.getTransaction(id);
  },

  async insertTransaction(
    tx: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<Transaction> {
    return TransactionRepository.createTransaction(tx);
  },

  async updateTransaction(id: string, updates: Partial<Transaction>): Promise<Transaction | null> {
    return TransactionRepository.updateTransaction(id, updates);
  },

  async deleteTransaction(id: string): Promise<boolean> {
    return TransactionRepository.deleteTransaction(id);
  },

  // --- ACCOUNTS ---
  async getAccounts(): Promise<Account[]> {
    return AccountRepository.getAccounts();
  },

  // --- CATEGORIES ---
  async getCategories(): Promise<Category[]> {
    return CategoryRepository.getCategories();
  },

  // --- BUDGETS ---
  async getBudgets(): Promise<Budget[]> {
    return BudgetRepository.getBudgets();
  },

  // --- DETERMINISTIC MERCHANT CATEGORY LEARNING ---
  async getLearnedCategory(merchantName: string): Promise<string | null> {
    return TransactionRepository.getLearnedCategory(merchantName);
  },
};
