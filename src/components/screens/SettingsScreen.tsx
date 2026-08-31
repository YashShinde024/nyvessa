import React, { useState, useRef, useEffect } from 'react';
import {
  ShieldCheck,
  Lock,
  Download,
  Upload,
  Trash2,
  Check,
  ChevronRight,
  Sun,
  Moon,
  Vibrate,
  EyeOff,
  Sparkles,
  FileSpreadsheet,
  Target,
  Fingerprint,
  Timer,
  Shield,
  KeyRound,
  Info,
  Cloud,
  HardDrive,
  RefreshCw,
  User,
  HelpCircle,
  Mail,
  FileText,
  Languages,
  Coins,
  ExternalLink,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useToastStore } from '../../store/useToastStore';
import { dbClient } from '../../database/client';
import { formatINR } from '../../utils/formatters';
import { Switch } from '../ui/Switch';
import { BudgetEditSheet } from '../modals/BudgetEditSheet';
import { triggerHaptic } from '../../utils/haptics';
import { PinSetupModal } from '../security/PinSetupModal';
import { PinChangeModal } from '../security/PinChangeModal';
import { DeleteDataConfirmModal } from '../security/DeleteDataConfirmModal';
import { BackupRestoreModal } from '../modals/BackupRestoreModal';
import { SupportFaqSheet } from '../modals/SupportFaqSheet';
import { PrivacyCenterSheet } from '../modals/PrivacyCenterSheet';
import { TermsSheet } from '../modals/TermsSheet';
import { ProfileEditSheet } from '../modals/ProfileEditSheet';
import { PdfReportModal } from '../modals/PdfReportModal';
import { ThemeSelectorSection } from '../settings/ThemeSelectorSection';
import { BiometricService } from '../../security/biometricService';
import { SecureStorage } from '../../security/secureStorage';
import { ScreenPrivacyManager } from '../../security/screenPrivacyManager';
import { GoogleDriveService } from '../../domain/backup/googleDriveService';
import { DriveBackupFile } from '../../domain/backup/types';
import { AutoLockInterval } from '../../security/types';
import { APP_CONFIG } from '../../constants/appConfig';
import { CHARACTER_AVATARS, NEUTRAL_AVATAR_PLACEHOLDER } from '../../constants/characterAvatars';
import { useTranslation } from '../../i18n/useTranslation';
import { AppLanguage } from '../../types';
import { getPluginDiagnostics } from '../../native/nativeBridge';
import { NativeDiagnosticsPanel } from '../settings/NativeDiagnosticsPanel';

export const SettingsScreen: React.FC = () => {
  const { t } = useTranslation();
  const { settings, updateSettings, setIsUnlocked } = useAppStore();
  const { transactions, loadAllData } = useTransactionStore();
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
  const [isProfileSheetOpen, setIsProfileSheetOpen] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricStatusMessage, setBiometricStatusMessage] = useState(() => t('checkingDevice'));
  const [googleUser, setGoogleUser] = useState(GoogleDriveService.getCurrentUser());
  const [latestDriveBackup, setLatestDriveBackup] = useState<DriveBackupFile | null>(null);

  useEffect(() => {
    BiometricService.checkAvailability().then((status) => {
      setBiometricAvailable(status.isAvailable);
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
    link.setAttribute('download', `nyvessa_export_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    showToast('CSV export downloaded');
  };

  return (
    <>
      <div className="max-w-md mx-auto px-5 pt-3 pb-28 space-y-6">
        {/* 1. PERSONAL PROFILE HEADER CARD */}
        <section
          onClick={() => {
            triggerHaptic('light');
            setIsProfileSheetOpen(true);
          }}
          className="glass-card rounded-3xl p-4.5 flex items-center justify-between cursor-pointer hover:bg-slate-100/50 dark:hover:bg-white/[0.02] transition-colors group"
        >
          <div className="flex items-center gap-3.5 min-w-0 pr-2">
            <div className="w-12 h-12 rounded-2xl glass-panel-subtle flex items-center justify-center text-2xl overflow-hidden border border-slate-200/80 dark:border-white/10 shrink-0">
              {settings.userAvatar && settings.userAvatar.startsWith('data:') ? (
                <img src={settings.userAvatar} alt="Profile" className="w-full h-full object-cover" />
              ) : settings.userAvatar && settings.userAvatar.startsWith('char:') ? (
                <div
                  className="w-full h-full p-1"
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
                  alt="Profile"
                  className="w-full h-full object-contain p-2 opacity-70"
                />
              )}
            </div>

            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 dark:text-neutral-100 truncate">
                {settings.userName || 'Your profile'}
              </div>
              <div className="text-[11px] text-slate-400 dark:text-neutral-500 truncate mt-0.5">
                {settings.userBio || 'Tap to personalize'} · {settings.currency || 'INR'} ({settings.currencySymbol || '₹'})
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 text-xs font-semibold text-slate-400 dark:text-neutral-500 group-hover:text-slate-900 dark:group-hover:text-white transition-colors shrink-0">
            <span>Edit</span>
            <ChevronRight className="w-4 h-4" />
          </div>
        </section>

        {/* 2. PRIVACY & SECURITY VAULT */}
        <section className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <div className="text-[11px] font-bold text-slate-400 dark:text-neutral-400 uppercase tracking-wider">
              Privacy & Security
            </div>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setIsPrivacySheetOpen(true);
              }}
              className="text-[10px] text-[var(--color-accent)] font-bold flex items-center gap-1 cursor-pointer hover:underline"
            >
              <ShieldCheck className="w-3 h-3 stroke-[2.5]" />
              <span>Privacy Center</span>
            </button>
          </div>

          <div className="glass-card rounded-2xl divide-y divide-slate-100 dark:divide-white/[0.04] overflow-hidden">
            {/* Master App Lock */}
            <div className="p-3.5 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2.5">
                <Lock className="w-4 h-4 text-slate-700 dark:text-neutral-300 shrink-0" />
                <div>
                  <div className="font-semibold text-slate-900 dark:text-neutral-200">
                    PIN & Vault Lock
                  </div>
                  <div className="text-[11px] text-slate-400 dark:text-neutral-500 mt-0.5">
                    Require 4-digit PIN when opening app
                  </div>
                </div>
              </div>
              <Switch
                checked={settings.isPinLocked}
                onChange={handleToggleAppLock}
              />
            </div>

            {/* Change PIN (if locked) */}
            {settings.isPinLocked && (
              <div
                onClick={() => {
                  triggerHaptic('light');
                  setShowPinChange(true);
                }}
                className="p-3.5 flex items-center justify-between text-xs hover:bg-slate-50/60 dark:hover:bg-white/[0.02] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <KeyRound className="w-4 h-4 text-slate-700 dark:text-neutral-300 shrink-0" />
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-neutral-200">Change PIN</div>
                    <div className="text-[11px] text-slate-400 dark:text-neutral-500 mt-0.5">
                      Update your 4-digit security code
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 dark:text-neutral-600" />
              </div>
            )}

            {/* Biometrics */}
            <div className="p-3.5 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2.5">
                <Fingerprint className="w-4 h-4 text-slate-700 dark:text-neutral-300 shrink-0" />
                <div>
                  <div className="font-semibold text-slate-900 dark:text-neutral-200">{t('biometrics')}</div>
                  <div className="text-[11px] text-slate-400 dark:text-neutral-500 mt-0.5">
                    {biometricStatusMessage}
                  </div>
                </div>
              </div>
              <Switch
                checked={settings.isBiometricEnabled}
                onChange={(checked) => {
                  void handleBiometricToggle(checked);
                }}
              />
            </div>

            {/* Screen Privacy in Recent Apps */}
            <div className="p-3.5 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2.5">
                <EyeOff className="w-4 h-4 text-slate-700 dark:text-neutral-300 shrink-0" />
                <div>
                  <div className="font-semibold text-slate-900 dark:text-neutral-200">
                    Mask Sensitive Account Data
                  </div>
                  <div className="text-[11px] text-slate-400 dark:text-neutral-500 mt-0.5">
                    Display account identifiers as •••• 4829
                  </div>
                </div>
              </div>
              <Switch
                checked={settings.maskSensitiveData ?? true}
                onChange={(checked) => updateSettings({ maskSensitiveData: checked })}
              />
            </div>
          </div>
        </section>

        {/* 3. APPEARANCE & THEME */}
        <ThemeSelectorSection />

        {/* 4. PREFERENCES & BEHAVIOR */}
        <section className="space-y-2">
          <div className="text-[11px] font-bold text-slate-400 dark:text-neutral-400 uppercase tracking-wider px-1">
            Preferences & Automation
          </div>

          <div className="glass-card rounded-2xl divide-y divide-slate-100 dark:divide-white/[0.04] overflow-hidden">
            {/* Monthly Budget Target */}
            <div
              onClick={() => {
                triggerHaptic('light');
                setIsBudgetSheetOpen(true);
              }}
              className="p-3.5 flex items-center justify-between text-xs hover:bg-slate-50/60 dark:hover:bg-white/[0.02] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <Target className="w-4 h-4 text-[var(--color-accent)] shrink-0" />
                <div>
                  <div className="font-semibold text-slate-900 dark:text-neutral-200">{t('monthlyBudgetTarget')}</div>
                  <div className="text-[11px] text-slate-400 dark:text-neutral-500 mt-0.5 font-mono">
                    {settings.monthlyBudget ? `${formatINR(settings.monthlyBudget)} / month` : 'Not set'}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 dark:text-neutral-600" />
            </div>

            {/* Language Preference */}
            <div className="p-3.5 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2.5">
                <Languages className="w-4 h-4 text-slate-700 dark:text-neutral-300 shrink-0" />
                <div>
                  <div className="font-semibold text-slate-900 dark:text-neutral-200">{t('language')}</div>
                  <div className="text-[11px] text-slate-400 dark:text-neutral-500 mt-0.5">
                    {settings.language === 'hi' ? 'हिन्दी (Hindi)' : settings.language === 'mr' ? 'मराठी (Marathi)' : 'English'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1">
                {[
                  { code: 'en' as AppLanguage, label: 'EN' },
                  { code: 'hi' as AppLanguage, label: 'हिन्दी' },
                  { code: 'mr' as AppLanguage, label: 'मराठी' },
                ].map((lang) => (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      updateSettings({ language: lang.code });
                      showToast(`Language set to ${lang.label}`);
                    }}
                    className={`px-2 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${(settings.language || 'en') === lang.code
                        ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] shadow-xs font-bold'
                        : 'glass-panel-subtle text-slate-600 dark:text-neutral-400 hover:bg-slate-200/50 dark:hover:bg-white/10'
                      }`}
                  >
                    {lang.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Currency Preference */}
            <div className="p-3.5 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2.5">
                <Coins className="w-4 h-4 text-slate-700 dark:text-neutral-300 shrink-0" />
                <div>
                  <div className="font-semibold text-slate-900 dark:text-neutral-200">{t('defaultCurrency')}</div>
                  <div className="text-[11px] text-slate-400 dark:text-neutral-500 mt-0.5">
                    {settings.currency || 'INR'} ({settings.currencySymbol || '₹'})
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1">
                {[
                  { code: 'INR', symbol: '₹' },
                  { code: 'USD', symbol: '$' },
                  { code: 'EUR', symbol: '€' },
                  { code: 'GBP', symbol: '£' },
                ].map((curr) => (
                  <button
                    key={curr.code}
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      updateSettings({ currency: curr.code, currencySymbol: curr.symbol });
                      showToast(`Currency set to ${curr.code} (${curr.symbol})`);
                    }}
                    className={`px-2 py-1 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer ${settings.currency === curr.code
                        ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] shadow-xs'
                        : 'glass-panel-subtle text-slate-600 dark:text-neutral-400 hover:bg-slate-200/50 dark:hover:bg-white/10'
                      }`}
                  >
                    {curr.symbol}
                  </button>
                ))}
              </div>
            </div>

            {/* Haptic Feedback Switch */}
            <div className="p-3.5 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2.5">
                <Vibrate className="w-4 h-4 text-slate-700 dark:text-neutral-300 shrink-0" />
                <div>
                  <div className="font-semibold text-slate-900 dark:text-neutral-200">{t('hapticFeedback')}</div>
                  <div className="text-[11px] text-slate-400 dark:text-neutral-500 mt-0.5">
                    Tactile response on taps and confirmations
                  </div>
                </div>
              </div>
              <Switch
                checked={settings.hapticsEnabled ?? true}
                onChange={(checked) => {
                  updateSettings({ hapticsEnabled: checked });
                  if (checked) triggerHaptic('light');
                }}
              />
            </div>

            {/* Smart Learning */}
            <div className="p-3.5 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-4 h-4 text-slate-700 dark:text-neutral-300 shrink-0" />
                <div>
                  <div className="font-semibold text-slate-900 dark:text-neutral-200">{t('smartCategoryLearning')}</div>
                  <div className="text-[11px] text-slate-400 dark:text-neutral-500 mt-0.5">
                    Auto-categorize repeated merchants locally
                  </div>
                </div>
              </div>
              <Switch
                checked={settings.smartCategoryLearning ?? true}
                onChange={(checked) => updateSettings({ smartCategoryLearning: checked })}
              />
            </div>
          </div>
        </section>

        {/* 5. BACKUP & DATA MANAGEMENT */}
        <section className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <div className="text-[11px] font-bold text-slate-400 dark:text-neutral-400 uppercase tracking-wider">
              Backup & Data
            </div>
            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
              <ShieldCheck className="w-3 h-3 stroke-[2.5]" />
              AES-256-GCM Encrypted
            </span>
          </div>

          <div className="glass-card rounded-2xl divide-y divide-slate-100 dark:divide-white/[0.04] overflow-hidden">
            {/* Backup & Restore Center */}
            <div
              onClick={() => {
                triggerHaptic('light');
                setIsBackupModalOpen(true);
              }}
              className="p-3.5 flex items-center justify-between text-xs hover:bg-slate-50/60 dark:hover:bg-white/[0.02] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0 pr-2">
                <div className="w-8 h-8 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <Cloud className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-neutral-200">
                      {t('backupSyncCenter')}
                    </span>
                    {googleUser && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold border border-emerald-500/20">
                        Drive Active
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 dark:text-neutral-500 mt-0.5 truncate">
                    Google Drive sync & encrypted file export (.enc)
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 dark:text-neutral-600 shrink-0" />
            </div>

            {/* Export PDF Report */}
            <div
              onClick={() => {
                triggerHaptic('light');
                setIsPdfReportModalOpen(true);
              }}
              className="p-3.5 flex items-center justify-between text-xs hover:bg-slate-50/60 dark:hover:bg-white/[0.02] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-teal-500/10 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-semibold text-slate-900 dark:text-neutral-200">Export PDF Statement</div>
                  <div className="text-[11px] text-slate-400 dark:text-neutral-500 mt-0.5">
                    Custom date range with itemized financial ledger
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 dark:text-neutral-600" />
            </div>

            {/* Export CSV */}
            <div
              onClick={handleExportCsv}
              className="p-3.5 flex items-center justify-between text-xs hover:bg-slate-50/60 dark:hover:bg-white/[0.02] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-white/[0.04] text-slate-600 dark:text-neutral-400 flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-semibold text-slate-900 dark:text-neutral-200">{t('exportCsv')}</div>
                  <div className="text-[11px] text-slate-400 dark:text-neutral-500 mt-0.5">
                    Excel & Sheets compatible report
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 dark:text-neutral-600" />
            </div>

            {/* Clear all data */}
            <div
              onClick={() => {
                triggerHaptic('light');
                setShowDeleteConfirm(true);
              }}
              className="p-3.5 flex items-center justify-between text-xs hover:bg-rose-500/5 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center shrink-0">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-semibold text-rose-600 dark:text-rose-400">{t('deleteLocalData')}</div>
                  <div className="text-[11px] text-slate-400 dark:text-neutral-500 mt-0.5">
                    Permanently wipe on-device SQLite database
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 dark:text-neutral-600" />
            </div>
          </div>
        </section>

        {/* DEV-only native diagnostics: real plugin status, real method results */}
        {import.meta.env.DEV && (
          <NativeDiagnosticsPanel />
        )}

        {/* 6. HELP, FAQ & ABOUT NYXEN */}
        <section className="space-y-2">
          <div className="text-[11px] font-bold text-slate-400 dark:text-neutral-400 uppercase tracking-wider px-1">
            {t('securityAndAbout')}
          </div>

          <div className="glass-card rounded-2xl divide-y divide-slate-100 dark:divide-white/[0.04] overflow-hidden">
            {/* Support & FAQ */}
            <div
              onClick={() => {
                triggerHaptic('light');
                setIsFaqSheetOpen(true);
              }}
              className="p-3.5 flex items-center justify-between text-xs hover:bg-slate-50/60 dark:hover:bg-white/[0.02] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <HelpCircle className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-semibold text-slate-900 dark:text-neutral-200">
                    {t('faqSupportCenter')}
                  </div>
                  <div className="text-[11px] text-slate-400 dark:text-neutral-500 mt-0.5">
                    {t('faqSubtitle')}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 dark:text-neutral-600" />
            </div>

            {/* Privacy Center */}
            <div
              onClick={() => {
                triggerHaptic('light');
                setIsPrivacySheetOpen(true);
              }}
              className="p-3.5 flex items-center justify-between text-xs hover:bg-slate-50/60 dark:hover:bg-white/[0.02] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-white/[0.04] text-slate-700 dark:text-neutral-300 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-semibold text-slate-900 dark:text-neutral-200">{t('privacyCenter')}</div>
                  <div className="text-[11px] text-slate-400 dark:text-neutral-500 mt-0.5">
                    {t('privacySubtitle')}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 dark:text-neutral-600" />
            </div>

            {/* Terms of Use */}
            <div
              onClick={() => {
                triggerHaptic('light');
                setIsTermsSheetOpen(true);
              }}
              className="p-3.5 flex items-center justify-between text-xs hover:bg-slate-50/60 dark:hover:bg-white/[0.02] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-white/[0.04] text-slate-700 dark:text-neutral-300 flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-semibold text-slate-900 dark:text-neutral-200">{t('termsOfUse')}</div>
                  <div className="text-[11px] text-slate-400 dark:text-neutral-500 mt-0.5">
                    {t('termsSubtitle')}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 dark:text-neutral-600" />
            </div>
          </div>
        </section>

        {/* 7. MAKER ATTRIBUTION & VERSION */}
        <section className="flex flex-col items-center justify-center pt-4 pb-8 space-y-3 opacity-90 hover:opacity-100 transition-opacity">
          <div className="text-center space-y-1">
            <div className="text-sm font-extrabold tracking-tight text-[var(--text-primary)] uppercase">
              {APP_CONFIG.APP_NAME}
            </div>
            <div className="text-[10px] font-bold tracking-[0.2em] text-slate-400 dark:text-neutral-500 uppercase">
              {APP_CONFIG.APP_TAGLINE}
            </div>
            <div className="text-[10px] font-medium text-slate-400 dark:text-neutral-500 uppercase tracking-wide">
              by {APP_CONFIG.APP_COMPANY_NAME}
            </div>
          </div>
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

          {/* Native Plugin Diagnostics — development builds only. Reports the
              exact live state of the Capacitor bridge so a broken native
              registration is never a mystery on a device. */}
          {import.meta.env.DEV && (
            <div className="w-full max-w-xs mt-4 p-3 rounded-2xl bg-amber-500/5 border border-amber-500/20 text-left">
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 mb-2">
                Native Plugin Diagnostics (DEV)
              </div>
              <pre className="text-[10px] font-mono leading-relaxed text-slate-600 dark:text-neutral-300 whitespace-pre-wrap break-words">
                {JSON.stringify(getPluginDiagnostics(), null, 1)}
              </pre>
            </div>
          )}
        </section>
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

      {/* Profile Edit Sheet */}
      <ProfileEditSheet
        isOpen={isProfileSheetOpen}
        onClose={() => setIsProfileSheetOpen(false)}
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
