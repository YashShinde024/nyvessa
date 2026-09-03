import React from 'react';
import { motion } from 'motion/react';
import { ChevronRight } from 'lucide-react';
import { triggerHaptic } from '../../utils/haptics';
import { motionDurations, motionEasings, pressScale } from '../../styles/motion';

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
    whileTap={{ scale: pressScale.button }}
    transition={{ duration: motionDurations.micro, ease: motionEasings.out }}
    onClick={(e) => {
      triggerHaptic('light');
      onClick?.(e);
    }}
    className={`w-full flex items-center gap-3 px-4 py-3 min-h-[60px] text-left bg-[var(--bg-surface-1)] active:bg-[var(--bg-surface-2)] transition-colors ${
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
      <span className="block text-[15px] font-semibold leading-snug text-[var(--text-primary)] truncate">
        {title}
      </span>
      {subtitle && (
        <span className="mt-0.5 block text-[13px] leading-snug text-[var(--text-secondary)] truncate">
          {subtitle}
        </span>
      )}
    </span>
    {trailing && <span className="shrink-0">{trailing}</span>}
    {chevron && <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-tertiary)]" aria-hidden />}
  </motion.button>
);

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
