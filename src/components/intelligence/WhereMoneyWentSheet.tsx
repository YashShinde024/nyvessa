import React, { useMemo } from 'react';
import { BottomSheet } from '../ui/BottomSheet';
import { SheetCTA } from '../ui/primitives';
import { useTransactionStore } from '../../store/useTransactionStore';
import { summarizePeriod, comparePeriods } from '../../finance/periodSummary';
import { formatCurrencyAmount } from '../../constants/currencies';
import { useAppStore } from '../../store/useAppStore';
import { triggerHaptic } from '../../utils/haptics';
import { useTranslation } from '../../i18n/useTranslation';

function monthRange(offset = 0): { start: string; end: string; label: string } {
  const now = new Date();
  const base = new Date(now.getFullYear(), now.getMonth() - offset, 1);
  const start = `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-01`;
  const last = new Date(base.getFullYear(), base.getMonth() + 1, 0);
  const end = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`;
  const label = base.toLocaleString('en-IN', { month: 'long', year: 'numeric' });
  return { start, end, label };
}

export const WhereMoneyWentSheet: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose,
}) => {
  const transactions = useTransactionStore((s) => s.transactions);
  const accounts = useTransactionStore((s) => s.accounts);
  const categories = useTransactionStore((s) => s.categories);
  const currency = useAppStore((s) => s.settings.currency) || 'INR';
  const { t } = useTranslation();

  const { summary, prev, cmp, label } = useMemo(() => {
    const cur = monthRange(0);
    const prv = monthRange(1);
    const s = summarizePeriod(transactions || [], accounts || [], categories || [], cur.start, cur.end);
    const p = summarizePeriod(transactions || [], accounts || [], categories || [], prv.start, prv.end);
    return { summary: s, prev: p, cmp: comparePeriods(s, p), label: cur.label };
  }, [transactions, accounts, categories]);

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
      title={t('whereMoneyWent')}
      subtitle={label}
      size="form"
      surfaceId="where-money-went"
    >
      <div className="space-y-4 pb-2">
        <div className="text-center py-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            This month
          </div>
          <div className="nyvessa-amount-hero tabular-nums text-[var(--text-primary)]">
            {money(summary.expense)}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">spent · {summary.expenseCount} expenses</div>
        </div>

        {summary.categoryTotals.length === 0 ? (
          <p className="text-xs text-center text-[var(--text-secondary)] py-4">
            No spending this month yet.
          </p>
        ) : (
          <div className="space-y-2">
            {summary.categoryTotals.slice(0, 6).map((c) => (
              <div key={c.categoryId} className="glass-panel-subtle rounded-2xl p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[var(--text-primary)]">{c.name}</span>
                  <span className="font-mono font-bold">{money(c.amount)}</span>
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-[var(--bg-surface-2)] overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${Math.min(100, Math.max(2, c.percentage))}%`, background: c.color }}
                  />
                </div>
                <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
                  {Math.round(c.percentage)}%
                </div>
              </div>
            ))}
          </div>
        )}

        {summary.merchantTotals[0] && (
          <div className="glass-card rounded-2xl p-3.5 flex items-center justify-between text-xs">
            <span className="text-[var(--text-secondary)]">Top merchant</span>
            <span className="font-bold">
              {summary.merchantTotals[0].merchant} · {money(summary.merchantTotals[0].amount)}
            </span>
          </div>
        )}
        {summary.largestTransaction && (
          <div className="glass-card rounded-2xl p-3.5 flex items-center justify-between text-xs">
            <span className="text-[var(--text-secondary)]">Largest expense</span>
            <span className="font-bold font-mono">
              {summary.largestTransaction.merchant} · {money(summary.largestTransaction.amount)}
            </span>
          </div>
        )}
        {cmp.isDataSufficient && cmp.spendingPctChange !== null && (
          <div className="glass-card rounded-2xl p-3.5 text-xs text-center">
            <span className="text-[var(--text-secondary)]">vs last month: </span>
            <span className={`font-bold font-mono ${cmp.spendingPctChange <= 0 ? 'text-income' : 'text-expense'}`}>
              {cmp.spendingPctChange <= 0 ? '↓' : '↑'} {Math.abs(Math.round(cmp.spendingPctChange))}%
            </span>
          </div>
        )}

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
