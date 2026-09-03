import { create } from 'zustand';

export type ShareImportStatus = 'idle' | 'processing' | 'success' | 'error';

interface ShareImportState {
  status: ShareImportStatus;
  message: string;
  source: string;
  begin: (source: string, message: string) => void;
  succeed: (message: string) => void;
  fail: (message: string) => void;
  dismiss: () => void;
}

/** Visible state for work initiated from Android's share sheet. */
export const useShareImportStore = create<ShareImportState>((set) => ({
  status: 'idle',
  message: '',
  source: '',
  begin: (source, message) => set({ status: 'processing', source, message }),
  succeed: (message) => set({ status: 'success', message }),
  fail: (message) => set({ status: 'error', message }),
  dismiss: () => set({ status: 'idle', message: '', source: '' }),
}));
