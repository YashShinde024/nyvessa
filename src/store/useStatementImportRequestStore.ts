import { create } from 'zustand';
import { StatementParseResult } from '../domain/statement/types';

interface StatementImportRequestState {
  /** Pre-parsed statement awaiting user review (e.g. from a shared image/PDF). */
  pendingRequest: StatementParseResult | null;
  requestCounter: number;
  request: (result: StatementParseResult) => void;
  consume: () => StatementParseResult | null;
  clear: () => void;
}

/**
 * Bridges document-scanner statement outcomes into the StatementImportSheet:
 * wherever the scanner runs (share intent, capture screen), the UI can open
 * the import preview with the parsed rows already populated.
 */
export const useStatementImportRequestStore = create<StatementImportRequestState>((set, get) => ({
  pendingRequest: null,
  requestCounter: 0,
  request: (result) =>
    set((s) => ({ pendingRequest: result, requestCounter: s.requestCounter + 1 })),
  consume: () => {
    const value = get().pendingRequest;
    set({ pendingRequest: null });
    return value;
  },
  clear: () => set({ pendingRequest: null }),
}));
