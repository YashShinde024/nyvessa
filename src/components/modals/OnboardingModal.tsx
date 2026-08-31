import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Sparkles,
  ArrowRight,
  ArrowLeft,
  Check,
  Lock,
  Camera,
  User,
  Wallet,
  ShieldCheck,
  ChevronRight,
  Building2,
  X,
  Search,
  Layers,
  Image as ImageIcon,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useTransactionStore } from '../../store/useTransactionStore';
import { AccountRepository } from '../../database/repositories/AccountRepository';
import { triggerHaptic } from '../../utils/haptics';
import { APP_CONFIG } from '../../constants/appConfig';
import { PhotoCropperModal } from '../ui/PhotoCropperModal';
import { CHARACTER_AVATARS, NEUTRAL_AVATAR_PLACEHOLDER } from '../../constants/characterAvatars';
import { SUPPORTED_CURRENCIES, formatCurrencyAmount } from '../../constants/currencies';
import { AppTheme } from '../../types';
import { FlowingWaveBackground } from '../ui/FlowingWaveBackground';
import { useTranslation } from '../../i18n/useTranslation';

interface OnboardingModalProps {
  isOpen: boolean;
  onComplete: () => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({ isOpen, onComplete }) => {
  const { t } = useTranslation();
  const { settings, updateSettings, applyTheme } = useAppStore();
  const { accounts, loadAllData } = useTransactionStore();

  const [step, setStep] = useState<number>(1);
  const [isTransitioningHome, setIsTransitioningHome] = useState(false);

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

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const totalSteps = 10;

  const handleNext = () => {
    triggerHaptic('light');
    // Terms gate: onboarding must not advance past the legal step without
    // an explicit user acceptance. No auto-check, no faked acceptance.
    if (step === totalSteps && !termsAccepted) {
      triggerHaptic('error');
      return;
    }
    if (step < totalSteps) {
      setStep(step + 1);
    } else {
      handleFinalize();
    }
  };

  const handleBack = () => {
    triggerHaptic('light');
    if (step > 1) {
      setStep(step - 1);
    }
  };

  const handleSkip = () => {
    triggerHaptic('light');
    if (step < totalSteps) {
      setStep(step + 1);
    } else {
      handleFinalize();
    }
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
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
    setCustomPhoto(croppedDataUrl);
    setSelectedCharacterId(null);
    setIsCropperOpen(false);
    triggerHaptic('success');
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

  const handleFinalize = async () => {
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

    // If user configured a starting account with balance, record it in SQLite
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

  };

  const filteredCurrencies = SUPPORTED_CURRENCIES.filter(
    (c) =>
      c.code.toLowerCase().includes(currencySearch.toLowerCase()) ||
      c.name.toLowerCase().includes(currencySearch.toLowerCase())
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[var(--bg-canvas)]/95 backdrop-blur-3xl transition-all duration-300"
      // Respect Android status bar and gesture navigation area (edge-to-edge)
      style={{ paddingTop: 'max(12px, var(--safe-top))', paddingBottom: 'max(12px, var(--safe-bottom))' }}
    >
      {/* Flowing Nyvessa Dynamic Wave Background */}
      <FlowingWaveBackground step={step} />

      <div className="relative w-full max-w-sm glass-elevated rounded-3xl p-6 sm:p-7 shadow-2xl border border-[var(--border-glass)] overflow-hidden min-h-[480px] flex flex-col justify-between z-10">
        {/* Subtle Top Environmental Progress Line */}
        {!isTransitioningHome && (
          <div className="space-y-3 mb-2">
            <div className="w-full h-1 bg-[var(--border-subtle)] rounded-full overflow-hidden">
              <div
                className="h-full bg-[var(--text-primary)] transition-all duration-500 ease-out"
                style={{ width: `${(step / totalSteps) * 100}%` }}
              />
            </div>

            <div className="flex items-center justify-between">
              {step > 1 ? (
                <button
                  type="button"
                  onClick={handleBack}
                  className="p-1 -ml-1 text-slate-400 hover:text-slate-900 dark:text-neutral-500 dark:hover:text-white transition-colors cursor-pointer"
                  title="Back"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              ) : (
                <div />
              )}

              {step > 1 && step < totalSteps && (
                <button
                  type="button"
                  onClick={handleSkip}
                  className="text-xs font-semibold text-slate-400 hover:text-slate-900 dark:text-neutral-500 dark:hover:text-white transition-colors cursor-pointer"
                >
                  Skip
                </button>
              )}
            </div>
          </div>
        )}

        {/* Dynamic Multi-Step Screens */}
        <div className="flex-1 flex flex-col justify-center">
          <AnimatePresence mode="wait">
            {/* FINAL TRANSITION MOMENT */}
            {isTransitioningHome ? (
              <motion.div
                key="transition"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                onAnimationComplete={() => onComplete()}
                className="py-12 flex flex-col items-center justify-center text-center space-y-4"
              >
                <div className="w-16 h-16 rounded-3xl bg-[var(--color-accent-muted)] text-[var(--text-primary)] flex items-center justify-center border border-[var(--color-accent)]/30 shadow-lg">
                  <Sparkles className="w-8 h-8" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                    You're ready.
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {name ? `Welcome to your space, ${name}.` : 'Your space is set up.'}
                  </p>
                </div>
              </motion.div>
            ) : (
              <>
                {/* SCREEN 1 — PRODUCT ARRIVAL */}
                {step === 1 && (
                  <motion.div
                    key="step1"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-5 py-3"
                  >
                    <img
                      src="/brand/nyvessa-wordmark.png"
                      alt="Nyvessa"
                      className="h-7 object-contain mb-4 invert dark:invert-0"
                    />

                    <div className="space-y-2">
                      <h1 className="text-3xl font-extrabold tracking-tight text-[var(--text-primary)] leading-tight">
                        KNOW YOUR<br/>MONEY.
                      </h1>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed pt-1">
                        A private financial companion that lives on your device. Fast, calm, and 100% offline-first.
                      </p>
                    </div>
                  </motion.div>
                )}

                {/* SCREEN 2 — PRIVACY */}
                {step === 2 && (
                  <motion.div
                    key="step2"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-5 py-3"
                  >
                    <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center border border-emerald-500/20">
                      <Lock className="w-6 h-6 stroke-[2.2]" />
                    </div>

                    <div className="space-y-2">
                      <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                        Private by default.
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        Your core financial data stays on this device.<br />
                        No account is required to use the core product.
                      </p>
                    </div>
                  </motion.div>
                )}

                {/* SCREEN 3 — MAKE IT YOURS (NAME) */}
                {step === 3 && (
                  <motion.div
                    key="step3"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-5 py-3"
                  >
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-tertiary)]">
                        Personalize
                      </div>
                      <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                        Let's make this yours.
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        What should we call you?
                      </p>
                    </div>

                    <div className="pt-2">
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Your name"
                        autoFocus
                        className="w-full px-4 py-3.5 rounded-2xl bg-[var(--bg-surface-2)] border border-[var(--border-glass)] text-sm font-semibold text-[var(--text-primary)] focus:outline-none focus:border-[var(--color-accent)] transition-all placeholder:text-[var(--text-tertiary)]"
                      />
                    </div>
                  </motion.div>
                )}

                {/* SCREEN 4 — PROFILE IDENTITY & ART AVATAR CHOOSER */}
                {step === 4 && (
                  <motion.div
                    key="step4"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-4 py-1"
                  >
                    <div className="space-y-1">
                      <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                        Add your picture.
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Choose a real photo or select a character look.
                      </p>
                    </div>

                    {/* Large Primary Avatar Preview */}
                    <div className="flex flex-col items-center justify-center pt-1">
                      <div className="relative group">
                        <div className="w-24 h-24 rounded-3xl glass-card flex items-center justify-center shadow-lg overflow-hidden border-2 border-[var(--border-glass)] transition-transform duration-200">
                          {getCurrentAvatarRender()}
                        </div>

                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="absolute -bottom-1 -right-1 p-2.5 rounded-2xl bg-[var(--text-primary)] text-[var(--bg-canvas)] shadow-md hover:scale-105 active:scale-95 transition-all cursor-pointer"
                          title="Upload photo"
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

                    {/* Action buttons for real photo */}
                    <div className="flex items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="py-2 px-3.5 rounded-xl glass-panel-subtle text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5 hover:bg-slate-200/50 dark:hover:bg-white/10 cursor-pointer"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>Choose photo</span>
                      </button>
                    </div>

                    {/* Curated Character Art Carousel */}
                    <div className="space-y-1.5 pt-2">
                      <div className="text-[11px] font-bold text-[var(--text-tertiary)] uppercase tracking-wider">
                        Or choose character look
                      </div>

                      <div className="grid grid-cols-6 gap-2 pt-1">
                        {CHARACTER_AVATARS.map((char) => {
                          const isSelected = selectedCharacterId === char.id;
                          return (
                            <button
                              key={char.id}
                              type="button"
                              onClick={() => handleSelectCharacter(char.id)}
                              className={`p-1.5 rounded-2xl flex items-center justify-center transition-all cursor-pointer ${
                                isSelected
                                  ? 'bg-[var(--text-primary)] scale-110 shadow-md ring-2 ring-[var(--color-accent)]'
                                  : 'glass-panel-subtle hover:bg-slate-200/50 dark:hover:bg-white/10'
                              }`}
                              title={char.name}
                            >
                              <div
                                className="w-7 h-7"
                                dangerouslySetInnerHTML={{ __html: char.svg }}
                              />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* SCREEN 5 — SHORT BIO */}
                {step === 5 && (
                  <motion.div
                    key="step5"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-4 py-3"
                  >
                    <div className="space-y-1">
                      <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                        A little about you.
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Optional short note or financial focus.
                      </p>
                    </div>

                    <div className="pt-2">
                      <input
                        type="text"
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder="Building products"
                        className="w-full px-4 py-3.5 rounded-2xl bg-[var(--bg-surface-2)] border border-[var(--border-glass)] text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:border-[var(--color-accent)] transition-all placeholder:text-[var(--text-tertiary)]"
                      />
                    </div>
                  </motion.div>
                )}

                {/* SCREEN 6 — CURRENCY */}
                {step === 6 && (
                  <motion.div
                    key="step6"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-4 py-2"
                  >
                    <div className="space-y-1">
                      <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                        Choose your currency.
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Controls formatting across all balances.
                      </p>
                    </div>

                    {/* Featured Active Currency Card */}
                    <div className="p-4 rounded-3xl glass-card flex items-center justify-between border border-[var(--border-glass)]">
                      <div className="space-y-0.5">
                        <div className="text-xl font-bold text-[var(--text-primary)]">
                          {currency}
                        </div>
                        <div className="text-xs text-[var(--text-secondary)]">
                          {SUPPORTED_CURRENCIES.find((c) => c.code === currency)?.name || 'Currency'}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--text-tertiary)] pt-1">
                          Example: {formatCurrencyAmount(124500, currency)}
                        </div>
                      </div>
                      <div className="w-12 h-12 rounded-2xl bg-[var(--text-primary)] text-[var(--bg-canvas)] flex items-center justify-center text-xl font-mono font-bold shadow-md">
                        {currencySymbol}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsCurrencySheetOpen(true)}
                      className="w-full py-3 px-4 rounded-2xl glass-panel-subtle flex items-center justify-between text-xs font-semibold text-[var(--text-primary)] hover:bg-slate-200/50 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <span>Change Currency</span>
                      <ChevronRight className="w-4 h-4 text-[var(--text-tertiary)]" />
                    </button>
                  </motion.div>
                )}

                {/* SCREEN 7 — THEME SELECTION (IVORY DEFAULT) */}
                {step === 7 && (
                  <motion.div
                    key="step7"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-4 py-2"
                  >
                    <div className="space-y-1">
                      <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                        Choose your look.
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Ivory light is default. Switch anytime.
                      </p>
                    </div>

                    <div className="space-y-2 pt-1">
                      {[
                        {
                          id: 'ivory' as const,
                          name: 'Ivory (Light)',
                          desc: 'Warm, refined, bright editorial space',
                          color: '#FAF8F5',
                        },
                        {
                          id: 'aurora' as const,
                          name: 'Aurora (Dark)',
                          desc: 'Deep cinematic charcoal environment',
                          color: '#07080C',
                        },
                      ].map((t) => {
                        const isSelected = selectedTheme === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              triggerHaptic('selection');
                              setSelectedTheme(t.id);
                              applyTheme(t.id);
                            }}
                            className={`w-full p-3.5 rounded-2xl flex items-center justify-between text-left transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] shadow-md font-bold'
                                : 'glass-panel-subtle hover:bg-slate-200/60 dark:hover:bg-white/[0.04]'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <div
                                className="w-6 h-6 rounded-lg border border-slate-300 dark:border-white/20 shadow-xs"
                                style={{ backgroundColor: t.color }}
                              />
                              <div>
                                <div className="text-xs font-bold">{t.name}</div>
                                <div className={`text-[11px] ${isSelected ? 'opacity-80' : 'text-[var(--text-tertiary)]'}`}>
                                  {t.desc}
                                </div>
                              </div>
                            </div>
                            {isSelected && <Check className="w-4 h-4" />}
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                )}

                {/* SCREEN 8 — STARTING BALANCE */}
                {step === 8 && (
                  <motion.div
                    key="step8"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-4 py-3"
                  >
                    <div className="space-y-1">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-tertiary)]">
                        Optional
                      </div>
                      <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                        Where are you starting?
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Enter starting balance or start at zero.
                      </p>
                    </div>

                    <div className="pt-2 relative">
                      <div className="absolute left-4 top-1/2 -translate-y-1/2 text-xl font-mono font-bold text-[var(--text-tertiary)]">
                        {currencySymbol}
                      </div>
                      <input
                        type="number"
                        value={startingBalance}
                        onChange={(e) => setStartingBalance(e.target.value)}
                        placeholder="0"
                        className="w-full pl-11 pr-4 py-3.5 rounded-2xl bg-[var(--bg-surface-2)] border border-[var(--border-glass)] text-xl font-mono font-bold text-[var(--text-primary)] focus:outline-none focus:border-[var(--color-accent)] transition-all placeholder:text-[var(--text-tertiary)]"
                      />
                    </div>
                  </motion.div>
                )}

                {/* SCREEN 9 — PRIMARY ACCOUNT */}
                {step === 9 && (
                  <motion.div
                    key="step9"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-3 py-1"
                  >
                    <div className="space-y-1">
                      <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                        Where does your money live?
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Select a starting bucket or configure later.
                      </p>
                    </div>

                    <div className="space-y-2 pt-1">
                      {[
                        { id: 'bank' as const, label: 'Add bank account', icon: Building2 },
                        { id: 'upi' as const, label: 'Add UPI account', icon: Wallet },
                        { id: 'cash' as const, label: 'Add cash wallet', icon: Wallet },
                        { id: 'skip' as const, label: 'Skip for now', icon: X },
                      ].map((item) => {
                        const isSelected = accountChoice === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              triggerHaptic('selection');
                              setAccountChoice(item.id);
                            }}
                            className={`w-full p-3 rounded-2xl flex items-center justify-between text-left transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] shadow-md font-bold'
                                : 'glass-panel-subtle hover:bg-slate-200/60 dark:hover:bg-white/[0.04]'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <item.icon className="w-4 h-4" />
                              <span className="text-xs font-semibold">{item.label}</span>
                            </div>
                            {isSelected && <Check className="w-4 h-4" />}
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                )}

                {/* SCREEN 10 — PRIVACY & TERMS */}
                {step === 10 && (
                  <motion.div
                    key="step10"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-4 py-2"
                  >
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

                    {/* Explicit legal acceptance — real checkbox, comfortable
                        mobile touch target, accessible pressed/focused states.
                        State survives back/forward navigation within this
                        onboarding run and resets on a fresh onboarding. */}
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
                        className="w-full py-2.5 px-3 rounded-xl glass-panel-subtle flex items-center justify-between text-xs font-semibold text-[var(--text-primary)] hover:bg-slate-200/50 dark:hover:bg-white/5 cursor-pointer"
                      >
                        <span>Terms of Use</span>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setViewingLegalDoc('privacy')}
                        className="w-full py-2.5 px-3 rounded-xl glass-panel-subtle flex items-center justify-between text-xs font-semibold text-[var(--text-primary)] hover:bg-slate-200/50 dark:hover:bg-white/5 cursor-pointer"
                      >
                        <span>Privacy Policy</span>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                      </button>
                    </div>
                  </motion.div>
                )}
              </>
            )}
          </AnimatePresence>
        </div>

        {/* Action Button */}
        {!isTransitioningHome && (
          <div className="pt-4">
            <button
              type="button"
              onClick={handleNext}
              disabled={step === totalSteps && !termsAccepted}
              className="w-full py-3.5 px-4 rounded-2xl bg-[var(--text-primary)] text-[var(--bg-canvas)] font-bold text-xs flex items-center justify-center gap-2 shadow-lg active:scale-[0.99] transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100"
            >
              <span>{step === totalSteps ? 'Get Started' : 'Continue'}</span>
              <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>
          </div>
        )}
      </div>

      {/* Currency Selection Bottom Sheet */}
      {isCurrencySheetOpen && (
        <div className="fixed inset-0 z-60 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/80 backdrop-blur-md" style={{ paddingTop: 'max(0px, var(--safe-top))', paddingBottom: 'max(0px, var(--safe-bottom))' }}>
          <div className="w-full max-w-sm glass-elevated rounded-t-3xl sm:rounded-3xl p-5 pb-safe shadow-2xl border border-[var(--border-glass)] space-y-4 max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between">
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
                className="p-1 rounded-xl glass-panel-subtle text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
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
                    className={`w-full p-3 rounded-2xl flex items-center justify-between text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] font-bold'
                        : 'glass-panel-subtle hover:bg-slate-200/50 dark:hover:bg-white/10'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold">{c.code}</div>
                      <div className={`text-[11px] ${isSelected ? 'opacity-80' : 'text-[var(--text-secondary)]'}`}>
                        {c.name}
                      </div>
                    </div>
                    <span className="text-base font-mono font-bold">{c.symbol}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Embedded Legal Document Viewer Modal */}
      {viewingLegalDoc && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xl" style={{ paddingTop: 'max(16px, var(--safe-top))', paddingBottom: 'max(16px, var(--safe-bottom))' }}>
          <div className="relative w-full max-w-md glass-elevated rounded-3xl p-6 shadow-2xl border border-white/10 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-neutral-100">
                {viewingLegalDoc === 'terms' ? 'Terms of Use' : 'Privacy Policy'}
              </h3>
              <button
                type="button"
                onClick={() => setViewingLegalDoc(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white transition-colors cursor-pointer"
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
                className="w-full py-2.5 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] font-bold text-xs cursor-pointer"
              >
                Close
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
    </div>
  );
};
