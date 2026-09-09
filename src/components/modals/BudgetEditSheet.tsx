import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Target, Check, Layers, Plus, Trash2 } from 'lucide-react';
import { BottomSheet } from '../ui/BottomSheet';
import { SheetCTA } from '../ui/primitives';
import { useAppStore } from '../../store/useAppStore';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useToastStore } from '../../store/useToastStore';
import { formatINR, formatMoney } from '../../utils/formatters';
import { NumberMorph } from '../../styles/motionPrimitives';
import { getCurrencyConfig } from '../../constants/currencies';
import { getActiveCurrencyCode } from '../../utils/formatters';
import { triggerHaptic } from '../../utils/haptics';

interface BudgetEditSheetProps {
  isOpen: boolean;
  onClose: () => void;
  currentBudget: number;
  spentAmount: number;
}

export const BudgetEditSheet: React.FC<BudgetEditSheetProps> = ({
  isOpen,
  onClose,
  currentBudget,
  spentAmount,
}) => {
  const { settings, updateSettings } = useAppStore();
  const { budgets, categories, addBudget, updateBudget, deleteBudget, loadAllData } = useTransactionStore();
  const { showToast } = useToastStore();

  const [activeTab, setActiveTab] = useState<'overall' | 'category'>('overall');
  const [budgetVal, setBudgetVal] = useState<string>(
    (settings.monthlyBudget || currentBudget || '').toString()
  );

  // Category budget form state
  const [selectedCatId, setSelectedCatId] = useState<string>(categories[0]?.id || 'cat_food');
  const [catBudgetAmount, setCatBudgetAmount] = useState<string>('');

  const presets = [25000, 35000, 50000, 75000, 100000];

  const categoryBudgets = budgets.filter((b) => Boolean(b.categoryId));

  const handleSaveOverall = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(budgetVal);
    if (isNaN(num) || num <= 0) return;

    triggerHaptic('success');
    updateSettings({ monthlyBudget: num });

    try {
      const overallBudget = budgets.find((b) => !b.categoryId);
      if (overallBudget) {
        await updateBudget(overallBudget.id, { amount: num });
      } else {
        await addBudget({
          name: 'Monthly Overall Budget',
          amount: num,
          period: 'monthly',
          isActive: true,
        });
      }
      await loadAllData();
      showToast(`Monthly budget set to ${formatINR(num)}`);
      onClose();
    } catch (err) {
      console.warn('Could not sync budget to SQLite:', err);
      showToast('Failed to save budget');
    }
  };

  const handleAddCategoryBudget = async () => {
    const num = parseFloat(catBudgetAmount);
    if (isNaN(num) || num <= 0 || !selectedCatId) {
      showToast('Please enter a valid amount');
      return;
    }

    const cat = categories.find((c) => c.id === selectedCatId);
    const existing = budgets.find((b) => b.categoryId === selectedCatId);

    try {
      triggerHaptic('success');
      if (existing) {
        await updateBudget(existing.id, { amount: num });
        showToast(`Updated ${cat?.name || 'Category'} budget to ${formatINR(num)}`);
      } else {
        await addBudget({
          name: `${cat?.name || 'Category'} Budget`,
          categoryId: selectedCatId,
          amount: num,
          period: 'monthly',
          isActive: true,
        });
        showToast(`Set ${cat?.name || 'Category'} budget to ${formatINR(num)}`);
      }
      setCatBudgetAmount('');
    } catch {
      showToast('Failed to save category budget');
    }
  };

  const handleDeleteCatBudget = async (id: string) => {
    triggerHaptic('medium');
    try {
      await deleteBudget(id);
      showToast('Category budget removed');
    } catch {
      showToast('Failed to delete budget');
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Spending Budgets"
      subtitle="Adjust your overall allowance and category limits"
    >
      <div className="space-y-4">
        {/* Sub-tab navigation */}
        <div className="flex p-1 rounded-2xl glass-panel-subtle">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setActiveTab('overall');
            }}
            className={`flex-1 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'overall'
                ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:text-neutral-400'
            }`}
          >
            Overall Allowance
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setActiveTab('category');
            }}
            className={`flex-1 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'category'
                ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:text-neutral-400'
            }`}
          >
            Category Budgets ({categoryBudgets.length})
          </button>
        </div>

        {activeTab === 'overall' ? (
          <form onSubmit={handleSaveOverall} className="space-y-4">
            {/* Hero Budget Input */}
            <div className="py-5 px-3 glass-card rounded-3xl flex flex-col items-center justify-center">
              <div className="text-[11px] text-slate-500 dark:text-neutral-400 font-medium mb-1 uppercase tracking-wider">
                Target Allowance
              </div>
              <div className="flex items-center justify-center gap-1.5">
                <span className="text-3xl font-semibold text-slate-400 dark:text-neutral-400 font-mono" aria-hidden>{getCurrencyConfig(getActiveCurrencyCode()).symbol}</span>
                <input
                  type="number"
                  step="any"
                  autoFocus
                  required
                  value={budgetVal}
                  onChange={(e) => setBudgetVal(e.target.value)}
                  className="w-48 bg-transparent text-center font-bold text-4xl text-slate-900 dark:text-neutral-100 placeholder:text-slate-300 dark:placeholder:text-neutral-600 focus:outline-none tabular-nums font-mono"
                />
              </div>

              {/* Preset chips */}
              <div className="flex flex-wrap items-center justify-center gap-1.5 mt-3">
                {presets.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setBudgetVal(p.toString());
                    }}
                    className="text-[11px] font-mono py-1 px-2.5 rounded-xl glass-panel-subtle hover:glass-card text-slate-700 dark:text-neutral-300 transition-all cursor-pointer min-h-[36px]"
                  >
                    {formatMoney(p)}
                  </button>
                ))}
              </div>
            </div>

            {/* Target · spent · remaining — animated */}
            <BudgetTrio
              target={parseFloat(budgetVal) || 0}
              spent={spentAmount}
            />

            {/* Submit — canonical sticky CTA, always above keyboard/nav */}
            <SheetCTA>
              <button
                type="submit"
                className="w-full py-3.5 px-4 rounded-2xl bg-[var(--text-primary)] text-[var(--bg-canvas)] font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer active:scale-[0.99]"
              >
                <Check className="w-4 h-4 stroke-[2.5]" />
                <span>Update Overall Target</span>
              </button>
            </SheetCTA>
          </form>
        ) : (
          <div className="space-y-4">
            {/* Add Category Budget Card */}
            <div className="p-3.5 glass-card rounded-2xl space-y-3">
              <div className="text-xs font-bold text-slate-900 dark:text-neutral-100">
                Set Category Limit
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-medium text-slate-400 dark:text-neutral-500">Category</label>
                  <select
                    value={selectedCatId}
                    onChange={(e) => setSelectedCatId(e.target.value)}
                    className="w-full mt-1 glass-panel-subtle rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-neutral-100 focus:outline-none"
                  >
                    {categories
                      .filter((c) => c.type === 'expense')
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-medium text-slate-400 dark:text-neutral-500">Monthly Cap (₹)</label>
                  <input
                    type="number"
                    placeholder="e.g. 15000"
                    value={catBudgetAmount}
                    onChange={(e) => setCatBudgetAmount(e.target.value)}
                    className="w-full mt-1 glass-panel-subtle rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-neutral-100 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={handleAddCategoryBudget}
                className="w-full py-2 px-3 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Save Category Budget</span>
              </button>
            </div>

            {/* List of existing category budgets */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-neutral-400 uppercase tracking-wider px-1">
                Active Category Budgets
              </div>

              {categoryBudgets.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400 dark:text-neutral-500">
                  No category-specific budgets set.
                </div>
              ) : (
                <div className="space-y-1.5 divide-y divide-slate-100 dark:divide-white/[0.04]">
                  {categoryBudgets.map((b) => {
                    const cat = categories.find((c) => c.id === b.categoryId);
                    const percent = b.amount > 0 ? Math.min(100, Math.round(((b.spentAmount || 0) / b.amount) * 100)) : 0;
                    const over = (b.spentAmount || 0) > b.amount && b.amount > 0;
                    return (
                      <div
                        key={b.id}
                        className="py-2.5 px-3 rounded-xl glass-panel-subtle"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-slate-900 dark:text-neutral-200">
                              {cat?.name || b.name}
                            </div>
                            <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-neutral-500">
                              {formatMoney(b.spentAmount || 0)} of {formatMoney(b.amount)}
                              {' '}· {over ? 'over target' : `${percent}%`}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteCatBudget(b.id)}
                            aria-label={`Remove ${cat?.name || b.name} budget`}
                            className="flex min-h-[44px] min-w-[44px] items-center justify-center p-1.5 text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden />
                          </button>
                        </div>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200/70 dark:bg-white/[0.08]" aria-hidden>
                          <motion.span
                            className={`block h-full rounded-full ${over ? 'bg-rose-500' : 'bg-[var(--color-accent)]'}`}
                            initial={{ width: 0 }}
                            animate={{ width: `${percent}%` }}
                            transition={{ duration: 0.45, ease: 'easeOut' }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </BottomSheet>
  );
};

/** BudgetTrio — target · spent · remaining with animated progress. */
const BudgetTrio: React.FC<{ target: number; spent: number }> = ({ target, spent }) => {
  const remaining = Math.max(0, target - spent);
  const pct = target > 0 ? Math.min(100, (spent / target) * 100) : 0;
  const over = target > 0 && spent > target;
  return (
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-4 space-y-3">
      <div className="grid grid-cols-3 gap-2 text-center">
        <div>
          <p className="text-[11px] text-[var(--text-tertiary)]">Target</p>
          <NumberMorph value={target} format={(v) => formatMoney(v)} className="block text-[15px] font-bold tabular-nums text-[var(--text-primary)]" />
        </div>
        <div>
          <p className="text-[11px] text-[var(--text-tertiary)]">Spent</p>
          <NumberMorph value={spent} format={(v) => formatMoney(v)} className="block text-[15px] font-bold tabular-nums text-[var(--text-primary)]" />
        </div>
        <div>
          <p className="text-[11px] text-[var(--text-tertiary)]">Left</p>
          <NumberMorph
            value={remaining}
            format={(v) => formatMoney(v)}
            className={`block text-[15px] font-bold tabular-nums ${over ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}
          />
        </div>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-[var(--bg-surface-3)]" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Budget used">
        <motion.div
          className={`h-full rounded-full ${over ? 'bg-rose-500' : 'bg-[var(--color-accent)]'}`}
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.5, ease: 'easeOut' }}
        />
      </div>
      <p className="text-[11px] leading-relaxed text-[var(--text-tertiary)]">
        Monthly target and category caps are separate. Fixed commitments appear under Insights → What repeats.
      </p>
    </div>
  );
};
