import { create } from 'zustand';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface Toast {
  id: string;
  message: string;
  type?: 'success' | 'info' | 'warning' | 'error';
  action?: ToastAction;
  duration?: number;
}

interface ToastState {
  toasts: Toast[];
  showToast: (message: string, options?: { type?: 'success' | 'info' | 'warning' | 'error'; action?: ToastAction; duration?: number }) => void;
  removeToast: (id: string) => void;
  clearToasts: () => void;
}

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],

  showToast: (message, options) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`;
    const newToast: Toast = {
      id,
      message,
      type: options?.type || 'success',
      action: options?.action,
      duration: options?.duration || 4000,
    };

    set((state) => ({
      toasts: [...state.toasts.slice(-2), newToast], // keep maximum 2 toasts
    }));

    if (newToast.duration && newToast.duration > 0) {
      setTimeout(() => {
        get().removeToast(id);
      }, newToast.duration);
    }
  },

  removeToast: (id) => {
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    }));
  },

  clearToasts: () => {
    set({ toasts: [] });
  },
}));
