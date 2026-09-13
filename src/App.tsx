import React, { useEffect, useRef, useState } from 'react';
import { useAppStore } from './store/useAppStore';
import { useTransactionStore } from './store/useTransactionStore';
import { useBootStore } from './store/useBootStore';
import { useNavigationStore, legacyTabToRoot } from './navigation/navigationStore';
import { AppScaffold } from './components/scaffold/AppScaffold';
import { initShareIntentListener, consumeNativePendingIntents } from './domain/parser/shareReceiver';
import { Header } from './components/layout/Header';
import { BottomNav } from './components/layout/BottomNav';
import { DashboardScreen } from './components/screens/DashboardScreen';
import { TransactionsScreen } from './components/screens/TransactionsScreen';
import { CaptureScreen } from './components/screens/CaptureScreen';
import { InsightsScreen } from './components/screens/InsightsScreen';
import { SettingsScreen } from './components/screens/SettingsScreen';
import { ReviewModal } from './components/modals/ReviewModal';
import { SplitBillModal } from './components/modals/SplitBillModal';
import { SecurityLockScreen } from './components/security/SecurityLockScreen';
import { PrivacyScreenCover } from './components/security/PrivacyScreenCover';
import { OnboardingModal } from './components/modals/OnboardingModal';
import { ToastContainer } from './components/ui/ToastContainer';
import { ShareImportOverlay } from './components/ui/ShareImportOverlay';
import { TransactionDetailRoute } from './components/screens/TransactionDetailRoute';
import { SettingsSectionRoute, type SettingsSectionId } from './components/screens/SettingsSections';
import {
  MoneyStoryRoute,
  MoneyTimelineRoute,
  MonthlyReplayRoute,
  FinancialHealthRoute,
  AccountsHubRoute,
  AccountDetailRoute,
  BudgetDetailRoute,
  SearchRoute,
  OCRScannerRoute,
  OCRReviewRoute,
  ManualComposeRoute,
  ProfileRoute,
  BackupRestoreRoute,
  FilterRoute,
  PDFReportRoute,
} from './components/screens/SecondaryRoutes';
import { TransactionType } from './types';
import { AutoLockManager } from './security/autoLockManager';
import { ScreenPrivacyManager } from './security/screenPrivacyManager';
import { AutoLockInterval } from './security/types';
import { useTranslation } from './i18n/useTranslation';
import { initGoogleOAuthRedirectHandler } from './domain/backup/googleDriveService';
import { closeTopBackSurface, subscribeBackSurfaces, backSurfaceCount } from './utils/backSurface';
import { NyvessaTransition } from './components/ui/Dialog';
import { ensureNextNotification, installNotificationDeliveryListener } from './domain/notifications/scheduler';
import type { RouteEntry } from './navigation/routes';

function SecondaryRouteView({
  route,
  onOpenManualAdd,
}: {
  route: RouteEntry;
  onOpenManualAdd: (type?: TransactionType) => void;
}) {
  const { name, params, key } = route;
  switch (name) {
    case 'TransactionDetail':
      return params?.id ? (
        <TransactionDetailRoute id={params.id} routeKey={key} />
      ) : null;
    case 'MoneyStory':
      return <MoneyStoryRoute routeKey={key} params={params} />;
    case 'MoneyTimeline':
      return <MoneyTimelineRoute routeKey={key} params={params} />;
    case 'MonthlyReplay':
      return <MonthlyReplayRoute routeKey={key} params={params} />;
    case 'FinancialHealth':
      return <FinancialHealthRoute routeKey={key} />;
    case 'AccountsHub':
      return <AccountsHubRoute routeKey={key} />;
    case 'AccountDetail':
      return <AccountDetailRoute routeKey={key} params={params} />;
    case 'BudgetDetail':
      return <BudgetDetailRoute routeKey={key} params={params} />;
    case 'ManualCompose':
      return (
        <ManualComposeRoute
          routeKey={key}
          initialType={(params?.type as TransactionType) || 'expense'}
        />
      );
    case 'OCRScanner':
      return <OCRScannerRoute routeKey={key} onOpenManualAdd={onOpenManualAdd} />;
    case 'OCRReview':
      return <OCRReviewRoute routeKey={key} />;
    case 'Search':
      return <SearchRoute routeKey={key} />;
    case 'Filter':
      return <FilterRoute routeKey={key} />;
    case 'PDFReport':
      return <PDFReportRoute routeKey={key} />;
    case 'Profile':
      return <ProfileRoute routeKey={key} />;
    case 'BackupRestore':
      return <BackupRestoreRoute routeKey={key} />;
    case 'SettingsSection':
      return <SettingsSectionRoute routeKey={key} section={(params?.section as SettingsSectionId) || 'appearance'} />;
    default:
      return null;
  }
}

export default function App() {
  const { t } = useTranslation();
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const navRoot = useNavigationStore((s) => s.root);
  const navStack = useNavigationStore((s) => s.stack);
  const navSheets = useNavigationStore((s) => s.sheets);
  const bootStatus = useBootStore((s) => s.status);
  const bootPhase = useBootStore((s) => s.phase);
  const bootError = useBootStore((s) => s.error);
  const isUnlocked = useAppStore((s) => s.isUnlocked);
  const setIsUnlocked = useAppStore((s) => s.setIsUnlocked);
  const settings = useAppStore((s) => s.settings);

  const [isSplitBillOpen, setIsSplitBillOpen] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const push = useNavigationStore((s) => s.push);

  // 0.6: two-way sync legacy activeTab <-> navigation root (single owner = nav store).
  useEffect(() => {
    const root = legacyTabToRoot(activeTab);
    if (root !== useNavigationStore.getState().root) {
      useNavigationStore.getState().goRoot(root);
    }
  }, [activeTab]);
  useEffect(() => {
    const legacy = navRoot === 'home' ? 'dashboard' : navRoot === 'journal' ? 'transactions' : navRoot === 'vault' ? 'settings' : navRoot;
    if (legacy !== useAppStore.getState().activeTab) {
      useAppStore.getState().setActiveTab(legacy as typeof activeTab);
    }
  }, [navRoot]);
  const scrollPositions = useRef<Partial<Record<string, number>>>({});
  const activeTabRef = useRef(activeTab);
  useEffect(() => {
    const prev = activeTabRef.current;
    if (prev !== activeTab) {
      scrollPositions.current[prev] = window.scrollY;
      activeTabRef.current = activeTab;
      const saved = scrollPositions.current[activeTab] ?? 0;
      requestAnimationFrame(() => {
        window.scrollTo({ top: saved, behavior: 'instant' as ScrollBehavior });
      });
    }
  }, [activeTab]);

  // One-time startup with explicit boot lifecycle (0.6): BOOT → … → APP READY.
  useEffect(() => {
    const boot = useBootStore.getState();
    boot.setStatus('initializing');
    boot.setPhase('BOOT');
    const run = async () => {
      try {
        boot.setPhase('NATIVE_READY');
        boot.setPhase('DATABASE_READY');
        await useTransactionStore.getState().loadAllData();
        boot.setPhase('MIGRATIONS_READY');
        boot.setPhase('SETTINGS_READY');
        boot.setPhase('SECURITY_READY');
        initGoogleOAuthRedirectHandler();
        boot.setPhase('INTENTS_READY');
        const cleanupShareListener = initShareIntentListener();
        (window as unknown as { __nyvessaShareCleanup?: () => void }).__nyvessaShareCleanup = cleanupShareListener;
        void consumeNativePendingIntents().catch((e) => {
          if (import.meta.env.DEV) console.warn('Cold-start share drain failed:', e);
        });
        boot.setPhase('NOTIFICATIONS_READY');
        boot.setPhase('CORE_DATA_READY');
        boot.setStatus('ready');
      } catch (e) {
        boot.setStatus('error', e instanceof Error ? e.message : 'Startup failed.');
      }
    };
    void run();
    // Re-plan local money reminders (re-arms after reboot — one pending at a time).
    installNotificationDeliveryListener((dest) => {
      if (dest === 'dashboard' || dest === 'transactions' || dest === 'capture' || dest === 'insights' || dest === 'settings') {
        setActiveTab(dest);
      }
    });
    void ensureNextNotification({ appLang: useAppStore.getState().settings.language }).catch((e) => {
      if (import.meta.env.DEV) console.warn('Notification re-arm failed:', e);
    });
    return () => {
      (window as unknown as { __nyvessaShareCleanup?: () => void }).__nyvessaShareCleanup?.();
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

  // Onboarding check reacts to settings
  useEffect(() => {
    if (settings.hasCompletedOnboarding === undefined || settings.hasCompletedOnboarding === false) {
      setIsOnboardingOpen(true);
    } else {
      setIsOnboardingOpen(false);
    }
  }, [settings.hasCompletedOnboarding]);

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
    isSplitBillOpen || navStack.length > 0 || navSheets.length > 0 || isOnboardingOpen || activeTab !== 'dashboard' || registryDepth > 0;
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
      // 0.6 cascade: nav sheets → nav stack → registered surfaces → app modals → root.
      // Single owner: the navigation store (no App-local mirror).
      if (useNavigationStore.getState().goBack()) {
        return;
      }
      // Registered surfaces (sheets/modals) close topmost-first before the
      // App-level cascade.
      if (closeTopBackSurface()) {
        return; // arm-effect re-pushes the guard if surfaces remain open
      }
      if (isSplitBillOpen) {
        setIsSplitBillOpen(false);
      } else if (isOnboardingOpen) {
        // Never abandon onboarding via Back: the session would be left
        // un-onboarded (hasCompletedOnboarding=false). Keep it open.
        return;
      } else if (activeTab !== 'dashboard') {
        setActiveTab('dashboard');
      }
      // The arm-effect re-pushes the guard if other surfaces remain open.
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (useNavigationStore.getState().goBack()) return;
        if (closeTopBackSurface()) return;
        if (isSplitBillOpen) {
          setIsSplitBillOpen(false);
        } else if (isOnboardingOpen) {
          return;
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
  }, [isSplitBillOpen, isOnboardingOpen, activeTab, setActiveTab]);

  const handleOpenManualAdd = (type: TransactionType = 'expense') => {
    push('ManualCompose', { type });
  };
  const topRoute = navStack.length > 0 ? navStack[navStack.length - 1] : null;

  // Tab Header Titles
  const getHeaderTitle = () => {
    switch (activeTab) {
      case 'dashboard':
        return 'Nyvessa';
      case 'transactions':
        return 'Journal';
      case 'capture':
        return 'Capture Center';
      case 'insights':
        return 'Insights & Story';
      case 'settings':
        return 'Vault & Settings';
      default:
        return 'Nyvessa';
    }
  };

  if (bootStatus === 'error') {
    return (
      <AppScaffold>
        <main className="nyvessa-page-body" style={{ paddingTop: 48 }}>
          <h1>Something went wrong starting Nyvessa.</h1>
          <p>{bootError || 'Startup failed.'}</p>
          <button type="button" style={{ minHeight: 44 }} onClick={() => window.location.reload()}>
            Retry
          </button>
        </main>
      </AppScaffold>
    );
  }

  return (
    <AppScaffold>
      {/* Layer 0: quiet ambient background (single wash, no stacked decorative cards) */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0 select-none" aria-hidden>
        {/* Soft primary radial light field */}
        <div className="absolute -top-32 -right-32 w-96 h-96 rounded-full bg-[var(--color-accent)] opacity-[0.07] blur-3xl" />
        {/* Secondary ambient flow field */}
        <div className="absolute top-1/3 -left-36 w-80 h-80 rounded-full bg-[var(--color-income)] opacity-[0.05] blur-3xl" />
        {/* Lower depth wash */}
        <div className="absolute -bottom-40 right-1/4 w-96 h-96 rounded-full bg-[var(--color-transfer)] opacity-[0.04] blur-3xl" />
        {/* Subtle geometric financial orbit grid */}
        <svg className="absolute inset-0 w-full h-full opacity-[0.03]" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="atm-grid" width="48" height="48" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1" fill="currentColor" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#atm-grid)" />
        </svg>
      </div>

      {/* Top Header */}
      <Header
        title={getHeaderTitle()}
        onLockClick={() => setIsUnlocked(false)}
      />

      {/* Main View Area — adaptive shell (phone 1-col → tablet 2-col → large split).
          Bottom padding clears the floating nav + gesture inset. */}
      <main className="relative z-10 nyvessa-page-body pt-2" style={{ paddingBottom: 'calc(96px + var(--safe-bottom))' }} aria-busy={bootStatus !== 'ready'}>
        {topRoute ? (
          <SecondaryRouteView route={topRoute} onOpenManualAdd={handleOpenManualAdd} />
        ) : (
        <NyvessaTransition tabKey={activeTab}>
          {activeTab === 'dashboard' && (
            <DashboardScreen
              onOpenCapture={() => setActiveTab('capture')}
              onOpenManualAdd={handleOpenManualAdd}
              onOpenSplit={() => setIsSplitBillOpen(true)}
              onSelectTransaction={(tx) => push('TransactionDetail', { id: tx.id })}
            />
          )}

          {activeTab === 'transactions' && (
            <TransactionsScreen
              onOpenCapture={() => handleOpenManualAdd('expense')}
            />
          )}

          {activeTab === 'capture' && (
            <CaptureScreen
              onClose={() => setActiveTab('dashboard')}
              onOpenManualAdd={handleOpenManualAdd}
            />
          )}

          {activeTab === 'insights' && <InsightsScreen onSelectTransaction={(tx) => push('TransactionDetail', { id: tx.id })} />}

          {activeTab === 'settings' && <SettingsScreen />}
        </NyvessaTransition>
        )}
      </main>

      {/* Persistent Floating Glass Dock */}
      <BottomNav onCaptureClick={() => setActiveTab('capture')} />

      {/* Core Flow Modals */}
      <ReviewModal />

      <SplitBillModal
        isOpen={isSplitBillOpen}
        onClose={() => setIsSplitBillOpen(false)}
      />

      {/* Recent-Apps Background Privacy Shield */}
      <PrivacyScreenCover />

      {/* Local Cryptographic Security Vault Lock Screen */}
      <SecurityLockScreen />

      {/* 15-screen first-time onboarding story */}
      <OnboardingModal
        isOpen={isOnboardingOpen}
        onComplete={() => setIsOnboardingOpen(false)}
      />

      {/* Global Toast Notifications */}
      <ToastContainer />
      <ShareImportOverlay />
      {/* 0.6 route-stack depth (secondary destinations) — rendered for a11y/deep-link parity */}
      <span aria-hidden className="hidden" data-nav-stack={navStack.length} data-nav-sheets={navSheets.length} data-boot={bootPhase} />
    </AppScaffold>
  );
}
