import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import {
  Sparkles,
  ArrowRight,
  ArrowLeft,
  Check,
  Lock,
  Camera,
  Wallet,
  ShieldCheck,
  ChevronRight,
  Building2,
  X,
  Search,
  Image as ImageIcon,
  ScanLine,
  FileSpreadsheet,
  PieChart,
  Tags,
  Fingerprint,
  Bell,
  KeyRound,
  EyeOff,
  Images,
  MoveRight,
  Moon,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useToastStore } from '../../store/useToastStore';
import { AccountRepository } from '../../database/repositories/AccountRepository';
import { triggerHaptic } from '../../utils/haptics';
import { useSheetMetrics } from '../../utils/sheetMetrics';
import { APP_CONFIG } from '../../constants/appConfig';
import { PhotoCropperModal } from '../ui/PhotoCropperModal';
import { PinSetupModal } from '../security/PinSetupModal';
import { ScreenPrivacyManager } from '../../security/screenPrivacyManager';
import { CHARACTER_AVATARS, NEUTRAL_AVATAR_PLACEHOLDER } from '../../constants/characterAvatars';
import { SUPPORTED_CURRENCIES, formatCurrencyAmount } from '../../constants/currencies';
import { AppTheme } from '../../types';
import { FlowingWaveBackground } from '../ui/FlowingWaveBackground';
import { PremiumArtwork, ArtworkVariant } from '../ui/PremiumArtwork';
import { SharedAxis, StaggerChildren, StaggerItem } from '../../styles/motionPrimitives';
import { useTranslation } from '../../i18n/useTranslation';
import {
  requestNotificationPermission,
  setNotificationsEnabled,
  ensureNextNotification,
} from '../../domain/notifications/scheduler';
import {
  ONBOARDING_TOTAL_STEPS as TOTAL_STEPS,
  ONBOARDING_SKIPPABLE_STEPS as SKIPPABLE_STEPS,
  advanceGate,
  clampStep,
  parseDraft,
} from '../../domain/onboarding/onboardingFlow';

interface OnboardingModalProps {
  isOpen: boolean;
  onComplete: () => void;
}

const DRAFT_KEY_V2 = 'nyvessa_onboarding_draft_v2';
const DRAFT_KEY_V1 = 'nyvessa_onboarding_draft_v1';

/** Keyboard-aware bottom lift — SINGLE shared visual-viewport hook (Phase 8). */
function useKeyboardInset(enabled: boolean): number {
  const { keyboardInset } = useSheetMetrics(enabled);
  return keyboardInset;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({ isOpen, onComplete }) => {
  const { t } = useTranslation();
  const { settings, updateSettings, applyTheme } = useAppStore();
  const { accounts, loadAllData } = useTransactionStore();
  const { showToast } = useToastStore();

  const [step, setStep] = useState<number>(1);
  const [isTransitioningHome, setIsTransitioningHome] = useState(false);
  const [cameFromWelcome, setCameFromWelcome] = useState(false);

  // Form State
  const [name, setName] = useState(settings.userName || '');
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(null);
  const [customPhoto, setCustomPhoto] = useState<string | null>(null);
  const [rawPhotoToCrop, setRawPhotoToCrop] = useState<string | null>(null);
  const [isCropperOpen, setIsCropperOpen] = useState<boolean>(false);
  const [bio, setBio] = useState(settings.userBio || '');
  const [currency, setCurrency] = useState(settings.currency || 'INR');
  const [currencySymbol, setCurrencySymbol] = useState(settings.currencySymbol || '₹');
  const [selectedTheme, setSelectedTheme] = useState<AppTheme>(settings.theme || 'ivory');
  const [startingBalance, setStartingBalance] = useState<string>('');
  const [currencySearch, setCurrencySearch] = useState('');
  const [isCurrencySheetOpen, setIsCurrencySheetOpen] = useState(false);
  const [accountChoice, setAccountChoice] = useState<'bank' | 'upi' | 'cash' | 'skip'>('bank');
  const [accountName, setAccountName] = useState('');
  const [viewingLegalDoc, setViewingLegalDoc] = useState<'terms' | 'privacy' | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [wantsNotifications, setWantsNotifications] = useState(false);
  const [screenPrivacy, setScreenPrivacy] = useState(false);
  const [pinDone, setPinDone] = useState(false);
  const [isPinSetupOpen, setIsPinSetupOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const keyboardInset = useKeyboardInset(isOpen);

  // Restore interrupted onboarding draft (v2; v1 profile fields migrate so
  // entered data is never lost even across the flow upgrade).
  useEffect(() => {
    const applyDraft = (d: Record<string, unknown>) => {
      setStep(clampStep(d.step));
      if (typeof d.name === 'string') setName(d.name);
      if (typeof d.bio === 'string') setBio(d.bio);
      if (typeof d.currency === 'string') setCurrency(d.currency);
      if (typeof d.currencySymbol === 'string') setCurrencySymbol(d.currencySymbol);
      if (typeof d.selectedTheme === 'string') setSelectedTheme(d.selectedTheme as AppTheme);
      if (typeof d.startingBalance === 'string') setStartingBalance(d.startingBalance);
      if (typeof d.accountChoice === 'string') setAccountChoice(d.accountChoice as typeof accountChoice);
      if (typeof d.accountName === 'string') setAccountName(d.accountName);
      if (typeof d.termsAccepted === 'boolean') setTermsAccepted(d.termsAccepted);
      if (typeof d.selectedCharacterId === 'string') setSelectedCharacterId(d.selectedCharacterId);
      if (typeof d.wantsNotifications === 'boolean') setWantsNotifications(d.wantsNotifications);
    };
    try {
      const v2 = parseDraft(localStorage.getItem(DRAFT_KEY_V2));
      if (v2.step !== undefined || v2.name !== undefined) {
        applyDraft(v2);
        return;
      }
      applyDraft(parseDraft(localStorage.getItem(DRAFT_KEY_V1)));
    } catch {
      // Corrupt draft — start fresh.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist draft on every change so interruption never loses input.
  useEffect(() => {
    try {
      localStorage.setItem(
        DRAFT_KEY_V2,
        JSON.stringify({
          step, name, bio, currency, currencySymbol, selectedTheme,
          startingBalance, accountChoice, accountName, termsAccepted,
          selectedCharacterId, wantsNotifications,
        })
      );
    } catch {
      // Quota/full — onboarding still works, just without resume.
    }
  }, [step, name, bio, currency, currencySymbol, selectedTheme, startingBalance, accountChoice, accountName, termsAccepted, selectedCharacterId, wantsNotifications]);

  if (!isOpen) return null;

  const handleNext = () => {
    triggerHaptic('light');
    // Gates live in onboardingFlow (single source of truth, unit-tested):
    // profile needs a name; terms needs explicit acceptance. No auto-check.
    const gate = advanceGate(step, { name, termsAccepted });
    if (!gate.ok) {
      triggerHaptic('error');
      if (gate.reason === 'name-required') showToast(t('obNameRequired'));
      return;
    }
    if (step < TOTAL_STEPS) {
      setStep(step + 1);
    } else {
      handleFinalize();
    }
  };

  const handleBack = () => {
    triggerHaptic('light');
    if (step === 5 && cameFromWelcome) {
      setCameFromWelcome(false);
      setStep(1);
      return;
    }
    if (step > 1) {
      setStep(step - 1);
    }
  };

  const handleSkip = () => {
    triggerHaptic('light');
    if (step < TOTAL_STEPS) {
      setStep(step + 1);
    } else {
      handleFinalize();
    }
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset so selecting the same photo twice still fires onChange.
    if (e.target) e.target.value = '';
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const result = event.target?.result as string;
        setRawPhotoToCrop(result);
        setIsCropperOpen(true);
        triggerHaptic('selection');
      };
      reader.readAsDataURL(file);
    }
  };

  const handleCropComplete = (croppedDataUrl: string) => {
    // Cap avatar at 512px JPEG so localStorage never risks QuotaExceededError
    // (cropper can emit up to 2048px ≈ 1–3MB; quota is ~5MB shared).
    try {
      const img = new Image();
      img.onload = () => {
        try {
          const max = 512;
          const scale = Math.min(1, max / Math.max(img.width, img.height));
          if (scale >= 1) {
            setCustomPhoto(croppedDataUrl);
          } else {
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              setCustomPhoto(croppedDataUrl);
              return;
            }
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            setCustomPhoto(canvas.toDataURL('image/jpeg', 0.85));
          }
        } catch {
          setCustomPhoto(croppedDataUrl);
        }
        setSelectedCharacterId(null);
        setIsCropperOpen(false);
        setRawPhotoToCrop(null);
        triggerHaptic('success');
      };
      img.onerror = () => {
        setCustomPhoto(croppedDataUrl);
        setSelectedCharacterId(null);
        setIsCropperOpen(false);
        setRawPhotoToCrop(null);
      };
      img.src = croppedDataUrl;
    } catch {
      setCustomPhoto(croppedDataUrl);
      setSelectedCharacterId(null);
      setIsCropperOpen(false);
      setRawPhotoToCrop(null);
      triggerHaptic('success');
    }
  };

  const handleSelectCharacter = (charId: string) => {
    triggerHaptic('selection');
    setSelectedCharacterId(charId);
    setCustomPhoto(null);
  };

  const getCurrentAvatarRender = () => {
    if (customPhoto) {
      return <img src={customPhoto} alt="Profile" className="w-full h-full object-cover" />;
    }
    if (selectedCharacterId) {
      const char = CHARACTER_AVATARS.find((c) => c.id === selectedCharacterId);
      if (char) {
        return (
          <div
            className="w-full h-full"
            dangerouslySetInnerHTML={{ __html: char.svg }}
          />
        );
      }
    }
    return (
      <img
        src={NEUTRAL_AVATAR_PLACEHOLDER}
        alt="Neutral Avatar"
        className="w-full h-full object-contain p-2 opacity-70"
      />
    );
  };

  const handleEnableNotifications = async () => {
    triggerHaptic('light');
    // Single system dialog, requested only here. Denial continues normally.
    const status = await requestNotificationPermission().catch(() => 'unavailable' as const);
    if (status === 'granted') {
      setNotificationsEnabled(true);
      await ensureNextNotification({ appLang: settings.language }).catch(() => undefined);
      showToast('Money reminders on — gentle nudges, never at night.');
    } else if (status === 'denied') {
      setNotificationsEnabled(false);
    }
    setStep(step + 1);
  };

  const handleToggleScreenPrivacy = async (enabled: boolean) => {
    triggerHaptic('light');
    try {
      await ScreenPrivacyManager.setScreenPrivacy(enabled);
      setScreenPrivacy(enabled);
    } catch {
      showToast('Screen privacy could not be changed.', { type: 'error' });
    }
  };

  const handleFinalize = async () => {
    // Defense-in-depth: the Next-button gate is client-side only. Finalize
    // must independently refuse without explicit acceptance.
    if (!termsAccepted) {
      triggerHaptic('error');
      return;
    }
    triggerHaptic('success');
    setIsTransitioningHome(true);

    const parsedBalance = parseFloat(startingBalance);
    const validBalance = !isNaN(parsedBalance) && parsedBalance > 0 ? parsedBalance : undefined;

    // Resolve final avatar payload
    let finalAvatarPayload = '';
    if (customPhoto) {
      finalAvatarPayload = customPhoto;
    } else if (selectedCharacterId) {
      const char = CHARACTER_AVATARS.find((c) => c.id === selectedCharacterId);
      finalAvatarPayload = char ? `char:${char.id}` : '';
    }

    // Save profile settings
    updateSettings({
      userName: name.trim(),
      userBio: bio.trim(),
      userAvatar: finalAvatarPayload,
      currency,
      currencySymbol,
      theme: selectedTheme,
      darkMode: selectedTheme === 'aurora',
      startingBalance: validBalance,
      hasCompletedOnboarding: true,
    });

    // If user configured a starting account with balance, record it in SQLite.
    // The starting balance only seeds the account's initial balance — it is
    // never written as a transaction, so it can never duplicate later.
    if (accountChoice !== 'skip') {
      try {
        const accType = accountChoice;
        const defaultName =
          accountChoice === 'bank'
            ? 'Primary Bank'
            : accountChoice === 'upi'
            ? 'UPI Wallet'
            : 'Cash in Hand';

        const finalAccName = accountName.trim() || defaultName;

        const existing = (accounts || []).find((a) => a.type === accType);
        if (existing) {
          await AccountRepository.updateAccount(existing.id, {
            name: finalAccName,
            initialBalance: validBalance || 0,
            currency,
          });
        } else {
          await AccountRepository.createAccount({
            name: finalAccName,
            type: accType,
            initialBalance: validBalance || 0,
            balance: validBalance || 0,
            currency,
            isActive: true,
          });
        }
      } catch (err) {
        console.warn('Could not initialize account in SQLite during onboarding:', err);
      }
    }

    try {
      await loadAllData();
    } catch (err) {
      console.warn('Failed to refresh data after onboarding:', err);
    }

    try {
      localStorage.removeItem(DRAFT_KEY_V2);
      localStorage.removeItem(DRAFT_KEY_V1);
    } catch {
      // Best-effort cleanup.
    }
  };

  const filteredCurrencies = SUPPORTED_CURRENCIES.filter(
    (c) =>
      c.code.toLowerCase().includes(currencySearch.toLowerCase()) ||
      c.name.toLowerCase().includes(currencySearch.toLowerCase())
  );

  const MiniBars = ({ dark = false }: { dark?: boolean }) => (
    <div
      aria-hidden="true"
      className={`rounded-lg p-2 space-y-1 ${dark ? 'bg-slate-950' : 'bg-[var(--bg-canvas)]'} border border-[var(--border-subtle)]`}
    >
      <div className={`h-1.5 rounded-full w-3/4 ${dark ? 'bg-white/80' : 'bg-[var(--text-tertiary)]/50'}`} />
      <div className="h-1.5 rounded-full w-1/2 bg-[var(--color-accent)]/70" />
      <div className={`h-1.5 rounded-full w-2/3 ${dark ? 'bg-white/40' : 'bg-[var(--text-tertiary)]/30'}`} />
    </div>
  );

  const FEATURES = [
    { icon: ScanLine, title: t('obFeatOcrT'), desc: t('obFeatOcrD'), mock: <MiniBars /> },
    { icon: Moon, title: t('obFeatDarkT'), desc: t('obFeatDarkD'), mock: <MiniBars dark /> },
    { icon: FileSpreadsheet, title: t('obFeatStmtT'), desc: t('obFeatStmtD'), mock: null },
    { icon: PieChart, title: t('obFeatOverviewT'), desc: t('obFeatOverviewD'), mock: null },
    { icon: Wallet, title: t('obFeatBalanceT'), desc: t('obFeatBalanceD'), mock: null },
    { icon: Tags, title: t('obFeatCatT'), desc: t('obFeatCatD'), mock: null },
    { icon: Fingerprint, title: t('obFeatSecureT'), desc: t('obFeatSecureD'), mock: null },
    { icon: Lock, title: t('obFeatBackupT'), desc: t('obFeatBackupD'), mock: null },
  ];

  const stepMotion = {
    initial: { opacity: 0, y: 10 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -10 },
    transition: { duration: 0.2 },
  };

  const primaryCtaLabel =
    step === 1 ? t('getStarted') : step === TOTAL_STEPS ? t('obEnterNyvessa') : t('continue');
  const primaryDisabled = (step === 6 && name.trim().length === 0) || (step === 14 && !termsAccepted);

  return (
    <MotionConfig reducedMotion="user">
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Nyvessa setup"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[var(--bg-canvas)]"
      // Respect Android status bar and gesture navigation area (edge-to-edge),
      // plus lift above the keyboard when it is open.
      style={{
        paddingTop: 'max(12px, var(--safe-top))',
        paddingBottom: `max(12px, calc(var(--safe-bottom) + ${keyboardInset}px))`,
      }}
    >
      {/* Flowing Nyvessa Dynamic Wave Background */}
      <FlowingWaveBackground step={step} />

      <div className="relative w-full max-w-sm glass-elevated rounded-3xl p-6 sm:p-7 shadow-2xl border border-[var(--border-glass)] overflow-hidden min-h-[min(480px,100%)] max-h-full overflow-y-auto flex flex-col justify-between z-10">
        {/* Continuous progress — a hairline, never "Step N of 15" */}
        {!isTransitioningHome && (
          <div className="space-y-3 mb-2">
            <div
              className="h-[3px] overflow-hidden rounded-full bg-[var(--border-subtle)]"
              role="progressbar"
              aria-valuenow={step}
              aria-valuemin={1}
              aria-valuemax={TOTAL_STEPS}
              aria-label="Onboarding progress"
            >
              <motion.div
                className="h-full rounded-full bg-[var(--color-accent)]"
                initial={false}
                animate={{ width: `${(step / TOTAL_STEPS) * 100}%` }}
                transition={{ duration: 0.3, ease: 'easeOut' }}
              />
            </div>

            <div className="flex items-center justify-between min-h-[44px]">
              {step > 1 ? (
                <button
                  type="button"
                  onClick={handleBack}
                  aria-label={t('back')}
                  className="p-1 -ml-1 text-slate-400 hover:text-slate-900 dark:text-neutral-500 dark:hover:text-white transition-colors cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              ) : (
                <div />
              )}

              {SKIPPABLE_STEPS.has(step) && (
                <button
                  type="button"
                  onClick={handleSkip}
                  className="text-xs font-semibold text-slate-400 hover:text-slate-900 dark:text-neutral-500 dark:hover:text-white transition-colors cursor-pointer min-h-[44px] px-2"
                >
                  {t('skip')}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Story screens */}
        <div className="flex-1 flex flex-col justify-center" aria-live="polite" aria-atomic="true">
          <span className="sr-only">Setting up Nyvessa</span>
          {/* Evolving artwork: logo → identity → money → capture → intelligence → protection → home */}
          {!isTransitioningHome && step !== 1 && (
            <div className="flex justify-center pb-2" aria-hidden>
              <PremiumArtwork
                variant={
                  step <= 3 ? 'identity' : step <= 5 ? 'money' : step <= 7 ? 'capture' : step <= 9 ? 'intelligence' : step <= 13 ? 'protection' : 'story'
                }
                animated={false}
                className="h-16 w-auto opacity-80"
              />
            </div>
          )}
          <AnimatePresence mode="wait">
            {isTransitioningHome ? (
              /* FINAL MORPH — artwork contracts into the Home hero, then home appears */
              <motion.div
                key="transition"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, scale: 0.97 }}
                onAnimationComplete={() => onComplete()}
                className="py-10 flex flex-col items-center justify-center text-center space-y-4"
              >
                <motion.div
                  initial={{ opacity: 0, scale: 1.15 }}
                  animate={{ opacity: 1, scale: 0.9 }}
                  transition={{ duration: 0.7, ease: 'easeOut' }}
                >
                  <PremiumArtwork variant="story" animated={false} className="h-28 w-auto text-[var(--color-accent)]" label="Entering Nyvessa" />
                </motion.div>
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: 0.25, ease: 'easeOut' }}
                  className="space-y-1"
                >
                  <h3 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                    {name.trim() ? t('obReadyTitle', { name: name.trim() }) : t('obReadyFallback')}
                  </h3>
                  <p className="text-[13px] text-[var(--text-secondary)]">
                    Your money space is ready
                  </p>
                </motion.div>
              </motion.div>
            ) : (
              <>
                {/* SCREEN 1 — WELCOME */}
                {step === 1 && (
                  <motion.div key="step1" {...stepMotion} className="space-y-5 py-3">
                    <SharedAxis>
                      <PremiumArtwork variant="onboarding" className="h-32 w-auto text-[var(--color-accent)]" label="Nyvessa introduction artwork" />
                    </SharedAxis>
                    <img
                      src="/brand/nyvessa-wordmark.png"
                      alt="Nyvessa"
                      className="h-7 object-contain mb-4 invert dark:invert-0"
                    />
                    <div className="space-y-2">
                      <h1 className="text-3xl font-extrabold tracking-tight text-[var(--text-primary)] leading-tight">
                        KNOW YOUR<br />MONEY.
                      </h1>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed pt-1">
                        {t('obWelcomeCopy')}
                      </p>
                    </div>
                  </motion.div>
                )}

                {/* SCREEN 2 — FEATURE SHOWCASE (carousel) */}
                {step === 2 && (
                  <motion.div key="step2" {...stepMotion} className="space-y-4 py-2">
                    <div className="space-y-1">
                      <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                        {t('obFeaturesTitle')}
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {t('obFeaturesSub')}
                      </p>
                    </div>
                    <div
                      className="flex gap-2 overflow-x-auto snap-x snap-mandatory pb-2 -mx-1 px-1"
                      role="list"
                      aria-label={t('obFeaturesTitle')}
                    >
                      {FEATURES.map((f, fi) => (
                        <motion.div
                          key={f.title}
                          role="listitem"
                          initial={{ opacity: 0, x: 24 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ duration: 0.25, delay: Math.min(fi * 0.05, 0.3) }}
                          className="snap-start shrink-0 w-[168px] glass-panel-subtle rounded-2xl p-3.5 space-y-2"
                        >
                          <f.icon className="w-5 h-5 text-[var(--color-accent)]" aria-hidden />
                          <div className="text-xs font-bold text-[var(--text-primary)]">{f.title}</div>
                          <div className="text-[11px] text-[var(--text-secondary)] leading-snug">{f.desc}</div>
                          {f.mock}
                        </motion.div>
                      ))}
                    </div>
                  </motion.div>
                )}

                {/* SCREEN 3 — CAPTURE DEMO (staged illustration, never stored) */}
                {step === 3 && (
                  <motion.div key="step3" {...stepMotion} className="space-y-4 py-2">
                    <div className="space-y-1">
                      <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                        {t('obOcrTitle')}
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        {t('obOcrCopy')}
                      </p>
                    </div>
                    <StaggerChildren className="rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-3.5 space-y-2.5" stagger={0.22}>
                      <StaggerItem>
                        <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-2.5 font-mono text-[11px] text-[var(--text-secondary)] leading-relaxed" aria-hidden="true">
                          SWIGGY ··· 4123<br />Total ₹349.00<br />UPI · 12 Aug
                        </div>
                      </StaggerItem>
                      <StaggerItem>
                        <div className="flex justify-center" aria-hidden="true">
                          <MoveRight className="w-4 h-4 text-[var(--color-accent)]" />
                        </div>
                      </StaggerItem>
                      <StaggerItem>
                        <div className="flex flex-wrap gap-1.5" aria-hidden="true">
                          {['₹349', 'Swiggy', '12 Aug', 'UPI'].map((chip) => (
                            <span key={chip} className="px-2 py-1 rounded-lg bg-[var(--color-accent-muted)] text-[var(--color-accent)] text-[11px] font-bold">
                              {chip}
                            </span>
                          ))}
                        </div>
                      </StaggerItem>
                      <StaggerItem>
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          <Check className="w-3.5 h-3.5" aria-hidden />
                          <span>You review before anything saves</span>
                        </div>
                      </StaggerItem>
                    </StaggerChildren>
                    <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed flex items-start gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 mt-0.5 shrink-0 text-emerald-500" />
                      {t('obOcrTrust')}
                    </p>
                  </motion.div>
                )}

                {/* SCREEN 4 — STATEMENT + INTELLIGENCE DEMO (illustration only) */}
                {step === 4 && (
                  <motion.div key="step4" {...stepMotion} className="space-y-4 py-2">
                    <div className="space-y-1">
                      <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                        {t('obStmtTitle')}
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        {t('obStmtCopy')}
                      </p>
                    </div>
                    <div className="rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-3.5 space-y-2" aria-hidden="true">
                      {[
                        { k: 'Statement', v: 'HDFC · Aug' },
                        { k: 'Detected', v: '184 transactions' },
                        { k: 'Duplicates', v: '12 flagged' },
                        { k: 'Review', v: 'you approve' },
                      ].map((row, i) => (
                        <div key={row.k} className="flex items-center gap-2.5">
                          <span className="w-5 h-5 rounded-full bg-[var(--color-accent-muted)] text-[var(--color-accent)] text-[10px] font-bold flex items-center justify-center shrink-0">
                            {i + 1}
                          </span>
                          <span className="text-[11px] text-[var(--text-secondary)]">{row.k}</span>
                          <span className="ml-auto text-[11px] font-bold text-[var(--text-primary)]">{row.v}</span>
                        </div>
                      ))}
                    </div>
                    {/* Intelligence coda — three concepts appearing in sequence, no fake values */}
                    <StaggerChildren className="space-y-1.5" stagger={0.3}>
                      {['Pattern found', 'Recurring payment found', 'Insight ready'].map((line) => (
                        <StaggerItem key={line}>
                          <div className="flex items-center gap-2 rounded-2xl bg-[var(--color-accent-muted)] px-3 py-2" aria-hidden="true">
                            <Sparkles className="w-3.5 h-3.5 text-[var(--color-accent)]" />
                            <span className="text-[11px] font-bold text-[var(--text-primary)]">{line}</span>
                          </div>
                        </StaggerItem>
                      ))}
                    </StaggerChildren>
                  </motion.div>
                )}

                {/* SCREEN 5 — PRIVACY */}
                {step === 5 && (
                  <motion.div key="step5" {...stepMotion} className="space-y-4 py-2">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center border border-emerald-500/20">
                      <Lock className="w-6 h-6 stroke-[2.2]" />
                    </div>
                    <div className="space-y-1">
                      <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                        {t('obPrivacyTitle')}
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        {t('obPrivacyCopy')}
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      {[t('obPrivacyLocal'), t('obPrivacyOcr'), t('obPrivacyBackup'), t('obPrivacyCloud')].map((line) => (
                        <div key={line} className="flex items-start gap-2 text-xs text-[var(--text-primary)]">
                          <Check className="w-3.5 h-3.5 mt-0.5 shrink-0 text-emerald-500" aria-hidden />
                          <span className="font-medium">{line}</span>
                        </div>
                      ))}
                    </div>
                  </motion.div>
                )}

                {/* SCREEN 6 — PROFILE (name required, bio optional) */}
                {step === 6 && (
                  <motion.div key="step6" {...stepMotion} className="space-y-4 py-2">
                    <div className="space-y-1">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-tertiary)]">
                        Personalize
                      </div>
                      <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                        {t('obProfileTitle')}
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {t('obProfileSub')}
                      </p>
                    </div>
                    <div className="space-y-2.5">
                      <input
                        type="text"
                        inputMode="text"
                        enterKeyHint="next"
                        autoCapitalize="words"
                        autoCorrect="on"
                        spellCheck={true}
                        aria-label={t('obNamePh')}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder={t('obNamePh')}
                        autoFocus
                        className="w-full px-4 py-3.5 rounded-2xl bg-[var(--bg-surface-2)] border border-[var(--border-glass)] text-sm font-semibold text-[var(--text-primary)] focus:outline-none focus:border-[var(--color-accent)] transition-all placeholder:text-[var(--text-tertiary)]"
                      />
                      <input
                        type="text"
                        inputMode="text"
                        enterKeyHint="next"
                        autoCapitalize="sentences"
                        autoCorrect="on"
                        spellCheck={true}
                        aria-label={t('obBioPh')}
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder={t('obBioPh')}
                        className="w-full px-4 py-3 rounded-2xl bg-[var(--bg-surface-2)] border border-[var(--border-glass)] text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:border-[var(--color-accent)] transition-all placeholder:text-[var(--text-tertiary)]"
                      />
                    </div>
                    {name.trim() && (
                      <div className="flex items-center gap-2.5 pt-1" aria-hidden="true">
                        <span className="w-9 h-9 rounded-xl glass-panel-subtle flex items-center justify-center overflow-hidden shrink-0">
                          {getCurrentAvatarRender()}
                        </span>
                        <span className="text-xs font-semibold text-[var(--text-secondary)]">
                          {name.trim()}
                        </span>
                      </div>
                    )}
                  </motion.div>
                )}

                {/* SCREEN 7 — PFP */}
                {step === 7 && (
                  <motion.div key="step7" {...stepMotion} className="space-y-4 py-1">
                    <div className="space-y-1">
                      <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                        {t('obPfpTitle')}
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {t('obPfpSub')}
                      </p>
                    </div>
                    <div className="flex flex-col items-center justify-center pt-1">
                      <div className="relative">
                        <div className="w-24 h-24 rounded-full glass-card flex items-center justify-center shadow-lg overflow-hidden border-2 border-[var(--border-glass)]">
                          {getCurrentAvatarRender()}
                        </div>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          aria-label={t('obChoosePhoto')}
                          className="absolute -bottom-1 -right-1 p-2.5 rounded-2xl bg-[var(--text-primary)] text-[var(--bg-canvas)] shadow-md hover:scale-105 active:scale-95 transition-all cursor-pointer"
                        >
                          <Camera className="w-4 h-4" />
                        </button>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handlePhotoUpload}
                          className="hidden"
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="py-2 px-3.5 rounded-xl glass-panel-subtle text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5 hover:bg-slate-200/50 dark:hover:bg-white/10 cursor-pointer min-h-[44px]"
                      >
                        <ImageIcon className="w-3.5 h-3.5" aria-hidden />
                        <span>{t('obChoosePhoto')}</span>
                      </button>
                    </div>
                    <div className="space-y-1.5 pt-1">
                      <div className="text-[11px] font-bold text-[var(--text-tertiary)] uppercase tracking-wider">
                        {t('obOrCharacter')}
                      </div>
                      <div className="grid grid-cols-6 gap-2 pt-1">
                        {CHARACTER_AVATARS.map((char) => {
                          const isSelected = selectedCharacterId === char.id;
                          return (
                            <button
                              key={char.id}
                              type="button"
                              onClick={() => handleSelectCharacter(char.id)}
                              aria-pressed={isSelected}
                              aria-label={char.name}
                              className={`p-1.5 rounded-2xl flex items-center justify-center transition-all cursor-pointer min-h-[44px] ${
                                isSelected
                                  ? 'bg-[var(--text-primary)] scale-110 shadow-md ring-2 ring-[var(--color-accent)]'
                                  : 'glass-panel-subtle hover:bg-slate-200/50 dark:hover:bg-white/10'
                              }`}
                            >
                              <div
                                className="w-7 h-7"
                                aria-hidden="true"
                                dangerouslySetInnerHTML={{ __html: char.svg }}
                              />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* SCREEN 8 — CURRENCY */}
                {step === 8 && (
                  <motion.div key="step8" {...stepMotion} className="space-y-4 py-2">
                    <div className="space-y-1">
                      <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                        {t('obCurrencyTitle')}
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {t('obCurrencySub')}
                      </p>
                    </div>
                    <div className="p-4 rounded-3xl glass-card flex items-center justify-between border border-[var(--border-glass)]">
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-xl font-bold text-[var(--text-primary)]">
                          {currency}
                        </div>
                        <div className="text-xs text-[var(--text-secondary)] truncate">
                          {SUPPORTED_CURRENCIES.find((c) => c.code === currency)?.name || 'Currency'}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--text-tertiary)] pt-1">
                          {formatCurrencyAmount(124500, currency)}
                        </div>
                      </div>
                      <div className="w-12 h-12 rounded-2xl bg-[var(--text-primary)] text-[var(--bg-canvas)] flex items-center justify-center text-xl font-mono font-bold shadow-md shrink-0" aria-hidden>
                        {currencySymbol}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsCurrencySheetOpen(true)}
                      className="w-full py-3 px-4 rounded-2xl glass-panel-subtle flex items-center justify-between text-xs font-semibold text-[var(--text-primary)] hover:bg-slate-200/50 dark:hover:bg-white/10 cursor-pointer min-h-[48px]"
                    >
                      <span>Change Currency</span>
                      <ChevronRight className="w-4 h-4 text-[var(--text-tertiary)]" aria-hidden />
                    </button>
                  </motion.div>
                )}

                {/* SCREEN 9 — STARTING BALANCE (optional) */}
                {step === 9 && (
                  <motion.div key="step9" {...stepMotion} className="space-y-4 py-2">
                    <div className="space-y-1">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-tertiary)]">
                        Optional
                      </div>
                      <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                        {t('obBalanceTitle')}
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        {t('obBalanceExplain')}
                      </p>
                    </div>
                    <div className="pt-1 relative">
                      <div className="absolute left-4 top-1/2 -translate-y-1/2 text-xl font-mono font-bold text-[var(--text-tertiary)]" aria-hidden>
                        {currencySymbol}
                      </div>
                      <input
                        type="text"
                        inputMode="decimal"
                        enterKeyHint="next"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        aria-label="Starting balance amount"
                        value={startingBalance}
                        onChange={(e) => setStartingBalance(e.target.value)}
                        placeholder="0"
                        className="w-full pl-11 pr-4 py-3.5 rounded-2xl bg-[var(--bg-surface-2)] border border-[var(--border-glass)] text-xl font-mono font-bold text-[var(--text-primary)] focus:outline-none focus:border-[var(--color-accent)] transition-all placeholder:text-[var(--text-tertiary)]"
                      />
                    </div>
                  </motion.div>
                )}

                {/* SCREEN 10 — FIRST ACCOUNT (optional) */}
                {step === 10 && (
                  <motion.div key="step10" {...stepMotion} className="space-y-3 py-1">
                    <div className="space-y-1">
                      <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                        {t('obAccountTitle')}
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {t('obAccountSub')}
                      </p>
                    </div>
                    <div className="space-y-2 pt-1" role="radiogroup" aria-label={t('obAccountTitle')}>
                      {[
                        { id: 'bank' as const, label: 'Bank account', icon: Building2 },
                        { id: 'upi' as const, label: 'UPI-linked account', icon: Wallet },
                        { id: 'cash' as const, label: 'Cash wallet', icon: Wallet },
                        { id: 'skip' as const, label: t('skip'), icon: X },
                      ].map((item) => {
                        const isSelected = accountChoice === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            onClick={() => {
                              triggerHaptic('selection');
                              setAccountChoice(item.id);
                            }}
                            className={`w-full p-3 rounded-2xl flex items-center justify-between text-left transition-all cursor-pointer min-h-[52px] ${
                              isSelected
                                ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] shadow-md font-bold'
                                : 'glass-panel-subtle hover:bg-slate-200/60 dark:hover:bg-white/[0.04]'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <item.icon className="w-4 h-4" aria-hidden />
                              <span className="text-xs font-semibold">{item.label}</span>
                            </div>
                            {isSelected && <Check className="w-4 h-4" aria-hidden />}
                          </button>
                        );
                      })}
                    </div>
                    {accountChoice !== 'skip' && (
                      <input
                        type="text"
                        inputMode="text"
                        enterKeyHint="done"
                        autoCapitalize="words"
                        autoCorrect="off"
                        spellCheck={false}
                        aria-label="Account nickname (optional)"
                        value={accountName}
                        onChange={(e) => setAccountName(e.target.value)}
                        placeholder="Nickname (optional)"
                        className="w-full px-4 py-3 rounded-2xl bg-[var(--bg-surface-2)] border border-[var(--border-glass)] text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:border-[var(--color-accent)] transition-all placeholder:text-[var(--text-tertiary)]"
                      />
                    )}
                  </motion.div>
                )}

                {/* SCREEN 11 — SECURITY (optional) */}
                {step === 11 && (
                  <motion.div key="step11" {...stepMotion} className="space-y-4 py-2">
                    <div className="space-y-1">
                      <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                        {t('obSecurityTitle')}
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {t('obSecuritySub')}
                      </p>
                    </div>
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => setIsPinSetupOpen(true)}
                        className="w-full p-3.5 rounded-2xl glass-panel-subtle flex items-center gap-3 text-left cursor-pointer min-h-[60px] active:bg-[var(--bg-surface-2)] transition-colors"
                      >
                        <span className="w-10 h-10 rounded-2xl bg-[var(--bg-surface-2)] flex items-center justify-center shrink-0" aria-hidden>
                          <KeyRound className="w-4 h-4 text-[var(--text-secondary)]" />
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm font-bold text-[var(--text-primary)]">
                            {pinDone ? 'PIN is set' : t('obSetupPin')}
                          </span>
                          <span className="block text-[11px] text-[var(--text-secondary)] mt-0.5">
                            4-digit lock for opening NYVESSA
                          </span>
                        </span>
                        {pinDone
                          ? <Check className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden />
                          : <ChevronRight className="w-4 h-4 text-[var(--text-tertiary)] shrink-0" aria-hidden />}
                      </button>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={screenPrivacy}
                        aria-label={t('obScreenPrivacy')}
                        onClick={() => void handleToggleScreenPrivacy(!screenPrivacy)}
                        className="w-full p-3.5 rounded-2xl glass-panel-subtle flex items-center gap-3 text-left cursor-pointer min-h-[60px] active:bg-[var(--bg-surface-2)] transition-colors"
                      >
                        <span className="w-10 h-10 rounded-2xl bg-[var(--bg-surface-2)] flex items-center justify-center shrink-0" aria-hidden>
                          <EyeOff className="w-4 h-4 text-[var(--text-secondary)]" />
                        </span>
                        <span className="flex-1 min-w-0 text-sm font-bold text-[var(--text-primary)]">
                          {t('obScreenPrivacy')}
                        </span>
                        <span
                          aria-hidden="true"
                          className={`w-11 h-6 rounded-full p-0.5 flex items-center shrink-0 transition-colors ${screenPrivacy ? 'bg-[var(--color-accent)] justify-end' : 'bg-slate-300 dark:bg-white/15 justify-start'}`}
                        >
                          <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
                        </span>
                      </button>
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)] flex items-start gap-1.5">
                      <Fingerprint className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden />
                      {t('obBioLater')}
                    </p>
                  </motion.div>
                )}

                {/* SCREEN 12 — PERMISSIONS (prepare; request only opted-in) */}
                {step === 12 && (
                  <motion.div key="step12" {...stepMotion} className="space-y-4 py-2">
                    <div className="space-y-1">
                      <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                        {t('obPermTitle')}
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {t('obPermSub')}
                      </p>
                    </div>
                    <div className="space-y-2">
                      <div className="p-3.5 rounded-2xl glass-panel-subtle flex items-center gap-3 min-h-[60px]">
                        <span className="w-10 h-10 rounded-2xl bg-[var(--bg-surface-2)] flex items-center justify-center shrink-0" aria-hidden>
                          <Camera className="w-4 h-4 text-[var(--text-secondary)]" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-bold text-[var(--text-primary)]">{t('obPermCameraT')}</span>
                          <span className="block text-[11px] text-[var(--text-secondary)] mt-0.5">{t('obPermCameraD')}</span>
                        </span>
                      </div>
                      <div className="p-3.5 rounded-2xl glass-panel-subtle flex items-center gap-3 min-h-[60px]">
                        <span className="w-10 h-10 rounded-2xl bg-[var(--bg-surface-2)] flex items-center justify-center shrink-0" aria-hidden>
                          <Images className="w-4 h-4 text-[var(--text-secondary)]" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-bold text-[var(--text-primary)]">{t('obPermPhotosT')}</span>
                          <span className="block text-[11px] text-[var(--text-secondary)] mt-0.5">{t('obPermPhotosD')}</span>
                        </span>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={wantsNotifications}
                        aria-label={t('obPermNotifT')}
                        onClick={() => {
                          triggerHaptic('selection');
                          setWantsNotifications((v) => !v);
                        }}
                        className="w-full p-3.5 rounded-2xl glass-panel-subtle flex items-center gap-3 text-left cursor-pointer min-h-[60px] active:bg-[var(--bg-surface-2)] transition-colors"
                      >
                        <span className="w-10 h-10 rounded-2xl bg-[var(--bg-surface-2)] flex items-center justify-center shrink-0" aria-hidden>
                          <Bell className="w-4 h-4 text-[var(--text-secondary)]" />
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm font-bold text-[var(--text-primary)]">{t('obPermNotifT')}</span>
                          <span className="block text-[11px] text-[var(--text-secondary)] mt-0.5">{t('obPermNotifD')}</span>
                        </span>
                        <span
                          aria-hidden="true"
                          className={`w-11 h-6 rounded-full p-0.5 flex items-center shrink-0 transition-colors ${wantsNotifications ? 'bg-[var(--color-accent)] justify-end' : 'bg-slate-300 dark:bg-white/15 justify-start'}`}
                        >
                          <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
                        </span>
                      </button>
                    </div>
                  </motion.div>
                )}

                {/* SCREEN 13 — NOTIFICATIONS */}
                {step === 13 && (
                  <motion.div key="step13" {...stepMotion} className="space-y-4 py-2">
                    <div className="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center border border-amber-500/20">
                      <Bell className="w-6 h-6 stroke-[2.2]" />
                    </div>
                    <div className="space-y-1">
                      <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                        {t('obNotifTitle')}
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        {t('obNotifCopy')}
                      </p>
                    </div>
                    <div className="space-y-1.5" aria-label="Example reminders">
                      {['Weekend spends 2x faster. Set a soft limit?', 'Refund landed? Pretend it never came. Save it.'].map((ex) => (
                        <div key={ex} className="p-3 rounded-2xl glass-panel-subtle text-[11px] text-[var(--text-secondary)] leading-snug" aria-hidden="true">
                          <span className="text-[9px] font-bold uppercase tracking-wider text-[var(--text-tertiary)] block mb-1">Example</span>
                          {ex}
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleEnableNotifications()}
                      className="w-full py-3 px-4 rounded-2xl bg-[var(--text-primary)] text-[var(--bg-canvas)] font-bold text-xs flex items-center justify-center gap-2 cursor-pointer min-h-[48px] active:scale-[0.99] transition-transform"
                    >
                      <Bell className="w-3.5 h-3.5" aria-hidden />
                      <span>{t('obEnableReminders')}</span>
                    </button>
                  </motion.div>
                )}

                {/* SCREEN 14 — TERMS */}
                {step === 14 && (
                  <motion.div key="step14" {...stepMotion} className="space-y-4 py-2">
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-white/10 text-[var(--text-primary)] flex items-center justify-center">
                      <ShieldCheck className="w-6 h-6 stroke-[2.2]" />
                    </div>
                    <div className="space-y-2">
                      <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
                        Privacy & Terms
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        Your data stays on this device. Optional backups go only to your own Google Drive.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={termsAccepted}
                      onClick={() => {
                        triggerHaptic('selection');
                        setTermsAccepted((v) => !v);
                      }}
                      className={`w-full min-h-[52px] py-3 px-3.5 rounded-2xl flex items-center gap-3 text-left transition-all cursor-pointer select-none border ${
                        termsAccepted
                          ? 'bg-emerald-500/10 border-emerald-500/40'
                          : 'glass-panel-subtle border-[var(--border-glass)] active:bg-slate-200/60 dark:active:bg-white/[0.08]'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-6 h-6 rounded-lg shrink-0 flex items-center justify-center border-2 transition-all duration-150 ${
                          termsAccepted
                            ? 'bg-emerald-500 border-emerald-500 shadow-sm'
                            : 'bg-transparent border-slate-300 dark:border-neutral-500'
                        }`}
                      >
                        {termsAccepted && (
                          <Check className="w-4 h-4 text-white stroke-[3.5]" />
                        )}
                      </span>
                      <span className="text-xs leading-snug text-[var(--text-primary)]">
                        I agree to the Terms of Use and acknowledge the Privacy Policy.
                      </span>
                    </button>
                    <div className="space-y-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setViewingLegalDoc('terms')}
                        className="w-full py-2.5 px-3 rounded-xl glass-panel-subtle flex items-center justify-between text-xs font-semibold text-[var(--text-primary)] hover:bg-slate-200/50 dark:hover:bg-white/5 cursor-pointer min-h-[44px]"
                      >
                        <span>Terms of Use</span>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400" aria-hidden />
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewingLegalDoc('privacy')}
                        className="w-full py-2.5 px-3 rounded-xl glass-panel-subtle flex items-center justify-between text-xs font-semibold text-[var(--text-primary)] hover:bg-slate-200/50 dark:hover:bg-white/5 cursor-pointer min-h-[44px]"
                      >
                        <span>Privacy Policy</span>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400" aria-hidden />
                      </button>
                    </div>
                  </motion.div>
                )}

                {/* SCREEN 15 — READY */}
                {step === 15 && (
                  <motion.div key="step15" {...stepMotion} className="space-y-5 py-4 text-center">
                    <div className="mx-auto w-16 h-16 rounded-3xl bg-[var(--color-accent-muted)] text-[var(--text-primary)] flex items-center justify-center border border-[var(--color-accent)]/30 shadow-lg">
                      <Sparkles className="w-8 h-8" />
                    </div>
                    <div className="space-y-2">
                      <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                        {name.trim() ? t('obReadyTitle', { name: name.trim() }) : t('obReadyFallback')}
                      </h2>
                      <div className="space-y-0.5 pt-1">
                        <p className="text-sm font-semibold text-[var(--text-primary)]">{t('obReadyA')}</p>
                        <p className="text-sm font-semibold text-[var(--text-primary)]">{t('obReadyB')}</p>
                        <p className="text-sm font-semibold text-[var(--color-accent)]">{t('obReadyC')}</p>
                      </div>
                    </div>
                  </motion.div>
                )}
              </>
            )}
          </AnimatePresence>
        </div>

        {/* Actions */}
        {!isTransitioningHome && (
          <div className="pt-4 space-y-2">
            <button
              type="button"
              onClick={handleNext}
              disabled={primaryDisabled}
              className="w-full py-3.5 px-4 rounded-2xl bg-[var(--text-primary)] text-[var(--bg-canvas)] font-bold text-xs flex items-center justify-center gap-2 shadow-lg active:scale-[0.99] transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100 min-h-[52px]"
            >
              <span>{primaryCtaLabel}</span>
              <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden />
            </button>
            {step === 1 && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setCameFromWelcome(true);
                  setStep(5);
                }}
                className="w-full py-2.5 rounded-2xl text-xs font-semibold text-[var(--text-secondary)] active:bg-[var(--bg-surface-2)] transition-colors cursor-pointer min-h-[44px]"
              >
                {t('obPrivacyFirst')}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Currency Selection Bottom Sheet */}
      {isCurrencySheetOpen && (
        <div
          className="fixed inset-0 z-dialog flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/80 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-label="Select currency"
          // IME lift: single subtraction via keyboardInset — never with a
          // viewport-derived max-height (Phase 8: no double subtraction).
          style={{
            paddingTop: 'max(0px, var(--safe-top))',
            paddingBottom: `max(0px, calc(var(--safe-bottom) + ${keyboardInset}px))`,
          }}
        >
          <div className="w-full max-w-sm glass-elevated rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl border border-[var(--border-glass)] space-y-4 max-h-full min-h-0 flex flex-col">
            <div className="flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  Select Currency
                </h3>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Choose your primary currency
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCurrencySheetOpen(false)}
                aria-label={t('close')}
                className="p-1 rounded-xl glass-panel-subtle text-slate-400 hover:text-white cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
              <input
                type="text"
                inputMode="search"
                enterKeyHint="search"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                aria-label="Search currencies"
                value={currencySearch}
                onChange={(e) => setCurrencySearch(e.target.value)}
                placeholder="Search currency..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--bg-surface-2)] text-xs text-[var(--text-primary)] focus:outline-none border border-[var(--border-glass)]"
              />
            </div>

            <div className="overflow-y-auto space-y-1.5 pr-1 flex-1 max-h-60">
              {filteredCurrencies.map((c) => {
                const isSelected = currency === c.code;
                return (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setCurrency(c.code);
                      setCurrencySymbol(c.symbol);
                      setIsCurrencySheetOpen(false);
                    }}
                    className={`w-full p-3 rounded-2xl flex items-center justify-between text-left transition-all cursor-pointer min-h-[52px] ${
                      isSelected
                        ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] font-bold'
                        : 'glass-panel-subtle hover:bg-slate-200/50 dark:hover:bg-white/10'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold">{c.code}</div>
                      <div className={`text-[11px] truncate ${isSelected ? 'opacity-80' : 'text-[var(--text-secondary)]'}`}>
                        {c.name}
                      </div>
                    </div>
                    <span className="text-base font-mono font-bold shrink-0" aria-hidden>{c.symbol}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Embedded Legal Document Viewer Modal */}
      {viewingLegalDoc && (
        <div
          className="fixed inset-0 z-dialog flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xl overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={viewingLegalDoc === 'terms' ? 'Terms of Use' : 'Privacy Policy'}
          style={{ paddingTop: 'max(16px, var(--safe-top))', paddingBottom: 'max(16px, var(--safe-bottom))' }}
        >
          <div className="relative w-full max-w-md my-auto glass-elevated rounded-3xl p-6 shadow-2xl border border-white/10 space-y-4 max-h-full flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-neutral-100">
                {viewingLegalDoc === 'terms' ? 'Terms of Use' : 'Privacy Policy'}
              </h3>
              <button
                type="button"
                onClick={() => setViewingLegalDoc(null)}
                aria-label={t('close')}
                className="p-1 rounded-lg text-slate-400 hover:text-white transition-colors cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto pr-1 text-xs text-slate-600 dark:text-neutral-300 leading-relaxed space-y-3">
              <p className="text-[11px] text-slate-400 dark:text-neutral-500 font-medium">
                Effective date: 1 September 2026 · Beta review draft · Support: {APP_CONFIG.APP_SUPPORT_EMAIL}
              </p>
              {viewingLegalDoc === 'terms' ? (
                <>
                  <p><strong>1. The Product:</strong> {APP_CONFIG.APP_NAME} (Beta v{APP_CONFIG.APP_VERSION}) is an offline-first personal finance application developed by {APP_CONFIG.APP_COMPANY_NAME}. All core processing occurs directly on your device.</p>
                  <p><strong>2. Beta Software:</strong> This is a beta release. Features may change, and errors may occur. Do not rely on {APP_CONFIG.APP_NAME} as your sole record of financial activity.</p>
                  <p><strong>3. Your Responsibility:</strong> You are responsible for safeguarding device PINs, biometrics, and backup passphrases. We do not store or recover passphrases. Losing a backup passphrase means the encrypted backup cannot be restored.</p>
                  <p><strong>4. Optional Google Drive Backup:</strong> If you connect Google Drive, backups are encrypted on this device before upload and stored in your own Google Drive. Google's handling of that file is governed by Google's own terms and privacy policy.</p>
                  <p><strong>5. Third-Party Services:</strong> We do not guarantee the availability of any third-party remote services (like Google Drive), which may change or become unavailable.</p>
                  <p><strong>6. Informational Only:</strong> Financial analytics and summaries are informational calculations based on data you enter or import. Nothing here is financial, legal, or tax advice.</p>
                  <p><strong>7. Contact:</strong> Questions about these terms: {APP_CONFIG.APP_SUPPORT_EMAIL}</p>
                </>
              ) : (
                <>
                  <p><strong>1. What Stays Local:</strong> {APP_CONFIG.APP_NAME} does not transmit your transactions, accounts, receipt images, or financial balances to {APP_CONFIG.APP_COMPANY_NAME} or any server. Financial data is stored in local SQLite inside your device sandbox.</p>
                  <p><strong>2. Local Profile Data:</strong> Your name, bio, avatar, and preferences are stored locally on the device only.</p>
                  <p><strong>3. OCR:</strong> Receipt text recognition runs on-device (ML Kit). Receipt images and text are not uploaded anywhere.</p>
                  <p><strong>4. Optional Google Drive Backup:</strong> Only if you connect your own Google account: an encrypted backup file (AES-256-GCM, encrypted on this device with your passphrase) is uploaded to your Google Drive. We never see the file contents or your passphrase. Google receives your sign-in and may process the upload per its own policies.</p>
                  <p><strong>5. Permissions:</strong> The app uses the network only for the optional Drive backup. Biometric/PIN unlock and camera/storage access happen locally.</p>
                  <p><strong>6. No Absolute Security:</strong> We apply strong encryption and device-level protections, but no software can promise absolute security. Use a strong passphrase and keep your device secure.</p>
                  <p><strong>7. Contact:</strong> Privacy questions: {APP_CONFIG.APP_SUPPORT_EMAIL}</p>
                </>
              )}
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => setViewingLegalDoc(null)}
                className="w-full py-2.5 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] font-bold text-xs cursor-pointer min-h-[44px]"
              >
                {t('close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Profile Photo Cropper Modal */}
      <PhotoCropperModal
        isOpen={isCropperOpen}
        imageSrc={rawPhotoToCrop}
        onClose={() => setIsCropperOpen(false)}
        onCropComplete={handleCropComplete}
      />

      {/* PIN Setup (security step) */}
      <PinSetupModal
        isOpen={isPinSetupOpen}
        onClose={() => setIsPinSetupOpen(false)}
        onSuccess={() => {
          setPinDone(true);
          setIsPinSetupOpen(false);
        }}
      />
    </div>
    </MotionConfig>
  );
};
