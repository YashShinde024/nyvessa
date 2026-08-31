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
      className="sticky top-0 z-30 w-full bg-[var(--bg-glass)] backdrop-blur-[var(--glass-blur,16px)] px-5 pb-3 border-b border-[var(--border-glass)] transition-colors"
      // Begin below the Android status bar (edge-to-edge WebView, SDK 35+)
      style={{ paddingTop: 'max(12px, var(--safe-top))' }}
    >
      <div className="max-w-md mx-auto flex items-center justify-between">
        {/* Left: Brand + Screen Title */}
        <div className="flex items-center gap-3">
          <img id="brand-logo-badge" src="/brand/nyvessa-icon.png" alt="Nyvessa" className="w-8 h-8 rounded-xl object-cover shadow-xs border border-black/5 dark:border-white/10 shrink-0" />

          <div className="flex flex-col justify-center">
            <div className="flex items-center gap-2">
              <span
                id="header-screen-title"
                className="text-sm font-semibold tracking-tight text-slate-900 dark:text-neutral-100 leading-tight"
              >
                {title}
              </span>
              <span
                id="vault-beta-pill"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold border border-emerald-500/20 shrink-0 select-none tracking-wide"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>Beta</span>
              </span>
            </div>
            {subtitle && (
              <span className="text-[11px] text-slate-400 dark:text-neutral-400 leading-none mt-0.5">
                {subtitle}
              </span>
            )}
          </div>
        </div>

        {/* Right Action Controls */}
        <div className="flex items-center gap-1.5">
          {/* Quick Lock Button (Visible if PIN lock is active) */}
          {settings.isPinLocked && (
            <button
              id="header-lock-vault-btn"
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                if (onLockClick) onLockClick();
              }}
              title="Lock Vault"
              aria-label="Lock Vault"
              className="p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-200/50 dark:text-neutral-400 dark:hover:text-neutral-200 dark:hover:bg-white/[0.06] transition-all cursor-pointer active:scale-95 border border-transparent hover:border-slate-300/40 dark:hover:border-white/[0.08]"
            >
              <Lock className="w-4 h-4" />
            </button>
          )}

          {/* High-Fidelity Theme Switcher */}
          <button
            id="header-theme-toggle-btn"
            type="button"
            onClick={handleToggleTheme}
            title={settings.darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label={settings.darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="p-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-200/50 dark:text-neutral-400 dark:hover:text-neutral-200 dark:hover:bg-white/[0.06] transition-all cursor-pointer active:scale-95 border border-transparent hover:border-slate-300/40 dark:hover:border-white/[0.08]"
          >
            {settings.darkMode ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-slate-700" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
