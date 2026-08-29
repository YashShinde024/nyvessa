import { create } from 'zustand';
import { ExtractedTransaction } from '../types';

interface ReviewState {
  pendingTransaction: ExtractedTransaction | null;
  isOpen: boolean;
  setPendingTransaction: (tx: ExtractedTransaction | null) => void;
  setIsOpen: (open: boolean) => void;
  clear: () => void;
}

export const useReviewStore = create<ReviewState>((set) => ({
  pendingTransaction: null,
  isOpen: false,
  setPendingTransaction: (tx) => set({ pendingTransaction: tx, isOpen: !!tx }),
  setIsOpen: (open) => set({ isOpen: open }),
  clear: () => set({ pendingTransaction: null, isOpen: false }),
}));
