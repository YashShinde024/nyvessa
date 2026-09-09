import React from 'react';
import { motion } from 'motion/react';
import { LucideIcon } from 'lucide-react';
import { motionDurations, motionEasings, pressScale } from '../../styles/motion';
import { typeRoles } from '../../styles/typography';
import { triggerHaptic } from '../../utils/haptics';
import { PremiumArtwork, ArtworkVariant } from './PremiumArtwork';
import { Button } from './Button';
import { NyvessaSkeleton, SkeletonGroup } from './Skeleton';

/**
 * v0.5 shared screen language — open canvas + editorial composition.
 * Screens compose these; no screen invents its own chrome.
 */

/** ScreenEnter — continuity wrapper for tab content (fast fade+rise). */
export const ScreenEnter: React.FC<{ tabKey: string; children: React.ReactNode; className?: string }> = ({
  tabKey, children, className = '',
}) => (
  <motion.div
    key={tabKey}
    initial={{ opacity: 0, y: 10 }}
    animate={{ opacity: 1, y: 0 }}
    exit={{ opacity: 0, y: 0 }}
    transition={{ duration: motionDurations.page, ease: motionEasings.out }}
    className={className}
  >
    {children}
  </motion.div>
);

/** ChapterHeading — narrative chapter masthead for Insights/stories. */
export const ChapterHeading: React.FC<{
  kicker: string;
  title: string;
  body?: string;
  action?: React.ReactNode;
}> = ({ kicker, title, body, action }) => (
  <div className="px-1 space-y-1">
    <p className={`${typeRoles.sectionHeading} text-[var(--color-accent)]`}>{kicker}</p>
    <div className="flex items-end justify-between gap-3">
      <h2 className={`${typeRoles.headline} text-[var(--text-primary)]`}>{title}</h2>
      {action}
    </div>
    {body && <p className={`${typeRoles.bodySmall} text-[var(--text-secondary)]`}>{body}</p>}
  </div>
);

/** ScreenMasthead — date + identity line for journal screens. */
export const ScreenMasthead: React.FC<{ date: string; title: string; meta?: string }> = ({ date, title, meta }) => (
  <div className="px-1 space-y-0.5">
    <p className={`${typeRoles.sectionHeading} text-[var(--text-tertiary)]`}>{date}</p>
    <h1 className={`${typeRoles.headline} text-[var(--text-primary)]`}>{title}</h1>
    {meta && <p className={`${typeRoles.bodySmall} text-[var(--text-secondary)]`}>{meta}</p>}
  </div>
);

/** RankedRow — animated ranked financial composition row (no pie-chart mentality). */
export const RankedRow: React.FC<{
  rank: number;
  name: string;
  detail?: string;
  amount: string;
  share: number; // 0..1 bar
  onPress?: () => void;
}> = ({ rank, name, detail, amount, share, onPress }) => {
  const inner = (
    <>
      <span className="w-6 shrink-0 tabular-nums text-[12px] font-bold text-[var(--text-tertiary)]" aria-hidden>
        {String(rank).padStart(2, '0')}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-bold text-[var(--text-primary)]">{name}</span>
        {detail && <span className="block truncate text-[12px] text-[var(--text-secondary)]">{detail}</span>}
        <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-[var(--bg-surface-3)]" aria-hidden>
          <motion.span
            className="block h-full rounded-full bg-[var(--color-accent)]"
            initial={{ width: 0 }}
            whileInView={{ width: `${Math.max(2, Math.min(100, share * 100))}%` }}
            viewport={{ once: true }}
            transition={{ duration: 0.5, ease: motionEasings.out }}
          />
        </span>
      </span>
      <span className="shrink-0 tabular-nums text-[15px] font-bold text-[var(--text-primary)]">{amount}</span>
    </>
  );
  const cls = 'w-full flex items-center gap-3 px-1 py-3 min-h-[56px] text-left';
  if (!onPress) return <div className={cls}>{inner}</div>;
  return (
    <motion.button
      type="button" whileTap={{ scale: pressScale.card }}
      transition={{ duration: motionDurations.micro, ease: motionEasings.out }}
      onClick={() => { triggerHaptic('selection'); onPress(); }}
      aria-label={`${name}, ${amount}`} className={`${cls} active:bg-[var(--bg-surface-1)] rounded-2xl`}
    >
      {inner}
    </motion.button>
  );
};

/** State visuals — one language for empty / loading / error / success. */
export const EmptyComposition: React.FC<{
  artwork?: ArtworkVariant; title: string; body: string; actionLabel?: string; onAction?: () => void;
}> = ({ artwork = 'empty', title, body, actionLabel, onAction }) => (
  <div className="flex flex-col items-center px-8 py-10 text-center" role="status">
    <PremiumArtwork variant={artwork} className="h-28 w-auto text-[var(--color-accent)]" label={title} />
    <h3 className={`mt-4 ${typeRoles.subheadline} text-[var(--text-primary)]`}>{title}</h3>
    <p className={`mt-1.5 max-w-[30ch] ${typeRoles.bodySmall} text-[var(--text-secondary)]`}>{body}</p>
    {actionLabel && onAction && (
      <Button variant="accent" size="md" className="mt-5" onClick={onAction}>{actionLabel}</Button>
    )}
  </div>
);

export const LoadingComposition: React.FC<{ label: string; lines?: number }> = ({ label, lines = 4 }) => (
  <div className="space-y-3 px-1" role="status" aria-label={label}>
    <div className="flex items-center gap-3">
      <span className="h-11 w-11 shrink-0 rounded-full bg-[var(--bg-surface-2)] nyvessa-skeleton relative overflow-hidden" aria-hidden />
      <div className="flex-1 space-y-2" aria-hidden>
        <NyvessaSkeleton variant="line" className="w-1/2" />
        <NyvessaSkeleton variant="line" className="w-1/3" />
      </div>
    </div>
    <SkeletonGroup lines={lines} />
    <span className="sr-only">{label}</span>
  </div>
);

export const ErrorComposition: React.FC<{
  title: string; safeNote: string; body: string;
  primaryLabel?: string; onPrimary?: () => void;
  secondaryLabel?: string; onSecondary?: () => void;
}> = ({ title, safeNote, body, primaryLabel, onPrimary, secondaryLabel, onSecondary }) => (
  <div className="flex flex-col items-center px-8 py-10 text-center" role="alert">
    <PremiumArtwork variant="error" className="h-24 w-auto text-[var(--color-accent)]" label={title} />
    <h3 className={`mt-4 ${typeRoles.subheadline} text-[var(--text-primary)]`}>{title}</h3>
    <p className={`mt-1 ${typeRoles.bodySmall} font-semibold text-emerald-600 dark:text-emerald-400`}>{safeNote}</p>
    <p className={`mt-1.5 max-w-[30ch] ${typeRoles.bodySmall} text-[var(--text-secondary)]`}>{body}</p>
    <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
      {primaryLabel && onPrimary && (
        <Button variant="accent" size="md" onClick={onPrimary}>{primaryLabel}</Button>
      )}
      {secondaryLabel && onSecondary && (
        <Button variant="secondary" size="md" onClick={onSecondary}>{secondaryLabel}</Button>
      )}
    </div>
  </div>
);

export const SuccessComposition: React.FC<{ artwork?: ArtworkVariant; title: string; amount?: string; detail?: string }> = ({
  artwork = 'success', title, amount, detail,
}) => (
  <div className="flex flex-col items-center px-8 py-8 text-center nyvessa-pop" role="status">
    <PremiumArtwork variant={artwork} animated={false} className="h-24 w-auto text-[var(--color-accent)]" label={title} />
    {amount && <p className={`mt-3 ${typeRoles.numericLarge} text-[var(--text-primary)]`}>{amount}</p>}
    <h3 className={`mt-1 ${typeRoles.subheadline} text-[var(--text-primary)]`}>{title}</h3>
    {detail && <p className={`mt-1 ${typeRoles.bodySmall} text-[var(--text-secondary)]`}>{detail}</p>}
  </div>
);

/** FieldModule — review/detail grouped field (value + edit + subtle confidence). */
export const FieldModule: React.FC<{
  label: string; value?: string; uncertain?: boolean; onEdit?: () => void; hint?: string;
}> = ({ label, value, uncertain = false, onEdit, hint }) => {
  const body = (
    <>
      <span className="flex items-center gap-1.5">
        <span className={`${typeRoles.caption} font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]`}>{label}</span>
        {uncertain && <span className="h-1.5 w-1.5 rounded-full bg-amber-400" role="img" aria-label="Needs a closer check" />}
      </span>
      <span className={`mt-0.5 block truncate text-[15px] font-semibold ${value ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'}`}>
        {value || hint || 'Not set'}
      </span>
    </>
  );
  if (!onEdit) return <div className="rounded-2xl bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] px-4 py-3">{body}</div>;
  return (
    <motion.button
      type="button" whileTap={{ scale: pressScale.card }}
      transition={{ duration: motionDurations.micro, ease: motionEasings.out }}
      onClick={() => { triggerHaptic('selection'); onEdit(); }}
      aria-label={`Edit ${label}${uncertain ? ' (needs a closer check)' : ''}`}
      className="w-full rounded-2xl bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] px-4 py-3 text-left active:bg-[var(--bg-surface-2)] min-h-[60px]"
    >
      {body}
    </motion.button>
  );
};

/** SheetHeader — one header language for pickers/sheets (search slot optional). */
export const SheetHeader: React.FC<{ title: string; subtitle?: string; trailing?: React.ReactNode }> = ({
  title, subtitle, trailing,
}) => (
  <div className="flex items-start justify-between gap-3 px-1 pb-1">
    <div className="min-w-0">
      <h2 className={`${typeRoles.subheadline} text-[var(--text-primary)]`}>{title}</h2>
      {subtitle && <p className={`${typeRoles.bodySmall} text-[var(--text-secondary)] mt-0.5`}>{subtitle}</p>}
    </div>
    {trailing}
  </div>
);

/** PressableRow — consistent 68px tactile row for settings/pickers (icon optional, sparing). */
export const PressableRow: React.FC<{
  title: string; description?: string; value?: string; icon?: React.ReactNode;
  onSelect?: () => void; destructive?: boolean; disabled?: boolean;
}> = ({ title, description, value, icon, onSelect, destructive = false, disabled = false }) => (
  <motion.button
    type="button"
    whileTap={disabled ? undefined : { scale: pressScale.button }}
    transition={{ duration: motionDurations.micro, ease: motionEasings.out }}
    onClick={() => { if (disabled) return; triggerHaptic('light'); onSelect?.(); }}
    disabled={disabled}
    aria-label={description ? `${title}, ${description}` : title}
    className="w-full grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 min-h-[68px] py-3 text-left active:bg-[var(--bg-surface-2)] disabled:opacity-50 transition-colors"
  >
    {icon ? (
      <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--bg-surface-2)] text-[var(--text-secondary)]">{icon}</span>
    ) : <span aria-hidden className="w-0" />}
    <span className="min-w-0">
      <span className={`block truncate text-[15px] font-semibold ${destructive ? 'text-rose-600 dark:text-rose-400' : 'text-[var(--text-primary)]'}`}>{title}</span>
      {description && <span className="mt-[2px] block truncate text-[13px] text-[var(--text-secondary)]">{description}</span>}
    </span>
    <span className="flex shrink-0 items-center gap-1.5">
      {value && <span className="max-w-[120px] truncate text-[13px] font-semibold text-[var(--text-secondary)]">{value}</span>}
    </span>
  </motion.button>
);

/** Type alias for icon components passed sparingly. */
export type { LucideIcon };
