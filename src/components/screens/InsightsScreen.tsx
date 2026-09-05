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
import { formatINR } from '../../utils/formatters';
import { triggerHaptic } from '../../utils/haptics';
import { FinanceEngine } from '../../finance/financeEngine';
import { FinancePeriodType } from '../../finance/types';
import { PdfReportModal } from '../modals/PdfReportModal';
import { BillsHubSheet } from '../intelligence/BillsHubSheet';
import { useTranslation } from '../../i18n/useTranslation';
import { NyvessaSection, AppearOnce } from '../ui/primitives';
import { motion } from 'motion/react';
import { motionDurations, motionEasings } from '../../styles/motion';

export const InsightsScreen: React.FC = () => {
  const { t } = useTranslation();
  const { transactions, categories, accounts, budgets, setFilter } = useTransactionStore();
  const { setActiveTab, settings } = useAppStore();
  const { showToast } = useToastStore();

  const [period, setPeriod] = useState<FinancePeriodType>('this_month');
  const [isPdfModalOpen, setIsPdfModalOpen] = useState(false);
  const [isBillsHubOpen, setIsBillsHubOpen] = useState(false);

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
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-neutral-100">
            {t('navInsights')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
            Spending patterns & financial trends
          </p>
        </div>

        {hasData && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setIsPdfModalOpen(true);
              }}
              className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl glass-panel-subtle text-slate-600 dark:text-neutral-400 cursor-pointer transition-colors text-xs font-semibold"
              title={t('exportReport')}
            >
              <FileText className="w-4 h-4 stroke-[2.2]" />
              <span className="hidden sm:inline">PDF</span>
            </button>

            <button
              type="button"
              onClick={handleExportSummary}
              className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl glass-panel-subtle text-slate-600 dark:text-neutral-400 cursor-pointer transition-colors"
              title={t('shareSummary')}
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
        <div className="glass-card rounded-3xl p-8 text-center space-y-3 mt-4">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 dark:bg-white/[0.04] text-slate-400 dark:text-neutral-400 flex items-center justify-center">
            <PieChart className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900 dark:text-neutral-100">
              No insights yet
            </h3>
            <p className="text-xs text-slate-500 dark:text-neutral-400 max-w-xs mx-auto">
              A few transactions are needed before meaningful spending patterns and insights appear.
            </p>
          </div>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setActiveTab('capture');
              }}
              className="px-4 py-2.5 rounded-2xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-bold shadow-xs cursor-pointer active:scale-95 transition-all"
            >
              {t('recordFirstExpense')}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* STORY 1: THE SPENDING HEADLINE */}
          <div className="nyx-hero-card rounded-3xl p-6 space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-neutral-400">
              {periodRange.label}
            </div>

            <div className="text-4xl sm:text-5xl font-bold font-mono tracking-tight text-slate-900 dark:text-neutral-100 tabular-nums">
              {formatINR(summary.totalExpense)}
            </div>

            {momComparison && momComparison.percentageChange !== undefined && (
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                {momComparison.percentageChange <= 0 ? (
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                    <TrendingDown className="w-3.5 h-3.5 stroke-[2.5]" />
                    {Math.abs(momComparison.percentageChange)}% lower than previous period
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
                    <TrendingUp className="w-3.5 h-3.5 stroke-[2.5]" />
                    {momComparison.percentageChange}% higher than previous period
                  </span>
                )}
              </div>
            )}
          </div>

          {/* STORY 2: LARGEST CATEGORY SPOTLIGHT */}
          {topCategory && (
            <AppearOnce
              onClick={() => handleCategoryDrillDown(topCategory.id)}
              className="glass-card rounded-3xl p-5 min-h-[88px] flex items-center justify-between cursor-pointer active:scale-[0.98] transition-transform"
            >
              <div className="space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-neutral-400">
                  Largest Category
                </div>
                <div className="text-lg font-bold text-slate-900 dark:text-neutral-100">
                  {topCategory.name}
                </div>
                <div className="text-xs text-slate-500 dark:text-neutral-400">
                  {topCategory.percentage.toFixed(0)}% of total spending ({topCategory.transactionCount} transactions)
                </div>
              </div>

              <div className="text-right space-y-1">
                <div className="text-lg font-bold font-mono text-slate-900 dark:text-neutral-100">
                  {formatINR(topCategory.amount)}
                </div>
                <div className="text-[10px] font-semibold text-[var(--color-accent)] flex items-center justify-end gap-0.5">
                  <span>{t('view')}</span>
                  <ArrowRight className="w-3 h-3" />
                </div>
              </div>
            </AppearOnce>
          )}

          {/* STORY 3: CATEGORY DISTRIBUTION */}
          {categoryList.length > 1 && (
            <NyvessaSection
              title="Category Breakdown"
              action={
                <span className="text-[11px] font-mono text-slate-400">
                  {categoryList.length} categories
                </span>
              }
            >
            <AppearOnce className="glass-card rounded-3xl p-5 space-y-4">

              {/* Stacked Bar — segments draw once via scaleX (transform-only) */}
              <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-white/[0.08] overflow-hidden flex">
                {categoryList.slice(0, 5).map((cat, idx) => {
                  const colors = [
                    'bg-slate-900 dark:bg-white',
                    'bg-emerald-500',
                    'bg-indigo-500',
                    'bg-amber-500',
                    'bg-teal-500',
                  ];
                  return (
                    <motion.div
                      key={cat.id}
                      initial={{ scaleX: 0 }}
                      whileInView={{ scaleX: 1 }}
                      viewport={{ once: true }}
                      transition={{ duration: motionDurations.emphasis, ease: motionEasings.out, delay: idx * 0.06 }}
                      style={{ width: `${Math.max(cat.percentage, 3)}%`, transformOrigin: 'left center' }}
                      className={`h-full ${colors[idx % colors.length]}`}
                      title={`${cat.name}: ${cat.percentage.toFixed(1)}%`}
                    />
                  );
                })}
              </div>

              {/* List */}
              <div className="divide-y divide-slate-100 dark:divide-white/[0.04] pt-1">
                {categoryList.slice(0, 5).map((cat) => (
                  <div
                    key={cat.id}
                    onClick={() => handleCategoryDrillDown(cat.id)}
                    className="py-2.5 min-h-[44px] flex items-center justify-between cursor-pointer active:bg-[var(--bg-surface-2)] rounded-xl px-2 -mx-2 transition-colors"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="text-xs font-bold text-slate-900 dark:text-neutral-100">
                        {cat.name}
                      </div>
                      <span className="text-[10px] font-mono text-slate-400">
                        {cat.percentage.toFixed(0)}%
                      </span>
                    </div>

                    <div className="text-xs font-bold font-mono text-slate-900 dark:text-neutral-100">
                      {formatINR(cat.amount)}
                    </div>
                  </div>
                ))}
              </div>
            </AppearOnce>
            </NyvessaSection>
          )}

          {/* STORY 4: RECURRING & SUBSCRIPTIONS */}
          {((analysis.recurringExpenses && analysis.recurringExpenses.length > 0) || (analysis.subscriptions && analysis.subscriptions.length > 0)) && (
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
    </div>
  );
};
