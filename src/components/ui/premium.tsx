import React from 'react';
import { motion } from 'motion/react';
import { LucideIcon } from 'lucide-react';
import { triggerHaptic } from '../../utils/haptics';
import { motionDurations, motionEasings, pressScale } from '../../styles/motion';
import { typeRoles } from '../../styles/typography';
import { PremiumArtwork, ArtworkVariant } from './PremiumArtwork';
import { Button } from './Button';

/** PremiumSurface — canvas/surface/elevated/floating/hero/overlay. Clean, rarely translucent. */
export const PremiumSurface: React.FC<{
  tone?: 'surface' | 'elevated' | 'floating' | 'hero' | 'overlay';
  className?: string;
  children: React.ReactNode;
}> = ({ tone = 'surface', className = '', children }) => {
  const tones: Record<string, string> = {
    surface: 'bg-[var(--bg-surface-1)] border border-[var(--border-subtle)]',
    elevated: 'bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)]',
    floating: 'bg-[var(--bg-surface-3)] border border-[var(--border-subtle)] shadow-[var(--shadow-sheet)]',
    hero: 'nyvessa-hero border border-[var(--border-subtle)]',
    overlay: 'bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)]',
  };
  return <div className={`rounded-[20px] ${tones[tone]} ${className}`}>{children}</div>;
};

/** PremiumHeader — greeting + context, one hierarchy. */
export const PremiumHeader: React.FC<{
  greeting?: string;
  title: string;
  subtitle?: string;
  trailing?: React.ReactNode;
}> = ({ greeting, title, subtitle, trailing }) => (
  <div className="flex items-start justify-between gap-3 px-1">
    <div className="min-w-0">
      {greeting && <p className={`${typeRoles.caption} text-[var(--text-tertiary)]`}>{greeting}</p>}
      <h1 className={`${typeRoles.headline} text-[var(--text-primary)] truncate`}>{title}</h1>
      {subtitle && <p className={`${typeRoles.bodySmall} text-[var(--text-secondary)] mt-0.5`}>{subtitle}</p>}
    </div>
    {trailing && <div className="shrink-0">{trailing}</div>}
  </div>
);

/** PremiumSection — title/action + content rhythm. */
export const PremiumSection: React.FC<{
  title?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ title, action, children, className = '' }) => (
  <section className={`space-y-3 ${className}`}>
    {(title || action) && (
      <div className="flex items-center justify-between gap-3 px-1">
        {title && <h2 className={`${typeRoles.sectionHeading} text-[var(--text-secondary)]`}>{title}</h2>}
        {action}
      </div>
    )}
    {children}
  </section>
);

/** InsightCard — concise financial story surface. */
export const InsightCard: React.FC<{
  title: string;
  body: string;
  onPress?: () => void;
  trailing?: React.ReactNode;
  icon?: LucideIcon;
}> = ({ title, body, onPress, trailing, icon: Icon }) => {
  const inner = (
    <>
      <div className="flex items-start gap-3">
        {Icon && (
          <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-[var(--color-accent-muted)] text-[var(--color-accent)]">
            <Icon className="h-[18px] w-[18px]" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-bold text-[var(--text-primary)]">{title}</h3>
          <p className="mt-0.5 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">{body}</p>
        </div>
        {trailing}
      </div>
    </>
  );
  if (!onPress) return <PremiumSurface tone="surface" className="p-4">{inner}</PremiumSurface>;
  return (
    <motion.button
      type="button"
      whileTap={{ scale: pressScale.card }}
      transition={{ duration: motionDurations.micro, ease: motionEasings.out }}
      onClick={() => { triggerHaptic('light'); onPress(); }}
      className="w-full rounded-[20px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] p-4 text-left active:bg-[var(--bg-surface-2)]"
    >
      {inner}
    </motion.button>
  );
};

/** TransactionRow — timeline row: merchant/category/method/amount/direction. */
export const TransactionRow: React.FC<{
  merchant: string;
  category?: string;
  meta?: string;
  amount: string;
  direction: 'expense' | 'income' | 'transfer' | 'unknown';
  onPress?: () => void;
  time?: string;
}> = ({ merchant, category, meta, amount, direction, onPress, time }) => (
  <motion.button
    type="button"
    whileTap={{ scale: pressScale.card }}
    transition={{ duration: motionDurations.micro, ease: motionEasings.out }}
    onClick={() => { triggerHaptic('selection'); onPress?.(); }}
    aria-label={`${merchant}, ${amount}`}
    className="w-full flex items-center gap-3 px-4 py-3 min-h-[64px] text-left bg-[var(--bg-surface-1)] active:bg-[var(--bg-surface-2)] transition-colors"
  >
    <span
      aria-hidden
      className={`h-10 w-1 rounded-full shrink-0 ${
        direction === 'expense' ? 'bg-rose-400' : direction === 'income' ? 'bg-emerald-400' : direction === 'transfer' ? 'bg-indigo-400' : 'bg-[var(--border-strong)]'
      }`}
    />
    <span className="min-w-0 flex-1">
      <span className="block text-[15px] font-semibold text-[var(--text-primary)] truncate">{merchant}</span>
      <span className="mt-[2px] block text-[12.5px] text-[var(--text-secondary)] truncate">
        {[category, time, meta].filter(Boolean).join(' · ')}
      </span>
    </span>
    <span className={`shrink-0 tabular-nums text-[15px] font-bold ${direction === 'expense' ? 'text-[var(--text-primary)]' : direction === 'income' ? 'text-emerald-600 dark:text-emerald-400' : 'text-[var(--text-secondary)]'}`}>
      {direction === 'expense' ? `−${amount}` : direction === 'income' ? `+${amount}` : amount}
    </span>
  </motion.button>
);

/** CaptureAction — tactile primary capture hierarchy. */
export const CaptureAction: React.FC<{
  icon: LucideIcon;
  label: string;
  hint?: string;
  primary?: boolean;
  onPress: () => void;
}> = ({ icon: Icon, label, hint, primary = false, onPress }) => (
  <motion.button
    type="button"
    whileTap={{ scale: pressScale.button }}
    transition={{ duration: motionDurations.micro, ease: motionEasings.out }}
    onClick={() => { triggerHaptic('medium'); onPress(); }}
    className={`flex flex-col items-center gap-2 rounded-[20px] px-4 py-4 min-h-[96px] min-w-[76px] border transition-colors ${
      primary
        ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-accent-contrast)]'
        : 'bg-[var(--bg-surface-1)] border-[var(--border-subtle)] text-[var(--text-primary)] active:bg-[var(--bg-surface-2)]'
    }`}
  >
    <Icon className="h-6 w-6" aria-hidden />
    <span className="text-[13px] font-bold">{label}</span>
    {hint && <span className={`text-[11px] ${primary ? 'opacity-80' : 'text-[var(--text-tertiary)]'}`}>{hint}</span>}
  </motion.button>
);

/** PremiumProgress — intentional visual progress (not generic spinner). */
export const PremiumProgress: React.FC<{ label: string; detail?: string; progress?: number }> = ({ label, detail, progress }) => (
  <PremiumSurface tone="elevated" className="p-5 space-y-3" >
    <div role="status" aria-live="polite" aria-label={label}>
      <p className={typeRoles.label + ' text-[var(--text-primary)]'}>{label}</p>
      {detail && <p className={typeRoles.bodySmall + ' text-[var(--text-secondary)] mt-1'}>{detail}</p>}
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--bg-surface-3)]" aria-hidden>
        {typeof progress === 'number' ? (
          <div className="h-full rounded-full bg-[var(--color-accent)] transition-[width] duration-300" style={{ width: `${Math.max(0, Math.min(100, progress * 100))}%` }} />
        ) : (
          <div className="h-full w-1/3 rounded-full bg-[var(--color-accent)] nyvessa-indeterminate" />
        )}
      </div>
    </div>
  </PremiumSurface>
);

/** PremiumEmptyState — artwork + headline + explanation + primary action. */
export const PremiumEmptyState: React.FC<{
  artwork?: ArtworkVariant;
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ artwork = 'empty', title, body, actionLabel, onAction }) => (
  <PremiumSurface tone="surface" className="flex flex-col items-center px-8 py-10 text-center">
    <PremiumArtwork variant={artwork} className="h-28 w-auto text-[var(--color-accent)]" label={title} />
    <h3 className="mt-4 text-[17px] font-bold tracking-tight text-[var(--text-primary)]">{title}</h3>
    <p className="mt-1.5 max-w-[30ch] text-[13.5px] leading-relaxed text-[var(--text-secondary)]">{body}</p>
    {actionLabel && onAction && (
      <Button variant="accent" size="md" className="mt-5" onClick={onAction}>{actionLabel}</Button>
    )}
  </PremiumSurface>
);

/** AnimatedNumber — smooth value transitions, never delays comprehension. */
export const AnimatedNumber: React.FC<{ value: number; format: (n: number) => string; className?: string }> = ({
  value, format, className = '',
}) => {
  const [display, setDisplay] = React.useState(value);
  const reduce = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  React.useEffect(() => {
    if (reduce) { setDisplay(value); return; }
    const from = display;
    if (from === value) return;
    const t0 = performance.now();
    const durMs = 420;
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / durMs);
      const e = 1 - Math.pow(1 - k, 3);
      setDisplay(from + (value - from) * e);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return <span className={`tabular-nums ${className}`} aria-label={format(value)}>{format(display)}</span>;
};

/** PremiumAvatar — consistent identity surface. */
export const PremiumAvatar: React.FC<{ name?: string; uri?: string; size?: number }> = ({ name, uri, size = 56 }) => {
  const initial = (name || 'N').trim().charAt(0).toUpperCase() || 'N';
  if (uri) {
    return <img src={uri} alt={name ? `${name}'s profile photo` : 'Profile photo'} width={size} height={size} className="rounded-full object-cover" style={{ width: size, height: size }} />;
  }
  return (
    <span aria-hidden className="flex items-center justify-center rounded-full bg-[var(--color-accent-muted)] text-[var(--color-accent)] font-bold" style={{ width: size, height: size, fontSize: size * 0.4 }}>
      {initial}
    </span>
  );
};
