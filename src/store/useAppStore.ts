import { create } from 'zustand';
import { ActiveTab, AppSettings, AppTheme } from '../types';
import { applyThemeToDOM, DEFAULT_CUSTOM_THEME } from '../styles/themeManager';
import { setActiveCurrency } from '../utils/formatters';

interface AppState {
  activeTab: ActiveTab;
  isUnlocked: boolean;
  settings: AppSettings;
  setActiveTab: (tab: ActiveTab) => void;
  setIsUnlocked: (unlocked: boolean) => void;
  updateSettings: (newSettings: Partial<AppSettings>) => void;
  applyTheme: (theme: AppTheme) => void;
}

const DEFAULT_SETTINGS: AppSettings = {
  language: 'en',
  currency: 'INR',
  currencySymbol: '₹',
  theme: 'ivory',
  isBiometricEnabled: false,
  isPinLocked: false,
  autoLockMinutes: 5,
  isScreenPrivacyEnabled: true,
  darkMode: false,
  deleteScreenshotAfterScan: true,
  autoBackupEnabled: false,
  backupWifiOnly: true,
  backupFrequency: 'daily',
  userName: '',
  userBio: '',
  userAvatar: '',
  primaryAccountId: '',
  startingBalance: undefined,
  monthlyIncome: 0,
  monthlyBudget: 0,
  maskSensitiveData: true,
  hapticsEnabled: true,
  smartCategoryLearning: true,
  hasCompletedOnboarding: false,
  customThemeConfig: DEFAULT_CUSTOM_THEME,
};

const SETTINGS_KEY = 'nyvessa_settings';
const LEGACY_SETTINGS_KEY = 'smartexpense_settings';

function loadStoredSettings(): AppSettings {
  try {
    let saved = localStorage.getItem(SETTINGS_KEY);
    if (!saved) {
      // One-time migration from the legacy product namespace
      const legacy = localStorage.getItem(LEGACY_SETTINGS_KEY);
      if (legacy) {
        try {
          localStorage.setItem(SETTINGS_KEY, legacy);
          localStorage.removeItem(LEGACY_SETTINGS_KEY);
        } catch {}
        saved = legacy;
      }
    }
    if (saved) {
      const parsed = JSON.parse(saved);
      // Strip plaintext PIN if ever present
      if (parsed.pinHash) {
        delete parsed.pinHash;
      }
      return { ...DEFAULT_SETTINGS, ...parsed };
    }
  } catch {}
  return DEFAULT_SETTINGS;
}

export const useAppStore = create<AppState>((set, get) => {
  const initialSettings = loadStoredSettings();

  // Sync the active display currency with stored settings
  setActiveCurrency(initialSettings.currency);

  // Run initial theme application
  const effectiveInitialTheme: AppTheme =
    initialSettings.theme || (initialSettings.darkMode === false ? 'ivory' : 'aurora');
  applyThemeToDOM(effectiveInitialTheme, initialSettings.customThemeConfig || DEFAULT_CUSTOM_THEME);

  return {
    activeTab: 'dashboard',
    isUnlocked: !initialSettings.isPinLocked,
    settings: {
      ...initialSettings,
      theme: effectiveInitialTheme,
      darkMode: effectiveInitialTheme !== 'ivory' && effectiveInitialTheme !== 'light',
    },

    setActiveTab: (tab: ActiveTab) => set({ activeTab: tab }),

    setIsUnlocked: (unlocked: boolean) => set({ isUnlocked: unlocked }),

    updateSettings: (newSettings: Partial<AppSettings>) => {
      const current = get().settings;
      const updated = { ...current, ...newSettings };

      // Keep darkMode and theme in complete sync
      if (newSettings.theme !== undefined) {
        if (newSettings.theme === 'ivory' || newSettings.theme === 'light') {
          updated.darkMode = false;
        } else if (newSettings.theme === 'aurora' || newSettings.theme === 'dark') {
          updated.darkMode = true;
        } else if (newSettings.theme === 'system') {
          const prefersDark =
            typeof window !== 'undefined' &&
            window.matchMedia &&
            window.matchMedia('(prefers-color-scheme: dark)').matches;
          updated.darkMode = Boolean(prefersDark);
        }
      }

      // Strip plaintext PIN if ever present in settings payload
      const sanitized = { ...updated };
      delete sanitized.pinHash;

      setActiveCurrency(updated.currency);
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(sanitized));
      } catch (err) {
        // Quota/blocked storage: in-memory state still applies for this
        // session, but say so honestly — never present it as persisted.
        // Dynamic import avoids a store→store static cycle; toast is best-effort.
        console.warn('[Nyvessa] Settings persist failed:', err);
        void import('./useToastStore')
          .then((m) =>
            m.useToastStore.getState().showToast(
              'Settings could not be saved on this device — changes apply until you leave.',
              { type: 'error' }
            )
          )
          .catch(() => undefined);
      }
      set({ settings: updated });

      // Always apply theme
      applyThemeToDOM(updated.theme, updated.customThemeConfig || DEFAULT_CUSTOM_THEME);
    },

    applyTheme: (theme: AppTheme) => {
      const config = get().settings.customThemeConfig || DEFAULT_CUSTOM_THEME;
      applyThemeToDOM(theme, config);
    },
  };
});
