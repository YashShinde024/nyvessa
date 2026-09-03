import { create } from 'zustand';
import { StatementParseResult } from '../domain/statement/types';

interface StatementImportRequestState {
  /** Pre-parsed statement awaiting user review (e.g. from a shared image/PDF). */
  pendingRequest: StatementParseResult | null;
  /** Overflow when a second statement arrives while one is still pending review. */
  queuedRequests: StatementParseResult[];
  requestCounter: number;
  request: (result: StatementParseResult) => void;
  consume: () => StatementParseResult | null;
  clear: () => void;
}

/**
 * Bridges document-scanner statement outcomes into the StatementImportSheet:
 * wherever the scanner runs (share intent, capture screen), the UI can open
 * the import preview with the parsed rows already populated.
 *
 * Multi-statement batches no longer overwrite each other: only the first
 * occupies `pendingRequest`; the rest wait in `queuedRequests` and advance
 * automatically when the current review is consumed.
 */
export const useStatementImportRequestStore = create<StatementImportRequestState>((set, get) => ({
  pendingRequest: null,
  queuedRequests: [],
  requestCounter: 0,
  request: (result) =>
    set((s) =>
      s.pendingRequest
        ? {
            queuedRequests: [...s.queuedRequests, result],
            requestCounter: s.requestCounter + 1,
          }
        : { pendingRequest: result, requestCounter: s.requestCounter + 1 }
    ),
  consume: () => {
    const value = get().pendingRequest;
    const [next, ...rest] = get().queuedRequests;
    set({ pendingRequest: next ?? null, queuedRequests: rest });
    return value;
  },
  clear: () => set({ pendingRequest: null, queuedRequests: [] }),
}));
