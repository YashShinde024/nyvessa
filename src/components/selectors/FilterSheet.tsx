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
  const [startDate, setStartDate] = useState<string>(filter.startDate || '');
  const [endDate, setEndDate] = useState<string>(filter.endDate || '');
  const [minAmount, setMinAmount] = useState<string>(filter.minAmount ? filter.minAmount.toString() : '');
  const [maxAmount, setMaxAmount] = useState<string>(filter.maxAmount ? filter.maxAmount.toString() : '');

  useEffect(() => {
    if (isOpen) {
      setType(filter.type || 'all');
      setCategoryId(filter.categoryId);
      setAccountId(filter.accountId);
      setPaymentMethod(filter.paymentMethod);
      setStartDate(filter.startDate || '');
      setEndDate(filter.endDate || '');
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
      startDate: startDate || undefined,
      endDate: endDate || undefined,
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
    setStartDate('');
    setEndDate('');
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
    (startDate || endDate ? 1 : 0) +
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
          <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">Transaction Type</label>
          <div className="flex bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] p-1 rounded-2xl">
            {(['all', 'expense', 'income', 'transfer'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setType(t);
                }}
                className={`flex-1 py-1.5 rounded-xl text-xs font-medium capitalize transition-all cursor-pointer min-h-[44px] ${
                  type === t
                    ? 'bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] font-semibold shadow-xs'
                    : 'text-[var(--text-tertiary)]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* Category Selector */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
            <Tag className="w-3 h-3 text-[var(--text-tertiary)]" />
            <span>Category</span>
          </label>
          <select
            value={categoryId || ''}
            onChange={(e) => setCategoryId(e.target.value || undefined)}
            className="w-full bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] rounded-2xl px-3.5 py-2.5 text-xs text-[var(--text-primary)] focus:outline-none min-h-[44px]"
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
          <label className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
            <Wallet className="w-3 h-3 text-[var(--text-tertiary)]" />
            <span>Account</span>
          </label>
          <select
            value={accountId || ''}
            onChange={(e) => setAccountId(e.target.value || undefined)}
            className="w-full bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] rounded-2xl px-3.5 py-2.5 text-xs text-[var(--text-primary)] focus:outline-none min-h-[44px]"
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
          <label className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
            <CreditCard className="w-3 h-3 text-[var(--text-tertiary)]" />
            <span>Payment Method</span>
          </label>
          <select
            value={paymentMethod || ''}
            onChange={(e) => setPaymentMethod(e.target.value || undefined)}
            className="w-full bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] rounded-2xl px-3.5 py-2.5 text-xs text-[var(--text-primary)] focus:outline-none min-h-[44px]"
          >
            <option value="">All Methods</option>
            <option value="UPI">UPI</option>
            <option value="Card">Card</option>
            <option value="Cash">Cash</option>
            <option value="Bank">Bank Transfer</option>
            <option value="Other">Other</option>
          </select>
        </div>

        {/* Date Range */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
            <DollarSign className="w-3 h-3 text-[var(--text-tertiary)]" />
            <span>Date range</span>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              aria-label="Start date"
              value={startDate}
              max={endDate || undefined}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] rounded-2xl px-3.5 py-2.5 text-xs text-[var(--text-primary)] focus:outline-none min-h-[44px]"
            />
            <input
              type="date"
              aria-label="End date"
              value={endDate}
              min={startDate || undefined}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] rounded-2xl px-3.5 py-2.5 text-xs text-[var(--text-primary)] focus:outline-none min-h-[44px]"
            />
          </div>
        </div>

        {/* Amount Range */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold text-[var(--text-secondary)]">Amount Range (₹)</label>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              placeholder="Min amount"
              value={minAmount}
              onChange={(e) => setMinAmount(e.target.value)}
              className="w-full bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] rounded-2xl px-3.5 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none font-mono min-h-[44px]"
            />
            <input
              type="number"
              placeholder="Max amount"
              value={maxAmount}
              onChange={(e) => setMaxAmount(e.target.value)}
              className="w-full bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] rounded-2xl px-3.5 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none font-mono min-h-[44px]"
            />
          </div>
        </div>

        {/* Actions — sticky so Apply never hides behind the IME (Phase 8) */}
        <div className="sticky bottom-0 -mx-5 px-5 pt-3 pb-safe bg-gradient-to-t from-[var(--bg-canvas)] via-[var(--bg-canvas)]/95 to-transparent flex gap-2">
          {activeCount > 0 && (
            <button
              type="button"
              onClick={handleReset}
              className="py-3 px-4 rounded-2xl bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] text-[var(--text-secondary)] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer min-h-[44px]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleApply}
            className="flex-1 py-3 px-4 rounded-2xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer active:scale-[0.99] min-h-[44px]"
          >
            <Check className="w-4 h-4 stroke-[2.5]" />
            <span>Apply filters {activeCount > 0 ? `(${activeCount})` : ''}</span>
          </button>
        </div>
      </div>
    </BottomSheet>
  );
};
