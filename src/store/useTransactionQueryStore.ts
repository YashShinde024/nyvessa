import { create } from 'zustand';
import { TransactionRepository } from '../database/repositories/TransactionRepository';
import type { Transaction, TransactionFilter } from '../types';
import { DomainError } from '../domain/errors';

interface QueryState {
  rows: Transaction[];
  nextCursor: string | null;
  total: number | null;
  isLoading: boolean;
  isLoadingMore: boolean;
  error: string | null;
  filter: TransactionFilter;
  loadFirst: (filter?: TransactionFilter) => Promise<void>;
  loadMore: () => Promise<void>;
  refresh: () => Promise<void>;
  setFilter: (filter: TransactionFilter) => void;
  getById: (id: string) => Promise<Transaction | null>;
  search: (query: string) => Promise<Transaction[]>;
}

const PAGE_SIZE = 60;

export const useTransactionQueryStore = create<QueryState>((set, get) => ({
  rows: [],
  nextCursor: null,
  total: null,
  isLoading: false,
  isLoadingMore: false,
  error: null,
  filter: { query: '', type: 'all' } as TransactionFilter,

  setFilter: (filter) => set({ filter }),

  loadFirst: async (filter) => {
    const f = filter ?? get().filter;
    set({ isLoading: true, error: null, filter: f });
    try {
      const [page, total] = await Promise.all([
        TransactionRepository.getTransactionsPage({ limit: PAGE_SIZE, filter: f }),
        TransactionRepository.countTransactions(f).catch(() => null),
      ]);
      set({ rows: page.rows, nextCursor: page.nextCursor, total, isLoading: false });
    } catch (e) {
      set({
        isLoading: false,
        error: e instanceof DomainError ? e.message : e instanceof Error ? e.message : 'Failed to load transactions.',
      });
    }
  },

  loadMore: async () => {
    const { nextCursor, isLoadingMore, isLoading, filter, rows } = get();
    if (!nextCursor || isLoadingMore || isLoading) return;
    set({ isLoadingMore: true });
    try {
      const page = await TransactionRepository.getTransactionsPage({ limit: PAGE_SIZE, cursor: nextCursor, filter });
      set({ rows: [...rows, ...page.rows], nextCursor: page.nextCursor, isLoadingMore: false });
    } catch {
      set({ isLoadingMore: false });
    }
  },

  refresh: async () => {
    await get().loadFirst();
  },

  getById: async (id) => {
    const cached = get().rows.find((t) => t.id === id);
    if (cached) return cached;
    return TransactionRepository.getTransaction(id);
  },

  search: async (query) => {
    if (!query.trim()) return [];
    return TransactionRepository.searchTransactions(query, 50);
  },
}));
