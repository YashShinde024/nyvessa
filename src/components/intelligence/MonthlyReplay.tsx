import React from 'react';
import { Play, Pause, SkipForward, SkipBack } from 'lucide-react';
import type { Transaction } from '../../types';
import { formatMoney, formatDate } from '../../utils/formatters';
import { CoreCalculations } from '../../finance/calculations/coreCalculations';
import { PremiumSection, PremiumSurface, AnimatedNumber } from '../ui/premium';
import { triggerHaptic } from '../../utils/haptics';

/**
 * Monthly Replay — chronological ledger playback. Real events only.
 * Play / pause / scrub / jump. Reduced-motion safe.
 */
export const MonthlyReplay: React.FC<{ transactions: Transaction[] }> = ({ transactions }) => {
  const events = React.useMemo(
    () =>
      [...(transactions || [])]
        .filter((t) => t && t.date)
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.timestamp ?? 0) - (b.timestamp ?? 0))),
    [transactions]
  );
  const [index, setIndex] = React.useState(0);
  const [playing, setPlaying] = React.useState(false);
  const reduce = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  React.useEffect(() => {
    if (!playing || reduce || events.length === 0) return;
    const id = window.setInterval(() => {
      setIndex((i) => {
        if (i >= events.length - 1) { setPlaying(false); return i; }
        return i + 1;
      });
    }, 900);
    return () => window.clearInterval(id);
  }, [playing, reduce, events.length]);

  if (!events.length) return null;
  const cur = events[Math.min(index, events.length - 1)];
  const spent = events.slice(0, index + 1).filter((t) => t.type === 'expense').reduce((s, t) => s + CoreCalculations.txPaise(t), 0) / 100;
  const atEnd = index >= events.length - 1;

  return (
    <PremiumSection title="Monthly replay">
      <PremiumSurface tone="elevated" className="p-4 space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--text-tertiary)] tabular-nums">
              Event {index + 1} of {events.length}
            </p>
            <p className="text-[12px] text-[var(--text-tertiary)]">{cur ? formatDate(cur.date) : ''}</p>
            <p className="truncate text-[15px] font-bold text-[var(--text-primary)]">{cur?.merchant || 'Unknown'}</p>
          </div>
          <AnimatedNumber value={spent} format={(v) => `−${formatMoney(v)}`} className="text-[17px] font-bold" />
        </div>
        <input
          type="range" min={0} max={Math.max(0, events.length - 1)} value={index}
          onChange={(e) => setIndex(Number(e.target.value))}
          aria-label={`Replay progress, event ${index + 1} of ${events.length}`}
          className="w-full min-h-[44px]"
        />
        <div className="flex items-center justify-center gap-2">
          <button type="button" aria-label="Previous event" onClick={() => { triggerHaptic('selection'); setIndex((i) => Math.max(0, i - 1)); }}
            className="p-2 min-h-[44px] min-w-[44px] rounded-2xl bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] active:scale-95 transition-transform">
            <SkipBack className="h-4 w-4" aria-hidden />
          </button>
          <button type="button" aria-label={playing ? 'Pause replay' : atEnd ? 'Replay from start' : 'Play replay'}
            onClick={() => {
              triggerHaptic('medium');
              if (atEnd && !playing) setIndex(0);
              setPlaying((p) => !p);
            }}
            className="px-5 py-2 min-h-[44px] rounded-2xl bg-[var(--color-accent)] text-[var(--color-accent-contrast)] font-bold text-sm active:scale-95 transition-transform flex items-center gap-2">
            {playing ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
            {playing ? 'Pause' : atEnd ? 'Replay' : 'Play'}
          </button>
          <button type="button" aria-label="Next event" onClick={() => { triggerHaptic('selection'); setIndex((i) => Math.min(events.length - 1, i + 1)); }}
            className="p-2 min-h-[44px] min-w-[44px] rounded-2xl bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] active:scale-95 transition-transform">
            <SkipForward className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <p className="text-center text-[11px] text-[var(--text-tertiary)] tabular-nums">
          Event {index + 1} of {events.length} · real ledger order
        </p>
      </PremiumSurface>
    </PremiumSection>
  );
};
