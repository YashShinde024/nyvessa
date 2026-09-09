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
import type { Transaction, Category } from '../../types';
import { MoneyStory } from '../intelligence/MoneyStory';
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
          { id: 'this_month' as const, label: 'This Month' },
          { id: 'last_30_days' as const, label: '30 Days' },
          { id: 'last_month' as const, label: 'Last Month' },
          { id: 'this_year' as const, label: 'This Year' },
          { id: 'all' as const, label: 'All Time' },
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
          {/* OPENING — your money this period */}
          <section aria-label="Opening" className="px-1 pt-1">
            <p className={`${typeRoles.sectionHeading} text-[var(--text-tertiary)]`}>{periodRange.label}</p>
            <p className={`mt-1 ${typeRoles.heroAmount} text-[var(--text-primary)]`}>
              {formatMoney(summary.totalExpense)}
            </p>
            <p className={`mt-1 ${typeRoles.bodySmall} text-[var(--text-secondary)]`}>
              Spent · +{formatMoney(summary.totalIncome)} in
            </p>
            {momComparison && momComparison.percentageChange !== undefined && (
              <p className="mt-1.5 flex items-center gap-1.5 text-[13px] font-semibold">
                {momComparison.percentageChange <= 0 ? (
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                    <TrendingDown className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden />
                    {Math.abs(momComparison.percentageChange)}% lower than previous period
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
                    <TrendingUp className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden />
                    {momComparison.percentageChange}% higher than previous period
                  </span>
                )}
              </p>
            )}
          </section>
          {/* STORY 0: WHAT CHANGED — evidence-backed comparison */}
          <WhatChangedSection transactions={transactions} categories={categories} />

          {/* NEEDS ATTENTION — review center entry (duplicates, OCR, suggestions) */}
          {inboxCount > 0 && (
            <InsightCard
              title={inboxHeader || `${inboxCount} items need review`}
              body="Duplicates, scanned items and suggestions waiting for your call."
              onPress={() => setIsInboxOpen(true)}
            />
          )}
          {/* STORY 0b: MONEY STORY — signature flow from real totals */}
          <MoneyStory
            data={{
              income: summary.totalIncome,
              transfers: summary.totalTransfers ?? 0,
              spending: summary.totalExpense,
              balance: (summary.totalIncome ?? 0) - (summary.totalExpense ?? 0),
            }}
          />
          <MonthlyReplay transactions={transactions} />
          <MoneyTimeline transactions={transactions} onSelect={(tx) => { triggerHaptic('selection'); setFilter({ categoryId: tx.categoryId }); setActiveTab('transactions'); }} />
          {/* STORY 0c: FINANCIAL HEALTH — dimensions, never a score */}
          <HealthSection transactions={transactions} budgetLimit={settings.monthlyBudget || 0} />

          {/* WHERE IT WENT — ranked editorial, lead category first */}
          {categoryList.length > 0 && (
            <section aria-label="Where money went" className="space-y-2">
              <ChapterHeading
                kicker="Where it went"
                title={topCategory ? `${topCategory.name} leads` : 'Where it went'}
                body={topCategory ? `${topCategory.percentage.toFixed(0)}% of spending across ${topCategory.transactionCount} transactions` : undefined}
              />
              {topCategory && (
                <button
                  type="button"
                  onClick={() => handleCategoryDrillDown(topCategory.id)}
                  className="block w-full px-1 text-left active:scale-[0.99] transition-transform"
                  aria-label={`Drill into ${topCategory.name}`}
                >
                  <span className={`block ${typeRoles.numericLarge} text-[var(--text-primary)]`}>
                    {formatMoney(topCategory.amount)}
                  </span>
                  <span className={`mt-0.5 flex items-center gap-1 text-[13px] font-semibold text-[var(--color-accent)]`}>
                    {t('view')} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                  </span>
                </button>
              )}
              <div className="divide-y divide-[var(--border-subtle)]">
                {categoryList.slice(0, 6).map((cat, i) => (
                  <RankedRow
                    key={cat.id}
                    rank={i + 1}
                    name={cat.name}
                    detail={`${cat.percentage.toFixed(0)}% · ${cat.transactionCount} transactions`}
                    amount={formatMoney(cat.amount)}
                    share={cat.percentage / 100}
                    onPress={() => handleCategoryDrillDown(cat.id)}
                  />
                ))}
              </div>
            </section>
          )}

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
    </div>
  );
};

/** What Changed — current vs previous period, evidence only. */
const WhatChangedSection: React.FC<{ transactions: Transaction[]; categories: Category[] }> = ({
  transactions, categories,
}) => {
  const now = new Date();
  const curStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const prevD = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevStart = `${prevD.getFullYear()}-${String(prevD.getMonth() + 1).padStart(2, '0')}-01`;
  const prevLast = new Date(now.getFullYear(), now.getMonth(), 0);
  const prevEnd = `${prevLast.getFullYear()}-${String(prevLast.getMonth() + 1).padStart(2, '0')}-${String(prevLast.getDate()).padStart(2, '0')}`;
  const current = summarizePeriod(transactions, [], categories, curStart, localDateISO());
  const previous = summarizePeriod(transactions, [], categories, prevStart, prevEnd);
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
