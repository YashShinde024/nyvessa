import React, { useMemo } from 'react';
import { CalendarClock } from 'lucide-react';
import { BottomSheet } from '../ui/BottomSheet';
import { SheetCTA } from '../ui/primitives';
import { useTransactionStore } from '../../store/useTransactionStore';
import { FinanceEngine } from '../../finance/financeEngine';
import { getRecurringFeedback, setRecurringFeedback } from '../../finance/recurringFeedback';
import { formatCurrencyAmount } from '../../constants/currencies';
import { useAppStore } from '../../store/useAppStore';
import { triggerHaptic } from '../../utils/haptics';
import { useTranslation } from '../../i18n/useTranslation';
import type { RecurringInterval } from '../../finance/types';

const INTERVAL_YEAR_MULT: Record<RecurringInterval, number> = { weekly: 52, monthly: 12, yearly: 1 };

export const BillsHubSheet: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose,
}) => {
  const transactions = useTransactionStore((s) => s.transactions);
  const accounts = useTransactionStore((s) => s.accounts);
  const categories = useTransactionStore((s) => s.categories);
  const budgets = useTransactionStore((s) => s.budgets);
  const monthlyBudget = useAppStore((s) => s.settings.monthlyBudget);
  const currency = useAppStore((s) => s.settings.currency) || 'INR';
  const { t } = useTranslation();
  const [, force] = React.useReducer((x: number) => x + 1, 0);

  const { subs, recurring, monthlyTotal, yearlyTotal } = useMemo(() => {
    try {
      const analysis = FinanceEngine.analyze({
        transactions: transactions || [],
        accounts: accounts || [],
        categories: categories || [],
        budgets: budgets || [],
        period: 'this_month',
        monthlyBudgetLimit: monthlyBudget || 0,
      });
      const subs = (analysis.subscriptions || []).filter((s) => getRecurringFeedback(s.merchant) !== 'never');
      const recurring = (analysis.recurringExpenses || [])
        .filter((r) => (r.confidence === 'high' || r.confidence === 'medium') && getRecurringFeedback(r.merchant) !== 'never')
        .slice(0, 12);
      const monthlyTotal =
        subs.reduce((s, x) => s + (x.monthlyEquivalent || 0), 0) +
        recurring
          .filter((r) => !subs.some((s) => s.merchant.toLowerCase() === r.merchant.toLowerCase()))
          .reduce((s, r) => s + r.amount / (r.interval === 'weekly' ? 4 : r.interval === 'yearly' ? 1 / 12 : 1), 0);
      const yearlyTotal =
        subs.reduce((s, x) => s + x.monthlyEquivalent * 12, 0) +
        recurring.reduce((s, r) => s + r.amount * (INTERVAL_YEAR_MULT[r.interval] || 12), 0);
      return { subs, recurring, monthlyTotal, yearlyTotal };
    } catch {
      return { subs: [], recurring: [], monthlyTotal: 0, yearlyTotal: 0 };
    }
  }, [transactions, accounts, categories, budgets, monthlyBudget]);

  const money = (n: number) => {
    try {
      return formatCurrencyAmount(n, currency);
    } catch {
      return `₹${n}`;
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={t('billsHub')}
      subtitle={t('estimated')}
      size="form"
      surfaceId="bills-hub"
    >
      <div className="space-y-3 pb-2">
        <div className="grid grid-cols-2 gap-2">
          <div className="glass-panel-subtle rounded-2xl p-3">
            <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)] font-bold">{t('monthlyCost')}</div>
            <div className="text-base font-bold font-mono">{money(monthlyTotal)}</div>
          </div>
          <div className="glass-panel-subtle rounded-2xl p-3">
            <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)] font-bold">{t('yearlyCost')}</div>
            <div className="text-base font-bold font-mono">{money(yearlyTotal)}</div>
          </div>
        </div>

        {subs.length === 0 && recurring.length === 0 ? (
          <p className="text-xs text-center text-[var(--text-secondary)] py-6">
            No recurring commitments detected yet. They appear after 2–3 similar charges.
          </p>
        ) : (
          <div className="space-y-2">
            {subs.map((s) => (
              <CommitRow
                key={s.id}
                merchant={s.merchant}
                amount={s.amount}
                interval={s.frequency}
                next={s.nextExpectedDate}
                money={money}
                onNever={() => {
                  setRecurringFeedback(s.merchant, 'never');
                  force();
                }}
              />
            ))}
            {recurring
              .filter((r) => !subs.some((s) => s.merchant.toLowerCase() === r.merchant.toLowerCase()))
              .map((r) => (
                <CommitRow
                  key={r.id}
                  merchant={r.merchant}
                  amount={r.amount}
                  interval={r.interval}
                  next={r.nextExpectedDate}
                  money={money}
                  tracked={getRecurringFeedback(r.merchant) === 'confirmed'}
                  onTrack={() => {
                    setRecurringFeedback(r.merchant, 'confirmed');
                    force();
                  }}
                  onNever={() => {
                    setRecurringFeedback(r.merchant, 'never');
                    force();
                  }}
                />
              ))}
          </div>
        )}
        <p className="text-[10px] text-center text-[var(--text-tertiary)]">
          {t('estimated')} — predictions, not guaranteed billing dates.
        </p>

        <SheetCTA>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onClose();
            }}
            className="w-full py-3 rounded-2xl bg-[var(--text-primary)] text-[var(--bg-canvas)] font-bold text-xs cursor-pointer min-h-[48px] active:scale-[0.99] transition-transform"
          >
            {t('wrappedDone')}
          </button>
        </SheetCTA>
      </div>
    </BottomSheet>
  );
};

interface CommitRowProps {
  merchant: string;
  amount: number;
  interval: string;
  next?: string;
  money: (n: number) => string;
  tracked?: boolean;
  onTrack?: () => void;
  onNever: () => void;
}

const CommitRow: React.FC<CommitRowProps> = (props) => {
  const { t } = useTranslation();
  return (
    <div className="glass-panel-subtle rounded-2xl p-3 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarClock className="w-4 h-4 text-[var(--color-accent)] shrink-0" aria-hidden />
          <span className="text-xs font-bold truncate">{props.merchant}</span>
        </div>
        <span className="text-xs font-bold font-mono shrink-0">{props.money(props.amount)}</span>
      </div>
      <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
        <span className="capitalize">~{props.interval}</span>
        {props.next && <span>{t('nextExpected')}: {props.next}</span>}
      </div>
      <div className="flex gap-2 pt-0.5">
        {props.onTrack && !props.tracked && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('success');
              props.onTrack?.();
            }}
            className="flex-1 py-1.5 rounded-lg bg-[var(--text-primary)] text-[var(--bg-canvas)] text-[11px] font-bold cursor-pointer min-h-[36px]"
          >
            {t('confirmBtn')}
          </button>
        )}
        {props.tracked && (
          <span className="flex-1 py-1.5 text-center text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
            Tracked
          </span>
        )}
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            props.onNever();
          }}
          className="flex-1 py-1.5 rounded-lg glass-card text-[11px] font-semibold cursor-pointer min-h-[36px]"
        >
          {t('neverBtn')}
        </button>
      </div>
    </div>
  );
}
