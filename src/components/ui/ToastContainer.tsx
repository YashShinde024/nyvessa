import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useToastStore } from '../../store/useToastStore';
import { triggerHaptic } from '../../utils/haptics';

export const ToastContainer: React.FC = () => {
  const { toasts, removeToast } = useToastStore();

  return (
    <div className="fixed bottom-20 left-0 right-0 z-50 pointer-events-none flex flex-col items-center gap-2 px-4">
      <AnimatePresence>
        {toasts.map((toast) => {
          const Icon =
            toast.type === 'error'
              ? AlertCircle
              : toast.type === 'info'
              ? Info
              : CheckCircle2;

          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 16, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.95 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="pointer-events-auto flex items-center gap-3 glass-elevated text-slate-900 dark:text-neutral-100 px-4 py-2.5 rounded-full shadow-xl max-w-sm w-full sm:w-auto"
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  toast.type === 'error'
                    ? 'text-rose-500 dark:text-rose-400'
                    : toast.type === 'info'
                    ? 'text-blue-500 dark:text-indigo-400'
                    : 'text-[var(--color-accent)]'
                }`}
              />

              <span className="text-xs font-medium text-slate-800 dark:text-neutral-200 flex-1 truncate">
                {toast.message}
              </span>

              {toast.action && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('medium');
                    toast.action?.onClick();
                    removeToast(toast.id);
                  }}
                  className="px-2.5 py-1 rounded-full bg-slate-900 text-white dark:bg-white/10 dark:text-[var(--color-accent)] hover:bg-slate-800 dark:hover:bg-white/20 text-xs font-semibold transition-colors cursor-pointer shrink-0"
                >
                  {toast.action.label}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  removeToast(toast.id);
                }}
                className="p-1 -mr-1 text-slate-400 hover:text-slate-700 dark:text-neutral-400 dark:hover:text-white rounded-full transition-colors cursor-pointer"
                aria-label="Dismiss toast"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
