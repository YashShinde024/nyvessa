import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Lock,
  Trash2,
  ChevronRight,
  Vibrate,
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
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useToastStore } from '../../store/useToastStore';
import { formatINR } from '../../utils/formatters';
import { localDateISO } from '../../utils/dates';
import { BudgetEditSheet } from '../modals/BudgetEditSheet';
import { triggerHaptic } from '../../utils/haptics';
import { PinSetupModal } from '../security/PinSetupModal';
import { PinChangeModal } from '../security/PinChangeModal';
import { DeleteDataConfirmModal } from '../security/DeleteDataConfirmModal';
import { BackupRestoreModal } from '../modals/BackupRestoreModal';
import { SupportFaqSheet } from '../modals/SupportFaqSheet';
import { PrivacyCenterSheet } from '../modals/PrivacyCenterSheet';
import { TermsSheet } from '../modals/TermsSheet';
import { AboutSheet } from '../modals/AboutSheet';
import { ProfileEditSheet } from '../modals/ProfileEditSheet';
import { PdfReportModal } from '../modals/PdfReportModal';
import { ThemeSelectorSection } from '../settings/ThemeSelectorSection';
import { LanguageSheet, CurrencySheet } from '../settings/SettingsSelectorSheets';
import { BiometricService } from '../../security/biometricService';
import { SecureStorage } from '../../security/secureStorage';
import { GoogleDriveService } from '../../domain/backup/googleDriveService';
import { DriveBackupFile } from '../../domain/backup/types';
import { APP_CONFIG } from '../../constants/appConfig';
import { CHARACTER_AVATARS, NEUTRAL_AVATAR_PLACEHOLDER } from '../../constants/characterAvatars';
import { useTranslation } from '../../i18n/useTranslation';
import type { AppLanguage } from '../../types';
import { NativeDiagnosticsPanel } from '../settings/NativeDiagnosticsPanel';
import { NyvessaSection, SettingsRow } from '../ui/primitives';
import { typeRoles } from '../../styles/typography';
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

const LANGUAGE_SHORT_LABEL: Record<AppLanguage, string> = {
  en: 'English',
  hi: 'हिन्दी',
  mr: 'मराठी',
};

export const SettingsScreen: React.FC = () => {
  const { t } = useTranslation();
  const { settings, updateSettings } = useAppStore();
  const { transactions } = useTransactionStore();
  const { showToast } = useToastStore();

  const [showPinSetup, setShowPinSetup] = useState(false);
  const [showPinChange, setShowPinChange] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [isPdfReportModalOpen, setIsPdfReportModalOpen] = useState(false);
  const [isBudgetSheetOpen, setIsBudgetSheetOpen] = useState(false);
  const [isFaqSheetOpen, setIsFaqSheetOpen] = useState(false);
  const [isPrivacySheetOpen, setIsPrivacySheetOpen] = useState(false);
  const [isTermsSheetOpen, setIsTermsSheetOpen] = useState(false);
  const [isAboutSheetOpen, setIsAboutSheetOpen] = useState(false);
  const [isProfileSheetOpen, setIsProfileSheetOpen] = useState(false);
  const [isLanguageSheetOpen, setIsLanguageSheetOpen] = useState(false);
  const [isCurrencySheetOpen, setIsCurrencySheetOpen] = useState(false);
  const [biometricStatusMessage, setBiometricStatusMessage] = useState(() => t('checkingDevice'));
  const [notifPermission, setNotifPermission] = useState<NotificationPermissionStatus>('prompt');
  const [notifEnabled, setNotifEnabled] = useState(() => loadSchedulerState(Date.now()).enabled);
  const [notifPrefs, setNotifPrefs] = useState(() => getNotificationPreferences(Date.now()));
  const refreshNotifPrefs = () => setNotifPrefs(getNotificationPreferences(Date.now()));
  const [googleUser, setGoogleUser] = useState(GoogleDriveService.getCurrentUser());
  const [, setLatestDriveBackup] = useState<DriveBackupFile | null>(null);

  useEffect(() => {
    getNotificationPermissionStatus().then(setNotifPermission).catch(() => undefined);
    BiometricService.checkAvailability().then((status) => {
      setBiometricStatusMessage(
        status.isAvailable
          ? t('biometricStatusAvailable')
          : t('biometricStatusUnavailable')
      );
      // Reconcile a stale persisted flag: biometrics may have been enabled
      // earlier and un-enrolled (or the device lost biometric hardware).
      // The toggle must never read "Enabled" when the native check disagrees.
      if (!status.isAvailable && useAppStore.getState().settings.isBiometricEnabled) {
        updateSettings({ isBiometricEnabled: false });
      }
    });

    const unsubscribe = GoogleDriveService.subscribe((user) => {
      setGoogleUser(user);
      if (user) {
        GoogleDriveService.getLatestBackup()
          .then((b) => setLatestDriveBackup(b))
          .catch(() => { });
      } else {
        setLatestDriveBackup(null);
      }
    });

    return unsubscribe;
  }, []);

  /**
   * Notification toggle uses the explain → system dialog → result flow.
   * The setting only turns on after Android actually grants the permission;
   * a denial leaves the app fully usable with guidance instead of nagging.
   */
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

  /**
   * Biometric toggle uses the REAL native flow: availability check →
   * require a PIN fallback → live BiometricPrompt test → only then persist
   * the setting. A failed/cancelled prompt never enables the feature.
   */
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
      updateSettings({
        isPinLocked: false,
        pinHash: '',
      });
      showToast(t('appLockDisabledToast'));
    }
  };

  const handleExportCsv = () => {
    triggerHaptic('selection');
    if (!transactions.length) {
      showToast(t('noTransactionsToExport'));
      return;
    }
    const headers = [
      'ID',
      'Date',
      'Time',
      'Merchant',
      'Amount',
      'Type',
      'Category',
      'Account',
      'PaymentMethod',
      'Reference',
      'Notes',
    ];
    const rows = (transactions || []).filter(Boolean).map((t) => [
      t.id,
      t.date,
      t.time || '',
      `"${(t.merchant || '').replace(/"/g, '""')}"`,
      t.amount,
      t.type || 'expense',
      t.categoryId,
      t.accountId,
      t.paymentMethod,
      t.referenceNumber || '',
      `"${(t.notes || '').replace(/"/g, '""')}"`,
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `nyvessa_export_${localDateISO()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    showToast('CSV export downloaded');
  };

  const notifDescription =
    notifEnabled && notifPermission === 'granted'
      ? `On · max 1 per 6 hours · max 5 per day${notifPrefs.reminderTime ? ` · prefers ${notifPrefs.reminderTime}` : ''}`
      : notifPermission === 'denied'
        ? 'Blocked — enable in Android Settings → Apps → Nyvessa'
        : 'Local nudges in English, Hindi & Hinglish';

  return (
    <>
      {/* Page bottom padding is comfortable spacing only — BottomNav clearance
          comes from the app shell (96px + safe-area). Never arbitrary hacks. */}
      <div className="max-w-md mx-auto px-5 pt-3 pb-10 space-y-7">
        {/* IDENTITY — profile as presence, not a form row */}
        <section aria-label="Profile" className="px-1 pt-1">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setIsProfileSheetOpen(true);
            }}
            aria-label={settings.userName ? `Edit profile, ${settings.userName}` : 'Edit profile'}
            className="block w-full text-left active:scale-[0.99] transition-transform"
          >
            <span className="flex items-center gap-4" aria-hidden>
              <span className="h-[72px] w-[72px] overflow-hidden rounded-full bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                {settings.userAvatar && settings.userAvatar.startsWith('data:') ? (
                  <img src={settings.userAvatar} alt="" className="w-full h-full object-cover" />
                ) : settings.userAvatar && settings.userAvatar.startsWith('char:') ? (
                  <span
                    className="w-full h-full p-1.5 block"
                    dangerouslySetInnerHTML={{
                      __html:
                        CHARACTER_AVATARS.find(
                          (c) => c.id === settings.userAvatar.replace('char:', '')
                        )?.svg || '',
                    }}
                  />
                ) : (
                  <img
                    src={NEUTRAL_AVATAR_PLACEHOLDER}
                    alt=""
                    className="w-full h-full object-contain p-2.5 opacity-70"
                  />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block truncate ${typeRoles.headline} text-[var(--text-primary)]`}>
                  {settings.userName || 'Your profile'}
                </span>
                <span className={`mt-0.5 block truncate ${typeRoles.bodySmall} text-[var(--text-secondary)]`}>
                  {settings.userBio || 'Tap to make it yours'}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1 text-[13px] font-semibold text-[var(--color-accent)]">
                Edit
                <ChevronRight className="w-4 h-4" />
              </span>
            </span>
            <span className="mt-3 flex items-center gap-2" aria-hidden>
              <ProfileStat label={settings.currency || 'INR'} sub="Currency" />
              <ProfileStat label={String((transactions || []).length)} sub="Records" />
              <ProfileStat
                label={settings.isPinLocked ? 'Locked' : 'Open'}
                sub="Vault"
              />
            </span>
          </button>
        </section>

        {/* PROTECTION */}
        <NyvessaSection
          title="Protection"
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

        {/* VISUAL IDENTITY & THEME */}
        <ThemeSelectorSection />

        {/* MONEY */}
        <NyvessaSection title="Money">
          <div className="glass-card rounded-2xl divide-y divide-slate-100 dark:divide-white/[0.04] overflow-hidden">
            <SettingsRow
              variant="navigation"
              icon={<Target className="w-4 h-4 text-[var(--color-accent)]" />}
              title={t('monthlyBudgetTarget')}
              description={settings.monthlyBudget ? `${formatINR(settings.monthlyBudget)} / month` : 'Not set'}
              onSelect={() => setIsBudgetSheetOpen(true)}
            />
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
            <SettingsRow
              variant="toggle"
              icon={<Vibrate className="w-4 h-4" />}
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

        {/* EXPERIENCE */}
        <NyvessaSection
          title="Experience"
          subtitle="Local only — nothing leaves your device"
        >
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

        {/* YOUR NYVESSA — data, reports, trust */}
        <NyvessaSection
          title="Your Nyvessa"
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
                setIsBackupModalOpen(true);
              }}
            />
            <SettingsRow
              variant="action"
              icon={<FileText className="w-4 h-4" />}
              title="Export PDF Report"
              description="Custom date range financial report"
              onSelect={() => {
                triggerHaptic('light');
                setIsPdfReportModalOpen(true);
              }}
            />
            <SettingsRow
              variant="action"
              icon={<FileSpreadsheet className="w-4 h-4" />}
              title={t('exportCsv')}
              description="Excel & Sheets compatible report"
              onSelect={handleExportCsv}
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
        </NyvessaSection>

        {/* ABOUT */}
        <NyvessaSection title="About">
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
        </NyvessaSection>

        {/* FOOTER — maker lockup with clearance from BottomNav via page padding */}
        <section aria-label="About" className="flex flex-col items-center justify-center pt-2 pb-2 space-y-3">
          <img
            src="/brand/nyvessa-maker-lockup-light.png"
            alt="Nyvessa by Nyxen"
            className="h-9 object-contain dark:hidden"
          />
          <img
            src="/brand/nyvessa-maker-lockup-dark.png"
            alt="Nyvessa by Nyxen"
            className="h-9 object-contain hidden dark:block"
          />
          <div className="text-[10px] font-medium tracking-wide text-slate-400 dark:text-neutral-500 uppercase">
            Beta v{APP_CONFIG.APP_VERSION_DISPLAY.replace('v', '')} · {APP_CONFIG.APP_NAME} by {APP_CONFIG.APP_COMPANY_NAME}
          </div>
        </section>

        {/* Developer diagnostics — DEV builds only, visually separated from the
            product branding above. Never rendered in release APKs
            (import.meta.env.DEV is false in the production bundle). */}
        {import.meta.env.DEV && (
          <NativeDiagnosticsPanel />
        )}
      </div>

      {/* Backup & Restore Modal */}
      <BackupRestoreModal
        isOpen={isBackupModalOpen}
        onClose={() => setIsBackupModalOpen(false)}
      />

      {/* PDF Financial Report Modal */}
      <PdfReportModal
        isOpen={isPdfReportModalOpen}
        onClose={() => setIsPdfReportModalOpen(false)}
      />

      {/* Support & FAQ Sheet */}
      <SupportFaqSheet
        isOpen={isFaqSheetOpen}
        onClose={() => setIsFaqSheetOpen(false)}
      />

      {/* Privacy Center Sheet */}
      <PrivacyCenterSheet
        isOpen={isPrivacySheetOpen}
        onClose={() => setIsPrivacySheetOpen(false)}
      />

      {/* Terms of Use Sheet */}
      <TermsSheet
        isOpen={isTermsSheetOpen}
        onClose={() => setIsTermsSheetOpen(false)}
      />

      {/* About Sheet */}
      <AboutSheet
        isOpen={isAboutSheetOpen}
        onClose={() => setIsAboutSheetOpen(false)}
      />

      {/* Profile Edit Sheet */}
      <ProfileEditSheet
        isOpen={isProfileSheetOpen}
        onClose={() => setIsProfileSheetOpen(false)}
      />

      {/* Language Selector */}
      <LanguageSheet
        isOpen={isLanguageSheetOpen}
        current={(settings.language || 'en') as AppLanguage}
        onClose={() => setIsLanguageSheetOpen(false)}
        onSelect={(code) => {
          updateSettings({ language: code });
          showToast(`Language set to ${LANGUAGE_SHORT_LABEL[code]}`);
        }}
      />

      {/* Currency Selector */}
      <CurrencySheet
        isOpen={isCurrencySheetOpen}
        current={settings.currency || 'INR'}
        onClose={() => setIsCurrencySheetOpen(false)}
        onSelect={(code, symbol) => {
          updateSettings({ currency: code, currencySymbol: symbol });
          showToast(`Currency set to ${code} (${symbol})`);
        }}
      />

      {/* PIN Setup Modal */}
      <PinSetupModal
        isOpen={showPinSetup}
        onClose={() => setShowPinSetup(false)}
        onSuccess={() => {
          setShowPinSetup(false);
        }}
      />

      {/* PIN Change Modal */}
      <PinChangeModal
        isOpen={showPinChange}
        onClose={() => setShowPinChange(false)}
        onSuccess={() => {
          setShowPinChange(false);
        }}
      />

      {/* Delete Data Confirmation Modal */}
      <DeleteDataConfirmModal
        isOpen={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
      />

      {/* Budget Edit Modal */}
      <BudgetEditSheet
        isOpen={isBudgetSheetOpen}
        onClose={() => setIsBudgetSheetOpen(false)}
        currentBudget={settings.monthlyBudget || 0}
        spentAmount={0}
      />
    </>
  );
};

/** ProfileStat — quiet identity metadata (value over label). */
const ProfileStat: React.FC<{ label: string; sub: string }> = ({ label, sub }) => (
  <span className="flex-1 rounded-2xl bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] px-3 py-2" aria-hidden>
    <span className={`block truncate text-[14px] font-bold tabular-nums text-[var(--text-primary)]`}>{label}</span>
    <span className={`block text-[11px] text-[var(--text-tertiary)]`}>{sub}</span>
  </span>
);
