import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';
import { useToastStore } from '../../store/useToastStore';
import { triggerHaptic } from '../../utils/haptics';
import { motionDurations, motionEasings } from '../../styles/motion';

/** Toast stack lifts above the IME via visualViewport so toasts (incl. Undo)
 * stay visible and tappable while the keyboard is open. */
function useKeyboardLift(): number {
  const [lift, setLift] = useState(0);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const update = () => {
      setLift(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);
  return lift;
}

export const ToastContainer: React.FC = () => {
  const { toasts, removeToast } = useToastStore();
  const keyboardLift = useKeyboardLift();

  return (
    <div
      className="fixed left-0 right-0 z-toast pointer-events-none flex flex-col items-center gap-2 px-4"
      style={{ bottom: `calc(96px + var(--safe-bottom) + ${keyboardLift}px)` }}
      role="status"
      aria-live="polite"
    >
      <AnimatePresence>
        {toasts.map((toast) => {
          const Icon =
            toast.type === 'error'
              ? AlertCircle
              : toast.type === 'warning'
              ? AlertTriangle
              : toast.type === 'info'
              ? Info
              : CheckCircle2;

          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 16, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.95 }}
              transition={{ duration: motionDurations.fast, ease: motionEasings.out }}
              className="pointer-events-auto flex items-center gap-3 glass-elevated px-4 py-3 rounded-2xl shadow-xl max-w-sm w-full sm:w-auto min-h-[48px]"
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  toast.type === 'error'
                    ? 'text-rose-500 dark:text-rose-400'
                    : toast.type === 'warning'
                    ? 'text-amber-500 dark:text-amber-400'
                    : toast.type === 'info'
                    ? 'text-blue-500 dark:text-indigo-400'
                    : 'text-[var(--color-accent)]'
                }`}
              />

              <span className="text-[13px] font-medium text-[var(--text-primary)] flex-1 leading-snug">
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
