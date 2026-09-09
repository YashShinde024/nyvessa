import React from 'react';
import { Lock, Moon, Sun } from 'lucide-react';
import { AppTheme } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { triggerHaptic } from '../../utils/haptics';

interface HeaderProps {
  title: string;
  subtitle?: string;
  onLockClick?: () => void;
}

/** v0.5 header — slim editorial bar: brand mark + screen title, quiet controls. */
export const Header: React.FC<HeaderProps> = ({ title, subtitle, onLockClick }) => {
  const { settings, updateSettings } = useAppStore();

  const handleToggleTheme = () => {
    triggerHaptic('light');
    const isCurrentlyLight = settings.theme === 'ivory' || settings.theme === 'light' || !settings.darkMode;
    const nextTheme: AppTheme = isCurrentlyLight ? 'aurora' : 'ivory';
    updateSettings({
      darkMode: !isCurrentlyLight,
      theme: nextTheme,
    });
  };

  return (
    <header
      id="app-main-header"
      className="sticky top-0 z-30 w-full bg-[var(--bg-canvas)] px-5 pb-2.5"
      style={{ paddingTop: 'max(12px, var(--safe-top))' }}
    >
      <div className="max-w-md mx-auto flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <img id="brand-logo-badge" src="/brand/nyvessa-icon.png" alt="" aria-hidden className="w-7 h-7 rounded-[10px] object-cover shrink-0" />
          <div className="min-w-0">
            <span id="header-screen-title" className="block truncate text-[15px] font-bold tracking-tight text-[var(--text-primary)] leading-tight">
              {title}
            </span>
            {subtitle && (
              <span className="block truncate text-[11px] text-[var(--text-tertiary)] leading-tight mt-px">
                {subtitle}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {settings.isPinLocked && (
            <button
              id="header-lock-vault-btn"
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                if (onLockClick) onLockClick();
              }}
              aria-label="Lock Vault"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-2xl text-[var(--text-secondary)] active:text-[var(--text-primary)] active:bg-[var(--bg-surface-2)] active:scale-95 transition-[transform,background-color,color]"
            >
              <Lock className="w-5 h-5" aria-hidden />
            </button>
          )}
          <button
            id="header-theme-toggle-btn"
            type="button"
            onClick={handleToggleTheme}
            aria-label={settings.darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-2xl text-[var(--text-secondary)] active:text-[var(--text-primary)] active:bg-[var(--bg-surface-2)] active:scale-95 transition-[transform,background-color,color]"
          >
            {settings.darkMode ? (
              <Sun className="w-5 h-5 text-amber-400" aria-hidden />
            ) : (
              <Moon className="w-5 h-5" aria-hidden />
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
