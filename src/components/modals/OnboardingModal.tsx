import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import { ArrowLeft, X } from 'lucide-react';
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
import { AppTheme } from '../../types';
import { useTranslation } from '../../i18n/useTranslation';
import {
  ONBOARDING_CHAPTERS,
  OnboardingChapterId,
  TOTAL_CHAPTERS,
  advanceGate,
  clampChapterIndex,
  parseDraftV3,
} from '../../domain/onboarding/onboardingFlow';

import { IntroScene } from '../onboarding/scenes/IntroScene';
import { IdentityScene } from '../onboarding/scenes/IdentityScene';
import { MoneyPositionScene } from '../onboarding/scenes/MoneyPositionScene';
import { AccountsScene } from '../onboarding/scenes/AccountsScene';
import { CaptureDemoScene } from '../onboarding/scenes/CaptureDemoScene';
import { IntelligenceScene } from '../onboarding/scenes/IntelligenceScene';
import { VaultScene } from '../onboarding/scenes/VaultScene';
import { CompletionScene } from '../onboarding/scenes/CompletionScene';

interface OnboardingModalProps {
  isOpen: boolean;
  onComplete: () => void;
}

const DRAFT_KEY_V3 = 'nyvessa_onboarding_draft_v3';
const DRAFT_KEY_V2 = 'nyvessa_onboarding_draft_v2';

function useKeyboardInset(enabled: boolean): number {
  const { keyboardInset } = useSheetMetrics(enabled);
  return keyboardInset;
}

/**
 * NYVESSA Onboarding 4.0 — High-End Cinematic Onboarding Experience.
 * Rebuilt as a full-screen, continuous chapter story with rich SVG vector graphics,
 * morphing identity & typography, tactile financial controls, zero generic forms.
 */
export const OnboardingModal: React.FC<OnboardingModalProps> = ({ isOpen, onComplete }) => {
  const { t } = useTranslation();
  const { settings, updateSettings } = useAppStore();
  const { accounts, loadAllData } = useTransactionStore();
  const { showToast } = useToastStore();

  const [chapterIdx, setChapterIdx] = useState<number>(0);
  const [isTransitioningHome, setIsTransitioningHome] = useState(false);

  // Form / Identity State
  const [name, setName] = useState(settings.userName || '');
  const [bio, setBio] = useState(settings.userBio || '');
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(null);
  const [customPhoto, setCustomPhoto] = useState<string | null>(null);
  const [rawPhotoToCrop, setRawPhotoToCrop] = useState<string | null>(null);
  const [isCropperOpen, setIsCropperOpen] = useState(false);

  // Financial Position State
  const [currency, setCurrency] = useState(settings.currency || 'INR');
  const [currencySymbol, setCurrencySymbol] = useState(settings.currencySymbol || '₹');
  const [selectedTheme, setSelectedTheme] = useState<AppTheme>(settings.theme || 'ivory');
  const [startingBalance, setStartingBalance] = useState('');
  const [accountChoice, setAccountChoice] = useState<'bank' | 'upi' | 'cash' | 'skip'>('bank');
  const [accountName, setAccountName] = useState('Primary Bank');

  // Vault / Security State
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [screenPrivacy, setScreenPrivacy] = useState(true);
  const [pinDone, setPinDone] = useState(false);
  const [isPinSetupOpen, setIsPinSetupOpen] = useState(false);
  const [viewingLegalDoc, setViewingLegalDoc] = useState<'terms' | 'privacy' | null>(null);

  const keyboardInset = useKeyboardInset(isOpen);

  // Restore interrupted draft defensively
  useEffect(() => {
    try {
      const v3 = parseDraftV3(localStorage.getItem(DRAFT_KEY_V3));
      if (v3.chapterIndex !== undefined || v3.name !== undefined) {
        setChapterIdx(clampChapterIndex(v3.chapterIndex));
        if (typeof v3.name === 'string') setName(v3.name);
        if (typeof v3.bio === 'string') setBio(v3.bio);
        if (typeof v3.currency === 'string') setCurrency(v3.currency);
        if (typeof v3.currencySymbol === 'string') setCurrencySymbol(v3.currencySymbol);
        if (typeof v3.selectedTheme === 'string') setSelectedTheme(v3.selectedTheme as AppTheme);
        if (typeof v3.startingBalance === 'string') setStartingBalance(v3.startingBalance);
        if (typeof v3.accountChoice === 'string') setAccountChoice(v3.accountChoice as typeof accountChoice);
        if (typeof v3.accountName === 'string') setAccountName(v3.accountName);
        if (typeof v3.termsAccepted === 'boolean') setTermsAccepted(v3.termsAccepted);
        if (typeof v3.selectedCharacterId === 'string') setSelectedCharacterId(v3.selectedCharacterId);
        if (typeof v3.customPhoto === 'string') setCustomPhoto(v3.customPhoto);
      } else {
        const v2 = parseDraftV3(localStorage.getItem(DRAFT_KEY_V2));
        if (typeof v2.name === 'string') setName(v2.name);
        if (typeof v2.currency === 'string') setCurrency(v2.currency);
      }
    } catch {
      // fresh start
    }
  }, []);

  // Persist draft on every edit. customPhoto (a data URL, potentially MBs)
  // is deliberately EXCLUDED: persisting it is the most common way to blow
  // the localStorage quota, which would fail the ENTIRE draft write and
  // silently lose name/progress. The photo stays in memory for this session.
  useEffect(() => {
    try {
      localStorage.setItem(
        DRAFT_KEY_V3,
        JSON.stringify({
          chapterIndex: chapterIdx,
          name,
          bio,
          currency,
          currencySymbol,
          selectedTheme,
          startingBalance,
          accountChoice,
          accountName,
          termsAccepted,
          selectedCharacterId,
          screenPrivacy,
        })
      );
    } catch {
      // storage quota fallback
    }
  }, [
    chapterIdx,
    name,
    bio,
    currency,
    currencySymbol,
    selectedTheme,
    startingBalance,
    accountChoice,
    accountName,
    termsAccepted,
    selectedCharacterId,
    customPhoto,
    screenPrivacy,
  ]);

  if (!isOpen) return null;

  const currentChapter = ONBOARDING_CHAPTERS[chapterIdx] || ONBOARDING_CHAPTERS[0];

  const handleNext = () => {
    triggerHaptic('light');
    const gate = advanceGate(currentChapter.id, { name, termsAccepted });
    if (!gate.ok) {
      triggerHaptic('error');
      if (gate.reason === 'name-required') showToast('Please enter your name');
      return;
    }

    if (chapterIdx < TOTAL_CHAPTERS - 1) {
      setChapterIdx(chapterIdx + 1);
    } else {
      handleFinalize();
    }
  };

  const handleBack = () => {
    triggerHaptic('light');
    if (chapterIdx > 0) {
      setChapterIdx(chapterIdx - 1);
    }
  };

  const handleSkip = () => {
    triggerHaptic('light');
    if (chapterIdx < TOTAL_CHAPTERS - 1) {
      setChapterIdx(chapterIdx + 1);
    } else {
      handleFinalize();
    }
  };

  const handlePhotoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = '';
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        setRawPhotoToCrop(event.target?.result as string);
        setIsCropperOpen(true);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleCropComplete = (croppedDataUrl: string) => {
    setCustomPhoto(croppedDataUrl);
    setSelectedCharacterId(null);
    setIsCropperOpen(false);
    setRawPhotoToCrop(null);
    triggerHaptic('success');
  };

  const handleFinalize = async () => {
    if (!termsAccepted) {
      triggerHaptic('error');
      return;
    }
    triggerHaptic('success');
    setIsTransitioningHome(true);

    const parsedBalance = parseFloat(startingBalance);
    const validBalance = !isNaN(parsedBalance) && parsedBalance > 0 ? parsedBalance : undefined;

    let finalAvatar = '';
    if (customPhoto) finalAvatar = customPhoto;
    else if (selectedCharacterId) finalAvatar = `char:${selectedCharacterId}`;

    updateSettings({
      userName: name.trim(),
      userBio: bio.trim(),
      userAvatar: finalAvatar,
      currency,
      currencySymbol,
      theme: selectedTheme,
      darkMode: selectedTheme === 'aurora',
      startingBalance: validBalance,
      hasCompletedOnboarding: true,
      isScreenPrivacyEnabled: screenPrivacy,
    });

    // Create starting account in SQLite if user specified one
    if (accountChoice !== 'skip') {
      try {
        const finalAccName = accountName.trim() || 'Primary Bank';
        const existing = (accounts || []).find((a) => a.type === accountChoice);
        if (existing) {
          await AccountRepository.updateAccount(existing.id, {
            name: finalAccName,
            initialBalance: validBalance || 0,
            currency,
          });
        } else {
          await AccountRepository.createAccount({
            name: finalAccName,
            type: accountChoice,
            initialBalance: validBalance || 0,
            balance: validBalance || 0,
            currency,
            isActive: true,
          });
        }
      } catch (err) {
        console.warn('Could not initialize account in SQLite:', err);
      }
    }

    try {
      await loadAllData();
      localStorage.removeItem(DRAFT_KEY_V3);
      localStorage.removeItem(DRAFT_KEY_V2);
    } catch {
      // cleanup
    }

    setTimeout(() => {
      onComplete();
    }, 400);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Nyvessa Onboarding"
        className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-canvas)] overflow-hidden"
        style={{
          paddingTop: 'max(14px, var(--safe-top))',
          paddingBottom: `max(14px, calc(var(--safe-bottom) + ${keyboardInset}px))`,
        }}
      >
        {/* Subtle Ambient Atmosphere */}
        <div
          className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full bg-[var(--color-accent)] opacity-[0.05] blur-3xl"
          aria-hidden="true"
        />

        {/* Full-Screen Scene Container */}
        <div className="relative w-full h-full max-w-md mx-auto px-5 py-2 flex flex-col justify-between overflow-hidden">
          {/* Continuous Chapter Navigation Rail */}
          <div className="flex items-center justify-between min-h-[44px]">
            {chapterIdx > 0 ? (
              <button
                type="button"
                onClick={handleBack}
                aria-label={t('back')}
                className="p-2 -ml-2 rounded-2xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center active:scale-90"
              >
                <ArrowLeft className="w-5 h-5 stroke-[2.2]" />
              </button>
            ) : (
              <div className="w-10" />
            )}

            {/* Subtle Chapter Progress Dots */}
            <div className="flex items-center gap-1.5" aria-hidden="true">
              {ONBOARDING_CHAPTERS.map((c, i) => {
                const isActive = i === chapterIdx;
                const isPassed = i < chapterIdx;
                return (
                  <div
                    key={c.id}
                    className={`h-1.5 rounded-full transition-all duration-300 ${
                      isActive
                        ? 'w-6 bg-[var(--color-accent)]'
                        : isPassed
                        ? 'w-1.5 bg-[var(--color-accent)]/50'
                        : 'w-1.5 bg-[var(--border-subtle)]'
                    }`}
                  />
                );
              })}
            </div>

            <span className="font-mono text-[11px] font-bold text-[var(--text-tertiary)] w-10 text-right">
              0{chapterIdx + 1}/0{TOTAL_CHAPTERS}
            </span>
          </div>

          {/* Active Chapter Scene with Fluid Motion */}
          <div className="flex-1 flex flex-col justify-center my-auto overflow-y-auto no-scrollbar">
            <AnimatePresence mode="wait">
              <motion.div
                key={currentChapter.id}
                initial={{ opacity: 0, scale: 0.98, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.98, y: -8 }}
                transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                className="h-full flex flex-col justify-between"
              >
                {currentChapter.id === 'intro' && <IntroScene onContinue={handleNext} />}

                {currentChapter.id === 'identity' && (
                  <IdentityScene
                    name={name}
                    onChangeName={setName}
                    bio={bio}
                    onChangeBio={setBio}
                    selectedCharacterId={selectedCharacterId}
                    onSelectCharacter={setSelectedCharacterId}
                    customPhoto={customPhoto}
                    onPhotoFileSelected={handlePhotoFile}
                    onContinue={handleNext}
                  />
                )}

                {currentChapter.id === 'money' && (
                  <MoneyPositionScene
                    currency={currency}
                    currencySymbol={currencySymbol}
                    onChangeCurrency={(code, sym) => {
                      setCurrency(code);
                      setCurrencySymbol(sym);
                    }}
                    startingBalance={startingBalance}
                    onChangeStartingBalance={setStartingBalance}
                    onContinue={handleNext}
                  />
                )}

                {currentChapter.id === 'accounts' && (
                  <AccountsScene
                    accountChoice={accountChoice}
                    onChangeAccountChoice={setAccountChoice}
                    accountName={accountName}
                    onChangeAccountName={setAccountName}
                    currencySymbol={currencySymbol}
                    startingBalance={startingBalance}
                    onContinue={handleNext}
                    onSkip={handleSkip}
                  />
                )}

                {currentChapter.id === 'capture' && (
                  <CaptureDemoScene onContinue={handleNext} onSkip={handleSkip} />
                )}

                {currentChapter.id === 'intelligence' && (
                  <IntelligenceScene onContinue={handleNext} onSkip={handleSkip} />
                )}

                {currentChapter.id === 'vault' && (
                  <VaultScene
                    termsAccepted={termsAccepted}
                    onToggleTerms={setTermsAccepted}
                    screenPrivacy={screenPrivacy}
                    onToggleScreenPrivacy={async (val) => {
                      setScreenPrivacy(val);
                      await ScreenPrivacyManager.setScreenPrivacy(val).catch(() => undefined);
                    }}
                    pinDone={pinDone}
                    onOpenPinSetup={() => setIsPinSetupOpen(true)}
                    onViewLegal={(doc) => setViewingLegalDoc(doc)}
                    onContinue={handleNext}
                  />
                )}

                {currentChapter.id === 'completion' && (
                  <CompletionScene
                    name={name}
                    currency={currency}
                    currencySymbol={currencySymbol}
                    startingBalance={startingBalance}
                    accountName={accountName}
                    onEnterNyvessa={handleFinalize}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {/* Photo Cropper Modal */}
        {rawPhotoToCrop && (
          <PhotoCropperModal
            isOpen={isCropperOpen}
            imageSrc={rawPhotoToCrop}
            onCropComplete={handleCropComplete}
            onCancel={() => {
              setIsCropperOpen(false);
              setRawPhotoToCrop(null);
            }}
          />
        )}

        {/* PIN Setup Modal */}
        <PinSetupModal
          isOpen={isPinSetupOpen}
          onClose={() => setIsPinSetupOpen(false)}
          onSuccess={() => {
            setPinDone(true);
            setIsPinSetupOpen(false);
            showToast('PIN successfully registered to device security enclave.');
          }}
        />

        {/* Legal Document Viewer */}
        {viewingLegalDoc && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xl"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-md bg-[var(--bg-surface-elevated)] border border-[var(--border-glass)] rounded-[32px] p-6 space-y-4 max-h-[85vh] flex flex-col">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
                <span className="font-bold text-[16px] text-[var(--text-primary)]">
                  {viewingLegalDoc === 'terms' ? 'Terms of Service' : 'Privacy Principles'}
                </span>
                <button
                  type="button"
                  onClick={() => setViewingLegalDoc(null)}
                  className="p-1 rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="overflow-y-auto text-[12.5px] text-[var(--text-secondary)] leading-relaxed space-y-3 pr-1">
                <p>
                  <strong>1. Sovereign Architecture:</strong> {APP_CONFIG.APP_NAME} operates 100% on your
                  device. All transaction ledgers, scanned receipts, account credentials, and balance figures
                  are saved in your on-device encrypted SQLite database.
                </p>
                <p>
                  <strong>2. Zero Remote Telemetry:</strong> We collect zero analytics, behavioral tags,
                  or advertising trackers. No data ever leaves your device without your explicit export command.
                </p>
                <p>
                  <strong>3. Cryptographic Storage:</strong> Passkeys and hardware PIN locks protect your local
                  database from unauthorized access.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </MotionConfig>
  );
};
