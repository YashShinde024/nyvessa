import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, PanInfo } from 'motion/react';
import { X } from 'lucide-react';
import { triggerHaptic } from '../../utils/haptics';
import { useBackSurface } from '../../utils/backSurface';
import { motionDurations, motionEasings, motionSprings, sheetSizes, SheetSize, shouldDismissSheet } from '../../styles/motion';

interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: string;
  children: React.ReactNode;
  maxHeight?: string; // legacy override, e.g. 'max-h-[85vh]'
  size?: SheetSize; // preferred: action | form | review | full
  showCloseButton?: boolean;
  /** Stable identity for the back-surface registry (must be unique per usage site). */
  surfaceId?: string;
}

/** Tracks the visual-viewport keyboard inset so bottom-anchored sheets stay above the IME. */
function useKeyboardInset(enabled: boolean): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const update = () => {
      // Height shrink = keyboard. Overlap with the bottom of the inner window.
      const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      setInset(Math.round(kb));
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, [enabled]);
  return inset;
}

let sheetCounter = 0;

export const BottomSheet: React.FC<BottomSheetProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  maxHeight,
  size = 'review',
  showCloseButton = true,
  surfaceId,
}) => {
  const contentRef = useRef<HTMLDivElement>(null);
  const [autoId] = useState(() => `sheet-${++sheetCounter}`);
  const id = surfaceId ?? autoId;

  // Hardware back / Escape close this sheet while it is open.
  useBackSurface(isOpen, id, onClose);

  // Keyboard-aware: lift the sheet above the IME instead of letting it cover inputs.
  const keyboardInset = useKeyboardInset(isOpen);

  // Lock body scroll when open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  const handleDragEnd = (_: unknown, info: PanInfo) => {
    // Velocity-aware dismissal shared via motion system
    if (shouldDismissSheet(info.offset.y, info.velocity.y)) {
      triggerHaptic('light');
      onClose();
    }
  };

  const resolvedHeight = maxHeight ?? sheetSizes[size];

  return (
    <AnimatePresence>
      {isOpen && (
        // Keyboard lift lives on the plain wrapper (Motion owns transform on
        // the drag surface, so it must not be set there).
        <div
          className="fixed inset-0 z-50 flex items-end justify-center"
          style={{ paddingBottom: keyboardInset > 0 ? keyboardInset : undefined }}
          role="dialog"
          aria-modal="true"
          aria-label={typeof title === 'string' ? title : 'Bottom sheet'}
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: motionDurations.fast, ease: motionEasings.out }}
            onClick={() => {
              triggerHaptic('light');
              onClose();
            }}
            className="fixed inset-0 bg-black/60"
          />

          {/* Sheet Container */}
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={motionSprings.sheet}
            drag="y"
            dragConstraints={{ top: 0 }}
            dragElastic={{ top: 0.04, bottom: 0.45 }}
            onDragEnd={handleDragEnd}
            style={keyboardInset > 0 ? { maxHeight: `calc(85vh - ${keyboardInset}px)` } : undefined}
            className={`relative w-full max-w-md glass-elevated border-t border-[var(--border-glass)] text-[var(--text-primary)] rounded-t-[28px] shadow-2xl flex flex-col ${resolvedHeight} pb-safe z-10 transition-colors`}
          >
            {/* Drag Handle Bar */}
            <div className="pt-2.5 pb-1.5 flex justify-center cursor-grab active:cursor-grabbing shrink-0 touch-none select-none" aria-hidden>
              <div className="w-9 h-[5px] rounded-full bg-[var(--text-tertiary)]/35" />
            </div>

            {/* Header (if title exists) */}
            {(title || showCloseButton) && (
              <div className="px-5 pt-1 pb-3 flex items-center justify-between border-b border-[var(--border-glass)] shrink-0">
                <div className="min-w-0 pr-3">
                  {title && (
                    <div className="text-base font-semibold text-[var(--text-primary)] tracking-tight">
                      {title}
                    </div>
                  )}
                  {subtitle && (
                    <div className="text-xs text-[var(--text-secondary)] mt-0.5 truncate">{subtitle}</div>
                  )}
                </div>

                {showCloseButton && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      onClose();
                    }}
                    className="-mr-1.5 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] active:scale-95 transition-all cursor-pointer"
                    aria-label="Close sheet"
                  >
                    <X className="w-5 h-5" />
                  </button>
                )}
              </div>
            )}

            {/* Scrollable Sheet Content */}
            <div ref={contentRef} className="flex-1 overflow-y-auto px-5 py-4 overscroll-contain">
              {children}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
