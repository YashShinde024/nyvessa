import { create } from 'zustand';

export type BootPhase =
  | 'BOOT'
  | 'NATIVE_READY'
  | 'DATABASE_READY'
  | 'MIGRATIONS_READY'
  | 'SETTINGS_READY'
  | 'SECURITY_READY'
  | 'INTENTS_READY'
  | 'NOTIFICATIONS_READY'
  | 'CORE_DATA_READY';

export type BootStatus = 'idle' | 'initializing' | 'ready' | 'degraded' | 'error';

interface BootState {
  status: BootStatus;
  phase: BootPhase;
  error: string | null;
  warnings: string[];
  setPhase: (phase: BootPhase) => void;
  setStatus: (status: BootStatus, error?: string | null) => void;
  addWarning: (warning: string) => void;
  reset: () => void;
}

export const useBootStore = create<BootState>((set) => ({
  status: 'idle',
  phase: 'BOOT',
  error: null,
  warnings: [],
  setPhase: (phase) => set({ phase }),
  setStatus: (status, error = null) => set({ status, error }),
  addWarning: (warning) => set((s) => ({ warnings: [...s.warnings, warning] })),
  reset: () => set({ status: 'idle', phase: 'BOOT', error: null, warnings: [] }),
}));
