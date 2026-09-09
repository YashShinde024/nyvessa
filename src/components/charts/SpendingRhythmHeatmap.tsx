import React, { useState, useMemo } from 'react';
import { Clock, Calendar, Sparkles, ArrowRight, X } from 'lucide-react';
import type { Transaction } from '../../types';
import { CoreCalculations } from '../../finance/calculations/coreCalculations';
import { formatMoney } from '../../utils/formatters';
import { triggerHaptic } from '../../utils/haptics';
import { motion, AnimatePresence } from 'motion/react';

const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

const TIME_SLOTS = [
  { id: 'morning', label: 'Morning', sub: '6am–12pm', hourStart: 6, hourEnd: 12 },
  { id: 'afternoon', label: 'Afternoon', sub: '12pm–5pm', hourStart: 12, hourEnd: 17 },
  { id: 'evening', label: 'Evening', sub: '5pm–10pm', hourStart: 17, hourEnd: 22 },
  { id: 'night', label: 'Night', sub: '10pm–6am', hourStart: 22, hourEnd: 30 }, // 30 represents wrapped 6am
];

interface CellData {
  dayIndex: number;
  dayName: string;
  slotId: string;
  slotLabel: string;
  count: number;
  amount: number;
  transactions: Transaction[];
}

interface SpendingRhythmHeatmapProps {
  transactions: Transaction[];
  onSelectTransaction?: (tx: Transaction) => void;
  className?: string;
}

export const SpendingRhythmHeatmap: React.FC<SpendingRhythmHeatmapProps> = ({
  transactions,
  onSelectTransaction,
  className = '',
}) => {
  const [selectedCell, setSelectedCell] = useState<CellData | null>(null);

  // Compute 7 x 4 matrix
  const { matrix, maxCount, totalExpenseTxs } = useMemo(() => {
    // 7 rows (Mon-Sun), 4 columns (Morning, Afternoon, Evening, Night)
    const grid: CellData[][] = DAYS.map((d, dIdx) =>
      TIME_SLOTS.map((s) => ({
        dayIndex: dIdx,
        dayName: d,
        slotId: s.id,
        slotLabel: s.label,
        count: 0,
        amount: 0,
        transactions: [],
      }))
    );

    let maxC = 0;
    let expCount = 0;

    (transactions || []).forEach((tx) => {
      if (!tx || !tx.date || tx.type !== 'expense') return;
      expCount++;

      // Weekday index (0=Sun, 1=Mon, ..., 6=Sat) -> transform to Mon=0 ... Sun=6
      const dt = new Date(tx.date + 'T12:00:00');
      const rawDay = dt.getDay();
      const dayIdx = rawDay === 0 ? 6 : rawDay - 1;

      // Determine hour slot
      let hour = 14; // default afternoon if unstated
      if (tx.time && typeof tx.time === 'string' && tx.time.includes(':')) {
        const parts = tx.time.split(':');
        hour = parseInt(parts[0], 10);
      } else if (tx.timestamp) {
        hour = new Date(tx.timestamp).getHours();
      }

      let slotIdx = 1; // default afternoon
      if (hour >= 6 && hour < 12) slotIdx = 0; // morning
      else if (hour >= 12 && hour < 17) slotIdx = 1; // afternoon
      else if (hour >= 17 && hour < 22) slotIdx = 2; // evening
      else slotIdx = 3; // night

      const cell = grid[dayIdx][slotIdx];
      cell.count++;
      const paise = CoreCalculations.txPaise(tx);
      cell.amount += paise / 100;
      cell.transactions.push(tx);

      if (cell.count > maxC) maxC = cell.count;
    });

    return { matrix: grid, maxCount: maxC, totalExpenseTxs: expCount };
  }, [transactions]);

  if (totalExpenseTxs === 0) {
    return null;
  }

  return (
    <div className={`rounded-[28px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] p-5 shadow-xs space-y-4 ${className}`}>
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono font-bold tracking-wider text-[var(--color-accent)] uppercase bg-[var(--color-accent-muted)] px-2 py-0.5 rounded-md">
              Temporal Rhythm
            </span>
            <span className="text-xs font-bold text-[var(--text-secondary)]">Habitual Pockets</span>
          </div>
          <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
            Spending rhythm & density
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-[10px] font-mono text-[var(--text-tertiary)]">
          <span>Low</span>
          <span className="inline-block w-2.5 h-2.5 rounded bg-[var(--color-accent)]/20" />
          <span className="inline-block w-2.5 h-2.5 rounded bg-[var(--color-accent)]/50" />
          <span className="inline-block w-2.5 h-2.5 rounded bg-[var(--color-accent)]" />
          <span>High</span>
        </div>
      </div>

      {/* Heatmap Grid */}
      <div className="overflow-x-auto no-scrollbar">
        <div className="min-w-[280px]">
          {/* Time Slot Columns Header */}
          <div className="grid grid-cols-5 gap-1.5 mb-2 text-center">
            <div className="text-[10px] font-mono font-bold text-[var(--text-tertiary)] text-left pl-1">
              DAY
            </div>
            {TIME_SLOTS.map((s) => (
              <div key={s.id} className="text-[10px] font-bold text-[var(--text-secondary)]">
                {s.label}
              </div>
            ))}
          </div>

          {/* Weekday Rows */}
          <div className="space-y-1.5">
            {matrix.map((row, dIdx) => (
              <div key={DAYS[dIdx]} className="grid grid-cols-5 gap-1.5 items-center">
                <span className="text-[11px] font-mono font-bold text-[var(--text-secondary)] pl-1">
                  {DAYS[dIdx]}
                </span>
                {row.map((cell) => {
                  const isSelected =
                    selectedCell?.dayIndex === cell.dayIndex && selectedCell?.slotId === cell.slotId;
                  const intensity = maxCount > 0 ? cell.count / maxCount : 0;

                  return (
                    <button
                      key={cell.slotId}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setSelectedCell((prev) =>
                          prev?.dayIndex === cell.dayIndex && prev?.slotId === cell.slotId ? null : cell
                        );
                      }}
                      className={`h-9 rounded-xl flex flex-col items-center justify-center transition-all relative cursor-pointer ${
                        isSelected
                          ? 'ring-2 ring-[var(--text-primary)] shadow-sm'
                          : 'hover:opacity-90'
                      }`}
                      style={{
                        backgroundColor:
                          cell.count === 0
                            ? 'var(--bg-surface-2)'
                            : `color-mix(in srgb, var(--color-accent) ${Math.round(
                                Math.max(intensity * 100, 18)
                              )}%, var(--bg-surface-2))`,
                      }}
                      title={`${cell.dayName} ${cell.slotLabel}: ${cell.count} tx (${formatMoney(cell.amount)})`}
                    >
                      {cell.count > 0 && (
                        <span
                          className={`text-[10px] font-mono font-bold ${
                            intensity > 0.55
                              ? 'text-white drop-shadow-xs'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {cell.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Selected Rhythm Cell Inspector */}
      <AnimatePresence>
        {selectedCell && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="pt-3 border-t border-[var(--border-subtle)] space-y-2"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                <Clock className="w-3.5 h-3.5 text-[var(--color-accent)]" />
                <span>
                  {selectedCell.dayName} {selectedCell.slotLabel} Pattern
                </span>
                <span className="text-[11px] font-mono text-[var(--text-tertiary)] font-normal">
                  ({selectedCell.count} transactions)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCell(null)}
                className="p-1 text-[var(--text-tertiary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-3 rounded-2xl bg-[var(--bg-surface-2)] flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold text-[var(--text-tertiary)] uppercase">
                  Total outlay in this pocket
                </p>
                <p className="text-base font-mono font-extrabold text-[var(--text-primary)]">
                  {formatMoney(selectedCell.amount)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-bold text-[var(--text-tertiary)] uppercase">
                  Average per transaction
                </p>
                <p className="text-sm font-mono font-bold text-[var(--text-secondary)]">
                  {formatMoney(selectedCell.count > 0 ? Math.round(selectedCell.amount / selectedCell.count) : 0)}
                </p>
              </div>
            </div>

            {selectedCell.transactions.length > 0 && (
              <div className="space-y-1 pt-1">
                {selectedCell.transactions.slice(0, 3).map((tx) => (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      onSelectTransaction?.(tx);
                    }}
                    className="w-full flex items-center justify-between p-2 rounded-xl bg-[var(--bg-surface-2)]/60 hover:bg-[var(--border-subtle)] text-left transition-colors text-xs cursor-pointer"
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
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
