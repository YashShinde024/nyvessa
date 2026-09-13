import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Lock,
  Trash2,
  EyeOff,
  Sparkles,
  FileSpreadsheet,
  Target,
  Fingerprint,
  KeyRound,
  Info,
  Cloud,
  FileText,
  Languages,
  Coins,
  Bell,
  BellOff,
  Camera,
  Clock,
  HelpCircle,
  PieChart,
  Wallet,
  TrendingUp,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useNavigationStore } from '../../navigation/navigationStore';
import { useToastStore } from '../../store/useToastStore';
import { TransactionRepository } from '../../database/repositories/TransactionRepository';
import { formatINR } from '../../utils/formatters';
import { localDateISO } from '../../utils/dates';
import { triggerHaptic } from '../../utils/haptics';
import { useTranslation } from '../../i18n/useTranslation';
import type { AppLanguage } from '../../types';
import { NyvessaSection, SettingsRow } from '../ui/primitives';
import { ThemeSelectorSection } from '../settings/ThemeSelectorSection';
import { LanguageSheet, CurrencySheet } from '../settings/SettingsSelectorSheets';
import { BudgetEditSheet } from '../modals/BudgetEditSheet';
import { PinSetupModal } from '../security/PinSetupModal';
import { PinChangeModal } from '../security/PinChangeModal';
import { DeleteDataConfirmModal } from '../security/DeleteDataConfirmModal';
import { SupportFaqSheet } from '../modals/SupportFaqSheet';
import { PrivacyCenterSheet } from '../modals/PrivacyCenterSheet';
import { TermsSheet } from '../modals/TermsSheet';
import { AboutSheet } from '../modals/AboutSheet';
import { BiometricService } from '../../security/biometricService';
import { SecureStorage } from '../../security/secureStorage';
import { GoogleDriveService } from '../../domain/backup/googleDriveService';
import { APP_CONFIG } from '../../constants/appConfig';
import {
  ensureNextNotification,
  getNotificationPermissionStatus,
  getNotificationPreferences,
  requestNotificationPermission,
  setNotificationCategory,
  setNotificationsEnabled,
  setReminderTime,
  loadSchedulerState,
  type NotificationPermissionStatus,
} from '../../domain/notifications/scheduler';
import { RouteChrome } from './SecondaryRoutes';

export type SettingsSectionId =
  | 'appearance'
  | 'language'
  | 'security'
  | 'money'
  | 'backup'
  | 'notifications'
  | 'data'
  | 'about';

const LANGUAGE_SHORT_LABEL: Record<AppLanguage, string> = {
  en: 'English',
  hi: 'हिन्दी',
  mr: 'मराठी',
};

/**
 * 0.6.2 Settings → section route.
 * One hub (SettingsScreen) + one route per section. Back is always:
 * sheet → nested sheet → route stack → root (canonical nav store).
 */
export function SettingsSectionRoute({
  routeKey,
  section,
}: {
  routeKey: string;
  section: SettingsSectionId;
}) {
  const { t } = useTranslation();
  const title =
    section === 'appearance'
      ? t('appearance')
      : section === 'language'
        ? t('secLanguageT')
        : section === 'security'
          ? t('security')
          : section === 'money'
            ? t('secMoneyT')
            : section === 'backup'
              ? t('backupSyncCenter')
              : section === 'notifications'
                ? t('secNotifT')
                : section === 'data'
                  ? t('secDataT')
                  : t('secAboutT');
  return (
    <RouteChrome routeKey={routeKey} eyebrow={t('navSettings')} title={title}>
      {section === 'appearance' ? (
        <AppearanceSection />
      ) : section === 'language' ? (
        <LanguageSection />
      ) : section === 'security' ? (
        <SecuritySection />
      ) : section === 'money' ? (
        <MoneySection />
      ) : section === 'backup' ? (
        <BackupSection />
      ) : section === 'notifications' ? (
        <NotificationsSection />
      ) : section === 'data' ? (
        <DataSection />
      ) : (
        <AboutSection />
      )}
    </RouteChrome>
  );
}

/* ------------------------------------------------------------------ */
/* Appearance — theme + feel.                                          */
/* ------------------------------------------------------------------ */

function AppearanceSection() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useAppStore();
  return (
    <div className="space-y-6">
      <ThemeSelectorSection />
      <NyvessaSection title={t('appearance')}>
        <div className="glass-card rounded-2xl divide-y divide-slate-100 dark:divide-white/[0.04] overflow-hidden">
          <SettingsRow
            variant="toggle"
            icon={<Sparkles className="w-4 h-4" />}
            title={t('hapticFeedback')}
            description="Tactile response on taps and confirmations"
            checked={settings.hapticsEnabled ?? true}
            onCheckedChange={(checked) => {
              updateSettings({ hapticsEnabled: checked });
              if (checked) triggerHaptic('light');
            }}
          />
          <SettingsRow
            variant="toggle"
            icon={<Sparkles className="w-4 h-4" />}
            title={t('smartCategoryLearning')}
            description="Auto-categorize repeated merchants locally"
            checked={settings.smartCategoryLearning ?? true}
            onCheckedChange={(checked) => updateSettings({ smartCategoryLearning: checked })}
          />
        </div>
      </NyvessaSection>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Language & currency.                                                */
/* ------------------------------------------------------------------ */

function LanguageSection() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useAppStore();
  const { showToast } = useToastStore();
  const [isLanguageSheetOpen, setIsLanguageSheetOpen] = useState(false);
  const [isCurrencySheetOpen, setIsCurrencySheetOpen] = useState(false);
  return (
    <>
      <div className="glass-card rounded-2xl divide-y divide-slate-100 dark:divide-white/[0.04] overflow-hidden">
        <SettingsRow
          variant="selection"
          icon={<Languages className="w-4 h-4" />}
          title={t('language')}
          description={LANGUAGE_SHORT_LABEL[(settings.language || 'en') as AppLanguage]}
          onSelect={() => setIsLanguageSheetOpen(true)}
        />
        <SettingsRow
          variant="selection"
          icon={<Coins className="w-4 h-4" />}
          title={t('defaultCurrency')}
          description={`${settings.currency || 'INR'} (${settings.currencySymbol || '₹'})`}
          onSelect={() => setIsCurrencySheetOpen(true)}
        />
      </div>
      <LanguageSheet
        isOpen={isLanguageSheetOpen}
        current={(settings.language || 'en') as AppLanguage}
        onClose={() => setIsLanguageSheetOpen(false)}
        onSelect={(code) => {
          updateSettings({ language: code });
          showToast(`Language set to ${LANGUAGE_SHORT_LABEL[code]}`);
        }}
      />
      <CurrencySheet
        isOpen={isCurrencySheetOpen}
        current={settings.currency || 'INR'}
        onClose={() => setIsCurrencySheetOpen(false)}
        onSelect={(code, symbol) => {
          updateSettings({ currency: code, currencySymbol: symbol });
          showToast(`Currency set to ${code} (${symbol})`);
        }}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Security & privacy.                                                 */
/* ------------------------------------------------------------------ */

function SecuritySection() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useAppStore();
  const { showToast } = useToastStore();
  const [showPinSetup, setShowPinSetup] = useState(false);
  const [showPinChange, setShowPinChange] = useState(false);
  const [isPrivacySheetOpen, setIsPrivacySheetOpen] = useState(false);
  const [biometricStatusMessage, setBiometricStatusMessage] = useState(() => t('checkingDevice'));

  useEffect(() => {
    BiometricService.checkAvailability().then((status) => {
      setBiometricStatusMessage(
        status.isAvailable ? t('biometricStatusAvailable') : t('biometricStatusUnavailable')
      );
      if (!status.isAvailable && useAppStore.getState().settings.isBiometricEnabled) {
        updateSettings({ isBiometricEnabled: false });
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleBiometricToggle = async (enabled: boolean) => {
    triggerHaptic('light');
    if (!enabled) {
      updateSettings({ isBiometricEnabled: false });
      showToast(t('biometricDisabledToast'));
      return;
    }
    const hasPin = await SecureStorage.hasConfiguredPin();
    if (!hasPin) {
      showToast(t('biometricNeedPin'));
      return;
    }
    const status = await BiometricService.checkAvailability();
    if (!status.isAvailable) {
      showToast(t('biometricUnavailableToast'));
      return;
    }
    const test = await BiometricService.authenticate('Confirm to enable biometric unlock');
    if (!test.success) {
      showToast(test.error || t('biometricSetupCancelled'));
      return;
    }
    updateSettings({ isBiometricEnabled: true });
    showToast(t('biometricEnabledToast'));
  };

  const handleToggleAppLock = async (enabled: boolean) => {
    triggerHaptic('light');
    if (enabled) {
      const hasPin = await SecureStorage.hasConfiguredPin();
      if (hasPin) {
        updateSettings({ isPinLocked: true });
        showToast(t('appLockEnabledToast'));
      } else {
        setShowPinSetup(true);
      }
    } else {
      await SecureStorage.removePinHash();
      updateSettings({ isPinLocked: false, pinHash: '' });
      showToast(t('appLockDisabledToast'));
    }
  };

  return (
    <>
      <NyvessaSection
        title={t('security')}
        action={
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setIsPrivacySheetOpen(true);
            }}
            className="text-[10px] text-[var(--color-accent)] font-bold flex items-center gap-1 cursor-pointer min-h-[44px]"
          >
            <ShieldCheck className="w-3 h-3 stroke-[2.5]" aria-hidden />
            <span>Privacy Center</span>
          </button>
        }
      >
        <div className="glass-card rounded-2xl divide-y divide-slate-100 dark:divide-white/[0.04] overflow-hidden">
          <SettingsRow
            variant="toggle"
            icon={<Lock className="w-4 h-4" />}
            title="PIN & Vault Lock"
            description="Require a 4-digit PIN when opening NYVESSA"
            checked={settings.isPinLocked}
            onCheckedChange={(checked) => void handleToggleAppLock(checked)}
          />
          {settings.isPinLocked && (
            <SettingsRow
              variant="navigation"
              icon={<KeyRound className="w-4 h-4" />}
              title="Change PIN"
              description="Update your 4-digit security code"
              onSelect={() => setShowPinChange(true)}
            />
          )}
          <SettingsRow
            variant="toggle"
            icon={<Fingerprint className="w-4 h-4" />}
            title={t('biometrics')}
            description={biometricStatusMessage}
            checked={settings.isBiometricEnabled}
            onCheckedChange={(checked) => {
              void handleBiometricToggle(checked).catch((e) => {
                if (import.meta.env.DEV) console.warn('Biometric toggle failed:', e);
                showToast('Biometric setting could not be changed.', { type: 'error' });
              });
            }}
          />
          <SettingsRow
            variant="toggle"
            icon={<EyeOff className="w-4 h-4" />}
            title="Mask Sensitive Data"
            description="Display account identifiers as •••• 4829"
            checked={settings.maskSensitiveData ?? true}
            onCheckedChange={(checked) => updateSettings({ maskSensitiveData: checked })}
          />
        </div>
      </NyvessaSection>
      <PinSetupModal isOpen={showPinSetup} onClose={() => setShowPinSetup(false)} onSuccess={() => setShowPinSetup(false)} />
      <PinChangeModal isOpen={showPinChange} onClose={() => setShowPinChange(false)} onSuccess={() => setShowPinChange(false)} />
      <PrivacyCenterSheet isOpen={isPrivacySheetOpen} onClose={() => setIsPrivacySheetOpen(false)} />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Money — accounts, budgets, targets.                                 */
/* ------------------------------------------------------------------ */

function MoneySection() {
  const { t } = useTranslation();
  const { budgets, accounts } = useTransactionStore();
  const { settings } = useAppStore();
  const [isBudgetSheetOpen, setIsBudgetSheetOpen] = useState(false);
  return (
    <>
      <NyvessaSection title={t('secMoneyT')}>
        <div className="glass-card rounded-2xl divide-y divide-slate-100 dark:divide-white/[0.04] overflow-hidden">
          <SettingsRow
            variant="navigation"
            icon={<Wallet className="w-4 h-4 text-[var(--color-accent)]" />}
            title={t('routeAccounts')}
            description={`${(accounts || []).length} ${(accounts || []).length === 1 ? 'account' : 'accounts'}`}
            onSelect={() => {
              triggerHaptic('light');
              useNavigationStore.getState().push('AccountsHub');
            }}
          />
          <SettingsRow
            variant="navigation"
            icon={<Target className="w-4 h-4 text-[var(--color-accent)]" />}
            title={t('monthlyBudgetTarget')}
            description={settings.monthlyBudget ? `${formatINR(settings.monthlyBudget)} / month` : 'Not set'}
            onSelect={() => setIsBudgetSheetOpen(true)}
          />
          {(budgets || []).filter((b) => b.isActive).slice(0, 3).map((b) => (
            <SettingsRow
              key={b.id}
              variant="navigation"
              icon={<TrendingUp className="w-4 h-4 text-[var(--color-accent)]" />}
              title={b.name || t('routeBudget')}
              description="Trajectory"
              onSelect={() => {
                triggerHaptic('selection');
                useNavigationStore.getState().push('BudgetDetail', { id: b.id });
              }}
            />
          ))}
        </div>
      </NyvessaSection>
      <BudgetEditSheet
        isOpen={isBudgetSheetOpen}
        onClose={() => setIsBudgetSheetOpen(false)}
        currentBudget={settings.monthlyBudget || 0}
        spentAmount={0}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Backup — encrypted backup & restore entry.                          */
/* ------------------------------------------------------------------ */

function BackupSection() {
  const { t } = useTranslation();
  const [googleUser, setGoogleUser] = useState(GoogleDriveService.getCurrentUser());
  useEffect(() => GoogleDriveService.subscribe((user) => setGoogleUser(user)), []);
  return (
    <NyvessaSection
      title={t('backupSyncCenter')}
      action={
        <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
          <ShieldCheck className="w-3 h-3 stroke-[2.5]" aria-hidden />
          AES-256-GCM Encrypted
        </span>
      }
    >
      <div className="glass-card rounded-2xl divide-y divide-slate-100 dark:divide-white/[0.04] overflow-hidden">
        <SettingsRow
          variant="action"
          icon={<Cloud className="w-4 h-4" />}
          title={t('backupSyncCenter')}
          description={googleUser ? 'Drive connected · encrypted export (.enc)' : 'Google Drive sync & encrypted export (.enc)'}
          onSelect={() => {
            triggerHaptic('light');
            useNavigationStore.getState().push('BackupRestore');
          }}
        />
      </div>
      <p className="px-1 pt-2 text-[12px] leading-relaxed text-[var(--text-tertiary)]">{t('backupIntro')}</p>
    </NyvessaSection>
  );
}

/* ------------------------------------------------------------------ */
/* Notifications — local money nudges.                                 */
/* ------------------------------------------------------------------ */

function NotificationsSection() {
  const { settings } = useAppStore();
  const { showToast } = useToastStore();
  const [notifPermission, setNotifPermission] = useState<NotificationPermissionStatus>('prompt');
  const [notifEnabled, setNotifEnabled] = useState(() => loadSchedulerState(Date.now()).enabled);
  const [notifPrefs, setNotifPrefs] = useState(() => getNotificationPreferences(Date.now()));
  const refreshNotifPrefs = () => setNotifPrefs(getNotificationPreferences(Date.now()));

  useEffect(() => {
    getNotificationPermissionStatus().then(setNotifPermission).catch(() => undefined);
  }, []);

  const handleNotifToggle = async (enabled: boolean) => {
    triggerHaptic('light');
    if (!enabled) {
      setNotificationsEnabled(false);
      setNotifEnabled(false);
      refreshNotifPrefs();
      showToast('Money reminders off. You can re-enable them anytime.');
      return;
    }
    const status = await requestNotificationPermission();
    setNotifPermission(status);
    if (status === 'granted') {
      setNotificationsEnabled(true);
      setNotifEnabled(true);
      refreshNotifPrefs();
      await ensureNextNotification({ appLang: settings.language });
      showToast('Money reminders on — gentle nudges, max one every 6 hours.');
    } else if (status === 'denied') {
      setNotificationsEnabled(false);
      setNotifEnabled(false);
      showToast('Notifications are blocked. Allow them in Android Settings → Apps → Nyvessa → Notifications.', { type: 'error', duration: 7000 });
    } else {
      showToast('Notifications are unavailable on this device.', { type: 'info' });
    }
  };

  const notifDescription =
    notifEnabled && notifPermission === 'granted'
      ? `On · max 1 per 6 hours · max 5 per day${notifPrefs.reminderTime ? ` · prefers ${notifPrefs.reminderTime}` : ''}`
      : notifPermission === 'denied'
        ? 'Blocked — enable in Android Settings → Apps → Nyvessa'
        : 'Local nudges in English, Hindi & Hinglish';

  return (
    <NyvessaSection title="Experience" subtitle="Local only — nothing leaves your device">
      <div className="glass-card rounded-2xl divide-y divide-slate-100 dark:divide-white/[0.04] overflow-hidden">
        <SettingsRow
          variant="toggle"
          icon={
            notifEnabled && notifPermission === 'granted'
              ? <Bell className="w-4 h-4 text-[var(--color-accent)]" />
              : <BellOff className="w-4 h-4" />
          }
          title="Money Reminders"
          description={notifDescription}
          checked={notifEnabled && notifPermission === 'granted'}
          onCheckedChange={(checked) => {
            void handleNotifToggle(checked).catch((e) => {
              if (import.meta.env.DEV) console.warn('Notification toggle failed:', e);
              showToast('Notification setting could not be changed.', { type: 'error' });
            });
          }}
        />
        {notifEnabled && notifPermission === 'granted' && (
          <>
            <SettingsRow
              variant="toggle"
              icon={<Clock className="w-4 h-4" />}
              title="Daily reminder"
              description="A gentle nudge cadence, at most a few per day"
              checked={notifPrefs.categories.dailyReminder ?? true}
              onCheckedChange={(checked) => {
                triggerHaptic('light');
                setNotificationCategory('dailyReminder', checked);
                refreshNotifPrefs();
                void ensureNextNotification({ appLang: settings.language });
              }}
            />
            <div className="w-full grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 px-4 min-h-[68px] py-3 bg-[var(--bg-surface-1)]">
              <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--bg-surface-2)] text-[var(--text-secondary)]">
                <Clock className="w-4 h-4" />
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold leading-5 text-[var(--text-primary)] truncate">
                  Reminder time
                </span>
                <span className="mt-[2px] block text-[13px] leading-[18px] text-[var(--text-secondary)] line-clamp-2">
                  {notifPrefs.reminderTime
                    ? `Prefers ${notifPrefs.reminderTime} — works any hour you choose`
                    : 'No fixed time — follows the gentle cadence'}
                </span>
              </span>
              <input
                type="time"
                aria-label="Reminder time"
                value={notifPrefs.reminderTime ?? ''}
                onChange={(e) => {
                  triggerHaptic('selection');
                  setReminderTime(e.target.value || null);
                  refreshNotifPrefs();
                }}
                className="shrink-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-3 py-2 text-[14px] text-[var(--text-primary)] min-h-[44px]"
              />
            </div>
            <SettingsRow
              variant="toggle"
              icon={<Sparkles className="w-4 h-4" />}
              title="Insights"
              description="Occasional patterns found in your spending"
              checked={notifPrefs.categories.insights ?? true}
              onCheckedChange={(checked) => {
                triggerHaptic('light');
                setNotificationCategory('insights', checked);
                refreshNotifPrefs();
              }}
            />
            <SettingsRow
              variant="toggle"
              icon={<PieChart className="w-4 h-4" />}
              title="Monthly replay"
              description="Your month-in-review when it is ready"
              checked={notifPrefs.categories.monthlyReplay ?? true}
              onCheckedChange={(checked) => {
                triggerHaptic('light');
                setNotificationCategory('monthlyReplay', checked);
                refreshNotifPrefs();
              }}
            />
            <SettingsRow
              variant="toggle"
              icon={<ShieldCheck className="w-4 h-4" />}
              title="Security alerts"
              description="Backup and protection notices"
              checked={notifPrefs.categories.security ?? true}
              onCheckedChange={(checked) => {
                triggerHaptic('light');
                setNotificationCategory('security', checked);
                refreshNotifPrefs();
              }}
            />
          </>
        )}
        <div className="w-full grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 px-4 min-h-[68px] py-3 bg-[var(--bg-surface-1)]">
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--bg-surface-2)] text-[var(--text-secondary)]">
            <Camera className="w-4 h-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-[15px] font-semibold leading-5 text-[var(--text-primary)] truncate">
              Camera & Photos
            </span>
            <span className="mt-[2px] block text-[13px] leading-[18px] text-[var(--text-secondary)] line-clamp-2">
              System camera & photo picker — no photo access needed
            </span>
          </span>
          <span className="shrink-0" />
        </div>
      </div>
    </NyvessaSection>
  );
}

/* ------------------------------------------------------------------ */
/* Data — reports, export, deletion.                                   */
/* ------------------------------------------------------------------ */

function DataSection() {
  const { t } = useTranslation();
  const { showToast } = useToastStore();
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const handleExportCsv = async () => {
    triggerHaptic('selection');
    const all = await TransactionRepository.getTransactions().catch(() => []);
    if (!all.length) {
      showToast(t('noTransactionsToExport'));
      return;
    }
    const headers = ['ID', 'Date', 'Time', 'Merchant', 'Amount', 'Type', 'Category', 'Account', 'PaymentMethod', 'Reference', 'Notes'];
    const rows = (all || []).filter(Boolean).map((tx) => [
      tx.id,
      tx.date,
      tx.time || '',
      `"${(tx.merchant || '').replace(/"/g, '""')}"`,
      tx.amount,
      tx.type || 'expense',
      tx.categoryId,
      tx.accountId,
      tx.paymentMethod,
      tx.referenceNumber || '',
      `"${(tx.notes || '').replace(/"/g, '""')}"`,
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `nyvessa_export_${localDateISO()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('CSV export downloaded');
  };

  return (
    <>
      <div className="glass-card rounded-2xl divide-y divide-slate-100 dark:divide-white/[0.04] overflow-hidden">
        <SettingsRow
          variant="action"
          icon={<FileText className="w-4 h-4" />}
          title="Export PDF Report"
          description="Custom date range financial report"
          onSelect={() => {
            triggerHaptic('light');
            useNavigationStore.getState().push('PDFReport');
          }}
        />
        <SettingsRow
          variant="action"
          icon={<FileSpreadsheet className="w-4 h-4" />}
          title={t('exportCsv')}
          description="Excel & Sheets compatible report"
          onSelect={() => void handleExportCsv()}
        />
        <SettingsRow
          variant="destructive"
          icon={<Trash2 className="w-4 h-4" />}
          title={t('deleteLocalData')}
          description="Permanently wipe on-device SQLite database"
          onSelect={() => {
            triggerHaptic('light');
            setShowDeleteConfirm(true);
          }}
        />
      </div>
      <p className="px-1 pt-2 text-[12px] leading-relaxed text-[var(--text-tertiary)]">
        Everything lives on this device. Backups are encrypted before they leave your phone — restore previews every file before touching your data.
      </p>
      <DeleteDataConfirmModal isOpen={showDeleteConfirm} onClose={() => setShowDeleteConfirm(false)} />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Help & about.                                                       */
/* ------------------------------------------------------------------ */

function AboutSection() {
  const { t } = useTranslation();
  const { updateSettings } = useAppStore();
  const [isFaqSheetOpen, setIsFaqSheetOpen] = useState(false);
  const [isPrivacySheetOpen, setIsPrivacySheetOpen] = useState(false);
  const [isTermsSheetOpen, setIsTermsSheetOpen] = useState(false);
  const [isAboutSheetOpen, setIsAboutSheetOpen] = useState(false);
  return (
    <>
      <div className="glass-card rounded-2xl divide-y divide-slate-100 dark:divide-white/[0.04] overflow-hidden">
        <SettingsRow
          variant="navigation"
          icon={<HelpCircle className="w-4 h-4" />}
          title={t('faqSupportCenter')}
          description={t('faqSubtitle')}
          onSelect={() => setIsFaqSheetOpen(true)}
        />
        <SettingsRow
          variant="navigation"
          icon={<ShieldCheck className="w-4 h-4" />}
          title={t('privacyCenter')}
          description={t('privacySubtitle')}
          onSelect={() => {
            triggerHaptic('light');
            setIsPrivacySheetOpen(true);
          }}
        />
        <SettingsRow
          variant="navigation"
          icon={<FileText className="w-4 h-4" />}
          title={t('termsOfUse')}
          description={t('termsSubtitle')}
          onSelect={() => {
            triggerHaptic('light');
            setIsTermsSheetOpen(true);
          }}
        />
        <SettingsRow
          variant="action"
          icon={<Sparkles className="w-4 h-4 text-[var(--color-accent)]" />}
          title="Replay Onboarding"
          description="Experience the cinematic opening sequence again"
          onSelect={() => {
            triggerHaptic('medium');
            updateSettings({ hasCompletedOnboarding: false });
          }}
        />
        <SettingsRow
          variant="navigation"
          icon={<Info className="w-4 h-4" />}
          title="About NYVESSA"
          description={`Beta v${APP_CONFIG.APP_VERSION_DISPLAY.replace('v', '')} · by ${APP_CONFIG.APP_COMPANY_NAME}`}
          onSelect={() => {
            triggerHaptic('light');
            setIsAboutSheetOpen(true);
          }}
        />
      </div>
      <SupportFaqSheet isOpen={isFaqSheetOpen} onClose={() => setIsFaqSheetOpen(false)} />
      <PrivacyCenterSheet isOpen={isPrivacySheetOpen} onClose={() => setIsPrivacySheetOpen(false)} />
      <TermsSheet isOpen={isTermsSheetOpen} onClose={() => setIsTermsSheetOpen(false)} />
      <AboutSheet isOpen={isAboutSheetOpen} onClose={() => setIsAboutSheetOpen(false)} />
    </>
  );
}
