import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useBackSurface } from '../../utils/backSurface';
import { triggerHaptic } from '../../utils/haptics';
import { dialogVariants, fadeVariants, motionDurations, motionEasings, motionSprings } from '../../styles/motion';

interface NyvessaDialogProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
  actions?: React.ReactNode;
  surfaceId?: string;
}

let dialogCounter = 0;

/** Scale + fade dialog — never abrupt. Centered, safe-area aware. */
export const NyvessaDialog: React.FC<NyvessaDialogProps> = ({
  isOpen,
  onClose,
  title,
  description,
  children,
  actions,
  surfaceId,
}) => {
  const [autoId] = useState(() => `dialog-${++dialogCounter}`);
  useBackSurface(isOpen, surfaceId ?? autoId, onClose);
  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-5" role="dialog" aria-modal="true">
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
            transition={prefersReduced() ? { duration: 0.01 } : motionSprings.snappy}
            className="relative w-full max-w-sm rounded-[var(--radius-card)] bg-[var(--bg-surface-elevated)] border border-[var(--border-glass)] p-5 shadow-2xl"
            style={{ paddingBottom: 'max(20px, var(--safe-bottom))' }}
          >
            {title && (
              <h2 className="text-[17px] font-bold tracking-tight text-[var(--text-primary)]">{title}</h2>
            )}
            {description && (
              <p className="mt-1.5 text-[14px] leading-relaxed text-[var(--text-secondary)]">{description}</p>
            )}
            {children && <div className="mt-3 text-[14px] text-[var(--text-primary)]">{children}</div>}
            {actions && <div className="mt-5 flex gap-2.5 justify-end">{actions}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

function prefersReduced(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface NyvessaTransitionProps {
  tabKey: string;
  children: React.ReactNode;
}

/** Tab/page continuity: subtle fade+rise on enter, no exit flash, no heavy replay. */
export const NyvessaTransition: React.FC<NyvessaTransitionProps> = ({ tabKey, children }) => (
  <motion.div
    key={tabKey}
    initial={{ opacity: 0, y: 8 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: motionDurations.page, ease: motionEasings.out }}
  >
    {children}
  </motion.div>
);
