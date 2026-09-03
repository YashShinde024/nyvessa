import { create } from 'zustand';
import { SortOption, TransactionFilter } from '../types';

interface TransactionViewState {
  /** Search/filter/sort survive tab switches (screen unmounts on tab change). */
  searchInput: string;
  currentSort: SortOption;
  activeFilter: TransactionFilter;
  setSearchInput: (v: string) => void;
  setCurrentSort: (v: SortOption) => void;
  setActiveFilter: (v: TransactionFilter | ((prev: TransactionFilter) => TransactionFilter)) => void;
  resetFilters: () => void;
}

export const DEFAULT_TRANSACTION_FILTER: TransactionFilter = {
  query: '',
  type: 'all',
  categoryId: undefined,
  accountId: undefined,
  paymentMethod: undefined,
  minAmount: undefined,
  maxAmount: undefined,
};

export const useTransactionViewStore = create<TransactionViewState>((set) => ({
  searchInput: '',
  currentSort: 'date-desc',
  activeFilter: DEFAULT_TRANSACTION_FILTER,
  setSearchInput: (v) => set({ searchInput: v }),
  setCurrentSort: (v) => set({ currentSort: v }),
  setActiveFilter: (v) =>
    set((s) => ({
      activeFilter: typeof v === 'function' ? (v as (p: TransactionFilter) => TransactionFilter)(s.activeFilter) : v,
    })),
  resetFilters: () => set({ searchInput: '', activeFilter: DEFAULT_TRANSACTION_FILTER }),
}));
