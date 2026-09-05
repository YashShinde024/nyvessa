import React, { useMemo } from 'react';
import { Activity } from 'lucide-react';
import { useTransactionStore } from '../../store/useTransactionStore';
import { FinanceEngine } from '../../finance/financeEngine';
import { buildMoneyPulse } from '../../finance/moneyPulse';
import { useAppStore } from '../../store/useAppStore';
import { triggerHaptic } from '../../utils/haptics';
import { useTranslation } from '../../i18n/useTranslation';

export const MoneyPulseCard: React.FC<{ onOpenInsights: () => void }> = ({ onOpenInsights }) => {
  const transactions = useTransactionStore((s) => s.transactions);
  const accounts = useTransactionStore((s) => s.accounts);
  const categories = useTransactionStore((s) => s.categories);
  const budgets = useTransactionStore((s) => s.budgets);
  const monthlyBudget = useAppStore((s) => s.settings.monthlyBudget);
  const { t } = useTranslation();

  const pulses = useMemo(() => {
    try {
      const analysis = FinanceEngine.analyze({
        transactions: transactions || [],
        accounts: accounts || [],
        categories: categories || [],
        budgets: budgets || [],
        period: 'this_month',
        monthlyBudgetLimit: monthlyBudget || 0,
      });
      return buildMoneyPulse(transactions || [], analysis);
    } catch {
      return [];
    }
  }, [transactions, accounts, categories, budgets, monthlyBudget]);

  if (pulses.length === 0) return null;

  return (
    <section aria-label={t('moneyPulse')} className="glass-card rounded-3xl p-4 space-y-2.5">
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-neutral-100">
          <Activity className="w-3.5 h-3.5 text-[var(--color-accent)]" aria-hidden />
          <span>{t('moneyPulse')}</span>
        </div>
        <button
          type="button"
          onClick={() => {
            triggerHaptic('selection');
            onOpenInsights();
          }}
          className="text-[11px] font-semibold text-[var(--color-accent)] cursor-pointer min-h-[32px]"
        >
          {t('viewDetails')}
        </button>
      </div>
      <ul className="space-y-1.5">
        {pulses.map((p) => (
          <li
            key={p.id}
            className="text-xs text-slate-700 dark:text-neutral-300 leading-relaxed glass-panel-subtle rounded-xl px-3 py-2"
          >
            {p.text}
          </li>
        ))}
      </ul>
    </section>
  );
};
