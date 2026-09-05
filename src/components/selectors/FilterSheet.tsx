import React, { useState, useEffect } from 'react';
import { Filter, RotateCcw, Check, Tag, Wallet, CreditCard, DollarSign } from 'lucide-react';
import { BottomSheet } from '../ui/BottomSheet';
import { TransactionFilter } from '../../types';
import { useTransactionStore } from '../../store/useTransactionStore';
import { triggerHaptic } from '../../utils/haptics';

interface FilterSheetProps {
  isOpen: boolean;
  onClose: () => void;
  filter: TransactionFilter;
  onApplyFilter: (filter: Partial<TransactionFilter>) => void;
  onResetFilter: () => void;
}

export const FilterSheet: React.FC<FilterSheetProps> = ({
  isOpen,
  onClose,
  filter,
  onApplyFilter,
  onResetFilter,
}) => {
  const { categories, accounts } = useTransactionStore();

  const [type, setType] = useState<TransactionFilter['type']>(filter.type || 'all');
  const [categoryId, setCategoryId] = useState<string | undefined>(filter.categoryId);
  const [accountId, setAccountId] = useState<string | undefined>(filter.accountId);
  const [paymentMethod, setPaymentMethod] = useState<string | undefined>(filter.paymentMethod);
  const [minAmount, setMinAmount] = useState<string>(filter.minAmount ? filter.minAmount.toString() : '');
  const [maxAmount, setMaxAmount] = useState<string>(filter.maxAmount ? filter.maxAmount.toString() : '');

  useEffect(() => {
    if (isOpen) {
      setType(filter.type || 'all');
      setCategoryId(filter.categoryId);
      setAccountId(filter.accountId);
      setPaymentMethod(filter.paymentMethod);
      setMinAmount(filter.minAmount ? filter.minAmount.toString() : '');
      setMaxAmount(filter.maxAmount ? filter.maxAmount.toString() : '');
    }
  }, [isOpen, filter]);

  const handleApply = () => {
    triggerHaptic('selection');
    const min = minAmount ? parseFloat(minAmount) : undefined;
    const max = maxAmount ? parseFloat(maxAmount) : undefined;

    onApplyFilter({
      type,
      categoryId,
      accountId,
      paymentMethod,
      minAmount: !isNaN(min as number) ? min : undefined,
      maxAmount: !isNaN(max as number) ? max : undefined,
    });
    onClose();
  };

  const handleReset = () => {
    triggerHaptic('light');
    setType('all');
    setCategoryId(undefined);
    setAccountId(undefined);
    setPaymentMethod(undefined);
    setMinAmount('');
    setMaxAmount('');
    onResetFilter();
    onClose();
  };

  const activeCount =
    (type !== 'all' ? 1 : 0) +
    (categoryId ? 1 : 0) +
    (accountId ? 1 : 0) +
    (paymentMethod ? 1 : 0) +
    (minAmount || maxAmount ? 1 : 0);

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Filter Transactions"
      subtitle="Refine by transaction attributes"
    >
      <div className="space-y-4">
        {/* Type Segmented Control */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-neutral-300">Transaction Type</label>
          <div className="flex glass-panel-subtle p-1 rounded-2xl">
            {(['all', 'expense', 'income', 'transfer'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setType(t);
                }}
                className={`flex-1 py-1.5 rounded-xl text-xs font-medium capitalize transition-all cursor-pointer ${
                  type === t
                    ? 'bg-white text-slate-900 dark:bg-white/[0.14] dark:text-white font-semibold shadow-xs'
                    : 'text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-neutral-200'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* Category Selector */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold text-slate-600 dark:text-neutral-300 flex items-center gap-1.5">
            <Tag className="w-3 h-3 text-slate-400 dark:text-neutral-400" />
            <span>Category</span>
          </label>
          <select
            value={categoryId || ''}
            onChange={(e) => setCategoryId(e.target.value || undefined)}
            className="w-full glass-panel-subtle rounded-2xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-neutral-100 focus:outline-none"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* Account Selector */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold text-slate-600 dark:text-neutral-300 flex items-center gap-1.5">
            <Wallet className="w-3 h-3 text-slate-400 dark:text-neutral-400" />
            <span>Account</span>
          </label>
          <select
            value={accountId || ''}
            onChange={(e) => setAccountId(e.target.value || undefined)}
            className="w-full glass-panel-subtle rounded-2xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-neutral-100 focus:outline-none"
          >
            <option value="">All Accounts</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.type.toUpperCase()})
              </option>
            ))}
          </select>
        </div>

        {/* Payment Method */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold text-slate-600 dark:text-neutral-300 flex items-center gap-1.5">
            <CreditCard className="w-3 h-3 text-slate-400 dark:text-neutral-400" />
            <span>Payment Method</span>
          </label>
          <select
            value={paymentMethod || ''}
            onChange={(e) => setPaymentMethod(e.target.value || undefined)}
            className="w-full glass-panel-subtle rounded-2xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-neutral-100 focus:outline-none"
          >
            <option value="">All Methods</option>
            <option value="UPI">UPI</option>
            <option value="Card">Card</option>
            <option value="Cash">Cash</option>
            <option value="Bank">Bank Transfer</option>
            <option value="Other">Other</option>
          </select>
        </div>

        {/* Amount Range */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold text-slate-600 dark:text-neutral-300">Amount Range (₹)</label>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              placeholder="Min amount"
              value={minAmount}
              onChange={(e) => setMinAmount(e.target.value)}
              className="w-full glass-panel-subtle rounded-2xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-neutral-100 placeholder:text-slate-400 dark:placeholder:text-neutral-600 focus:outline-none font-mono"
            />
            <input
              type="number"
              placeholder="Max amount"
              value={maxAmount}
              onChange={(e) => setMaxAmount(e.target.value)}
              className="w-full glass-panel-subtle rounded-2xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-neutral-100 placeholder:text-slate-400 dark:placeholder:text-neutral-600 focus:outline-none font-mono"
            />
          </div>
        </div>

        {/* Actions — sticky so Apply never hides behind the IME (Phase 8) */}
        <div className="sticky bottom-0 -mx-5 px-5 pt-3 pb-safe bg-gradient-to-t from-[var(--bg-canvas)] via-[var(--bg-canvas)]/95 to-transparent flex gap-2">
          {activeCount > 0 && (
            <button
              type="button"
              onClick={handleReset}
              className="py-3 px-4 rounded-2xl glass-panel-subtle hover:glass-card text-slate-700 dark:text-neutral-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleApply}
            className="flex-1 py-3 px-4 rounded-2xl bg-slate-900 text-white dark:bg-neutral-100 dark:text-neutral-950 hover:bg-slate-800 dark:hover:bg-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer active:scale-[0.99]"
          >
            <Check className="w-4 h-4 stroke-[2.5]" />
            <span>Apply filters {activeCount > 0 ? `(${activeCount})` : ''}</span>
          </button>
        </div>
      </div>
    </BottomSheet>
  );
};
