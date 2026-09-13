import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  TrendingDown,
  TrendingUp,
  ArrowLeftRight,
  ShieldCheck,
  ChevronRight,
  Wallet,
  Sparkles,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useAppStore } from '../../store/useAppStore';
import { useNavigationStore } from '../../navigation/navigationStore';
import { formatMoney, formatTime } from '../../utils/formatters';
import { localDateISO, monthRangeLocal } from '../../utils/dates';
import { useTranslation } from '../../i18n/useTranslation';
import { Transaction, TransactionType } from '../../types';
import { AccountsOverviewSheet } from '../modals/AccountsOverviewSheet';
import { triggerHaptic } from '../../utils/haptics';
import { summarizePeriodScoped, comparePeriods, shiftMonthRange, type FinancialPeriodSummary } from '../../finance/periodSummary';
import { TransactionRepository } from '../../database/repositories/TransactionRepository';
import { CoreCalculations } from '../../finance/calculations/coreCalculations';
import { NumberMorph, FadeThrough } from '../../styles/motionPrimitives';
import { typeRoles } from '../../styles/typography';
import { CHARACTER_AVATARS } from '../../constants/characterAvatars';
import { MoneyFlowNodes } from '../ui/MoneyFlowNodes';

interface DashboardScreenProps {
  onOpenCapture: () => void;
  onOpenManualAdd?: (type?: TransactionType) => void;
  onOpenSplit?: () => void;
  onSelectTransaction: (tx: Transaction) => void;
}

/**
 * NYVESSA Home — Living Financial Space (Round 3 Complete Redesign).
 * Philosophy:
 * - NOT a card-wall dashboard.
 * - ONE primary idea: Your Financial Position.
 * - Prominent, beautiful balance typography with editorial period comparisons.
 * - Dynamic Money Flow Ribbon (Income -> Available -> Expense).
 * - "What Changed" narrative story module.
 * - Chronological Today Timeline with clean typographic rhythm.
 * - Single contextual smart prompt based on actual state.
 *
 * Data ownership (0.6.2): current-month scoped repository reads ONLY
 * (summarizePeriodScoped + one month-range query). Never subscribes to the
 * global full transaction array. Refreshes on ledgerRevision.
 */
export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  onOpenCapture,
  onOpenManualAdd,
  onSelectTransaction,
}) => {
  const isStoreLoading = useTransactionStore((s) => s.isLoading);
  const ledgerRevision = useTransactionStore((s) => s.ledgerRevision);
  const accounts = useTransactionStore((s) => s.accounts);
  const categories = useTransactionStore((s) => s.categories);
  const settings = useAppStore((s) => s.settings);
  const { t } = useTranslation();

  const [isAccountsSheetOpen, setIsAccountsSheetOpen] = useState(false);
  const [condensed, setCondensed] = useState(false);
  React.useEffect(() => {
    const onScroll = () => setCondensed(window.scrollY > 180);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const now = new Date();
  const currentHour = now.getHours();
  const greeting =
    currentHour < 12
      ? t('greetingMorning') || 'Good morning'
      : currentHour < 17
      ? t('greetingAfternoon') || 'Good afternoon'
      : t('greetingEvening') || 'Good evening';
  const userName = settings.userName ? settings.userName.trim() : '';
  const userAvatar = settings.userAvatar || '';
  const todayStr = localDateISO(now);
  const mastheadDate = now
    .toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'long' })
    .toUpperCase();

  // Scoped month reads: current + previous summaries (history-correct
  // opening/closing via per-account SQL deltas) + current-month legs for
  // today/uncategorized derivations. No full-history hydration.
  const monthScope = useMemo(() => monthRangeLocal(localDateISO()), []);
  const prevScope = useMemo(
    () => shiftMonthRange(monthScope.start, monthScope.end, 1),
    [monthScope]
  );
  const [month, setMonth] = useState<FinancialPeriodSummary | null>(null);
  const [prev, setPrev] = useState<FinancialPeriodSummary | null>(null);
  const [monthRows, setMonthRows] = useState<Transaction[]>([]);
  const [hasHistory, setHasHistory] = useState(false);
  const [scopedLoading, setScopedLoading] = useState(true);

  React.useEffect(() => {
    let live = true;
    setScopedLoading(true);
    Promise.all([
      summarizePeriodScoped(accounts, categories, monthScope.start, monthScope.end),
      summarizePeriodScoped(accounts, categories, prevScope.start, prevScope.end),
      TransactionRepository.getTransactions({ startDate: monthScope.start, endDate: monthScope.end }),
      TransactionRepository.countTransactions().catch(() => 0),
    ])
      .then(([m, p, rows, allCount]) => {
        if (!live) return;
        setMonth(m);
        setPrev(p);
        setMonthRows(rows || []);
        setHasHistory((allCount || 0) > 0);
        setScopedLoading(false);
      })
      .catch(() => {
        if (live) setScopedLoading(false);
      });
    return () => {
      live = false;
    };
  }, [accounts, categories, monthScope, prevScope, ledgerRevision]);

  const momComparison = useMemo(
    () => (month && prev ? comparePeriods(month, prev) : null),
    [month, prev]
  );
  const totalBalance = useMemo(
    () =>
      (accounts || []).reduce(
        (s, a) => s + (typeof a.balancePaise === 'number' ? Math.round(a.balancePaise) : 0),
        0
      ) / 100,
    [accounts]
  );
  const monthlyIncome = (month?.incomePaise ?? 0) / 100;
  const monthlyExpense = (month?.expensePaise ?? 0) / 100;
  const netSavings = monthlyIncome - monthlyExpense;

  const hasTransactions = hasHistory || (month?.transactionCount ?? 0) > 0;

  // Uncategorized check for contextual prompt — current month legs only.
  const uncategorizedCount = useMemo(() => {
    return (monthRows || []).filter(
      (t) => !t.categoryId || t.categoryId === 'cat_uncategorized' || t.categoryId === 'uncategorized'
    ).length;
  }, [monthRows]);

  const { todayTransactions, todaySpent, todayCount } = useMemo(() => {
    const todayList = (monthRows || []).filter((t) => t && t.date === todayStr);
    const spent = todayList
      .filter((t) => t && t.type === 'expense')
      .reduce((sum, t) => sum + CoreCalculations.txPaise(t) / 100, 0);
    return { todayTransactions: todayList, todaySpent: spent, todayCount: todayList.length };
  }, [monthRows, todayStr]);

  const avatarNode = useMemo(() => {
    if (userAvatar.startsWith('data:')) {
      return <img src={userAvatar} alt="" aria-hidden className="h-full w-full object-cover" referrerPolicy="no-referrer" />;
    }
    if (userAvatar.startsWith('char:')) {
      return (
        <span
          aria-hidden
          className="block h-full w-full p-1"
          dangerouslySetInnerHTML={{
            __html: CHARACTER_AVATARS.find((c) => c.id === userAvatar.replace('char:', ''))?.svg || '',
          }}
        />
      );
    }
    const initial = (userName || 'N').trim().charAt(0).toUpperCase();
    return (
      <span aria-hidden className="flex h-full w-full items-center justify-center text-[15px] font-extrabold text-[var(--color-accent)]">
        {initial}
      </span>
    );
  }, [userAvatar, userName]);

  const openManual = (type?: TransactionType) => {
    if (onOpenManualAdd) onOpenManualAdd(type);
    else onOpenCapture();
  };

  // Contextual Dynamic Narrative Line — only data-supported statements.
  const storyNarrative = useMemo(() => {
    if (!hasTransactions) return 'Your financial ledger begins today.';
    const pct = momComparison?.spendingPctChange;
    if (typeof pct === 'number' && momComparison?.isDataSufficient) {
      if (pct > 15) return `Spending is up ${Math.abs(Math.round(pct))}% compared to last month.`;
      if (pct < -15) return `Spending is down ${Math.abs(Math.round(pct))}% from last month. Great restraint!`;
    }
    if (netSavings > 0) return `You have retained ${formatMoney(Math.round(netSavings))} in net cashflow this month.`;
    return 'Your spending velocity is consistent with previous patterns.';
  }, [hasTransactions, momComparison, netSavings]);
  const monthIncomplete = useMemo(() => {
    try {
      const today = localDateISO();
      return today >= monthScope.start && today <= monthScope.end;
    } catch {
      return false;
    }
  }, [monthScope]);

  return (
    <>
      <FadeThrough className="nyvessa-home w-full px-4 pt-1 pb-24 space-y-7">
        {isStoreLoading || scopedLoading ? (
          <HomeSkeleton />
        ) : !hasTransactions && totalBalance === 0 ? (
          /* FRESH USER ONBOARDING CANVAS */
          <div className="space-y-6 pt-4 text-center">
            <div className="space-y-1">
              <p className={`${typeRoles.sectionHeading} text-[var(--text-tertiary)]`}>{mastheadDate}</p>
              <h1 className={`${typeRoles.display} text-[var(--text-primary)] font-extrabold`}>
                {greeting}{userName ? `, ${userName}` : ''}
              </h1>
              <p className={`${typeRoles.bodySmall} text-[var(--text-secondary)] max-w-xs mx-auto`}>
                Your quiet, private financial journal. Log your first expense or scan a receipt to bring your position to life.
              </p>
            </div>

            <div className="p-6 rounded-[32px] bg-[var(--bg-surface-1)] border border-[var(--border-glass)] space-y-4 shadow-sm">
              <div className="w-16 h-16 mx-auto rounded-3xl bg-[var(--color-accent-muted)] flex items-center justify-center text-[var(--color-accent)]">
                <Wallet className="w-8 h-8 stroke-[1.8]" />
              </div>
              <div>
                <h3 className="text-[17px] font-bold text-[var(--text-primary)]">Ready for your first entry</h3>
                <p className="text-[13px] text-[var(--text-secondary)] mt-1">
                  Everything is saved securely on this device.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openManual('expense')}
                className="w-full py-4 rounded-2xl btn-accent-gradient font-bold text-[15px] shadow-md active:scale-98 transition-all"
              >
                Log an Expense
              </button>
              <button
                type="button"
                onClick={onOpenCapture}
                className="w-full py-3.5 rounded-2xl bg-[var(--bg-surface-2)] text-[var(--text-primary)] font-bold text-[14px] active:scale-98 transition-all"
              >
                Scan a Payment Receipt
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-7">
            {/* 1. Contextual Greeting & Identity Masthead */}
            <div className="flex items-center justify-between px-1">
              <div className="min-w-0">
                <p className={`${typeRoles.sectionHeading} text-[var(--text-tertiary)]`}>{mastheadDate}</p>
                <h2 className="text-[16px] font-bold text-[var(--text-primary)] tracking-tight mt-0.5 truncate">
                  {greeting}{userName ? `, ${userName}` : ''}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  useNavigationStore.getState().goRoot('vault');
                }}
                aria-label={userName ? `Open profile, ${userName}` : 'Open profile'}
                className="h-10 w-10 overflow-hidden rounded-full bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] active:scale-95 transition-transform shrink-0"
              >
                {avatarNode}
              </button>
            </div>

            {/* 2. Hero Financial Position — condenses on scroll via data attr */}
            <section
              aria-label="Your Position"
              data-condensed={condensed ? 'true' : 'false'}
              className="nyvessa-hero relative rounded-[36px] bg-[var(--bg-surface-elevated)]/85 border border-[var(--border-glass)] p-6 shadow-[0_20px_44px_-10px_rgba(0,0,0,0.12),inset_0_1px_0_0_rgba(255,255,255,0.15)] backdrop-blur-2xl overflow-hidden flutter-card"
            >
              {/* Background Geometric Accent Orbits & Atmosphere */}
              <div className="pointer-events-none absolute -right-12 -top-12 w-48 h-48 rounded-full bg-[var(--color-accent)] opacity-[0.12] blur-2xl" />
              <div className="pointer-events-none absolute -left-12 -bottom-12 w-48 h-48 rounded-full bg-[var(--color-income)] opacity-[0.08] blur-2xl" />

              <div className="flex items-center justify-between relative z-10">
                <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--text-tertiary)]">
                  {t('availableBalance') || 'Total Position'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setIsAccountsSheetOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--color-accent-muted)] border border-[var(--color-accent)]/20 text-[12px] font-bold text-[var(--color-accent)] active:scale-95 transition-all cursor-pointer backdrop-blur-xs"
                >
                  <span>{accounts.length} {accounts.length === 1 ? 'Account' : 'Accounts'}</span>
                  <ChevronRight className="w-3.5 h-3.5 stroke-[2.5]" />
                </button>
              </div>

              {/* Enormous prestigious balance — the visual anchor of Home */}
              <div className="mt-3 relative z-10">
                <NumberMorph
                  value={Math.round(totalBalance)}
                  format={(v) => formatMoney(Math.round(v))}
                  className="block font-extrabold tabular-nums tracking-tight text-[var(--text-primary)] text-[clamp(3.25rem,14vw,4.5rem)] leading-[1.02]"
                  label={`Total position ${formatMoney(Math.round(totalBalance))}`}
                />
              </div>

              {/* Inflow / Outflow Financial Flow Nodes */}
              <div className="mt-5 pt-4 border-t border-[var(--border-subtle)]">
                <MoneyFlowNodes
                  nodes={[
                    {
                      id: 'inflow',
                      label: 'Inflow',
                      value: Math.round(monthlyIncome),
                      prefix: '+',
                      tone: 'income',
                    },
                    {
                      id: 'outflow',
                      label: 'Outflow',
                      value: Math.round(monthlyExpense),
                      prefix: '−',
                      tone: 'expense',
                    },
                    {
                      id: 'position',
                      label: 'Net Position',
                      value: Math.round(totalBalance),
                      prefix: '',
                      tone: 'primary',
                      secondaryText: netSavings >= 0 ? `+${formatMoney(Math.round(netSavings))} net` : `${formatMoney(Math.round(netSavings))} net`,
                    },
                  ]}
                  activeId="position"
                  onSelectNode={(id) => {
                    if (id === 'inflow' || id === 'outflow') {
                      useNavigationStore.getState().goRoot('insights');
                    } else {
                      setIsAccountsSheetOpen(true);
                    }
                  }}
                />
              </div>

              {/* What changed — deterministic narrative, editorial voice */}
              <div className="mt-5 pt-4 border-t border-[var(--border-subtle)]">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--text-tertiary)]">
                  {t('whatChanged') || 'What changed'}
                </p>
                <p className="mt-1.5 text-[14.5px] leading-[21px] font-medium text-[var(--text-primary)]">
                  {storyNarrative}
                </p>
                {monthIncomplete && hasTransactions ? (
                  <p className="mt-1 text-[12px] leading-[18px] text-[var(--text-tertiary)]">
                    {t('homeMonthNote')}
                  </p>
                ) : null}
              </div>
            </section>

            {/* 3. Single Dynamic Contextual Action (Not 12 generic buttons) */}
            {uncategorizedCount > 0 ? (
              <div className="rounded-[24px] bg-[var(--color-accent-muted)] border border-[var(--color-accent)]/30 p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-[var(--color-accent)] text-[var(--color-accent-contrast)] flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-bold text-[var(--text-primary)] truncate">
                      {uncategorizedCount} transactions need category
                    </p>
                    <p className="text-[11.5px] text-[var(--text-secondary)] truncate">
                      Organize them to sharpen your monthly insights
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    useNavigationStore.getState().goRoot('journal');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-accent-contrast)] text-[12px] font-bold shrink-0 active:scale-95 transition-transform"
                >
                  Review
                </button>
              </div>
            ) : netSavings > 0 ? (
              <div className="rounded-[24px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-bold text-[var(--text-primary)] truncate">
                      Net savings: +{formatMoney(Math.round(netSavings))}
                    </p>
                    <p className="text-[11.5px] text-[var(--text-secondary)] truncate">
                      You are operating in positive cashflow this month
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    useNavigationStore.getState().goRoot('insights');
                  }}
                  className="text-[12.5px] font-bold text-[var(--color-accent)] flex items-center gap-1 shrink-0"
                >
                  <span>Story</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : null}

            {/* 4. Today's Timeline — Editorial Vertical Rhythm */}
            <section aria-label="Today's Activity" className="space-y-2.5">
              <div className="flex items-baseline justify-between px-1">
                <h3 className={`${typeRoles.sectionHeading} text-[var(--text-secondary)]`}>Today</h3>
                {todayCount > 0 && (
                  <span className="text-[11.5px] font-semibold tabular-nums text-[var(--text-tertiary)]">
                    {todayCount} {todayCount === 1 ? 'entry' : 'entries'} · −{formatMoney(todaySpent)}
                  </span>
                )}
              </div>

              {todayCount === 0 ? (
                <div className="rounded-[24px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] p-5 text-center space-y-1">
                  <Clock className="w-5 h-5 text-[var(--text-tertiary)] mx-auto opacity-70" />
                  <p className="text-[13.5px] font-medium text-[var(--text-secondary)]">No transactions recorded yet today</p>
                  <p className="text-[11.5px] text-[var(--text-tertiary)]">Tap Capture anytime to scan a payment</p>
                </div>
              ) : (
                <div className="rounded-[28px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] overflow-hidden divide-y divide-[var(--border-subtle)] shadow-xs">
                  {todayTransactions.map((tx) => {
                    const category = categories.find((c) => c.id === tx.categoryId);
                    const isIncome = tx.type === 'income';
                    const isTransfer = tx.type === 'transfer';
                    return (
                      <button
                        key={tx.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          onSelectTransaction(tx);
                        }}
                        className="w-full flex items-center justify-between p-4 min-h-[64px] text-left active:bg-[var(--bg-surface-2)] transition-colors cursor-pointer"
                      >
                        <div className="min-w-0 flex-1 pr-3">
                          <span className="block text-[15px] font-bold text-[var(--text-primary)] truncate">
                            {tx.merchant || 'Unknown'}
                          </span>
                          <span className="block text-[12px] text-[var(--text-secondary)] truncate mt-0.5">
                            {category?.name || 'Uncategorized'} · {tx.time ? formatTime(tx.time) : 'Today'}
                          </span>
                        </div>
                        <span
                          className={`shrink-0 tabular-nums text-[15px] font-bold ${
                            isIncome
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : isTransfer
                              ? 'text-[var(--text-secondary)]'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {isIncome ? `+${formatMoney(tx.amount)}` : isTransfer ? formatMoney(tx.amount) : `−${formatMoney(tx.amount)}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 5. View Full Journal Link */}
            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  useNavigationStore.getState().goRoot('journal');
                }}
                className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[var(--color-accent)] active:scale-95 transition-transform"
              >
                <span>Open Money Journal</span>
                <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
              </button>
            </div>
          </div>
        )}
      </FadeThrough>

      {/* Accounts & Wallets Sheet */}
      <AccountsOverviewSheet
        isOpen={isAccountsSheetOpen}
        onClose={() => setIsAccountsSheetOpen(false)}
      />
    </>
  );
};

const HomeSkeleton: React.FC = () => (
  <div className="space-y-5 pt-2" role="status" aria-label="Loading home">
    <div className="px-1 space-y-2" aria-hidden>
      <div className="nyvessa-skeleton h-3 w-28 rounded-full" />
      <div className="nyvessa-skeleton h-12 w-3/4 rounded-2xl" />
      <div className="nyvessa-skeleton h-3 w-24 rounded-full" />
    </div>
    <div className="nyvessa-skeleton h-44 rounded-[32px]" />
    <span className="sr-only">Loading your money overview</span>
  </div>
);
