import React from 'react';
import { motion } from 'motion/react';
import { ChevronRight } from 'lucide-react';
import { triggerHaptic } from '../../utils/haptics';
import { motionDurations, motionEasings, pressScale } from '../../styles/motion';
import { Switch } from './Switch';

interface NyvessaSectionProps {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export const NyvessaSection: React.FC<NyvessaSectionProps> = ({
  title,
  subtitle,
  action,
  children,
  className = '',
}) => (
  <section className={`space-y-3 ${className}`}>
    {(title || action) && (
      <div className="flex items-end justify-between gap-3 px-1">
        <div className="min-w-0">
          {title && (
            <h3 className="text-[13px] font-bold uppercase tracking-[0.08em] text-[var(--text-secondary)]">
              {title}
            </h3>
          )}
          {subtitle && <p className="text-xs text-[var(--text-tertiary)] mt-1 leading-relaxed">{subtitle}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    )}
    {children}
  </section>
);

interface NyvessaListItemProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  trailing?: React.ReactNode;
  chevron?: boolean;
  divided?: boolean;
}

export const NyvessaListItem: React.FC<NyvessaListItemProps> = ({
  icon,
  title,
  subtitle,
  trailing,
  chevron = false,
  divided = false,
  className = '',
  onClick,
  ...rest
}) => (
  <motion.button
    type="button"
    whileTap={{ scale: 0.98 }}
    transition={{ duration: motionDurations.micro, ease: motionEasings.out }}
    onClick={(e) => {
      triggerHaptic('light');
      onClick?.(e);
    }}
    className={`w-full flex items-center gap-3 px-4 h-[64px] min-h-[64px] text-left bg-[var(--bg-surface-1)] active:bg-[var(--bg-surface-2)] transition-colors flutter-ink ${
      divided ? 'border-b border-[var(--border-subtle)] last:border-b-0' : ''
    } ${className}`}
    {...rest}
  >
    {icon && (
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--bg-surface-2)] text-[var(--text-secondary)]">
        {icon}
      </span>
    )}
    <span className="min-w-0 flex-1">
      <span className="block text-[15px] font-semibold leading-[20px] text-[var(--text-primary)] truncate">
        {title}
      </span>
      {subtitle && (
        <span className="mt-[2px] block text-[13px] leading-[18px] text-[var(--text-secondary)] truncate">
          {subtitle}
        </span>
      )}
    </span>
    {trailing && <span className="flex shrink-0 items-center min-h-[44px]">{trailing}</span>}
    {chevron && <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-tertiary)]" aria-hidden />}
  </motion.button>
);

/**
 * Canonical Settings row — ONE component, five variants, one geometry.
 *
 * Grid: ICON (40px) | CONTENT (minmax(0,1fr), shrinks, never pushes control)
 *       | CONTROL (auto, never wraps).
 * Every standard row: min-h 68px, px-4, 15px semibold title, 13px secondary
 * subtitle clamped to 2 lines, 44px+ touch target, single accessible name
 * (no duplicated announcements).
 */
export type SettingsRowVariant =
  | 'toggle'
  | 'navigation'
  | 'selection'
  | 'action'
  | 'destructive';

interface SettingsRowProps {
  variant: SettingsRowVariant;
  icon: React.ReactNode;
  title: string;
  description?: string;
  /** Toggle-only. */
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  /** Toggle-only accessible name (defaults to title). Never rendered visibly. */
  switchLabel?: string;
  /** Navigation/selection/action/destructive-only. */
  onSelect?: () => void;
  /** Optional right-side value text for selection rows (kept short). */
  value?: string;
  disabled?: boolean;
  loading?: boolean;
  className?: string;
}

const settingsRowBase =
  'w-full grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 px-4 min-h-[68px] py-3 text-left bg-[var(--bg-surface-1)] transition-colors';

export const SettingsRow: React.FC<SettingsRowProps> = ({
  variant,
  icon,
  title,
  description,
  checked = false,
  onCheckedChange,
  switchLabel,
  onSelect,
  value,
  disabled = false,
  loading = false,
  className = '',
}) => {
  const accessibleName = description ? `${title}, ${description}` : title;
  const iconBox = (
    <span
      aria-hidden="true"
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--bg-surface-2)] text-[var(--text-secondary)]"
    >
      {icon}
    </span>
  );
  const content = (
    <span className="min-w-0">
      <span className="block text-[15px] font-semibold leading-5 text-[var(--text-primary)] truncate">
        {title}
      </span>
      {description && (
        <span className="mt-[2px] block text-[13px] leading-[18px] text-[var(--text-secondary)] line-clamp-2">
          {description}
        </span>
      )}
    </span>
  );

  if (variant === 'toggle') {
    return (
      <div className={`${settingsRowBase} ${className}`}>
        {iconBox}
        {content}
        <div className="flex items-center justify-end min-h-[44px]">
          <Switch
            checked={checked}
            onCheckedChange={onCheckedChange ?? (() => {})}
            disabled={disabled}
            aria-label={switchLabel || accessibleName}
          />
        </div>
      </div>
    );
  }

  // Navigation, Selection, Action, Destructive — all tappable rows with Flutter InkWell feedback.
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.985 }}
      transition={{ duration: motionDurations.micro, ease: motionEasings.out }}
      disabled={disabled || loading}
      onClick={() => {
        triggerHaptic(variant === 'destructive' ? 'warning' : 'light');
        onSelect?.();
      }}
      aria-label={accessibleName}
      className={`${settingsRowBase} flutter-ink cursor-pointer active:bg-[var(--bg-surface-2)] ${
        disabled ? 'opacity-50 cursor-not-allowed' : ''
      } ${className}`}
    >
      {iconBox}
      <span className="min-w-0">
        <span
          className={`block text-[15px] font-semibold leading-5 truncate ${
            variant === 'destructive' ? 'text-rose-600 dark:text-rose-400' : 'text-[var(--text-primary)]'
          }`}
        >
          {title}
        </span>
        {description && (
          <span className="mt-[2px] block text-[13px] leading-[18px] text-[var(--text-secondary)] line-clamp-2">
            {description}
          </span>
        )}
      </span>
      <span className="flex shrink-0 items-center justify-end gap-1.5">
        {value && (
          <span className="text-[13px] font-semibold text-[var(--text-secondary)] truncate max-w-[120px]">
            {value}
          </span>
        )}
        <ChevronRight
          className={`h-4 w-4 shrink-0 ${
            variant === 'destructive' ? 'text-rose-400 dark:text-rose-500' : 'text-[var(--text-tertiary)]'
          }`}
          aria-hidden
        />
      </span>
    </motion.button>
  );
};

interface NyvessaChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  children: React.ReactNode;
}

export const NyvessaChip: React.FC<NyvessaChipProps> = ({
  active = false,
  children,
  className = '',
  onClick,
  ...rest
}) => (
  <motion.button
    type="button"
    whileTap={{ scale: pressScale.chip }}
    transition={{ duration: motionDurations.micro, ease: motionEasings.out }}
    onClick={(e) => {
      triggerHaptic('light');
      onClick?.(e);
    }}
    aria-pressed={active}
    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-semibold transition-colors min-h-[36px] border ${
      active
        ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-accent-contrast)]'
        : 'bg-[var(--bg-surface-1)] border-[var(--border-glass)] text-[var(--text-secondary)] active:bg-[var(--bg-surface-2)]'
    } ${className}`}
    {...rest}
  >
    {children}
  </motion.button>
);

/**
 * SheetCTA — the ONE canonical sticky call-to-action zone for bottom sheets.
 * Lives at the end of the sheet scroll container: sticks to the visible
 * bottom, keeps the primary action above the keyboard + gesture inset via
 * pb-safe, and never relies on per-sheet fixed values.
 */
export const SheetCTA: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => (
  <div
    className={`sticky bottom-0 -mx-5 px-5 pt-3 pb-safe bg-gradient-to-t from-[var(--bg-surface-elevated)] via-[var(--bg-surface-elevated)] to-transparent ${className}`}
  >
    {children}
  </div>
);

/**
 * Appear-once reveal for charts and story cards: fades/slides in the first
 * time the block scrolls into view, then stays put. Transform/opacity only,
 * never replays on re-render.
 */
export const AppearOnce: React.FC<
  React.HTMLAttributes<HTMLDivElement> & { children: React.ReactNode; delay?: number }
> = ({ children, className = '', delay = 0, ...rest }) => (
  <motion.div
    initial={{ opacity: 0, y: 12 }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true, margin: '-40px' }}
    transition={{ duration: motionDurations.standard, ease: motionEasings.out, delay }}
    className={className}
    {...rest}
  >
    {children}
  </motion.div>
);
