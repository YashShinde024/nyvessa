import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X } from 'lucide-react';
import { useBackSurface } from '../../utils/backSurface';
import { triggerHaptic } from '../../utils/haptics';
import { dialogVariants, fadeVariants, motionDurations, motionEasings, motionSprings } from '../../styles/motion';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg' | 'full';
  showClose?: boolean;
  /** Stable identity for the back-surface registry (must be unique per usage site). */
  surfaceId?: string;
}

let modalCounter = 0;

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'md',
  showClose = true,
  surfaceId,
}) => {
  const [autoId] = useState(() => `modal-${++modalCounter}`);
  useBackSurface(isOpen, surfaceId ?? autoId, onClose);

  // Keyboard inset: keep the modal panel above the IME (transform on the
  // panel, since it is not motion-animated).
  const [keyboardInset, setKeyboardInset] = useState(0);
  useEffect(() => {
    if (!isOpen || typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const update = () => {
      const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      setKeyboardInset(Math.round(kb));
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, [isOpen]);

  // (Escape and hardware back are handled by the back-surface registry in App.tsx)

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  const maxWidthStyles = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    full: 'max-w-xl',
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <motion.div
            variants={fadeVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={{ duration: motionDurations.fast, ease: motionEasings.out }}
            className="fixed inset-0 bg-black/60"
            onClick={() => {
              triggerHaptic('light');
              onClose();
            }}
          />
          <motion.div
            variants={dialogVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={motionSprings.snappy}
            className={`relative w-full ${maxWidthStyles[maxWidth]} glass-elevated border border-[var(--border-glass)] text-[var(--text-primary)] rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col`}
            style={{
              paddingBottom: 'max(20px, var(--safe-bottom))',
              transform: keyboardInset > 0 ? `translateY(-${Math.round(keyboardInset / 2)}px)` : undefined,
            }}
            onClick={(e) => e.stopPropagation()}
          >
        {(title || showClose) && (
          <div className="flex items-start justify-between pb-3 border-b border-[var(--border-glass)] mb-4 shrink-0">
            <div>
              {title && (
                <div className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
                  {title}
                </div>
              )}
              {subtitle && (
                <div className="text-xs text-[var(--text-secondary)] mt-0.5">{subtitle}</div>
              )}
            </div>
            {showClose && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onClose();
                }}
                className="-mr-1.5 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--text-tertiary)] active:text-[var(--text-primary)] active:bg-[var(--bg-surface-2)] active:scale-95 transition-[transform,background-color,color] cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        )}

        <div className="overflow-y-auto flex-1 pr-1">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
