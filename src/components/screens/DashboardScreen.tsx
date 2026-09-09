import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Plus, ArrowLeftRight, TrendingUp, Camera, ArrowRight } from 'lucide-react';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useAppStore } from '../../store/useAppStore';
import { formatMoney, formatDate, formatTime } from '../../utils/formatters';
import { localDateISO } from '../../utils/dates';
import { useTranslation } from '../../i18n/useTranslation';
import { Transaction, TransactionType } from '../../types';
import { AccountsOverviewSheet } from '../modals/AccountsOverviewSheet';
import { triggerHaptic } from '../../utils/haptics';
import { FinanceEngine } from '../../finance/financeEngine';
import { CoreCalculations } from '../../finance/calculations/coreCalculations';
import { NumberMorph, FadeThrough, StaggerChildren, StaggerItem } from '../../styles/motionPrimitives';
import { typeRoles } from '../../styles/typography';
import { PremiumArtwork } from '../ui/PremiumArtwork';
import { TransactionRow, CaptureAction, InsightCard } from '../ui/premium';
import { EmptyComposition } from '../ui/screens';
import { MoneyPulseCard } from '../intelligence/MoneyPulseCard';
import { CHARACTER_AVATARS } from '../../constants/characterAvatars';

interface DashboardScreenProps {
  onOpenCapture: () => void;
  onOpenManualAdd?: (type?: TransactionType) => void;
  onOpenSplit?: () => void;
  onSelectTransaction: (tx: Transaction) => void;
}

/**
 * v0.5 HOME — a living financial space, rebuilt from zero.
 * Open canvas (no balance-in-a-card): date → identity → hero amount →
 * income/spend context → today → one insight → capture → deeper story.
 * Curated: pulse/where/wrapped/budgets live in Insights, not here.
 */
export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  onOpenCapture,
  onOpenManualAdd,
  onSelectTransaction,
}) => {
  const transactions = useTransactionStore((s) => s.transactions);
  const isStoreLoading = useTransactionStore((s) => s.isLoading);
  const accounts = useTransactionStore((s) => s.accounts);
  const categories = useTransactionStore((s) => s.categories);
  const budgets = useTransactionStore((s) => s.budgets);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const settings = useAppStore((s) => s.settings);
  const { t } = useTranslation();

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
  const todayStr = localDateISO(now);
  const mastheadDate = now
    .toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })
    .toUpperCase();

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

  const { summary, momComparison, insights = [] } = analysis;
  const totalBalance = summary?.currentBalance ?? 0;
  const monthlyIncome = summary?.totalIncome ?? 0;
  const monthlyExpense = summary?.totalExpense ?? 0;

  const hasTransactions = (transactions || []).length > 0;

  const { todayTransactions, todaySpent, todayCount } = useMemo(() => {
    const todayList = (transactions || []).filter((t) => t && t.date === todayStr);
    const spent = todayList
      .filter((t) => t && t.type === 'expense')
      .reduce((sum, t) => sum + CoreCalculations.txPaise(t) / 100, 0);
    return { todayTransactions: todayList, todaySpent: spent, todayCount: todayList.length };
  }, [transactions, todayStr]);

  const recentThree = useMemo(
    () => (transactions || []).filter(Boolean).slice(0, 3),
    [transactions]
  );

  const primaryInsight = useMemo(() => {
    if (!hasTransactions || !insights || insights.length === 0) return null;
    return insights[0];
  }, [hasTransactions, insights]);

  // Contextual state — only from real data, never invented.
  const contextLine = useMemo(() => {
    if (!hasTransactions) return null;
    const pct = momComparison?.percentageChange;
    if (typeof pct === 'number' && Math.abs(pct) >= 20) {
      return pct < 0 ? 'Spending is notably lower than last period.' : 'Something changed in your spending.';
    }
    const day = now.getDate();
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    if (lastDay - day <= 3) return 'Your month is closing out.';
    return 'This month so far.';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasTransactions, momComparison]);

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
      <span aria-hidden className="flex h-full w-full items-center justify-center text-[15px] font-bold text-[var(--color-accent)]">
        {initial}
      </span>
    );
  }, [userAvatar, userName]);

  const openManual = (type?: TransactionType) => {
    if (onOpenManualAdd) onOpenManualAdd(type);
    else onOpenCapture();
  };

  return (
    <>
      <FadeThrough className="mx-auto w-full max-w-md px-5 pt-2 pb-28">
        {isStoreLoading ? (
          <HomeSkeleton />
        ) : !hasTransactions && totalBalance === 0 ? (
          /* FRESH USER — story start, not a dashboard */
          <div className="space-y-6 pt-4">
            <div className="px-1">
              <p className={`${typeRoles.sectionHeading} text-[var(--text-tertiary)]`}>{mastheadDate}</p>
              <h1 className={`mt-1 ${typeRoles.display} text-[var(--text-primary)]`}>
                {greeting}{userName ? `, ${userName}` : ''}
              </h1>
            </div>
            <EmptyComposition
              artwork="welcome"
              title="Your money story starts here"
              body="Add your first expense and watch your financial picture take shape."
              actionLabel={t('addYourFirstExpense')}
              onAction={() => openManual('expense')}
            />
            <div className="grid grid-cols-2 gap-2">
              <CaptureAction icon={Camera} label={t('quickScanReceipt')} hint="Offline" onPress={onOpenCapture} />
              <CaptureAction icon={TrendingUp} label={t('incomeLabel')} onPress={() => openManual('income')} />
            </div>
          </div>
        ) : (
          <div className="space-y-7">
            {/* IDENTITY — date + avatar, quiet */}
            <div className="flex items-center justify-between px-1">
              <p className={`${typeRoles.sectionHeading} text-[var(--text-tertiary)]`}>{mastheadDate}</p>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setActiveTab('settings');
                }}
                aria-label={userName ? `Open profile, ${userName}` : 'Open profile'}
                className="h-10 w-10 overflow-hidden rounded-full bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] active:scale-95 transition-transform"
              >
                {avatarNode}
              </button>
            </div>

            {/* HERO — open canvas, artwork breathing behind the number */}
            <section aria-label={t('availableBalance')} className="relative px-1 pt-1">
              <PremiumArtwork
                variant="money"
                animated={false}
                className="pointer-events-none absolute -top-8 right-0 h-40 w-auto opacity-[0.16]"
              />
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setIsAccountsSheetOpen(true);
                }}
                aria-label={`Available balance ${formatMoney(Math.round(totalBalance))}. View accounts.`}
                className="relative block w-full text-left active:scale-[0.99] transition-transform"
              >
                <h1 className={`${typeRoles.headline} font-medium text-[var(--text-primary)]`}>
                  {greeting}{userName ? `, ${userName}` : ''}
                </h1>
                <NumberMorph
                  value={Math.round(totalBalance)}
                  format={(v) => formatMoney(Math.round(v))}
                  className={`${typeRoles.heroAmount} mt-1 block text-[var(--text-primary)]`}
                  label={`Available balance ${formatMoney(Math.round(totalBalance))}`}
                />
                <p className={`mt-1 ${typeRoles.label} uppercase tracking-[0.08em] text-[var(--text-tertiary)]`}>
                  Available
                </p>
              </button>

              {/* CONTEXT — income vs spend, tabular, stable */}
              <div className="mt-4 flex items-center gap-6 border-t border-[var(--border-subtle)] pt-3">
                <div>
                  <p className={`${typeRoles.caption} text-[var(--text-tertiary)]`}>{t('incomeLabel')}</p>
                  <NumberMorph
                    value={Math.round(monthlyIncome)}
                    format={(v) => `+${formatMoney(Math.round(v))}`}
                    className={`${typeRoles.heroSecondary} text-emerald-600 dark:text-emerald-400`}
                  />
                </div>
                <div aria-hidden className="h-8 w-px bg-[var(--border-subtle)]" />
                <div>
                  <p className={`${typeRoles.caption} text-[var(--text-tertiary)]`}>{t('spentLabel')}</p>
                  <NumberMorph
                    value={Math.round(monthlyExpense)}
                    format={(v) => `−${formatMoney(Math.round(v))}`}
                    className={`${typeRoles.heroSecondary} text-[var(--text-primary)]`}
                  />
                </div>
                {contextLine && (
                  <p className={`ml-auto max-w-[130px] text-right ${typeRoles.caption} text-[var(--text-secondary)]`}>
                    {contextLine}
                  </p>
                )}
              </div>
            </section>

            {/* TODAY — what happened recently */}
            <section aria-label="Today" className="space-y-2">
              <div className="flex items-baseline justify-between px-1">
                <h2 className={`${typeRoles.sectionHeading} text-[var(--text-secondary)]`}>Today</h2>
                {todayCount > 0 && (
                  <p className={`${typeRoles.caption} tabular-nums text-[var(--text-tertiary)]`}>
                    {todayCount} {todayCount === 1 ? 'transaction' : 'transactions'}
                    {todaySpent > 0 ? ` · −${formatMoney(todaySpent)}` : ''}
                  </p>
                )}
              </div>
              {todayCount === 0 ? (
                <p className={`px-1 ${typeRoles.bodySmall} text-[var(--text-tertiary)]`}>
                  Nothing recorded today yet.
                </p>
              ) : (
                <div className="overflow-hidden rounded-[20px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
                  {todayTransactions.slice(0, 4).map((tx) => {
                    if (!tx) return null;
                    const category = categories.find((c) => c.id === tx.categoryId);
                    return (
                      <TransactionRow
                        key={tx.id}
                        merchant={tx.merchant || 'Unknown'}
                        category={category?.name}
                        meta={tx.paymentMethod}
                        time={tx.time ? formatTime(tx.time) : undefined}
                        amount={formatMoney(tx.amount)}
                        direction={tx.type === 'expense' || tx.type === 'income' || tx.type === 'transfer' ? tx.type : 'unknown'}
                        onPress={() => onSelectTransaction(tx)}
                      />
                    );
                  })}
                </div>
              )}
            </section>

            {/* ONE INSIGHT — what matters now */}
            <MoneyPulseCard onOpenInsights={() => setActiveTab('insights')} />
            {primaryInsight && (
              <InsightCard
                title={primaryInsight.title}
                body={primaryInsight.description}
                onPress={() => setActiveTab('insights')}
              />
            )}

            {/* CAPTURE — hierarchy: Expense primary, rest quiet */}
            <section aria-label="Quick capture" className="space-y-2">
              <h2 className={`px-1 ${typeRoles.sectionHeading} text-[var(--text-secondary)]`}>Capture</h2>
              <div className="grid grid-cols-[1.4fr_1fr_1fr] gap-2">
                <CaptureAction icon={Plus} label="Expense" primary onPress={() => openManual('expense')} />
                <CaptureAction icon={TrendingUp} label="Income" onPress={() => openManual('income')} />
                <CaptureAction icon={Camera} label="Scan" hint="Offline" onPress={onOpenCapture} />
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={() => openManual('transfer')}
                className="flex w-full items-center justify-center gap-2 rounded-[20px] border border-[var(--border-subtle)] bg-transparent px-4 py-3 min-h-[52px] text-[13px] font-semibold text-[var(--text-secondary)] active:bg-[var(--bg-surface-1)]"
              >
                <ArrowLeftRight className="h-4 w-4" aria-hidden />
                Move money between accounts
              </motion.button>
            </section>

            {/* DEEPER STORY — recent + entry to timeline */}
            {recentThree.length > 0 && (
              <section aria-label={t('recentActivity')} className="space-y-2">
                <div className="flex items-baseline justify-between px-1">
                  <h2 className={`${typeRoles.sectionHeading} text-[var(--text-secondary)]`}>Recent</h2>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setActiveTab('transactions');
                    }}
                    className="flex items-center gap-1 text-[13px] font-semibold text-[var(--color-accent)] min-h-[44px]"
                  >
                    Full timeline
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </div>
                <StaggerChildren className="overflow-hidden rounded-[20px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
                  {recentThree.map((tx) => {
                    if (!tx) return null;
                    const category = categories.find((c) => c.id === tx.categoryId);
                    return (
                      <StaggerItem key={tx.id}>
                        <TransactionRow
                          merchant={tx.merchant || 'Unknown'}
                          category={category?.name}
                          meta={`${formatDate(tx.date)}${tx.paymentMethod ? ` · ${tx.paymentMethod}` : ''}`}
                          amount={formatMoney(tx.amount)}
                          direction={tx.type === 'expense' || tx.type === 'income' || tx.type === 'transfer' ? tx.type : 'unknown'}
                          onPress={() => onSelectTransaction(tx)}
                        />
                      </StaggerItem>
                    );
                  })}
                </StaggerChildren>
              </section>
            )}
          </div>
        )}
      </FadeThrough>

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
      <div className="nyvessa-skeleton relative overflow-hidden h-3 w-28 rounded-full" />
      <div className="nyvessa-skeleton relative overflow-hidden h-12 w-3/4 rounded-2xl" />
      <div className="nyvessa-skeleton relative overflow-hidden h-3 w-24 rounded-full" />
    </div>
    <div className="grid grid-cols-3 gap-2" aria-hidden>
      {[0, 1, 2].map((i) => (
        <div key={i} className="nyvessa-skeleton relative overflow-hidden h-24 rounded-[20px]" />
      ))}
    </div>
    <span className="sr-only">Loading your money overview</span>
  </div>
);
