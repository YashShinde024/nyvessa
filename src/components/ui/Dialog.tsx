import React from 'react';
import { motion } from 'motion/react';
import { motionDurations, motionEasings, prefersReducedMotion } from '../../styles/motion';

/**
 * Canonical dialog architecture (§18): ONE dialog shell.
 *
 * BottomSheet is the canonical sheet system; this module owns centered
 * dialogs (confirm / destructive / warning / info) plus the shared tab
 * transition. The legacy duplicate shells (standalone Modal.tsx,
 * NyvessaDialog) were deleted — do not reintroduce parallel dialog paths.
 */

export type DialogTone = 'confirm' | 'destructive' | 'warning' | 'info';

interface NyvessaDialogProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
  actions?: React.ReactNode;
  surfaceId?: string;
  tone?: DialogTone;
}

const toneRing: Record<DialogTone, string> = {
  confirm: 'border-[var(--border-glass)]',
  destructive: 'border-red-500/30',
  warning: 'border-amber-500/30',
  info: 'border-[var(--border-glass)]',
};

export const NyvessaDialog: React.FC<NyvessaDialogProps> = ({
  isOpen,
  onClose,
  title,
  description,
  children,
  actions,
  tone = 'confirm',
}) => {
  if (!isOpen) return null;
  const reduce = prefersReducedMotion();
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-5"
      role="alertdialog"
      aria-modal="true"
      aria-label={typeof title === 'string' ? title : 'Confirmation'}
    >
      <div className="fixed inset-0 bg-black/60" onClick={onClose} aria-hidden />
      <motion.div
        initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
        animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: motionDurations.fast, ease: motionEasings.out }}
        className={`relative w-full max-w-sm rounded-[var(--radius-card)] bg-[var(--bg-surface-elevated)] border ${toneRing[tone]} p-5 shadow-2xl`}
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
  );
};

interface NyvessaTransitionProps {
  tabKey: string;
  children: React.ReactNode;
}

/** Tab/page continuity: subtle fade+rise on enter, no exit flash, no heavy replay. */
export const NyvessaTransition: React.FC<NyvessaTransitionProps> = ({ tabKey, children }) => (
  <motion.div
    key={tabKey}
    initial={prefersReducedMotion() ? { opacity: 0 } : { opacity: 0, y: 8 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: motionDurations.page, ease: motionEasings.out }}
  >
    {children}
  </motion.div>
);
