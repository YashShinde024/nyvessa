import { create } from 'zustand';
import { Account, Budget, Category, Transaction, TransactionFilter } from '../types';
import { TransactionRepository } from '../database/repositories/TransactionRepository';
import { CategoryRepository } from '../database/repositories/CategoryRepository';
import { AccountRepository } from '../database/repositories/AccountRepository';
import { BudgetRepository } from '../database/repositories/BudgetRepository';
import { BalanceService, FinancialOverview, CategorySpendingSummary } from '../domain/balanceService';
import { useTransactionViewStore } from './useTransactionViewStore';

interface TransactionState {
  transactions: Transaction[];
  recentTransactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  budgets: Budget[];
  financialOverview: FinancialOverview;
  categoryBreakdown: CategorySpendingSummary[];
  isLoading: boolean;
  isInitialized: boolean;
  filter: TransactionFilter;
  /**
   * Monotonic ledger generation for scoped readers (0.6.2).
   * Home/Insights/Story/Replay/Health fetch bounded repository reads and
   * re-fetch when this bumps — they never subscribe to `transactions`.
   */
  ledgerRevision: number;

  // Actions
  initializeDatabase: () => Promise<void>;
  loadAllData: () => Promise<void>;
  /** Targeted refresh after transaction mutations: ledger-derived state only
   * (transactions + accounts + overview + breakdown). Categories/budgets are
   * untouched — use loadAllData when THOSE change. */
  refreshLedger: () => Promise<void>;
  setFilter: (newFilter: Partial<TransactionFilter>) => void;
  resetFilter: () => void;
  
  // Real Database CRUD
  addTransaction: (
    tx: Omit<Transaction, 'id' | 'amountPaise' | 'createdAt' | 'updatedAt'>
  ) => Promise<Transaction>;
  addBulkTransactions: (
    txs: (Omit<Transaction, 'id' | 'amountPaise' | 'createdAt' | 'updatedAt'> & {
      id?: string;
      amountPaise?: number;
    })[],
    onProgress?: (current: number, total: number) => void
  ) => Promise<Transaction[]>;
  updateTransaction: (
    id: string,
    updates: Partial<Omit<Transaction, 'id' | 'createdAt'>>
  ) => Promise<Transaction | null>;
  deleteTransaction: (id: string) => Promise<boolean>;
  
  // Category & Account CRUD
  addCategory: (cat: Omit<Category, 'id' | 'createdAt'>) => Promise<Category>;
  addAccount: (acc: Omit<Account, 'id' | 'balancePaise' | 'createdAt' | 'updatedAt'> & { initialBalance?: number }) => Promise<Account>;
  updateAccount: (id: string, updates: Partial<Omit<Account, 'id' | 'createdAt'>> & { initialBalance?: number }) => Promise<Account | null>;
  deactivateAccount: (id: string) => Promise<boolean>;
  deleteAccount: (id: string) => Promise<{ success: boolean; error?: string }>;

  // Budget CRUD
  addBudget: (bgt: Omit<Budget, 'id' | 'amountPaise' | 'spentAmount' | 'spentAmountPaise' | 'createdAt' | 'updatedAt'>) => Promise<Budget>;
  updateBudget: (id: string, updates: Partial<Omit<Budget, 'id' | 'createdAt'>>) => Promise<Budget | null>;
  deleteBudget: (id: string) => Promise<boolean>;
}

const DEFAULT_FILTER: TransactionFilter = {
  query: '',
  type: 'all',
  categoryId: undefined,
  accountId: undefined,
  paymentMethod: undefined,
};

const DEFAULT_OVERVIEW: FinancialOverview = {
  totalBalance: 0,
  totalBalancePaise: 0,
  monthlyIncome: 0,
  monthlyIncomePaise: 0,
  monthlyExpenses: 0,
  monthlyExpensesPaise: 0,
  netSavings: 0,
  netSavingsPaise: 0,
  monthlyBudget: 0,
  budgetSpentPercentage: 0,
};

/** Monotonic load generation — see loadAllData's stale-completion guard. */
let loadGeneration = 0;

export const useTransactionStore = create<TransactionState>((set, get) => ({
  transactions: [],
  recentTransactions: [],
  accounts: [],
  categories: [],
  budgets: [],
  financialOverview: DEFAULT_OVERVIEW,
  categoryBreakdown: [],
  isLoading: true,
  isInitialized: false,
  filter: DEFAULT_FILTER,
  ledgerRevision: 0,

  initializeDatabase: async () => {
    if (get().isInitialized) return;
    try {
      set({ isLoading: true });
      await get().loadAllData();
      set({ isInitialized: true, isLoading: false });
    } catch (err) {
      console.error('Failed to initialize database in store:', err);
      set({ isLoading: false });
    }
  },

  loadAllData: async () => {
    // Generation guard: overlapping reloads (startup + CRUD) must resolve
    // last-write-wins. NOTE: the list is ALWAYS the full dataset — view
    // filtering (search/type/category/account/sort) lives client-side in
    // useTransactionViewStore. Scoping this query by a store filter used to
    // silently pre-filter Activity and break drill-downs, so it was removed.
    const generation = ++loadGeneration;
    try {
      const [txs, allRecent, accs, cats, bdgs, overview, breakdown] = await Promise.all([
        TransactionRepository.getTransactions(),
        TransactionRepository.getRecentTransactions(10), // SQL LIMIT — avoids full-table scan
        AccountRepository.getAccounts(false),
        CategoryRepository.getCategories(),
        BudgetRepository.getBudgets(),
        BalanceService.getFinancialOverview(),
        BalanceService.getCategorySpendingBreakdown(),
      ]);

      if (generation !== loadGeneration) return;
      set({
        transactions: txs,
        recentTransactions: allRecent,
        accounts: accs,
        categories: cats,
        budgets: bdgs,
        financialOverview: overview,
        categoryBreakdown: breakdown,
        isLoading: false,
        ledgerRevision: get().ledgerRevision + 1,
      });
    } catch (e) {
      console.error('Error loading SQLite data in store:', e);
      if (generation !== loadGeneration) return;
      set({ isLoading: false });
    }
  },

  setFilter: (newFilter: Partial<TransactionFilter>) => {
    // Consolidated with useTransactionViewStore: the Activity view filter is
    // the single truth. Mirrors there instantly with NO database reload —
    // filtering is client-side over the full list.
    const updated = { ...get().filter, ...newFilter };
    set({ filter: updated });
    useTransactionViewStore.getState().setActiveFilter((prev) => ({ ...prev, ...newFilter }));
  },

  resetFilter: () => {
    set({ filter: DEFAULT_FILTER });
    useTransactionViewStore.getState().resetFilters();
  },

  refreshLedger: async () => {
    const generation = ++loadGeneration;
    try {
      const [txs, allRecent, accs, overview, breakdown] = await Promise.all([
        TransactionRepository.getTransactions(),
        TransactionRepository.getRecentTransactions(10),
        AccountRepository.getAccounts(false),
        BalanceService.getFinancialOverview(),
        BalanceService.getCategorySpendingBreakdown(),
      ]);
      if (generation !== loadGeneration) return;
      set({
        transactions: txs,
        recentTransactions: allRecent,
        accounts: accs,
        financialOverview: overview,
        categoryBreakdown: breakdown,
        isLoading: false,
        ledgerRevision: get().ledgerRevision + 1,
      });
    } catch (e) {
      console.error('Error refreshing ledger in store:', e);
      if (generation !== loadGeneration) return;
      set({ isLoading: false });
    }
  },

  addTransaction: async (tx) => {
    const newTx = await TransactionRepository.createTransaction(tx);
    await get().refreshLedger();
    return newTx;
  },

  addBulkTransactions: async (txs, onProgress) => {
    const results = await TransactionRepository.createTransactionsBatch(txs, onProgress);
    await get().refreshLedger();
    return results;
  },

  updateTransaction: async (id, updates) => {
    const updated = await TransactionRepository.updateTransaction(id, updates);
    await get().refreshLedger();
    return updated;
  },

  deleteTransaction: async (id) => {
    const deleted = await TransactionRepository.deleteTransaction(id);
    await get().refreshLedger();
    return deleted;
  },

  addCategory: async (cat) => {
    const newCat = await CategoryRepository.createCategory(cat);
    await get().loadAllData();
    return newCat;
  },

  addAccount: async (acc) => {
    const newAcc = await AccountRepository.createAccount(acc);
    await get().loadAllData();
    return newAcc;
  },

  updateAccount: async (id, updates) => {
    const updated = await AccountRepository.updateAccount(id, updates);
    await get().loadAllData();
    return updated;
  },

  deactivateAccount: async (id) => {
    const success = await AccountRepository.deactivateAccount(id);
    await get().loadAllData();
    return success;
  },

  deleteAccount: async (id) => {
    const res = await AccountRepository.deleteAccount(id);
    await get().loadAllData();
    return res;
  },

  addBudget: async (bgt) => {
    const newBgt = await BudgetRepository.createBudget(bgt);
    await get().loadAllData();
    return newBgt;
  },

  updateBudget: async (id, updates) => {
    const updated = await BudgetRepository.updateBudget(id, updates);
    await get().loadAllData();
    return updated;
  },

  deleteBudget: async (id) => {
    const success = await BudgetRepository.deleteBudget(id);
    await get().loadAllData();
    return success;
  },
}));
