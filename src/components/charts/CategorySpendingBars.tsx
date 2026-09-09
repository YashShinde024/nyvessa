import React, { useState } from 'react';
import { ChevronDown, ChevronUp, ArrowRight, TrendingUp, TrendingDown, Layers } from 'lucide-react';
import type { Category, Transaction } from '../../types';
import { PeriodCategoryTotal } from '../../finance/periodSummary';
import { formatMoney } from '../../utils/formatters';
import { triggerHaptic } from '../../utils/haptics';
import { motion, AnimatePresence } from 'motion/react';

interface CategorySpendingBarsProps {
  categories: PeriodCategoryTotal[];
  transactions: Transaction[];
  totalExpense: number;
  onSelectCategory?: (categoryId: string) => void;
  onSelectTransaction?: (tx: Transaction) => void;
  className?: string;
}

export const CategorySpendingBars: React.FC<CategorySpendingBarsProps> = ({
  categories,
  transactions,
  totalExpense,
  onSelectCategory,
  onSelectTransaction,
  className = '',
}) => {
  const [expandedCategoryId, setExpandedCategoryId] = useState<string | null>(null);

  // Ranked categories descending by amount
  const sorted = React.useMemo(() => {
    return [...(categories || [])].sort((a, b) => b.amount - a.amount);
  }, [categories]);

  const maxAmount = sorted[0]?.amount || 1;

  const toggleExpand = (catId: string) => {
    triggerHaptic('selection');
    setExpandedCategoryId((prev) => (prev === catId ? null : catId));
  };

  if (!sorted.length || totalExpense <= 0) {
    return null;
  }

  return (
    <div className={`rounded-[28px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] p-5 shadow-xs space-y-4 ${className}`}>
      {/* Editorial Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono font-bold tracking-wider text-[var(--color-accent)] uppercase bg-[var(--color-accent-muted)] px-2 py-0.5 rounded-md">
              Wallet Share
            </span>
            <span className="text-xs font-bold text-[var(--text-secondary)]">Ranked Flowing Allocation</span>
          </div>
          <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
            Where your capital went
          </p>
        </div>
        <span className="text-xs font-mono font-bold text-[var(--text-tertiary)]">
          {sorted.length} {sorted.length === 1 ? 'category' : 'categories'}
        </span>
      </div>

      {/* Flowing Ranked Bars (No Pie Charts - Item 50) */}
      <div className="space-y-3">
        {sorted.slice(0, 7).map((cat, index) => {
          const isExpanded = expandedCategoryId === cat.categoryId;
          const sharePct = totalExpense > 0 ? (cat.amount / totalExpense) * 100 : 0;
          const barFillWidth = Math.max((cat.amount / maxAmount) * 100, 4);

          // Find transactions for this category
          const catTransactions = (transactions || [])
            .filter((t) => t && t.categoryId === cat.categoryId && t.type === 'expense')
            .sort((a, b) => (b.amount || 0) - (a.amount || 0));

          return (
            <div
              key={cat.categoryId}
              className={`rounded-2xl border transition-all duration-200 overflow-hidden ${
                isExpanded
                  ? 'border-[var(--color-accent)]/40 bg-[var(--bg-surface-2)]/80 shadow-xs'
                  : 'border-transparent hover:bg-[var(--bg-surface-2)]/40'
              }`}
            >
              {/* Primary Bar Row */}
              <button
                type="button"
                onClick={() => toggleExpand(cat.categoryId)}
                className="w-full text-left p-2.5 flex items-center gap-3 cursor-pointer group"
                aria-expanded={isExpanded}
              >
                {/* Rank & Category Icon */}
                <span className="text-[11px] font-mono font-bold text-[var(--text-tertiary)] w-4 text-center shrink-0">
                  0{index + 1}
                </span>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-bold text-[var(--text-primary)] truncate group-hover:text-[var(--color-accent)] transition-colors">
                      {cat.name}
                    </span>
                    <div className="flex items-baseline gap-2">
                      <span className="text-xs font-mono font-bold text-[var(--text-primary)]">
                        {formatMoney(cat.amount)}
                      </span>
                      <span className="text-[11px] font-mono text-[var(--text-tertiary)]">
                        {sharePct.toFixed(0)}%
                      </span>
                    </div>
                  </div>

                  {/* Flowing Precision Bar Track */}
                  <div className="h-2 w-full bg-[var(--bg-surface-2)] rounded-full overflow-hidden relative">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${barFillWidth}%` }}
                      transition={{ duration: 0.5, ease: 'easeOut' }}
                      className="h-full rounded-full"
                      style={{
                        backgroundColor: cat.color || 'var(--color-accent)',
                      }}
                    />
                  </div>
                </div>

                {/* Expand Indicator */}
                <div className="text-[var(--text-tertiary)] group-hover:text-[var(--text-primary)] transition-colors shrink-0">
                  {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </div>
              </button>

              {/* Expanded Category Details & Trend (Item 50 & 51) */}
              <AnimatePresence>
                {isExpanded && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="px-3 pb-3 pt-1 border-t border-[var(--border-subtle)] space-y-3"
                  >
                    {/* Metrics Grid */}
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <div className="p-2 rounded-xl bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] text-center">
                        <span className="text-[10px] text-[var(--text-tertiary)] uppercase font-bold block">Transactions</span>
                        <span className="text-xs font-mono font-bold text-[var(--text-primary)]">{cat.txCount}</span>
                      </div>
                      <div className="p-2 rounded-xl bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] text-center">
                        <span className="text-[10px] text-[var(--text-tertiary)] uppercase font-bold block">Avg / Tx</span>
                        <span className="text-xs font-mono font-bold text-[var(--text-primary)]">
                          {formatMoney(cat.txCount > 0 ? Math.round(cat.amount / cat.txCount) : 0)}
                        </span>
                      </div>
                      <div className="p-2 rounded-xl bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] text-center">
                        <span className="text-[10px] text-[var(--text-tertiary)] uppercase font-bold block">Wallet %</span>
                        <span className="text-xs font-mono font-bold text-[var(--text-primary)]">{sharePct.toFixed(1)}%</span>
                      </div>
                    </div>

                    {/* Top Supporting Transactions for this Category */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5 px-0.5">
                        <span className="text-[11px] font-bold text-[var(--text-secondary)]">
                          Top transactions
                        </span>
                        {onSelectCategory && (
                          <button
                            type="button"
                            onClick={() => onSelectCategory(cat.categoryId)}
                            className="text-[11px] font-bold text-[var(--color-accent)] flex items-center gap-1 hover:underline cursor-pointer"
                          >
                            View all <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>

                      <div className="space-y-1">
                        {catTransactions.slice(0, 3).map((tx) => (
                          <button
                            key={tx.id}
                            type="button"
                            onClick={() => {
                              triggerHaptic('selection');
                              onSelectTransaction?.(tx);
                            }}
                            className="w-full flex items-center justify-between p-2 rounded-xl bg-[var(--bg-surface-1)] hover:bg-[var(--border-subtle)] text-left transition-colors text-xs cursor-pointer"
                          >
                            <div className="min-w-0 flex-1 pr-2">
                              <p className="font-bold text-[var(--text-primary)] truncate">{tx.merchant || 'Unknown'}</p>
                              <p className="text-[10px] text-[var(--text-tertiary)]">{tx.date}</p>
                            </div>
                            <span className="font-mono font-bold text-[var(--text-primary)] shrink-0">
                              {formatMoney(tx.amount)}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
    </div>
  );
};
