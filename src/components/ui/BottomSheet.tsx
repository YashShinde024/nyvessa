import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, PanInfo } from 'motion/react';
import { X } from 'lucide-react';
import { triggerHaptic } from '../../utils/haptics';
import { useBackSurface } from '../../utils/backSurface';
import { motionDuration, motionEasings, motionSprings, SheetSize, shouldDismissSheet, prefersReducedMotion } from '../../styles/motion';
import { computeSheetMaxHeight, useSheetMetrics, SHEET_SIZE_FRACTIONS } from '../../utils/sheetMetrics';

interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: string;
  children: React.ReactNode;
  size?: SheetSize; // action | form | review | full — px height from sheetMetrics
  showCloseButton?: boolean;
  /** Stable identity for the back-surface registry (must be unique per usage site). */
  surfaceId?: string;
}

let sheetCounter = 0;

export const BottomSheet: React.FC<BottomSheetProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  size = 'review',
  showCloseButton = true,
  surfaceId,
}) => {
  const contentRef = useRef<HTMLDivElement>(null);
  const [autoId] = useState(() => `sheet-${++sheetCounter}`);
  const id = surfaceId ?? autoId;

  // Hardware back / Escape close this sheet while it is open.
  useBackSurface(isOpen, id, onClose);

  // Focus return (a11y 0.6.3): remember the opener while open, restore on
  // dismissal so keyboard/screen-reader users never lose their place.
  const openerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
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

  // ONE shared geometry contract (Phase 8): keyboard lift on the wrapper,
  // px max-height from the visual viewport (which already excludes the IME).
  const { keyboardInset, visualH, safeBottom } = useSheetMetrics(isOpen);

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

  // Global usable-height contract: visual viewport − safe-area − top clearance.
  // The IME is already excluded from the visual viewport — never subtract
  // keyboardInset here as well (that would double-count). The inline px
  // max-height is the ONLY height authority; no vh classes.
  const usableMaxH = computeSheetMaxHeight({
    viewportH: visualH,
    keyboardInset,
    safeBottom,
    sizeFraction: SHEET_SIZE_FRACTIONS[size],
  });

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
            transition={{ duration: motionDuration('fast'), ease: motionEasings.out }}
            onClick={() => {
              triggerHaptic('light');
              onClose();
            }}
            className="fixed inset-0 bg-black/60"
          />

          {/* Sheet Container */}
          <motion.div
            initial={prefersReducedMotion() ? { opacity: 0 } : { y: '100%' }}
            animate={prefersReducedMotion() ? { opacity: 1 } : { y: 0 }}
            exit={prefersReducedMotion() ? { opacity: 0 } : { y: '100%' }}
            transition={prefersReducedMotion() ? { duration: 0.01 } : { type: 'spring', damping: 30, stiffness: 360, mass: 0.8 }}
            drag="y"
            dragConstraints={{ top: 0 }}
            dragElastic={{ top: 0.05, bottom: 0.4 }}
            onDragEnd={handleDragEnd}
            style={{ maxHeight: `${usableMaxH}px` }}
            className={`relative w-full max-w-md glass-elevated border-t border-[var(--border-glass)] text-[var(--text-primary)] rounded-t-[32px] shadow-[0_-12px_40px_rgba(0,0,0,0.2)] flex flex-col pb-safe z-10 transition-colors`}
          >
            {/* Flutter M3 Drag Handle Bar */}
            <div className="pt-3 pb-2 flex justify-center cursor-grab active:cursor-grabbing shrink-0 touch-none select-none" aria-hidden>
              <div className="w-10 h-[5px] rounded-full bg-[var(--text-tertiary)]/40 hover:bg-[var(--text-tertiary)]/60 transition-colors" />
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
