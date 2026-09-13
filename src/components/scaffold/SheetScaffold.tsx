import React from 'react';
import { motion } from 'motion/react';
import type { PanInfo } from 'motion/react';
import { useBackSurface } from '../../utils/backSurface';
import { triggerHaptic } from '../../utils/haptics';
import { motionEasings, prefersReducedMotion, shouldDismissSheet } from '../../styles/motion';

interface SheetScaffoldProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: string;
  children: React.ReactNode;
  /** Visual intent — picker sheets stay light, confirmations stay grave. */
  tone?: 'picker' | 'form' | 'confirm' | 'review';
  surfaceId?: string;
}

let sheetSeq = 0;

/**
 * 0.6.1 SheetScaffold — the ONE shared bottom-sheet interaction model:
 * drag handle, safe-area, spring entry, velocity dismissal, reduced-motion.
 * BottomSheet delegates to this; new sheets use this directly.
 */
export const SheetScaffold: React.FC<SheetScaffoldProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  tone = 'form',
  surfaceId,
}) => {
  const [autoId] = React.useState(() => `sheet-${++sheetSeq}`);
  const id = surfaceId ?? autoId;
  const reduce = prefersReducedMotion();
  useBackSurface(isOpen, id, onClose);

  // Focus return (a11y 0.6.3): remember the opener while open, restore on
  // dismissal so keyboard/screen-reader users never lose their place.
  const openerRef = React.useRef<HTMLElement | null>(null);
  React.useEffect(() => {
    if (isOpen) {
      openerRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      return;
    }
    const opener = openerRef.current;
    openerRef.current = null;
    if (opener && document.contains(opener)) {
      try {
        opener.focus({ preventScroll: true });
      } catch {
        // best-effort only
      }
    }
  }, [isOpen]);

  React.useEffect(() => {
    if (!isOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isOpen]);

  const handleDragEnd = (_: unknown, info: PanInfo) => {
    if (shouldDismissSheet(info.offset.y, info.velocity.y)) {
      triggerHaptic('light');
      onClose();
    }
  };

  const maxH =
    tone === 'picker' ? '68vh' : tone === 'confirm' ? '52vh' : tone === 'review' ? '88vh' : '80vh';

  return (
    <>
      {isOpen && (
        <motion.div
          aria-hidden
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0 : 0.18, ease: motionEasings.out }}
          onClick={onClose}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            background: tone === 'confirm' ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.38)',
          }}
        />
      )}
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={typeof title === 'string' ? title : 'Sheet'}
          initial={reduce ? { opacity: 0 } : { y: 48, opacity: 0.6 }}
          animate={{ y: 0, opacity: 1 }}
          exit={reduce ? { opacity: 0 } : { y: 64, opacity: 0 }}
          transition={{ type: 'spring', damping: 30, stiffness: 340 }}
          drag={reduce ? false : 'y'}
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={{ top: 0, bottom: 0.6 }}
          onDragEnd={handleDragEnd}
          style={{
            position: 'fixed',
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 51,
            maxHeight: maxH,
            paddingBottom: 'max(12px, var(--safe-bottom))',
            background: 'var(--bg-surface-elevated)',
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
            border: '1px solid var(--border-glass)',
            borderBottom: 'none',
            overflowY: 'auto',
            WebkitOverflowScrolling: 'touch',
          }}
        >
          <div style={{ paddingTop: 8, display: 'flex', justifyContent: 'center' }} aria-hidden>
            <span
              style={{
                width: 40,
                height: 5,
                borderRadius: 99,
                background: 'var(--border-subtle)',
                display: 'block',
              }}
            />
          </div>
          {(title || subtitle) && (
            <div style={{ padding: '8px 20px 0' }}>
              {title ? (
                <h2 style={{ fontSize: 16, fontWeight: 800, letterSpacing: '-0.01em' }}>{title}</h2>
              ) : null}
              {subtitle ? (
                <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>{subtitle}</p>
              ) : null}
            </div>
          )}
          <div style={{ padding: '12px 16px 20px' }}>{children}</div>
        </motion.div>
      )}
    </>
  );
};
