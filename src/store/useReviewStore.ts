import { create } from 'zustand';
import { ExtractedTransaction } from '../types';

interface ReviewState {
  pendingTransaction: ExtractedTransaction | null;
  /** Queued extras when multiple shares arrive while review is open. */
  pendingQueue: ExtractedTransaction[];
  queuedCount: number;
  isOpen: boolean;
  setPendingTransaction: (tx: ExtractedTransaction | null) => void;
  enqueueTransaction: (tx: ExtractedTransaction) => void;
  setIsOpen: (open: boolean) => void;
  clear: () => void;
  nextQueued: () => void;
}

export const useReviewStore = create<ReviewState>((set, get) => ({
  pendingTransaction: null,
  pendingQueue: [],
  queuedCount: 0,
  isOpen: false,
  setPendingTransaction: (tx) => {
    if (!tx) {
      // Closing current: promote next queued item if any.
      const q = get().pendingQueue;
      if (q.length > 0) {
        const [head, ...rest] = q;
        set({ pendingTransaction: head, pendingQueue: rest, queuedCount: rest.length, isOpen: true });
      } else {
        set({ pendingTransaction: null, isOpen: false, queuedCount: 0 });
      }
      return;
    }
    const cur = get().pendingTransaction;
    if (cur && get().isOpen) {
      // Review occupied: queue instead of silently overwriting.
      set((s) => ({ pendingQueue: [...s.pendingQueue, tx], queuedCount: s.pendingQueue.length + 1 }));
      return;
    }
    set({ pendingTransaction: tx, isOpen: true });
  },
  enqueueTransaction: (tx) => {
    const cur = get().pendingTransaction;
    if (!cur || !get().isOpen) {
      set({ pendingTransaction: tx, isOpen: true });
    } else {
      set((s) => ({ pendingQueue: [...s.pendingQueue, tx], queuedCount: s.pendingQueue.length + 1 }));
    }
  },
  setIsOpen: (open) => {
    if (!open) {
      const q = get().pendingQueue;
      if (q.length > 0) {
        const [head, ...rest] = q;
        set({ pendingTransaction: head, pendingQueue: rest, queuedCount: rest.length, isOpen: true });
        return;
      }
    }
    set({ isOpen: open });
  },
  clear: () => set({ pendingTransaction: null, pendingQueue: [], queuedCount: 0, isOpen: false }),
  nextQueued: () => {
    const q = get().pendingQueue;
    if (q.length > 0) {
      const [head, ...rest] = q;
      set({ pendingTransaction: head, pendingQueue: rest, queuedCount: rest.length, isOpen: true });
    } else {
      set({ pendingTransaction: null, isOpen: false, queuedCount: 0 });
    }
  },
}));
