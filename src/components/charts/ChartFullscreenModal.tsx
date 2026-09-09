import React, { useState } from 'react';
import { X, Maximize2, Minimize2, TrendingUp, TrendingDown, Clock, ShieldCheck } from 'lucide-react';
import type { Transaction } from '../../types';
import { CashflowGraph } from './CashflowGraph';
import { CategorySpendingBars } from './CategorySpendingBars';
import { SpendingRhythmHeatmap } from './SpendingRhythmHeatmap';
import { PeriodCategoryTotal } from '../../finance/periodSummary';
import { formatMoney } from '../../utils/formatters';
import { triggerHaptic } from '../../utils/haptics';
import { motion, AnimatePresence } from 'motion/react';

interface ChartFullscreenModalProps {
  isOpen: boolean;
  onClose: () => void;
  transactions: Transaction[];
  categories: PeriodCategoryTotal[];
  totalExpense: number;
  onSelectTransaction?: (tx: Transaction) => void;
  onSelectCategory?: (catId: string) => void;
}

export const ChartFullscreenModal: React.FC<ChartFullscreenModalProps> = ({
  isOpen,
  onClose,
  transactions,
  categories,
  totalExpense,
  onSelectTransaction,
  onSelectCategory,
}) => {
  const [activeTab, setActiveTab] = useState<'flow' | 'categories' | 'rhythm'>('flow');

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.96 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
          className="w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-2xl bg-[var(--bg-canvas)] rounded-none sm:rounded-[32px] border-0 sm:border border-[var(--border-subtle)] shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Top Bar */}
          <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between bg-[var(--bg-surface-1)]">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono font-bold tracking-wider text-[var(--color-accent)] uppercase bg-[var(--color-accent-muted)] px-2 py-0.5 rounded-md">
                  Analytical Studio
                </span>
                <span className="text-xs font-bold text-[var(--text-secondary)]">Deep Ledger Inspection</span>
              </div>
              <p className="mt-0.5 text-base font-extrabold text-[var(--text-primary)]">
                Capital Architecture & Dynamics
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onClose();
              }}
              className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[var(--bg-surface-2)] text-[var(--text-primary)] hover:bg-[var(--border-subtle)] transition-colors cursor-pointer"
              aria-label="Close analytical studio"
            >
              <X className="w-5 h-5 stroke-[2.2]" />
            </button>
          </div>

          {/* Analytical Navigation Tabs */}
          <div className="flex border-b border-[var(--border-subtle)] bg-[var(--bg-surface-1)] px-5">
            {[
              { id: 'flow' as const, label: 'Cashflow Trajectory' },
              { id: 'categories' as const, label: 'Capital Allocation' },
              { id: 'rhythm' as const, label: 'Temporal Rhythm' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setActiveTab(tab.id);
                }}
                className={`py-3 px-4 text-xs font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'border-[var(--color-accent)] text-[var(--color-accent)]'
                    : 'border-transparent text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Scrollable Content Viewport */}
          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            {activeTab === 'flow' && (
              <CashflowGraph
                transactions={transactions}
                onSelectTransaction={(tx) => {
                  onClose();
                  onSelectTransaction?.(tx);
                }}
              />
            )}

            {activeTab === 'categories' && (
              <CategorySpendingBars
                categories={categories}
                transactions={transactions}
                totalExpense={totalExpense}
                onSelectCategory={(catId) => {
                  onClose();
                  onSelectCategory?.(catId);
                }}
                onSelectTransaction={(tx) => {
                  onClose();
                  onSelectTransaction?.(tx);
                }}
              />
            )}

            {activeTab === 'rhythm' && (
              <SpendingRhythmHeatmap
                transactions={transactions}
                onSelectTransaction={(tx) => {
                  onClose();
                  onSelectTransaction?.(tx);
                }}
              />
            )}
          </div>

          {/* Bottom Footer Note */}
          <div className="px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-1)] flex items-center justify-between text-[11px] text-[var(--text-tertiary)] font-mono">
            <span>Deterministic on-device analytics</span>
            <span>Zero cloud leak</span>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
