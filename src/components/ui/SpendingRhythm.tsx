import React, { useMemo } from 'react';
import { Transaction } from '../../types';
import { parseLocalDate } from '../../utils/dates';
import { formatINR } from '../../utils/formatters';

interface SpendingRhythmProps {
  transactions: Transaction[];
  monthlyBudget?: number;
}

export const SpendingRhythm: React.FC<SpendingRhythmProps> = ({
  transactions,
  monthlyBudget,
}) => {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  const currentDay = now.getDate();
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();

  // Memoized chart geometry — recomputed only when inputs change, not every parent render
  const { pathD, areaD, points, maxVal } = useMemo(() => {
    // Aggregate daily spending
    const dailySpend = new Array(daysInMonth).fill(0);
    (transactions || [])
      .filter((t) => {
        if (!t || t.type !== 'expense') return false;
        const d = parseLocalDate(t.date);
        return !!d && d.getFullYear() === currentYear && d.getMonth() === currentMonth;
      })
      .forEach((t) => {
        if (!t || !t.date) return;
        const dayNum = parseInt(t.date.split('-')[2], 10);
        if (dayNum >= 1 && dayNum <= daysInMonth) {
          dailySpend[dayNum - 1] += t.amount;
        }
      });

    // Calculate cumulative trajectory up to today
    const cumulativeSpend: number[] = [];
    let running = 0;
    for (let i = 0; i < currentDay; i++) {
      running += dailySpend[i];
      cumulativeSpend.push(running);
    }

    const totalSpentSoFar = running;
    const computedMaxVal = Math.max(monthlyBudget || 0, totalSpentSoFar * 1.2, 5000);

    // Generate SVG Path
    const width = 320;
    const height = 64;
    const paddingX = 4;
    const paddingY = 8;

    const pts = cumulativeSpend.map((val, idx) => {
      const x = paddingX + (idx / (daysInMonth - 1)) * (width - paddingX * 2);
      const y = height - paddingY - (val / computedMaxVal) * (height - paddingY * 2);
      return { x, y };
    });

    let d = '';
    if (pts.length > 0) {
      d = `M ${pts[0].x} ${pts[0].y}`;
      for (let i = 1; i < pts.length; i++) {
        const prev = pts[i - 1];
        const curr = pts[i];
        const cx = (prev.x + curr.x) / 2;
        d += ` C ${cx} ${prev.y}, ${cx} ${curr.y}, ${curr.x} ${curr.y}`;
      }
    }

    let aD = '';
    if (pts.length > 0) {
      const last = pts[pts.length - 1];
      aD = `${d} L ${last.x} ${height} L ${pts[0].x} ${height} Z`;
    }

    return { pathD: d, areaD: aD, points: pts, maxVal: computedMaxVal };
  }, [transactions, monthlyBudget, daysInMonth, currentDay, currentMonth, currentYear]);

  const width = 320;
  const height = 64;
  const paddingY = 8;

  // Budget reference line
  const budgetY = height - paddingY - ((monthlyBudget || 0) / maxVal) * (height - paddingY * 2);

  return (
    <div className="w-full space-y-2">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-slate-500 dark:text-neutral-400 font-medium">Spending rhythm</span>
        <span className="text-slate-700 dark:text-neutral-300 font-mono text-[10px] font-semibold">
          Day {currentDay} of {daysInMonth}
        </span>
      </div>

      <div className="relative w-full h-16 bg-slate-100/50 dark:bg-white/[0.02] rounded-2xl p-2 border border-slate-200/40 dark:border-white/[0.04] overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-full overflow-visible"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id="spendGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-accent, #10B981)" stopOpacity="0.25" />
              <stop offset="100%" stopColor="var(--color-accent, #10B981)" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Budget guide line */}
          <line
            x1="0"
            y1={budgetY}
            x2={width}
            y2={budgetY}
            stroke="currentColor"
            strokeDasharray="4 4"
            className="text-slate-300 dark:text-neutral-700"
            strokeWidth="1"
          />

          {/* Fill under line */}
          {areaD && <path d={areaD} fill="url(#spendGradient)" />}

          {/* Spending curve */}
          {pathD && (
            <path
              d={pathD}
              fill="none"
              stroke="var(--color-accent, #10B981)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Current point */}
          {points.length > 0 && (
            <circle
              cx={points[points.length - 1].x}
              cy={points[points.length - 1].y}
              r="3.5"
              fill="var(--color-accent, #10B981)"
              stroke="var(--bg-canvas, #07080C)"
              strokeWidth="2"
            />
          )}
        </svg>
      </div>

      <div className="flex items-center justify-between text-[10px] text-slate-400 dark:text-neutral-500 font-mono">
        <span>1st</span>
        <span>15th</span>
        <span>{daysInMonth}th</span>
      </div>
    </div>
  );
};
