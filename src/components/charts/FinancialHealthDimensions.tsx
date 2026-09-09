import React, { useState } from 'react';
import { ShieldCheck, TrendingUp, AlertTriangle, ChevronDown, ChevronUp, Layers, Compass, MinusCircle } from 'lucide-react';
import type { Transaction } from '../../types';
import { assessFinancialHealth, HealthDimension } from '../../finance/financialHealth';
import { formatMoney } from '../../utils/formatters';
import { triggerHaptic } from '../../utils/haptics';
import { motion, AnimatePresence } from 'motion/react';

interface FinancialHealthDimensionsProps {
  transactions: Transaction[];
  budgetLimit: number;
  className?: string;
}

export const FinancialHealthDimensions: React.FC<FinancialHealthDimensionsProps> = ({
  transactions,
  budgetLimit,
  className = '',
}) => {
  const [selectedDimensionId, setSelectedDimensionId] = useState<string | null>(null);

  const dimensions = React.useMemo(() => {
    return assessFinancialHealth(transactions, budgetLimit);
  }, [transactions, budgetLimit]);

  if (!dimensions || dimensions.length === 0) {
    return null;
  }

  const getStatusTone = (status: HealthDimension['status']) => {
    switch (status) {
      case 'healthy':
        return {
          badge: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20',
          dot: 'bg-emerald-500',
          label: 'Healthy',
          Icon: ShieldCheck,
        };
      case 'watch':
        return {
          badge: 'bg-amber-500/10 text-amber-500 border-amber-500/20',
          dot: 'bg-amber-500',
          label: 'Watch',
          Icon: TrendingUp,
        };
      case 'attention':
        return {
          badge: 'bg-rose-500/10 text-rose-500 border-rose-500/20',
          dot: 'bg-rose-500',
          label: 'Attention',
          Icon: AlertTriangle,
        };
      case 'insufficient-data':
      default:
        return {
          badge: 'bg-slate-500/10 text-slate-400 border-slate-500/20',
          dot: 'bg-slate-400',
          label: 'Building Data',
          Icon: MinusCircle,
        };
    }
  };

  return (
    <div className={`rounded-[28px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] p-5 shadow-xs space-y-4 ${className}`}>
      {/* Editorial Header (Item 71: Composed Visual, Never a Speedometer) */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono font-bold tracking-wider text-[var(--color-accent)] uppercase bg-[var(--color-accent-muted)] px-2 py-0.5 rounded-md">
              Structural Posture
            </span>
            <span className="text-xs font-bold text-[var(--text-secondary)]">Multi-Axis Balance</span>
          </div>
          <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
            Financial Health Dimensions
          </p>
        </div>
        <Compass className="w-5 h-5 text-[var(--color-accent)]" />
      </div>

      {/* Composed Dimensional Visual Bar */}
      <div className="p-3 rounded-2xl bg-[var(--bg-surface-2)] space-y-2">
        <div className="flex items-center justify-between text-[11px] font-bold text-[var(--text-secondary)]">
          <span>Structural Stability Matrix</span>
          <span className="font-mono text-[10px] text-[var(--text-tertiary)]">5 Core Pillars</span>
        </div>

        {/* Multi-segment Health Composition Rail */}
        <div className="h-2.5 w-full bg-[var(--bg-surface-1)] rounded-full overflow-hidden flex gap-1 p-0.5">
          {dimensions.map((d) => {
            const tone = getStatusTone(d.status);
            return (
              <div
                key={d.id}
                className={`h-full flex-1 rounded-full ${tone.dot} transition-opacity duration-300 ${
                  selectedDimensionId && selectedDimensionId !== d.id ? 'opacity-30' : 'opacity-100'
                }`}
                title={`${d.label}: ${tone.label}`}
              />
            );
          })}
        </div>
      </div>

      {/* Interactive Dimension Cards */}
      <div className="space-y-2">
        {dimensions.map((dim) => {
          const isSelected = selectedDimensionId === dim.id;
          const tone = getStatusTone(dim.status);

          return (
            <div
              key={dim.id}
              className={`rounded-2xl border transition-all duration-200 overflow-hidden ${
                isSelected
                  ? 'border-[var(--color-accent)]/40 bg-[var(--bg-surface-2)]/90 shadow-xs'
                  : 'border-transparent hover:bg-[var(--bg-surface-2)]/40'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setSelectedDimensionId((prev) => (prev === dim.id ? null : dim.id));
                }}
                className="w-full text-left p-3 flex items-center justify-between gap-3 cursor-pointer"
                aria-expanded={isSelected}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className={`w-2 h-2 rounded-full ${tone.dot} shrink-0`} />
                  <div>
                    <span className="text-xs font-bold text-[var(--text-primary)] block">
                      {dim.label}
                    </span>
                    <span className="text-[11px] text-[var(--text-tertiary)] truncate block max-w-[200px]">
                      {dim.evidence}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${tone.badge}`}
                  >
                    <tone.Icon className="w-3 h-3" aria-hidden />
                    {tone.label}
                  </span>
                  {isSelected ? (
                    <ChevronUp className="w-4 h-4 text-[var(--text-tertiary)]" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[var(--text-tertiary)]" />
                  )}
                </div>
              </button>

              <AnimatePresence>
                {isSelected && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="px-3.5 pb-3.5 pt-1 border-t border-[var(--border-subtle)] space-y-2"
                  >
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      {dim.explanation}
                    </p>
                    <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--text-tertiary)]">
                      Evidence window · {dim.period}
                    </p>
                    <div className="p-2.5 rounded-xl bg-[var(--bg-surface-1)] border border-[var(--border-subtle)]">
                      <span className="text-[10px] font-mono font-bold text-[var(--text-tertiary)] uppercase block mb-0.5">
                        Underlying Ledger Evidence
                      </span>
                      <p className="text-xs font-mono font-semibold text-[var(--text-primary)]">
                        {dim.evidence}
                      </p>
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
