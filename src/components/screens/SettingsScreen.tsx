import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  ChevronRight,
  Sparkles,
  FileSpreadsheet,
  Bell,
  Info,
  Cloud,
  Languages,
  Wallet,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useNavigationStore } from '../../navigation/navigationStore';
import { TransactionRepository } from '../../database/repositories/TransactionRepository';
import { triggerHaptic } from '../../utils/haptics';
import { APP_CONFIG } from '../../constants/appConfig';
import { CHARACTER_AVATARS, NEUTRAL_AVATAR_PLACEHOLDER } from '../../constants/characterAvatars';
import { useTranslation } from '../../i18n/useTranslation';
import { NativeDiagnosticsPanel } from '../settings/NativeDiagnosticsPanel';
import { NyvessaSection, SettingsRow } from '../ui/primitives';
import { typeRoles } from '../../styles/typography';
import type { SettingsSectionId } from './SettingsSections';

const SECTIONS: Array<{
  id: SettingsSectionId;
  icon: React.ReactNode;
  titleKey: 'appearance' | 'secLanguageT' | 'security' | 'secMoneyT' | 'backupSyncCenter' | 'secNotifT' | 'secDataT' | 'secAboutT';
  descKey: 'secAppearanceD' | 'secLanguageD' | 'secSecurityD' | 'secMoneyD' | 'secBackupD' | 'secNotifD' | 'secDataD' | 'secAboutD';
}> = [
  { id: 'appearance', icon: <Sparkles className="w-4 h-4" />, titleKey: 'appearance', descKey: 'secAppearanceD' },
  { id: 'language', icon: <Languages className="w-4 h-4" />, titleKey: 'secLanguageT', descKey: 'secLanguageD' },
  { id: 'security', icon: <ShieldCheck className="w-4 h-4" />, titleKey: 'security', descKey: 'secSecurityD' },
  { id: 'money', icon: <Wallet className="w-4 h-4" />, titleKey: 'secMoneyT', descKey: 'secMoneyD' },
  { id: 'backup', icon: <Cloud className="w-4 h-4" />, titleKey: 'backupSyncCenter', descKey: 'secBackupD' },
  { id: 'notifications', icon: <Bell className="w-4 h-4" />, titleKey: 'secNotifT', descKey: 'secNotifD' },
  { id: 'data', icon: <FileSpreadsheet className="w-4 h-4" />, titleKey: 'secDataT', descKey: 'secDataD' },
  { id: 'about', icon: <Info className="w-4 h-4" />, titleKey: 'secAboutT', descKey: 'secAboutD' },
];

/**
 * 0.6.2 Settings — nested product navigation.
 * Hub owns NOTHING but identity + drill-down. Every section is a real
 * route (SettingsSection) on the canonical nav stack: Back always walks
 * sheet → nested sheet → route stack → root.
 */
export const SettingsScreen: React.FC = () => {
  const { t } = useTranslation();
  const { settings } = useAppStore();
  // Records count via SQL COUNT — never the global transaction array.
  const [recordCount, setRecordCount] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    TransactionRepository.countTransactions()
      .then((c) => live && setRecordCount(c))
      .catch(() => live && setRecordCount(null));
    return () => {
      live = false;
    };
  }, []);

  return (
    <div className="nyvessa-settings w-full px-5 pt-3 pb-10 space-y-7">
      {/* IDENTITY — profile as presence, not a form row */}
      <section aria-label="Profile" className="px-1 pt-1">
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            useNavigationStore.getState().push('Profile');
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
            <ProfileStat label={recordCount === null ? '…' : String(recordCount)} sub="Records" />
            <ProfileStat label={settings.isPinLocked ? 'Locked' : 'Open'} sub="Vault" />
          </span>
        </button>
      </section>

      {/* SECTIONS — every destination is a nested route */}
      <NyvessaSection
        title={t('navSettings')}
        action={
          <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
            <ShieldCheck className="w-3 h-3 stroke-[2.5]" aria-hidden />
            AES-256-GCM Encrypted
          </span>
        }
      >
        <div
          className="glass-card rounded-2xl divide-y divide-slate-100 dark:divide-white/[0.04] overflow-hidden"
          role="list"
          aria-label={t('navSettings')}
        >
          {SECTIONS.map((s) => (
            <SettingsRow
              key={s.id}
              variant="navigation"
              icon={s.icon}
              title={t(s.titleKey)}
              description={t(s.descKey)}
              onSelect={() => {
                triggerHaptic('selection');
                useNavigationStore.getState().push('SettingsSection', { section: s.id });
              }}
            />
          ))}
        </div>
        <p className="px-1 pt-2 text-[12px] leading-relaxed text-[var(--text-tertiary)]">
          Everything lives on this device. Backups are encrypted before they leave your phone — restore previews every file before touching your data.
        </p>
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

      {import.meta.env.DEV && <NativeDiagnosticsPanel />}
    </div>
  );
};

/** ProfileStat — quiet identity metadata (value over label). */
const ProfileStat: React.FC<{ label: string; sub: string }> = ({ label, sub }) => (
  <span className="flex-1 rounded-2xl bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] px-3 py-2" aria-hidden>
    <span className={`block truncate text-[14px] font-bold tabular-nums text-[var(--text-primary)]`}>{label}</span>
    <span className={`block text-[11px] text-[var(--text-tertiary)]`}>{sub}</span>
  </span>
);
