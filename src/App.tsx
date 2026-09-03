import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useAppStore } from './store/useAppStore';
import { useTransactionStore } from './store/useTransactionStore';
import { initShareIntentListener, consumeNativePendingIntents } from './domain/parser/shareReceiver';
import { Header } from './components/layout/Header';
import { BottomNav } from './components/layout/BottomNav';
import { DashboardScreen } from './components/screens/DashboardScreen';
import { TransactionsScreen } from './components/screens/TransactionsScreen';
import { CaptureScreen } from './components/screens/CaptureScreen';
import { InsightsScreen } from './components/screens/InsightsScreen';
import { SettingsScreen } from './components/screens/SettingsScreen';
import { ReviewModal } from './components/modals/ReviewModal';
import { ManualAddModal } from './components/modals/ManualAddModal';
import { TransactionDetailModal } from './components/modals/TransactionDetailModal';
import { SecurityLockScreen } from './components/security/SecurityLockScreen';
import { PrivacyScreenCover } from './components/security/PrivacyScreenCover';
import { OnboardingModal } from './components/modals/OnboardingModal';
import { ToastContainer } from './components/ui/ToastContainer';
import { ShareImportOverlay } from './components/ui/ShareImportOverlay';
import { Transaction, TransactionType } from './types';
import { AutoLockManager } from './security/autoLockManager';
import { ScreenPrivacyManager } from './security/screenPrivacyManager';
import { AutoLockInterval } from './security/types';
import { useTranslation } from './i18n/useTranslation';
import { initGoogleOAuthRedirectHandler } from './domain/backup/googleDriveService';
import { closeTopBackSurface, subscribeBackSurfaces, backSurfaceCount } from './utils/backSurface';

export default function App() {
  const { t } = useTranslation();
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const isUnlocked = useAppStore((s) => s.isUnlocked);
  const setIsUnlocked = useAppStore((s) => s.setIsUnlocked);
  const settings = useAppStore((s) => s.settings);

  const [isManualAddOpen, setIsManualAddOpen] = useState(false);
  const [manualAddType, setManualAddType] = useState<TransactionType>('expense');
  const [selectedTransaction, setSelectedTransaction] = useState<Transaction | null>(null);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);

  // One-time startup: initial data load + share listener + OAuth redirect handler + auto-lock lifecycle
  useEffect(() => {
    useTransactionStore.getState().loadAllData();
    initGoogleOAuthRedirectHandler();
    const cleanupShareListener = initShareIntentListener();
    // Pull any share/OAuth payload MainActivity queued while the WebView was
    // loading (deterministic cold-start handoff — runs after both handlers
    // above are installed).
    void consumeNativePendingIntents();

    return () => {
      cleanupShareListener();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep AutoLockManager reading live lock state via a mutable ref (avoids stale-closure capture)
  const liveSecurityState = useRef({ isUnlocked, settings });
  liveSecurityState.current = { isUnlocked, settings };

  useEffect(() => {
    AutoLockManager.init({
      getAutoLockInterval: () =>
        (liveSecurityState.current.settings.autoLockMinutes ?? 5) as AutoLockInterval,
      isLocked: () => !liveSecurityState.current.isUnlocked,
      isAppLockEnabled: () => Boolean(liveSecurityState.current.settings.isPinLocked),
      lockApp: () => {
        setIsUnlocked(false);
      },
    });

    // Initialize Screen Privacy (native FLAG_SECURE on Android)
    ScreenPrivacyManager.setScreenPrivacy(settings.isScreenPrivacyEnabled ?? true);
  }, [settings.isScreenPrivacyEnabled, setIsUnlocked]);

  // Onboarding check runs once
  useEffect(() => {
    if (settings.hasCompletedOnboarding === undefined || settings.hasCompletedOnboarding === false) {
      setIsOnboardingOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------------------------------------------------------------------------
  // Android Back Button: history guard.
  // Capacitor's WebView only fires popstate when there is real history depth.
  // Without this guard, pressing hardware back while any sheet/modal/tab is
  // open exits the app. We arm one synthetic history entry whenever a closable
  // surface is open; popstate collapses the topmost surface, and closing a
  // surface through the UI consumes the guard entry.
  //
  // Surfaces come from two sources:
  //   1. App-level state (manual add, transaction detail, onboarding, tab)
  //   2. The back-surface registry — sheets/modals anywhere in the tree that
  //      registered themselves via useBackSurface (closes topmost first)
  // ---------------------------------------------------------------------------
  const [registryDepth, setRegistryDepth] = useState(0);
  useEffect(() => subscribeBackSurfaces(() => setRegistryDepth(backSurfaceCount())), []);

  const anySurfaceOpen =
    isManualAddOpen || Boolean(selectedTransaction) || isOnboardingOpen || activeTab !== 'dashboard' || registryDepth > 0;
  const backGuardArmed = useRef(false);
  const suppressNextPop = useRef(false);
  const prevSurfaceOpen = useRef(anySurfaceOpen);

  // Arm the guard when a surface opens
  useEffect(() => {
    if (anySurfaceOpen && !backGuardArmed.current) {
      window.history.pushState({ nyvessa: Date.now() }, '');
      backGuardArmed.current = true;
    }
  }, [anySurfaceOpen]);

  // Consume the guard when the last surface closes through the UI (not back)
  useEffect(() => {
    const wasOpen = prevSurfaceOpen.current;
    prevSurfaceOpen.current = anySurfaceOpen;
    if (wasOpen && !anySurfaceOpen && backGuardArmed.current && !suppressNextPop.current) {
      suppressNextPop.current = true;
      window.history.back();
    }
  }, [anySurfaceOpen]);

  // Android Back Button / PopState / Escape Navigation Flow
  useEffect(() => {
    const handlePopState = () => {
      if (suppressNextPop.current) {
        // This pop consumed a UI-initiated guard entry — not a hardware back.
        suppressNextPop.current = false;
        backGuardArmed.current = false;
        return;
      }
      backGuardArmed.current = false;
      // Registered surfaces (sheets/modals) close topmost-first before the
      // App-level cascade.
      if (closeTopBackSurface()) {
        return; // arm-effect re-pushes the guard if surfaces remain open
      }
      if (isManualAddOpen) {
        setIsManualAddOpen(false);
      } else if (selectedTransaction) {
        setSelectedTransaction(null);
      } else if (isOnboardingOpen) {
        setIsOnboardingOpen(false);
      } else if (activeTab !== 'dashboard') {
        setActiveTab('dashboard');
      }
      // The arm-effect re-pushes the guard if other surfaces remain open.
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (closeTopBackSurface()) return;
        if (isManualAddOpen) {
          setIsManualAddOpen(false);
        } else if (selectedTransaction) {
          setSelectedTransaction(null);
        } else if (isOnboardingOpen) {
          setIsOnboardingOpen(false);
        } else if (activeTab !== 'dashboard') {
          setActiveTab('dashboard');
        }
      }
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isManualAddOpen, selectedTransaction, isOnboardingOpen, activeTab, setActiveTab]);

  const handleOpenManualAdd = (type: TransactionType = 'expense') => {
    setManualAddType(type);
    setIsManualAddOpen(true);
  };

  // Tab Header Titles
  const getHeaderTitle = () => {
    switch (activeTab) {
      case 'dashboard':
        return 'Nyvessa';
      case 'transactions':
        return t('navActivity');
      case 'capture':
        return t('navCapture');
      case 'insights':
        return t('navInsights');
      case 'settings':
        return t('navSettings');
      default:
        return 'Nyvessa';
    }
  };

  return (
    <div className="min-h-screen relative bg-[var(--bg-canvas)] text-[var(--text-primary)] font-sans antialiased selection:bg-[var(--color-accent-muted)] selection:text-[var(--text-primary)] transition-colors duration-200 overflow-x-hidden">
      {/* Deep Environment Ambient Lighting Elements (Layer 0) */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0 opacity-[var(--ambient-opacity,0.5)]">
        <div className="absolute -top-32 -right-32 w-96 h-96 rounded-full bg-[var(--color-accent)] opacity-[0.06] blur-3xl" />
        <div className="absolute top-1/3 -left-32 w-80 h-80 rounded-full bg-[var(--color-accent)] opacity-[0.04] blur-3xl" />
      </div>

      {/* Subtle Grain Texture for Premium Nyvessa feel */}
      <div
        className="fixed inset-0 pointer-events-none z-0 opacity-[0.02] dark:opacity-[0.035]"
        style={{
          backgroundImage: "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E\")",
          backgroundRepeat: 'repeat'
        }}
      />

      {/* Top Header */}
      <Header
        title={getHeaderTitle()}
        onLockClick={() => setIsUnlocked(false)}
      />

      {/* Main View Area — bottom padding clears the floating nav + gesture inset.
          Each tab mounts with a short transform/opacity entrance (no exit) so
          navigation feels connected without delaying the switch. */}
      <main className="relative z-10 max-w-md mx-auto pt-2" style={{ paddingBottom: 'calc(96px + var(--safe-bottom))' }}>
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: [0.22, 0.68, 0.3, 1] }}
        >
          {activeTab === 'dashboard' && (
            <DashboardScreen
              onOpenCapture={() => setActiveTab('capture')}
              onOpenManualAdd={() => handleOpenManualAdd('expense')}
              onSelectTransaction={(tx) => setSelectedTransaction(tx)}
            />
          )}

          {activeTab === 'transactions' && (
            <TransactionsScreen
              onSelectTransaction={(tx) => setSelectedTransaction(tx)}
              onOpenCapture={() => handleOpenManualAdd('expense')}
            />
          )}

          {activeTab === 'capture' && (
            <CaptureScreen
              onClose={() => setActiveTab('dashboard')}
              onOpenManualAdd={handleOpenManualAdd}
            />
          )}

          {activeTab === 'insights' && <InsightsScreen />}

          {activeTab === 'settings' && <SettingsScreen />}
        </motion.div>
      </main>

      {/* Persistent Floating Glass Dock */}
      <BottomNav onCaptureClick={() => setActiveTab('capture')} />

      {/* Core Flow Modals */}
      <ReviewModal />

      <ManualAddModal
        isOpen={isManualAddOpen}
        initialType={manualAddType}
        onClose={() => setIsManualAddOpen(false)}
      />

      <TransactionDetailModal
        transaction={selectedTransaction}
        onClose={() => setSelectedTransaction(null)}
      />

      {/* Recent-Apps Background Privacy Shield */}
      <PrivacyScreenCover />

      {/* Local Cryptographic Security Vault Lock Screen */}
      <SecurityLockScreen />

      {/* 3-Step First Time Onboarding */}
      <OnboardingModal
        isOpen={isOnboardingOpen}
        onComplete={() => setIsOnboardingOpen(false)}
      />

      {/* Global Toast Notifications */}
      <ToastContainer />
      <ShareImportOverlay />
    </div>
  );
}
