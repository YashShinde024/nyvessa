import React, { useState, useMemo } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Calendar,
  Share2,
  PieChart,
  ArrowUpRight,
  Sparkles,
  Layers,
  ArrowRight,
  FileText,
} from 'lucide-react';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useAppStore } from '../../store/useAppStore';
import { useToastStore } from '../../store/useToastStore';
import { formatINR, formatMoney } from '../../utils/formatters';
import { triggerHaptic } from '../../utils/haptics';
import { FinanceEngine } from '../../finance/financeEngine';
import { FinancePeriodType } from '../../finance/types';
import { comparePeriods, summarizePeriod } from '../../finance/periodSummary';
import { buildWhatChanged } from '../../finance/whatChanged';
import { assessFinancialHealth } from '../../finance/financialHealth';
import { localDateISO } from '../../utils/dates';
import type { Transaction, Category, Account } from '../../types';
import { MoneyStory } from '../intelligence/MoneyStory';
import { buildMoneyStoryModel } from '../../finance/moneyStoryModel';
import { MoneyTimeline } from '../intelligence/MoneyTimeline';
import { MonthlyReplay } from '../intelligence/MonthlyReplay';
import { MoneyInboxSheet } from '../intelligence/MoneyInboxSheet';
import { WrappedEntryCard, WrappedStory } from '../intelligence/WrappedStory';
import { useInboxItems } from '../../hooks/useInboxItems';
import { inboxHeadline } from '../../domain/inbox/inboxBuilder';
import { PremiumHeader, PremiumSection, PremiumEmptyState, PremiumSurface, InsightCard } from '../ui/premium';
import { ChapterHeading, RankedRow } from '../ui/screens';
import { PremiumArtwork } from '../ui/PremiumArtwork';
import { FadeThrough, StaggerChildren, StaggerItem } from '../../styles/motionPrimitives';
import { typeRoles } from '../../styles/typography';
import { PdfReportModal } from '../modals/PdfReportModal';
import { BillsHubSheet } from '../intelligence/BillsHubSheet';
import { useTranslation } from '../../i18n/useTranslation';
import { NyvessaSection, AppearOnce } from '../ui/primitives';
import { motion } from 'motion/react';
import { motionDurations, motionEasings } from '../../styles/motion';
import { CashflowGraph } from '../charts/CashflowGraph';
import { CategorySpendingBars } from '../charts/CategorySpendingBars';
import { SpendingRhythmHeatmap } from '../charts/SpendingRhythmHeatmap';
import { FinancialHealthDimensions } from '../charts/FinancialHealthDimensions';
import { ChartFullscreenModal } from '../charts/ChartFullscreenModal';

export const InsightsScreen: React.FC<{ onSelectTransaction?: (tx: Transaction) => void }> = ({
  onSelectTransaction,
}) => {
  const { t } = useTranslation();
  const { transactions, categories, accounts, budgets, setFilter } = useTransactionStore();
  const { setActiveTab, settings } = useAppStore();
  const { showToast } = useToastStore();

  const [period, setPeriod] = useState<FinancePeriodType>('this_month');
  const [isPdfModalOpen, setIsPdfModalOpen] = useState(false);
  const [isBillsHubOpen, setIsBillsHubOpen] = useState(false);
  const [isInboxOpen, setIsInboxOpen] = useState(false);
  const [isWrappedOpen, setIsWrappedOpen] = useState(false);
  const [isFullscreenModalOpen, setIsFullscreenModalOpen] = useState(false);

  // Review center — rehomed here after Home curation (v0.5).
  const {
    items: inboxItems,
    count: inboxCount,
    categorySuggestions: inboxCatCtx,
    recurring: inboxRecCtx,
  } = useInboxItems(settings.currency);
  const inboxHeader = inboxHeadline(inboxCount);

  // Deterministic on-device financial analytics from real transactions
  const analysis = useMemo(() => {
    return FinanceEngine.analyze({
      transactions: transactions || [],
      accounts: accounts || [],
      categories: categories || [],
      budgets: budgets || [],
      period,
      monthlyBudgetLimit: settings.monthlyBudget || 0,
    });
  }, [transactions, accounts, categories, budgets, period, settings.monthlyBudget]);

  const {
    period: periodRange,
    summary,
    categories: categoryList = [],
    topMerchants = [],
    paymentMethods = [],
    momComparison,
    insights = [],
    anomalies = [],
    recurringExpenses = [],
  } = analysis;

  const topCategory = categoryList[0] || null;

  const handleCategoryDrillDown = (catId: string) => {
    triggerHaptic('selection');
    setFilter({ categoryId: catId, type: 'expense' });
    setActiveTab('transactions');
  };

  const handleExportSummary = () => {
    triggerHaptic('success');
    const text = `Expense Story (${periodRange.label})\n• Total Spent: ${formatINR(summary.totalExpense)}\n• Inflow: ${formatINR(summary.totalIncome)}\n• Top Category: ${topCategory?.name || 'None'} (${formatINR(topCategory?.amount || 0)})`;
    navigator.clipboard?.writeText(text).catch(() => {
      showToast('Clipboard unavailable on this device');
    });
    showToast('Summary copied to clipboard');
  };

  const hasData = (transactions || []).length > 0 && (summary.totalExpense > 0 || summary.totalIncome > 0);

  return (
    <div className="max-w-md mx-auto px-5 pt-3 pb-28 space-y-6">
      {/* Story-first header */}
      <div className="flex items-start justify-between gap-3">
        <PremiumHeader title={t('navInsights')} subtitle="What changed · where money went · what repeats" />
        {hasData && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setIsPdfModalOpen(true);
              }}
              className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl glass-panel-subtle text-slate-600 dark:text-neutral-400 cursor-pointer transition-colors text-xs font-semibold"
              title={t('exportReport')}
              aria-label={t('exportReport')}
            >
              <FileText className="w-4 h-4 stroke-[2.2]" />
              <span className="hidden sm:inline">PDF</span>
            </button>

            <button
              type="button"
              onClick={handleExportSummary}
              className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl glass-panel-subtle text-slate-600 dark:text-neutral-400 cursor-pointer transition-colors"
              title={t('shareSummary')}
              aria-label={t('shareSummary')}
            >
              <Share2 className="w-4 h-4 stroke-[2.2]" />
            </button>
          </div>
        )}
      </div>

      {/* Period Selector Tabs */}
      <div className="flex glass-panel-subtle p-1 rounded-2xl overflow-x-auto no-scrollbar">
        {[
          { id: 'this_month' as const, label: t('periodThisMonth') },
          { id: 'last_30_days' as const, label: t('periodLast30Days') },
          { id: 'last_month' as const, label: t('periodLastMonth') },
          { id: 'this_year' as const, label: t('periodThisYear') },
          { id: 'all' as const, label: t('periodAllTime') },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setPeriod(tab.id);
            }}
            className={`flex-1 py-1.5 px-3 min-h-[44px] rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer text-center ${
              period === tab.id
                ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] font-bold shadow-xs'
                : 'text-slate-500 dark:text-neutral-400'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {!hasData ? (
        <PremiumEmptyState
          artwork="insights"
          title="No insights yet"
          body="A few transactions are needed before meaningful spending patterns and insights appear."
          actionLabel={t('recordFirstExpense')}
          onAction={() => {
            triggerHaptic('selection');
            setActiveTab('capture');
          }}
        />
      ) : (
        <FadeThrough>
        <div className="space-y-8">
          {/* CHAPTER 01: THE STORY / HERO INSIGHT (Item 74 & 75) */}
          <section aria-label="Chapter 01: The Story" className="px-1 pt-1 space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono font-bold tracking-wider text-[var(--color-accent)] uppercase bg-[var(--color-accent-muted)] px-2 py-0.5 rounded-md">
                Chapter 01 · Trajectory
              </span>
              <span className="text-[12px] font-semibold text-[var(--text-tertiary)]">{periodRange.label}</span>
            </div>
            <p className={`mt-1 ${typeRoles.heroAmount} text-[var(--text-primary)] tracking-tight`}>
              {formatMoney(summary.totalExpense)}
            </p>
            <div className="flex items-center gap-2 text-[13px] text-[var(--text-secondary)] font-medium">
              <span>Total Outflow</span>
              <span>·</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">+{formatMoney(summary.totalIncome)} Inflow</span>
            </div>
            {momComparison && momComparison.percentageChange !== undefined && (
              <div className="pt-1">
                {momComparison.percentageChange <= 0 ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold border border-emerald-500/20">
                    <TrendingDown className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden />
                    {Math.abs(momComparison.percentageChange)}% lower than previous period
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-bold border border-rose-500/20">
                    <TrendingUp className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden />
                    {momComparison.percentageChange}% higher than previous period
                  </span>
                )}
              </div>
            )}
          </section>

          {/* CHAPTER 02: CASHFLOW FLOW GRAPH (Items 48, 49, 57, 58) */}
          <section aria-label="Chapter 02: Flow Dynamics">
            <CashflowGraph
              transactions={transactions}
              onSelectTransaction={onSelectTransaction}
              onExpandFullscreen={() => setIsFullscreenModalOpen(true)}
            />
          </section>

          {/* MONEY STORY — flagship narrative from the canonical ledger */}
          <section aria-label="Money Story">
            <MoneyStory
              model={buildMoneyStoryModel({
                transactions,
                accounts,
                categories,
                startDate: periodRange.startDate,
                endDate: periodRange.endDate,
                periodLabel: periodRange.label,
                keyChange: momComparison?.isDataSufficient ? momComparison.explanation : null,
              })}
            />
          </section>

          {/* CHAPTER 03: RANKED CAPITAL ALLOCATION (Item 50, 51) */}
          <section aria-label="Chapter 03: Capital Allocation">
            <CategorySpendingBars
              categories={categoryList.map((c) => ({
                categoryId: c.categoryId,
                name: c.name,
                color: c.color,
                icon: c.icon,
                amount: c.amount,
                amountPaise: Math.round(c.amount * 100),
                percentage: c.percentage,
                txCount: c.txCount,
              }))}
              transactions={transactions}
              totalExpense={summary.totalExpense}
              onSelectCategory={handleCategoryDrillDown}
              onSelectTransaction={onSelectTransaction}
            />
          </section>

          {/* CHAPTER 04: SPENDING RHYTHM HEATMAP (Item 69) */}
          <section aria-label="Chapter 04: Temporal Rhythm">
            <SpendingRhythmHeatmap
              transactions={transactions}
              onSelectTransaction={onSelectTransaction}
            />
          </section>

          {/* CHAPTER 05: WHAT CHANGED — evidence-backed velocity shifts */}
          <section aria-label="Chapter 05: What Changed" className="space-y-3 pt-2">
            <div className="flex items-center gap-2 px-1">
              <span className="text-[10px] font-mono font-bold tracking-wider text-[var(--color-accent)] uppercase bg-[var(--color-accent-muted)] px-2 py-0.5 rounded-md">
                Chapter 05 · Shifts
              </span>
              <span className="text-xs font-bold text-[var(--text-secondary)]">Velocity & Deviations</span>
            </div>
            <WhatChangedSection transactions={transactions} categories={categories} accounts={accounts} />
          </section>

          {/* CHAPTER 06: FINANCIAL HEALTH DIMENSIONS (Item 71) */}
          <section aria-label="Chapter 06: Financial Health">
            <FinancialHealthDimensions
              transactions={transactions}
              budgetLimit={settings.monthlyBudget || 0}
            />
          </section>

          {/* WHAT REPEATS — recurring vs likely vs confirmed, never auto-subscribed */}
          {(recurringExpenses.length > 0) && (
            <section aria-label="What repeats" className="space-y-2">
              <ChapterHeading
                kicker="What repeats"
                title="Recurring money"
                body="Detected from repeated billing. Nothing here is called a subscription until you confirm it."
                action={
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setIsBillsHubOpen(true);
                    }}
                    className="text-[13px] font-bold text-[var(--color-accent)] min-h-[44px]"
                  >
                    {t('billsHub')}
                  </button>
                }
              />
              <div className="overflow-hidden rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] divide-y divide-[var(--border-subtle)]">
                {recurringExpenses.slice(0, 5).map((rec) => (
                  <div key={rec.id} className="flex items-center justify-between px-4 py-3 min-h-[64px]">
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-bold text-[var(--text-primary)]">{rec.merchant}</p>
                      <p className="mt-0.5 truncate text-[12px] text-[var(--text-secondary)]">
                        {rec.subscriptionTier === 'confirmed-subscription'
                          ? 'Confirmed subscription'
                          : rec.subscriptionTier === 'likely-subscription'
                          ? 'Likely subscription'
                          : 'Recurring payment'} · {rec.interval} · next {rec.nextExpectedDate || 'soon'}
                      </p>
                    </div>
                    <p className="shrink-0 tabular-nums text-[15px] font-bold text-[var(--text-primary)]">
                      {formatMoney(rec.amount)}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* WHAT LOOKS UNUSUAL — evidence only */}
          {anomalies.length > 0 && (
            <section aria-label="Unusual spending" className="space-y-2">
              <ChapterHeading
                kicker="Unusual"
                title="Worth a look"
                body="Transactions that stand out from your normal pattern."
              />
              <div className="space-y-2">
                {anomalies.slice(0, 3).map((a) => (
                  <InsightCard
                    key={a.transactionId || a.merchant}
                    title={`${a.merchant} · ${formatMoney(a.amount)}`}
                    body={a.reason || 'Unusually large for this merchant.'}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Legacy recurring block removed in v0.5 — superseded by What repeats. */}
          {false && (
            <NyvessaSection
              title="Recurring & Subscriptions"
              action={
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setIsBillsHubOpen(true);
                  }}
                  className="text-[11px] font-bold text-[var(--color-accent)] cursor-pointer min-h-[32px]"
                >
                  {t('billsHub')} ›
                </button>
              }
            >
            <AppearOnce className="glass-card rounded-3xl p-5 space-y-3">

              <div className="divide-y divide-slate-100 dark:divide-white/[0.04] pt-1">
                {(analysis.recurringExpenses || []).slice(0, 5).map((rec) => (
                  <div key={rec.id} className="py-2.5 min-h-[44px] flex items-center justify-between">
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-neutral-100">
                        {rec.merchant}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-neutral-400 font-mono mt-0.5">
                        {rec.interval.toUpperCase()} · Next: {rec.nextExpectedDate || 'Expected soon'}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs font-bold font-mono text-slate-900 dark:text-neutral-100">
                        {formatINR(rec.amount)}
                      </div>
                      <div className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold inline-block">
                        {rec.confidence} confidence
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </AppearOnce>
            </NyvessaSection>
          )}

          {/* STORY 5: TOP MERCHANTS */}
          {topMerchants && topMerchants.length > 0 && (
            <NyvessaSection title={t('topMerchants')}>
            <AppearOnce className="glass-card rounded-3xl p-5 space-y-3">
              <div className="divide-y divide-slate-100 dark:divide-white/[0.04]">
                {topMerchants.slice(0, 4).map((m) => (
                  <div key={m.merchant} className="py-2 min-h-[44px] flex items-center justify-between">
                    <div className="text-xs font-bold text-slate-900 dark:text-neutral-100">
                      {m.merchant}
                    </div>
                    <div className="text-xs font-mono font-bold text-slate-900 dark:text-neutral-100">
                      {formatINR(m.totalExpense)}
                    </div>
                  </div>
                ))}
              </div>
            </AppearOnce>
            </NyvessaSection>
          )}

          {/* STORY 6: MEANINGFUL OBSERVATION */}
          {insights && insights.length > 0 && (
            <NyvessaSection title="Observation">
            <AppearOnce className="glass-panel-subtle rounded-3xl p-5 space-y-2 border border-slate-200/60 dark:border-white/[0.08]">
              <p className="text-xs text-slate-700 dark:text-neutral-300 leading-relaxed font-medium">
                {insights[0]?.message || 'Your spending velocity is consistent with previous patterns.'}
              </p>
              {insights[0]?.actionRecommendation && (
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold pt-1">
                  Tip: {insights[0].actionRecommendation}
                </p>
              )}
            </AppearOnce>
            </NyvessaSection>
          )}
        </div>
        </FadeThrough>
      )}

      {/* PDF Financial Report Modal */}
      <PdfReportModal
        isOpen={isPdfModalOpen}
        onClose={() => setIsPdfModalOpen(false)}
      />

      <BillsHubSheet
        isOpen={isBillsHubOpen}
        onClose={() => setIsBillsHubOpen(false)}
      />

      {/* Review center (rehomed from Home in v0.5) */}
      <MoneyInboxSheet
        isOpen={isInboxOpen}
        onClose={() => setIsInboxOpen(false)}
        items={inboxItems}
        actionContext={{ categorySuggestions: inboxCatCtx, recurring: inboxRecCtx }}
        onSelectTransaction={(tx) => {
          setIsInboxOpen(false);
          if (onSelectTransaction) onSelectTransaction(tx);
          else {
            setFilter({ categoryId: tx.categoryId });
            setActiveTab('transactions');
          }
        }}
        onOpenBackup={() => setActiveTab('settings')}
      />

      {/* Month wrapped — closing chapter */}
      <WrappedEntryCard onOpen={() => setIsWrappedOpen(true)} />
      <WrappedStory
        isOpen={isWrappedOpen}
        onClose={() => setIsWrappedOpen(false)}
      />

      {/* Analytical Studio Fullscreen Modal (Item 72) */}
      <ChartFullscreenModal
        isOpen={isFullscreenModalOpen}
        onClose={() => setIsFullscreenModalOpen(false)}
        transactions={transactions}
        categories={categoryList.map((c) => ({
          categoryId: c.categoryId,
          name: c.name,
          color: c.color,
          icon: c.icon,
          amount: c.amount,
          amountPaise: Math.round(c.amount * 100),
          percentage: c.percentage,
          txCount: c.txCount,
        }))}
        totalExpense={summary.totalExpense}
        onSelectTransaction={onSelectTransaction}
        onSelectCategory={handleCategoryDrillDown}
      />
    </div>
  );
};

/** What Changed — current vs previous period, evidence only. */
const WhatChangedSection: React.FC<{ transactions: Transaction[]; categories: Category[]; accounts: Account[] }> = ({
  transactions, categories, accounts,
}) => {
  const now = new Date();
  const curStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const prevD = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevStart = `${prevD.getFullYear()}-${String(prevD.getMonth() + 1).padStart(2, '0')}-01`;
  const prevLast = new Date(now.getFullYear(), now.getMonth(), 0);
  const prevEnd = `${prevLast.getFullYear()}-${String(prevLast.getMonth() + 1).padStart(2, '0')}-${String(prevLast.getDate()).padStart(2, '0')}`;
  const current = summarizePeriod(transactions, accounts, categories, curStart, localDateISO());
  const previous = summarizePeriod(transactions, accounts, categories, prevStart, prevEnd);
  const comparison = comparePeriods(current, previous);
  const rows = buildWhatChanged(comparison);
  if (!rows.length) return null;
  return (
    <PremiumSection title="What changed">
      <StaggerChildren className="space-y-2">
        {rows.slice(0, 4).map((r) => (
          <StaggerItem key={r.categoryId}>
            <InsightCard
              title={r.label}
              body={r.previous > 0 ? `${formatMoney(r.previous)} → ${formatMoney(r.current)}` : `${formatMoney(r.current)} this period`}
            />
          </StaggerItem>
        ))}
      </StaggerChildren>
    </PremiumSection>
  );
};

/** Financial Health — dimensions with explanations, never a score. */
const HealthSection: React.FC<{ transactions: Transaction[]; budgetLimit: number }> = ({
  transactions, budgetLimit,
}) => {
  const dims = assessFinancialHealth(transactions, budgetLimit);
  if (!dims.length) return null;
  return (
    <PremiumSection title="Financial health">
      <div className="space-y-2">
        {dims.map((d) => (
          <InsightCard
            key={d.id}
            title={`${d.label} · ${d.status === 'insufficient-data' ? 'Not enough data' : d.status}`}
            body={d.evidence}
          />
        ))}
      </div>
    </PremiumSection>
  );
};
