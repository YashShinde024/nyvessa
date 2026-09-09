import React, { useState, useMemo, useRef, useCallback } from 'react';
import { Maximize2, Sparkles, TrendingUp, TrendingDown, ArrowRight, X } from 'lucide-react';
import type { Transaction } from '../../types';
import { CoreCalculations } from '../../finance/calculations/coreCalculations';
import { formatMoney } from '../../utils/formatters';
import { localDateISO, localDatePlusDays, parseLocalDate } from '../../utils/dates';
import { triggerHaptic } from '../../utils/haptics';
import { NumberMorph } from '../../styles/motionPrimitives';
import { motion, AnimatePresence } from 'motion/react';

export type CashflowRange = '7D' | '30D' | '3M' | '6M' | '1Y';

interface DayBucket {
  date: string;
  label: string;
  income: number;
  expense: number;
  net: number;
  transactions: Transaction[];
  isPayday?: boolean;
  isSpike?: boolean;
}

interface CashflowGraphProps {
  transactions: Transaction[];
  onSelectTransaction?: (tx: Transaction) => void;
  onExpandFullscreen?: () => void;
  className?: string;
}

export const CashflowGraph: React.FC<CashflowGraphProps> = ({
  transactions,
  onSelectTransaction,
  onExpandFullscreen,
  className = '',
}) => {
  const [range, setRange] = useState<CashflowRange>('30D');
  const [activeBucketIndex, setActiveBucketIndex] = useState<number | null>(null);
  const [inspectSpike, setInspectSpike] = useState<DayBucket | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  // 1. Determine date range boundaries (LOCAL calendar — never UTC-derived).
  const { startDate, endDate } = useMemo(() => {
    const endLocal = localDateISO(new Date());
    const endD = parseLocalDate(endLocal) || new Date();
    const startD = new Date(endD.getFullYear(), endD.getMonth(), endD.getDate());

    switch (range) {
      case '7D':
        startD.setDate(startD.getDate() - 6);
        break;
      case '30D':
        startD.setDate(startD.getDate() - 29);
        break;
      case '3M':
        startD.setMonth(startD.getMonth() - 3);
        break;
      case '6M':
        startD.setMonth(startD.getMonth() - 6);
        break;
      case '1Y':
        startD.setFullYear(startD.getFullYear() - 1);
        break;
    }

    const startISO = localDateISO(startD);
    return { startDate: startISO, endDate: endLocal };
  }, [range]);

  // 2. Aggregate transactions into discrete chronological buckets
  const buckets: DayBucket[] = useMemo(() => {
    const map = new Map<string, { incomePaise: number; expensePaise: number; txs: Transaction[] }>();

    // Pre-populate days (local iteration — DST-safe via constructor normalization)
    let cursor = startDate;
    let guard = 0;
    while (cursor <= endDate && guard++ < 400) {
      map.set(cursor, { incomePaise: 0, expensePaise: 0, txs: [] });
      const d = parseLocalDate(cursor);
      if (!d) break;
      cursor = localDatePlusDays(d, 1);
    }

    (transactions || []).forEach((t) => {
      if (!t || !t.date || t.date < startDate || t.date > endDate) return;
      if (t.type === 'transfer') return; // Enforce: transfers never count as income/expense

      const entry = map.get(t.date);
      if (entry) {
        const paise = CoreCalculations.txPaise(t);
        if (t.type === 'income') entry.incomePaise += paise;
        else if (t.type === 'expense') entry.expensePaise += paise;
        entry.txs.push(t);
      }
    });

    const result: DayBucket[] = [];
    let maxIncome = 0;
    let maxExpense = 0;
    let sumExpense = 0;

    map.forEach((data, date) => {
      const income = data.incomePaise / 100;
      const expense = data.expensePaise / 100;
      if (income > maxIncome) maxIncome = income;
      if (expense > maxExpense) maxExpense = expense;
      sumExpense += expense;

      result.push({
        date,
        label: new Date(date + 'T00:00:00').toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
        }),
        income,
        expense,
        net: income - expense,
        transactions: data.txs.sort((a, b) => (b.amount || 0) - (a.amount || 0)),
      });
    });

    // Annotations: Identify Payday (max income) & Unusual Spending Spike
    const avgExpense = result.length > 0 ? sumExpense / result.length : 0;
    const spikeThreshold = Math.max(avgExpense * 2.2, 1000);

    return result.map((b) => ({
      ...b,
      isPayday: maxIncome > 0 && b.income === maxIncome,
      isSpike: b.expense >= spikeThreshold && b.expense === maxExpense,
    }));
  }, [transactions, startDate, endDate]);

  // If aggregated buckets are > 60, compress into weekly buckets for 6M/1Y
  const displayBuckets = useMemo(() => {
    if (range !== '6M' && range !== '1Y') return buckets;
    // Chunk into 7-day groups
    const chunkSize = range === '6M' ? 7 : 14;
    const compressed: DayBucket[] = [];
    for (let i = 0; i < buckets.length; i += chunkSize) {
      const chunk = buckets.slice(i, i + chunkSize);
      const income = chunk.reduce((s, b) => s + b.income, 0);
      const expense = chunk.reduce((s, b) => s + b.expense, 0);
      const allTxs = chunk.flatMap((b) => b.transactions);
      const isPayday = chunk.some((b) => b.isPayday);
      const isSpike = chunk.some((b) => b.isSpike);
      compressed.push({
        date: chunk[0].date,
        label: `${chunk[0].label} – ${chunk[chunk.length - 1].label}`,
        income,
        expense,
        net: income - expense,
        transactions: allTxs.sort((a, b) => (b.amount || 0) - (a.amount || 0)),
        isPayday,
        isSpike,
      });
    }
    return compressed;
  }, [buckets, range]);

  // Overall totals for the active range
  const rangeTotals = useMemo(() => {
    let inc = 0;
    let exp = 0;
    displayBuckets.forEach((b) => {
      inc += b.income;
      exp += b.expense;
    });
    return { income: inc, expense: exp, net: inc - exp };
  }, [displayBuckets]);

  // Active bucket fallback to latest or hovered
  const activeBucket = activeBucketIndex !== null && displayBuckets[activeBucketIndex]
    ? displayBuckets[activeBucketIndex]
    : displayBuckets[displayBuckets.length - 1] || null;

  // Chart Geometry Math
  const width = 340;
  const height = 180;
  const padding = { top: 24, bottom: 28, left: 12, right: 12 };

  const graphWidth = width - padding.left - padding.right;
  const graphHeight = height - padding.top - padding.bottom;

  const maxVal = useMemo(() => {
    let m = 0;
    displayBuckets.forEach((b) => {
      if (b.income > m) m = b.income;
      if (b.expense > m) m = b.expense;
    });
    return Math.max(m * 1.15, 100);
  }, [displayBuckets]);

  const points = useMemo(() => {
    const n = displayBuckets.length;
    if (n === 0) return { income: [], expense: [] };

    const getX = (i: number) => padding.left + (i / Math.max(n - 1, 1)) * graphWidth;
    const getY = (val: number) => padding.top + graphHeight - (val / maxVal) * graphHeight;

    const incomePts = displayBuckets.map((b, i) => ({ x: getX(i), y: getY(b.income) }));
    const expensePts = displayBuckets.map((b, i) => ({ x: getX(i), y: getY(b.expense) }));

    return { income: incomePts, expense: expensePts };
  }, [displayBuckets, maxVal, graphWidth, graphHeight, padding.left, padding.top]);

  // Generate smooth cubic bezier SVG path
  const makeBezierPath = (pts: { x: number; y: number }[]) => {
    if (!pts.length) return '';
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const mx = ((p0.x + p1.x) / 2).toFixed(1);
      d += ` C ${mx} ${p0.y.toFixed(1)}, ${mx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    return d;
  };

  const incomePath = useMemo(() => makeBezierPath(points.income), [points.income]);
  const expensePath = useMemo(() => makeBezierPath(points.expense), [points.expense]);

  // Net flow area fill (between baseline and expense/income)
  const netAreaPath = useMemo(() => {
    if (!points.expense.length) return '';
    const baseY = padding.top + graphHeight;
    const firstX = points.expense[0].x;
    const lastX = points.expense[points.expense.length - 1].x;
    return `${expensePath} L ${lastX} ${baseY} L ${firstX} ${baseY} Z`;
  }, [expensePath, points.expense, padding.top, graphHeight]);

  // Pointer / Touch scrub handling
  const handlePointer = useCallback(
    (clientX: number) => {
      if (!svgRef.current || displayBuckets.length === 0) return;
      const rect = svgRef.current.getBoundingClientRect();
      const relativeX = clientX - rect.left;
      const pct = Math.max(0, Math.min(1, (relativeX - padding.left) / graphWidth));
      const idx = Math.round(pct * (displayBuckets.length - 1));
      if (idx !== activeBucketIndex) {
        triggerHaptic('light');
        setActiveBucketIndex(idx);
      }
    },
    [displayBuckets.length, graphWidth, padding.left, activeBucketIndex]
  );

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture(e.pointerId);
    handlePointer(e.clientX);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (activeBucketIndex !== null) {
      handlePointer(e.clientX);
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    try {
      (e.target as Element).releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if not captured
    }
  };

  // Crosshair coordinate
  const activeX = activeBucketIndex !== null && points.expense[activeBucketIndex]
    ? points.expense[activeBucketIndex].x
    : null;

  return (
    <div
      ref={containerRef}
      className={`rounded-[28px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] p-5 shadow-xs relative overflow-hidden select-none ${className}`}
    >
      {/* Header & Range Controls */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono font-bold tracking-wider text-[var(--color-accent)] uppercase bg-[var(--color-accent-muted)] px-2 py-0.5 rounded-md">
              Flow Architecture
            </span>
            <span className="text-xs font-bold text-[var(--text-secondary)]">Cashflow In · Out</span>
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)] font-mono">
              {rangeTotals.net >= 0 ? '+' : '−'}
              <NumberMorph value={Math.abs(rangeTotals.net)} format={(v) => formatMoney(v)} />
            </span>
            <span
              className={`text-xs font-bold flex items-center gap-0.5 ${
                rangeTotals.net >= 0 ? 'text-emerald-500' : 'text-rose-500'
              }`}
            >
              {rangeTotals.net >= 0 ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
              {rangeTotals.net >= 0 ? 'Net Surplus' : 'Net Deficit'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {onExpandFullscreen && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onExpandFullscreen();
              }}
              className="p-2 rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] transition-colors cursor-pointer"
              title="Fullscreen inspection"
              aria-label="Fullscreen inspection"
            >
              <Maximize2 className="w-4 h-4 stroke-[2]" />
            </button>
          )}
        </div>
      </div>

      {/* Time Range Pills */}
      <div className="flex bg-[var(--bg-surface-2)] p-1 rounded-xl mb-4">
        {(['7D', '30D', '3M', '6M', '1Y'] as CashflowRange[]).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setRange(r);
              setActiveBucketIndex(null);
              setInspectSpike(null);
            }}
            className={`flex-1 py-1 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
              range === r
                ? 'bg-[var(--bg-surface-1)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]'
            }`}
          >
            {r}
          </button>
        ))}
      </div>

      {/* Interactive SVG Surface */}
      <div className="relative touch-none">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto overflow-visible cursor-crosshair"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => setActiveBucketIndex(null)}
        >
          <defs>
            {/* Ambient Net-Flow Gradient */}
            <linearGradient id="netFlowGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-expense)" stopOpacity="0.14" />
              <stop offset="100%" stopColor="var(--color-expense)" stopOpacity="0.0" />
            </linearGradient>
            <linearGradient id="inflowGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-income)" stopOpacity="0.1" />
              <stop offset="100%" stopColor="var(--color-income)" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Subtle Grid Guidelines */}
          <line
            x1={padding.left}
            y1={padding.top + graphHeight * 0.25}
            x2={width - padding.right}
            y2={padding.top + graphHeight * 0.25}
            stroke="var(--border-subtle)"
            strokeDasharray="2 4"
            strokeWidth="0.8"
          />
          <line
            x1={padding.left}
            y1={padding.top + graphHeight * 0.75}
            x2={width - padding.right}
            y2={padding.top + graphHeight * 0.75}
            stroke="var(--border-subtle)"
            strokeDasharray="2 4"
            strokeWidth="0.8"
          />
          <line
            x1={padding.left}
            y1={padding.top + graphHeight}
            x2={width - padding.right}
            y2={padding.top + graphHeight}
            stroke="var(--border-subtle)"
            strokeWidth="1"
          />

          {/* Net Flow Area */}
          {netAreaPath && (
            <path d={netAreaPath} fill="url(#netFlowGrad)" />
          )}

          {/* Inflow Precision Curve */}
          {incomePath && (
            <path
              d={incomePath}
              fill="none"
              stroke="var(--color-income)"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="transition-all duration-300"
            />
          )}

          {/* Outflow Precision Curve */}
          {expensePath && (
            <path
              d={expensePath}
              fill="none"
              stroke="var(--color-expense)"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="transition-all duration-300"
            />
          )}

          {/* Smart Annotations Markers */}
          {displayBuckets.map((b, idx) => {
            const expPt = points.expense[idx];
            const incPt = points.income[idx];
            if (!expPt) return null;

            if (b.isSpike && b.expense > 0) {
              return (
                <g key={`spike-${b.date}`} onClick={() => setInspectSpike(b)} className="cursor-pointer">
                  <circle
                    cx={expPt.x}
                    cy={expPt.y}
                    r="4"
                    fill="var(--color-expense)"
                    stroke="var(--bg-surface-1)"
                    strokeWidth="1.5"
                  />
                  <rect
                    x={expPt.x - 22}
                    y={Math.max(4, expPt.y - 18)}
                    width="44"
                    height="13"
                    rx="3"
                    fill="var(--bg-surface-elevated)"
                    stroke="var(--color-expense)"
                    strokeWidth="0.8"
                  />
                  <text
                    x={expPt.x}
                    y={Math.max(4, expPt.y - 18) + 9}
                    textAnchor="middle"
                    fontSize="7"
                    fontWeight="800"
                    fill="var(--color-expense)"
                    className="font-mono"
                  >
                    SPIKE
                  </text>
                </g>
              );
            }

            if (b.isPayday && incPt && b.income > 0) {
              return (
                <g key={`payday-${b.date}`}>
                  <circle
                    cx={incPt.x}
                    cy={incPt.y}
                    r="4"
                    fill="var(--color-income)"
                    stroke="var(--bg-surface-1)"
                    strokeWidth="1.5"
                  />
                  <rect
                    x={incPt.x - 24}
                    y={Math.max(4, incPt.y - 18)}
                    width="48"
                    height="13"
                    rx="3"
                    fill="var(--bg-surface-elevated)"
                    stroke="var(--color-income)"
                    strokeWidth="0.8"
                  />
                  <text
                    x={incPt.x}
                    y={Math.max(4, incPt.y - 18) + 9}
                    textAnchor="middle"
                    fontSize="7"
                    fontWeight="800"
                    fill="var(--color-income)"
                    className="font-mono"
                  >
                    PAYDAY
                  </text>
                </g>
              );
            }

            return null;
          })}

          {/* Precision Tracking Crosshair Line */}
          {activeX !== null && (
            <g>
              <line
                x1={activeX}
                y1={padding.top}
                x2={activeX}
                y2={padding.top + graphHeight}
                stroke="var(--text-primary)"
                strokeOpacity="0.4"
                strokeWidth="1"
                strokeDasharray="2 3"
              />
              {/* Highlight points on both curves */}
              {activeBucketIndex !== null && points.income[activeBucketIndex] && (
                <circle
                  cx={points.income[activeBucketIndex].x}
                  cy={points.income[activeBucketIndex].y}
                  r="4.5"
                  fill="var(--color-income)"
                  stroke="var(--bg-surface-1)"
                  strokeWidth="2"
                />
              )}
              {activeBucketIndex !== null && points.expense[activeBucketIndex] && (
                <circle
                  cx={points.expense[activeBucketIndex].x}
                  cy={points.expense[activeBucketIndex].y}
                  r="4.5"
                  fill="var(--color-expense)"
                  stroke="var(--bg-surface-1)"
                  strokeWidth="2"
                />
              )}
            </g>
          )}
        </svg>

        {/* Clamped HUD Tooltip (Item 49) */}
        {activeBucket && (
          <div
            className="mt-3 p-3 rounded-2xl bg-[var(--bg-surface-2)]/90 backdrop-blur-md border border-[var(--border-subtle)] flex items-center justify-between transition-all"
          >
            <div>
              <p className="text-[11px] font-bold text-[var(--text-tertiary)] uppercase tracking-wider">
                {activeBucket.label}
              </p>
              <div className="flex items-center gap-3 mt-1 text-xs font-mono font-bold">
                <span className="text-emerald-500">
                  IN +{formatMoney(activeBucket.income)}
                </span>
                <span className="text-rose-500">
                  OUT −{formatMoney(activeBucket.expense)}
                </span>
              </div>
            </div>

            <div className="text-right">
              <span className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider block">
                Net Day
              </span>
              <span
                className={`text-sm font-mono font-extrabold ${
                  activeBucket.net >= 0 ? 'text-emerald-500' : 'text-rose-500'
                }`}
              >
                {activeBucket.net >= 0 ? '+' : ''}
                {formatMoney(activeBucket.net)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* "What Happened Here?" Spike Drawer / Evidence Bridge (Item 58) */}
      <AnimatePresence>
        {(inspectSpike || (activeBucket && activeBucket.expense > 0 && activeBucket.transactions.length > 0)) && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="mt-4 pt-3 border-t border-[var(--border-subtle)]"
          >
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                <Sparkles className="w-3.5 h-3.5 text-[var(--color-accent)]" />
                <span>What happened here?</span>
                <span className="text-[11px] font-mono text-[var(--text-tertiary)] font-normal">
                  ({(inspectSpike || activeBucket)?.label})
                </span>
              </div>
              {inspectSpike && (
                <button
                  type="button"
                  onClick={() => setInspectSpike(null)}
                  className="p-1 text-[var(--text-tertiary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Evidence items */}
            <div className="space-y-1.5">
              {((inspectSpike || activeBucket)?.transactions || []).slice(0, 3).map((tx) => (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    onSelectTransaction?.(tx);
                  }}
                  className="w-full flex items-center justify-between p-2 rounded-xl bg-[var(--bg-surface-2)] hover:bg-[var(--border-subtle)] text-left transition-colors text-xs cursor-pointer"
                >
                  <div className="min-w-0 flex-1 pr-2">
                    <p className="font-bold text-[var(--text-primary)] truncate">{tx.merchant || 'Unknown'}</p>
                    <p className="text-[10px] text-[var(--text-tertiary)]">
                      {tx.type} {tx.paymentMethod ? `· ${tx.paymentMethod}` : ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`font-mono font-bold ${
                        tx.type === 'income' ? 'text-emerald-500' : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : '−'}
                      {formatMoney(tx.amount)}
                    </span>
                    <ArrowRight className="w-3 h-3 ml-1 inline text-[var(--text-tertiary)]" />
                  </div>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Touch instruction hint */}
      <div className="mt-3 flex items-center justify-between text-[10px] text-[var(--text-tertiary)]">
        <span>● Touch & drag to scrub flow</span>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1">
            <span className="w-2 h-0.5 bg-[var(--color-income)] inline-block rounded-full" /> Inflow
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-0.5 bg-[var(--color-expense)] inline-block rounded-full" /> Outflow
          </span>
        </div>
      </div>
    </div>
  );
};
