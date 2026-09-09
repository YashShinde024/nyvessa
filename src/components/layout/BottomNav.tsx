import React from 'react';
import { motion } from 'motion/react';
import {
  Compass,
  BookOpenText,
  ScanLine,
  Sparkles,
  Shield,
  Layers,
} from 'lucide-react';
import { ActiveTab } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { triggerHaptic } from '../../utils/haptics';
import { motionDurations, motionEasings, prefersReducedMotion } from '../../styles/motion';
import { useTranslation } from '../../i18n/useTranslation';

interface BottomNavProps {
  onCaptureClick: () => void;
}

/**
 * NYVESSA Navigation 3.0 — World-class fluid native mobile dock.
 * Architecture:
 * - HOME (Living financial canvas)
 * - JOURNAL (Editorial timeline)
 * - CAPTURE (Central elevated scanner action)
 * - INSIGHTS (Magazine chapters & stories)
 * - VAULT (Security, profile, backups & settings)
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

  const isCapture = activeTab === 'capture';

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-40 px-3.5 pointer-events-none"
      style={{ paddingBottom: 'max(14px, var(--safe-bottom))' }}
      aria-label="Primary"
    >
      <div className="max-w-md mx-auto pointer-events-auto">
        <div className="relative rounded-[32px] bg-[var(--bg-surface-elevated)] border border-[var(--border-glass)] shadow-[0_18px_40px_-8px_rgba(0,0,0,0.16),0_0_0_1px_rgba(255,255,255,0.09)_inset] px-2.5 py-1.5 flex items-center justify-between backdrop-blur-xl">
          {/* HOME */}
          <NavButton
            id="dashboard"
            label={t('navHome') || 'Home'}
            active={activeTab === 'dashboard'}
            reduce={reduce}
            onClick={() => go('dashboard')}
            Icon={Compass}
          />

          {/* JOURNAL */}
          <NavButton
            id="transactions"
            label={t('navJournal')}
            active={activeTab === 'transactions'}
            reduce={reduce}
            onClick={() => go('transactions')}
            Icon={BookOpenText}
          />

          {/* CAPTURE — Flutter floating action button (FAB) aesthetic */}
          <div className="relative flex flex-col items-center justify-center -mt-8 px-1">
            <motion.button
              type="button"
              whileTap={reduce ? undefined : { scale: 0.88 }}
              whileHover={reduce ? undefined : { scale: 1.04 }}
              transition={{ type: 'spring', damping: 18, stiffness: 450 }}
              onClick={() => {
                triggerHaptic('medium');
                onCaptureClick();
              }}
              aria-label={t('navCapture') || 'Capture'}
              aria-current={isCapture ? 'page' : undefined}
              className={`relative flex items-center justify-center w-[62px] h-[62px] rounded-full text-[var(--color-accent-contrast)] border-[4px] border-[var(--bg-canvas)] shadow-[0_12px_28px_-3px_rgba(0,143,122,0.45)] transition-all touch-manipulation cursor-pointer flutter-pressable ${
                isCapture
                  ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] ring-2 ring-[var(--color-accent)]'
                  : 'btn-accent-gradient nyvessa-pulse-glow'
              }`}
            >
              <ScanLine className="w-6 h-6 stroke-[2.4]" aria-hidden />
            </motion.button>
            <span
              className={`text-[10.5px] tracking-tight mt-1 font-bold transition-colors ${
                isCapture ? 'text-[var(--color-accent)]' : 'text-[var(--text-secondary)]'
              }`}
            >
              {t('navScan')}
            </span>
          </div>

          {/* INSIGHTS */}
          <NavButton
            id="insights"
            label={t('navInsights') || 'Insights'}
            active={activeTab === 'insights'}
            reduce={reduce}
            onClick={() => go('insights')}
            Icon={Sparkles}
          />

          {/* VAULT / SETTINGS */}
          <NavButton
            id="settings"
            label={t('navVault')}
            active={activeTab === 'settings'}
            reduce={reduce}
            onClick={() => go('settings')}
            Icon={Shield}
          />
        </div>
      </div>
    </nav>
  );
};

interface NavButtonProps {
  id: ActiveTab;
  label: string;
  active: boolean;
  reduce: boolean;
  onClick: () => void;
  Icon: React.ComponentType<{ className?: string }>;
}

const NavButton: React.FC<NavButtonProps> = ({
  id,
  label,
  active,
  reduce,
  onClick,
  Icon,
}) => {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      aria-label={label}
      className="relative flex min-h-[52px] min-w-[54px] flex-1 flex-col items-center justify-center gap-1 rounded-2xl active:scale-95 transition-transform touch-manipulation cursor-pointer"
    >
      {active && !reduce && (
        <motion.span
          layoutId="nyv-nav-dock-pill"
          transition={{ type: 'spring', damping: 28, stiffness: 380 }}
          className="absolute inset-x-1.5 inset-y-1 rounded-2xl bg-[var(--color-accent-muted)] border border-[var(--color-accent)]/20"
          aria-hidden
        />
      )}
      {active && reduce && (
        <span
          className="absolute inset-x-1.5 inset-y-1 rounded-2xl bg-[var(--color-accent-muted)]"
          aria-hidden
        />
      )}
      <Icon
        className={`relative w-[20px] h-[20px] transition-colors ${
          active
            ? 'text-[var(--color-accent)] stroke-[2.4]'
            : 'text-[var(--text-tertiary)] stroke-[1.8]'
        }`}
      />
      <span
        className={`relative text-[10.5px] tracking-tight tabular-nums transition-colors ${
          active
            ? 'font-bold text-[var(--text-primary)]'
            : 'font-medium text-[var(--text-tertiary)]'
        }`}
      >
        {label}
      </span>
    </button>
  );
};
