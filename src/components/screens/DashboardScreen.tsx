import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Plus,
  ArrowRight,
  TrendingDown,
  TrendingUp,
  Wallet,
  Clock,
  Camera,
  Sparkles,
  ChevronRight,
} from 'lucide-react';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useAppStore } from '../../store/useAppStore';
import { formatINR, formatDate, formatTime } from '../../utils/formatters';
import { useTranslation } from '../../i18n/useTranslation';
import { Transaction } from '../../types';
import { BudgetEditSheet } from '../modals/BudgetEditSheet';
import { AccountsOverviewSheet } from '../modals/AccountsOverviewSheet';
import { SpendingRhythm } from '../ui/SpendingRhythm';
import { triggerHaptic } from '../../utils/haptics';
import { FinanceEngine } from '../../finance/financeEngine';
import { CHARACTER_AVATARS, NEUTRAL_AVATAR_PLACEHOLDER } from '../../constants/characterAvatars';

interface DashboardScreenProps {
  onOpenCapture: () => void;
  onOpenManualAdd?: () => void;
  onSelectTransaction: (tx: Transaction) => void;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  onOpenCapture,
  onOpenManualAdd,
  onSelectTransaction,
}) => {
  // Granular store subscriptions — avoid whole-tree rerenders on unrelated state changes
  const transactions = useTransactionStore((s) => s.transactions);
  const accounts = useTransactionStore((s) => s.accounts);
  const categories = useTransactionStore((s) => s.categories);
  const budgets = useTransactionStore((s) => s.budgets);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const settings = useAppStore((s) => s.settings);
  const { t } = useTranslation();

  const [isBudgetSheetOpen, setIsBudgetSheetOpen] = useState(false);
  const [isAccountsSheetOpen, setIsAccountsSheetOpen] = useState(false);

  const now = new Date();
  const currentHour = now.getHours();
  const greeting =
    currentHour < 12
      ? t('greetingMorning')
      : currentHour < 17
      ? t('greetingAfternoon')
      : t('greetingEvening');
  const userName = settings.userName ? settings.userName.trim() : '';
  const userAvatar = settings.userAvatar || '';
  const todayStr = now.toISOString().split('T')[0];
  const currentMonthFull = now.toLocaleString('en-IN', { month: 'long' });

  // Deterministic on-device finance analysis from real SQLite state
  const analysis = useMemo(() => {
    return FinanceEngine.analyze({
      transactions: transactions || [],
      accounts: accounts || [],
      categories: categories || [],
      budgets: budgets || [],
      period: 'this_month',
      monthlyBudgetLimit: settings.monthlyBudget || 0,
    });
  }, [transactions, accounts, categories, budgets, settings.monthlyBudget]);

  const {
    summary,
    overallBudgetEvaluation,
    momComparison,
    insights = [],
  } = analysis;

  const totalBalance = summary?.currentBalance ?? 0;
  const monthlyIncome = summary?.totalIncome ?? 0;
  const monthlyExpense = summary?.totalExpense ?? 0;

  const hasBudgetConfigured = Boolean(settings.monthlyBudget && settings.monthlyBudget > 0);
  const budgetLimit = settings.monthlyBudget || 0;
  const budgetSpent = monthlyExpense;
  const budgetRemaining = Math.max(0, budgetLimit - budgetSpent);
  const budgetProgress = budgetLimit > 0 ? Math.min(100, (budgetSpent / budgetLimit) * 100) : 0;
  const isOverBudget = hasBudgetConfigured && budgetSpent > budgetLimit;
  const isNearBudget = hasBudgetConfigured && !isOverBudget && budgetProgress > 80;

  const hasTransactions = (transactions || []).length > 0;

  // Compute Today's transactions
  const { todayTransactions, todaySpent, todayCount } = useMemo(() => {
    const todayList = (transactions || []).filter((t) => t && t.date === todayStr);
    const spent = todayList
      .filter((t) => t && t.type === 'expense')
      .reduce((sum, t) => sum + (t.amount || 0), 0);
    return {
      todayTransactions: todayList,
      todaySpent: spent,
      todayCount: todayList.length,
    };
  }, [transactions, todayStr]);

  // Group recent transactions into natural day clusters (Today, Yesterday, etc.)
  const recentGroupedTransactions = useMemo(() => {
    const yesterdayDate = new Date();
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yesterdayStr = yesterdayDate.toISOString().split('T')[0];

    const groups: { label: string; date: string; items: Transaction[] }[] = [];
    const recentSlice = (transactions || []).slice(0, 8);

    recentSlice.forEach((tx) => {
      if (!tx) return;
      let label = formatDate(tx.date);
      if (tx.date === todayStr) label = 'Today';
      else if (tx.date === yesterdayStr) label = 'Yesterday';

      let group = groups.find((g) => g.label === label);
      if (!group) {
        group = { label, date: tx.date, items: [] };
        groups.push(group);
      }
      group.items.push(tx);
    });

    return groups;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, todayStr]);

  // Primary meaningful insight only if verified by local data
  const primaryInsight = useMemo(() => {
    if (!hasTransactions || !insights || insights.length === 0) return null;
    return insights[0];
  }, [hasTransactions, insights]);

  return (
    <>
      <div className="max-w-md mx-auto px-5 pt-3 pb-28 space-y-6 relative">
        {/* Subtle Environmental Depth Lighting */}
        <div
          className={`absolute top-0 right-0 w-64 h-64 rounded-full blur-3xl pointer-events-none transition-colors duration-700 ${
            isOverBudget
              ? 'bg-rose-500/[0.05] dark:bg-rose-500/[0.08]'
              : isNearBudget
              ? 'bg-amber-500/[0.05] dark:bg-amber-500/[0.08]'
              : 'bg-[var(--color-accent)]/[0.04]'
          }`}
        />

        {/* 1. TOP HEADER */}
        <header className="flex items-center justify-between pt-1 relative z-10">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setActiveTab('settings');
              }}
              className="w-10 h-10 rounded-2xl glass-panel-subtle flex items-center justify-center text-lg overflow-hidden border border-slate-200/80 dark:border-white/10 shadow-xs cursor-pointer active:scale-95 transition-transform"
              title="Settings & Profile"
            >
              {userAvatar.startsWith('data:') ? (
                <img
                  src={userAvatar}
                  alt="Profile"
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : userAvatar.startsWith('char:') ? (
                <div
                  className="w-full h-full p-0.5"
                  dangerouslySetInnerHTML={{
                    __html:
                      CHARACTER_AVATARS.find((c) => c.id === userAvatar.replace('char:', ''))?.svg ||
                      '',
                  }}
                />
              ) : (
                <img
                  src={NEUTRAL_AVATAR_PLACEHOLDER}
                  alt="Avatar"
                  className="w-full h-full object-contain p-1.5 opacity-70"
                />
              )}
            </button>

            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-neutral-100">
                {greeting}{userName ? `, ${userName}` : ''}
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-neutral-400 font-medium">
                {currentMonthFull} Overview
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setIsAccountsSheetOpen(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-2xl glass-panel-subtle text-xs font-semibold text-slate-700 dark:text-neutral-300 hover:text-slate-900 dark:hover:text-white border border-slate-200/60 dark:border-white/5 transition-all cursor-pointer active:scale-95"
            title="View linked accounts"
          >
            <Wallet className="w-3.5 h-3.5 text-slate-500 dark:text-neutral-400" />
            <span>{accounts.length} {accounts.length === 1 ? 'Account' : 'Accounts'}</span>
          </button>
        </header>

        {/* 2. FRESH USER HERO VS ACTIVE BALANCE HERO */}
        <AnimatePresence mode="popLayout">
          {!hasTransactions && totalBalance === 0 ? (
            <motion.section 
              initial={{ opacity: 0, y: 10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.4, ease: "easeOut" }}
              className="nyx-hero-card rounded-3xl p-6 sm:p-7 space-y-4 shadow-lg border border-[var(--color-accent)]/20 relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 w-32 h-32 bg-[var(--color-accent)]/10 blur-3xl rounded-full translate-x-1/2 -translate-y-1/2" />
            <div className="space-y-2">
              <span className="text-xs font-semibold text-[var(--color-accent)] tracking-wider uppercase">
                {t('welcomeTitle')}
              </span>
              <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                {userName ? `Welcome, ${userName}` : 'Welcome'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-neutral-400 leading-relaxed">
                Your financial picture will appear here as you start recording transactions.
              </p>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('medium');
                  if (onOpenManualAdd) onOpenManualAdd();
                  else onOpenCapture();
                }}
                className="py-3 px-4 rounded-2xl btn-accent-gradient font-bold text-xs flex items-center justify-center gap-2 cursor-pointer focus-ring"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>{t('addYourFirstExpense')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  onOpenCapture();
                }}
                className="py-3 px-4 rounded-2xl glass-panel-subtle text-slate-800 dark:text-neutral-200 hover:text-slate-950 dark:hover:text-white font-semibold text-xs flex items-center justify-center gap-2 border border-slate-200/60 dark:border-white/5 cursor-pointer active:scale-[0.98] transition-all"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{t('scanOrImport')}</span>
              </button>
            </div>
          </motion.section>
        ) : (
          <motion.section
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.4, ease: "easeOut" }}
            onClick={() => {
              triggerHaptic('light');
              setIsAccountsSheetOpen(true);
            }}
            className="nyx-hero-card rounded-3xl p-6 sm:p-7 transition-all cursor-pointer relative overflow-hidden group shadow-lg"
          >
            <div className="absolute inset-0 bg-gradient-to-br from-transparent to-[var(--color-accent)]/5 opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
            <div className="relative z-10 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500 dark:text-neutral-400 tracking-wider uppercase">
                  {t('availableBalance')}
                </span>
                <span className="text-xs font-medium text-slate-500 dark:text-neutral-400 font-mono">
                  {accounts.length} active
                </span>
              </div>

              {/* High-Contrast Financial Figure */}
              <div className="text-4xl sm:text-5xl font-bold font-mono tracking-tight text-slate-900 dark:text-white tabular-nums">
                {formatINR(totalBalance)}
              </div>
              <div className="accent-rule w-16" aria-hidden="true" />

              {/* Inflow vs Outflow Context Line */}
              <div className="pt-3 border-t border-slate-200/60 dark:border-white/[0.08] flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full dot-income" />
                  <span className="text-slate-500 dark:text-neutral-400 font-medium">{t('incomeLabel')}</span>
                  <span className="font-bold font-mono tabular-nums" style={{ color: 'var(--color-income)' }}>
                    +{formatINR(monthlyIncome)}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--text-secondary)]/60" />
                  <span className="text-slate-500 dark:text-neutral-400 font-medium">{t('spentLabel')}</span>
                  <span className="font-bold font-mono text-slate-900 dark:text-neutral-100 tabular-nums">
                    −{formatINR(monthlyExpense)}
                  </span>
                </div>
              </div>
            </div>
          </motion.section>
        )}
        </AnimatePresence>

        {/* 3. PRIMARY QUICK ACTION ROW */}
        <section className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('medium');
              if (onOpenManualAdd) onOpenManualAdd();
              else onOpenCapture();
            }}
            className="py-3 px-4 rounded-2xl btn-accent-gradient font-bold text-xs flex items-center justify-center gap-2 cursor-pointer focus-ring"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>{t('addExpense')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('medium');
              onOpenCapture();
            }}
            className="py-3 px-4 rounded-2xl glass-panel-subtle text-slate-800 dark:text-neutral-200 hover:text-slate-950 dark:hover:text-white font-semibold text-xs flex items-center justify-center gap-2 border border-slate-200/60 dark:border-white/5 cursor-pointer active:scale-[0.98] transition-all"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{t('quickScanReceipt')}</span>
          </button>
        </section>

        {/* 4. SPENDING RHYTHM (Only rendered if transactions exist) */}
        {hasTransactions && (
          <section className="glass-card rounded-3xl p-5 space-y-3">
            <SpendingRhythm
              transactions={transactions}
              monthlyBudget={budgetLimit > 0 ? budgetLimit : undefined}
            />
          </section>
        )}

        {/* 5. TODAY (Contextual & Adaptive) */}
        <section className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-bold text-slate-500 dark:text-neutral-400 uppercase tracking-wider">
              Today
            </span>
            {todayCount > 0 && (
              <span className="text-xs font-mono font-medium text-slate-600 dark:text-neutral-400">
                {todayCount} {todayCount === 1 ? 'transaction' : 'transactions'} · −{formatINR(todaySpent)}
              </span>
            )}
          </div>

          {todayCount === 0 ? (
            <div className="glass-card rounded-3xl p-4 flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-slate-800 dark:text-neutral-200">
                  Ready when you are.
                </div>
                <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                  No expenses recorded today yet.
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  if (onOpenManualAdd) onOpenManualAdd();
                  else onOpenCapture();
                }}
                className="px-3 py-1.5 rounded-xl glass-panel-subtle hover:glass-card text-xs font-semibold text-slate-900 dark:text-white transition-colors cursor-pointer"
              >
                + Add expense
              </button>
            </div>
          ) : (
            <div className="glass-card rounded-3xl p-3 divide-y divide-slate-100 dark:divide-white/[0.04]">
              {todayTransactions.slice(0, 4).map((tx) => {
                if (!tx) return null;
                const category = categories.find((c) => c.id === tx.categoryId);
                const isIncome = tx.type === 'income';
                const isTransfer = tx.type === 'transfer';

                return (
                  <div
                    key={tx.id}
                    onClick={() => {
                      triggerHaptic('selection');
                      onSelectTransaction(tx);
                    }}
                    className="py-2.5 px-2 flex items-center justify-between cursor-pointer hover:bg-slate-100/50 dark:hover:bg-white/[0.02] rounded-xl transition-colors group"
                  >
                    <div className="space-y-0.5 max-w-[65%]">
                      <div className="text-xs font-semibold text-slate-900 dark:text-neutral-100 group-hover:text-[var(--color-accent)] transition-colors truncate">
                        {tx.merchant}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-neutral-400 flex items-center gap-1.5 truncate">
                        <span>{category?.name || (isIncome ? 'Income' : isTransfer ? 'Transfer' : 'General')}</span>
                        <span>·</span>
                        <span>{tx.paymentMethod}</span>
                        {tx.time && (
                          <>
                            <span>·</span>
                            <span>{formatTime(tx.time)}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div
                      className={`text-xs font-bold font-mono tabular-nums shrink-0 ${
                        isIncome
                          ? 'text-income'
                          : isTransfer
                          ? 'text-transfer'
                          : 'text-slate-900 dark:text-neutral-100'
                      }`}
                    >
                      {isIncome ? `+${formatINR(tx.amount)}` : isTransfer ? `${formatINR(tx.amount)}` : `−${formatINR(tx.amount)}`}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 6. INSIGHT (Only shown when supported by real data) */}
        {primaryInsight && (
          <section className="glass-card rounded-3xl p-4.5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-neutral-100">
              <Sparkles className="w-3.5 h-3.5 text-[var(--color-accent)]" />
              <span>{primaryInsight.title}</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-neutral-400 leading-relaxed">
              {primaryInsight.description}
            </p>
          </section>
        )}

        {/* 7. BUDGET SECTION */}
        <section
          onClick={() => {
            triggerHaptic('light');
            setIsBudgetSheetOpen(true);
          }}
          className="glass-card rounded-3xl p-5 space-y-3 transition-all cursor-pointer group"
        >
          {hasBudgetConfigured ? (
            <>
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                    {currentMonthFull} Budget
                  </div>
                  <div className="text-base font-bold font-mono text-slate-900 dark:text-neutral-100 mt-0.5">
                    {formatINR(budgetLimit)}
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-xs text-slate-500 dark:text-neutral-400 font-medium">
                    {formatINR(budgetSpent)} spent
                  </div>
                  <div
                    className={`text-xs font-bold font-mono mt-0.5 ${
                      isOverBudget
                        ? 'text-rose-600 dark:text-rose-400'
                        : isNearBudget
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {isOverBudget
                      ? `${formatINR(budgetSpent - budgetLimit)} over`
                      : `${formatINR(budgetRemaining)} remaining`}
                  </div>
                </div>
              </div>

              {/* Progress Bar (accent gradient when healthy, semantic when stressed) */}
              <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-white/[0.08] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    isOverBudget
                      ? 'bg-rose-500'
                      : isNearBudget
                      ? 'bg-amber-500'
                      : ''
                  }`}
                  style={
                    isOverBudget || isNearBudget
                      ? { width: `${budgetProgress}%` }
                      : { width: `${budgetProgress}%`, backgroundImage: 'var(--accent-gradient)' }
                  }
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-neutral-400">
                <span>{t('tapToAdjustBudget')}</span>
                <span className="group-hover:text-slate-900 dark:group-hover:text-white transition-colors font-medium">
                  Adjust ›
                </span>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between py-1">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-neutral-100">
                  Set a monthly budget
                </div>
                <div className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                  Track your monthly spending pace and get limit alerts
                </div>
              </div>
              <div className="px-3 py-1.5 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-bold shrink-0">
                Set Budget
              </div>
            </div>
          )}
        </section>

        {/* 8. RECENT ACTIVITY TIMELINE */}
        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
              {t('recentActivity')}
            </span>
            {hasTransactions && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setActiveTab('transactions');
                }}
                className="text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-neutral-200 transition-colors cursor-pointer"
              >
                {t('seeAll')} ({transactions.length}) ›
              </button>
            )}
          </div>

          {!hasTransactions ? (
            <div className="glass-card rounded-3xl p-8 text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 dark:bg-white/[0.04] text-slate-400 dark:text-neutral-400 flex items-center justify-center">
                <Clock className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-neutral-100">
                  Nothing here yet
                </h4>
                <p className="text-xs text-slate-500 dark:text-neutral-400">
                  Add your first expense to start seeing your spending picture.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('medium');
                  if (onOpenManualAdd) onOpenManualAdd();
                  else onOpenCapture();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-semibold shadow-xs cursor-pointer active:scale-95"
              >
                <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>{t('addFirstExpenseShort')}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {recentGroupedTransactions.map((group) => (
                <div key={group.date} className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-neutral-400 px-1 uppercase tracking-wider">
                    {group.label}
                  </div>

                  <div className="glass-card rounded-3xl p-3 divide-y divide-slate-100 dark:divide-white/[0.04]">
                    {group.items.map((tx) => {
                      if (!tx) return null;
                      const category = categories.find((c) => c.id === tx.categoryId);
                      const isIncome = tx.type === 'income';
                      const isTransfer = tx.type === 'transfer';

                      return (
                        <div
                          key={tx.id}
                          onClick={() => {
                            triggerHaptic('selection');
                            onSelectTransaction(tx);
                          }}
                          className="py-2.5 px-2 flex items-center justify-between cursor-pointer hover:bg-slate-100/50 dark:hover:bg-white/[0.02] rounded-xl transition-colors group"
                        >
                          <div className="space-y-0.5 max-w-[65%]">
                            <div className="text-xs font-semibold text-slate-900 dark:text-neutral-100 group-hover:text-[var(--color-accent)] transition-colors truncate">
                              {tx.merchant}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-neutral-400 flex items-center gap-1.5 truncate">
                              <span>{category?.name || (isIncome ? 'Income' : isTransfer ? 'Transfer' : 'General')}</span>
                              <span>·</span>
                              <span>{tx.paymentMethod}</span>
                              {tx.time && (
                                <>
                                  <span>·</span>
                                  <span>{formatTime(tx.time)}</span>
                                </>
                              )}
                            </div>
                          </div>

                          <div
                            className={`text-xs font-bold font-mono tabular-nums shrink-0 ${
                              isIncome
                                ? 'text-income'
                                : isTransfer
                                ? 'text-transfer'
                                : 'text-slate-900 dark:text-neutral-100'
                            }`}
                          >
                            {isIncome ? `+${formatINR(tx.amount)}` : isTransfer ? `${formatINR(tx.amount)}` : `−${formatINR(tx.amount)}`}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Sheets */}
      <BudgetEditSheet
        isOpen={isBudgetSheetOpen}
        onClose={() => setIsBudgetSheetOpen(false)}
        currentBudget={budgetLimit}
        spentAmount={budgetSpent}
      />

      <AccountsOverviewSheet
        isOpen={isAccountsSheetOpen}
        onClose={() => setIsAccountsSheetOpen(false)}
      />
    </>
  );
};
