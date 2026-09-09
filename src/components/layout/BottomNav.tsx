import React from 'react';
import { motion } from 'motion/react';
import { Home, ReceiptText, Plus, PieChart, Settings } from 'lucide-react';
import { ActiveTab } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { triggerHaptic } from '../../utils/haptics';
import { motionDurations, motionEasings, prefersReducedMotion } from '../../styles/motion';
import { useTranslation } from '../../i18n/useTranslation';

interface BottomNavProps {
  onCaptureClick: () => void;
}

/**
 * v0.5 navigation — intentional and native. Four destinations share one
 * pill rail with a sliding active indicator; Capture sits raised and
 * visually distinct at the center. State changes animate; reduced-motion
 * renders state instantly.
 */
export const BottomNav: React.FC<BottomNavProps> = ({ onCaptureClick }) => {
  const { t } = useTranslation();
  const { activeTab, setActiveTab } = useAppStore();
  const reduce = prefersReducedMotion();

  const go = (id: ActiveTab) => {
    if (id === activeTab) return;
    triggerHaptic('selection');
    setActiveTab(id);
  };

  const rails: Array<{ id: ActiveTab; label: string; Icon: typeof Home }> = [
    { id: 'dashboard', label: t('navHome'), Icon: Home },
    { id: 'transactions', label: t('navActivity'), Icon: ReceiptText },
  ];
  const railsRight: Array<{ id: ActiveTab; label: string; Icon: typeof Home }> = [
    { id: 'insights', label: t('navInsights'), Icon: PieChart },
    { id: 'settings', label: t('navSettings'), Icon: Settings },
  ];

  const railBtn = (id: ActiveTab, label: string, Icon: typeof Home) => {
    const isActive = activeTab === id;
    return (
      <button
        key={id}
        type="button"
        onClick={() => go(id)}
        aria-current={isActive ? 'page' : undefined}
        aria-label={label}
        className="relative flex min-h-[56px] min-w-[56px] flex-1 flex-col items-center justify-center gap-1 rounded-2xl active:scale-95 transition-transform touch-manipulation"
      >
        {isActive && !reduce && (
          <motion.span
            layoutId="nyv-nav-pill"
            transition={{ type: 'spring', damping: 30, stiffness: 420 }}
            className="absolute inset-x-2 inset-y-1 rounded-2xl bg-[var(--color-accent-muted)]"
            aria-hidden
          />
        )}
        {isActive && reduce && (
          <span className="absolute inset-x-2 inset-y-1 rounded-2xl bg-[var(--color-accent-muted)]" aria-hidden />
        )}
        <Icon
          className={`relative w-[22px] h-[22px] transition-colors ${
            isActive ? 'text-[var(--color-accent)] stroke-[2.2]' : 'text-[var(--text-tertiary)] stroke-[1.8]'
          }`}
          aria-hidden
        />
        <span
          className={`relative text-[10.5px] tracking-tight tabular-nums transition-colors ${
            isActive ? 'font-bold text-[var(--text-primary)]' : 'font-medium text-[var(--text-tertiary)]'
          }`}
        >
          {label}
        </span>
      </button>
    );
  };

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-40 px-4 pointer-events-none"
      style={{ paddingBottom: 'max(14px, var(--safe-bottom))' }}
      aria-label="Primary"
    >
      <div className="max-w-md mx-auto pointer-events-auto">
        <div className="rounded-[24px] bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] shadow-[var(--shadow-sheet)] px-2 py-1.5 flex items-center">
          {rails.map((r) => railBtn(r.id, r.label, r.Icon))}
          {/* Distinct Capture — raised, tactile, unmistakable */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('medium');
              onCaptureClick();
            }}
            aria-label={t('navCapture')}
            className="flex flex-col items-center justify-center mx-1 -mt-7 min-h-[64px] min-w-[64px] touch-manipulation active:scale-95 transition-transform"
          >
            <motion.span
              whileTap={reduce ? undefined : { scale: 0.92 }}
              transition={{ duration: motionDurations.micro, ease: motionEasings.out }}
              className="w-[56px] h-[56px] rounded-full bg-[var(--color-accent)] text-[var(--color-accent-contrast)] flex items-center justify-center shadow-[var(--shadow-sheet)] border-4 border-[var(--bg-canvas)]"
            >
              <Plus className="w-6 h-6 stroke-[2.5]" aria-hidden />
            </motion.span>
            <span className={`text-[10.5px] mt-1 ${activeTab === 'capture' ? 'font-bold text-[var(--text-primary)]' : 'font-medium text-[var(--text-tertiary)]'}`}>
              {t('navCapture')}
            </span>
          </button>
          {railsRight.map((r) => railBtn(r.id, r.label, r.Icon))}
        </div>
      </div>
    </nav>
  );
};
