import React from 'react';
import { motion } from 'motion/react';
import { LucideIcon } from 'lucide-react';
import { triggerHaptic } from '../../../utils/haptics';
import { NumberMorph } from '../../../styles/motionPrimitives';

export type GlassTier = '01' | '02' | '03' | '04';

interface GlassSurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  tier?: GlassTier;
  className?: string;
  children: React.ReactNode;
}

/**
 * GlassSurface — Foundation of the NYVESSA glassmorphic design system.
 * Tier 01: Subtle translucent backdrop.
 * Tier 02: Elevated interactive translucent surface.
 * Tier 03: Strong floating panel with refined rim light.
 * Tier 04: Hero / modal glass with deeper presence.
 */
export const GlassSurface: React.FC<GlassSurfaceProps> = ({
  tier = '02',
  className = '',
  children,
  ...rest
}) => {
  const tierStyles: Record<GlassTier, string> = {
    '01': 'bg-[var(--bg-surface-2)]/60 border border-[var(--border-subtle)] backdrop-blur-xs',
    '02': 'bg-[var(--bg-surface-1)]/85 border border-[var(--border-glass)] shadow-[0_4px_20px_-2px_rgba(0,0,0,0.05)] backdrop-blur-md',
    '03': 'bg-[var(--bg-surface-elevated)]/90 border border-[var(--border-glass)] shadow-[0_16px_36px_-6px_rgba(0,0,0,0.12),inset_0_1px_0_0_rgba(255,255,255,0.15)] backdrop-blur-xl',
    '04': 'bg-[var(--bg-surface-elevated)]/95 border border-[var(--color-accent)]/30 shadow-[0_24px_48px_-10px_rgba(0,0,0,0.2),inset_0_1px_0_0_rgba(255,255,255,0.22)] backdrop-blur-2xl',
  };

  return (
    <div
      className={`rounded-[26px] transition-all duration-300 ${tierStyles[tier]} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
};

interface GlassPanelProps extends React.HTMLAttributes<HTMLDivElement> {
  title?: string;
  kicker?: string;
  action?: React.ReactNode;
  tier?: GlassTier;
  className?: string;
  children: React.ReactNode;
}

/**
 * GlassPanel — Grouped spatial container with optional editorial kicker & title.
 */
export const GlassPanel: React.FC<GlassPanelProps> = ({
  title,
  kicker,
  action,
  tier = '02',
  className = '',
  children,
  ...rest
}) => {
  return (
    <GlassSurface tier={tier} className={`p-5 space-y-3.5 relative overflow-hidden ${className}`} {...rest}>
      {(title || kicker || action) && (
        <div className="flex items-start justify-between gap-3">
          <div>
            {kicker && (
              <span className="text-[10px] font-mono font-bold tracking-wider text-[var(--color-accent)] uppercase bg-[var(--color-accent-muted)] px-2 py-0.5 rounded-md inline-block mb-1">
                {kicker}
              </span>
            )}
            {title && <h3 className="text-base font-bold text-[var(--text-primary)] leading-tight">{title}</h3>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      {children}
    </GlassSurface>
  );
};

interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'accent-glow';
  icon?: LucideIcon;
  loading?: boolean;
  className?: string;
  children: React.ReactNode;
}

/**
 * GlassButton — Tactile mobile glass button with spring compression physics.
 */
export const GlassButton: React.FC<GlassButtonProps> = ({
  variant = 'secondary',
  icon: Icon,
  loading = false,
  className = '',
  children,
  onClick,
  disabled,
  ...rest
}) => {
  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (disabled || loading) return;
    triggerHaptic('selection');
    onClick?.(e);
  };

  const variants = {
    primary:
      'bg-[var(--text-primary)] text-[var(--bg-canvas)] shadow-[0_8px_20px_-4px_rgba(0,0,0,0.2)] font-extrabold',
    secondary:
      'bg-[var(--bg-surface-2)]/80 text-[var(--text-primary)] border border-[var(--border-subtle)] hover:bg-[var(--bg-surface-2)] font-bold',
    ghost:
      'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]/40 font-semibold',
    'accent-glow':
      'btn-accent-gradient text-white shadow-[0_10px_24px_-4px_var(--color-accent-muted)] font-extrabold',
  };

  return (
    <motion.button
      whileTap={{ scale: 0.97 }}
      transition={{ type: 'spring', damping: 20, stiffness: 400 }}
      onClick={handleClick}
      disabled={disabled || loading}
      className={`min-h-[46px] px-5 py-2.5 rounded-[18px] flex items-center justify-center gap-2 text-sm transition-colors cursor-pointer select-none ${variants[variant]} ${
        disabled ? 'opacity-50 pointer-events-none' : ''
      } ${className}`}
      {...(rest as any)}
    >
      {Icon && <Icon className="w-4 h-4 stroke-[2.2]" />}
      <span>{children}</span>
    </motion.button>
  );
};

interface GlassBannerProps {
  kicker?: string;
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
  artwork?: React.ReactNode;
  icon?: LucideIcon;
  className?: string;
}

/**
 * GlassBanner — Signature editorial banner combining glass backing, custom SVG artwork,
 * and high-impact typographic layout (No generic rectangles - Item 70).
 */
export const GlassBanner: React.FC<GlassBannerProps> = ({
  kicker,
  title,
  body,
  actionLabel,
  onAction,
  artwork,
  icon: Icon,
  className = '',
}) => {
  return (
    <GlassSurface
      tier="03"
      className={`p-5 relative overflow-hidden border border-[var(--border-glass)] ${className}`}
    >
      {/* Background soft ambient radial flare */}
      <div className="pointer-events-none absolute -right-8 -top-8 w-36 h-36 rounded-full bg-[var(--color-accent)] opacity-[0.08] blur-xl" />

      <div className="relative z-10 flex items-start justify-between gap-4">
        <div className="space-y-1.5 flex-1 min-w-0">
          {kicker && (
            <span className="text-[10px] font-mono font-bold tracking-wider text-[var(--color-accent)] uppercase bg-[var(--color-accent-muted)] px-2 py-0.5 rounded-md inline-block">
              {kicker}
            </span>
          )}
          <div className="flex items-center gap-2">
            {Icon && <Icon className="w-4 h-4 text-[var(--color-accent)] shrink-0" />}
            <h3 className="text-base font-extrabold text-[var(--text-primary)] tracking-tight">
              {title}
            </h3>
          </div>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{body}</p>

          {actionLabel && onAction && (
            <div className="pt-2">
              <GlassButton variant="primary" onClick={onAction} className="text-xs !min-h-[38px] !px-4">
                {actionLabel}
              </GlassButton>
            </div>
          )}
        </div>

        {artwork && <div className="shrink-0 w-24 h-24 flex items-center justify-center">{artwork}</div>}
      </div>
    </GlassSurface>
  );
};

interface GlassMetricProps {
  label: string;
  value: number;
  format?: (n: number) => string;
  subtext?: string;
  trend?: { value: number; isGood: boolean };
  icon?: LucideIcon;
  className?: string;
}

/**
 * GlassMetric — Translucent numeric display with NumberMorph animation.
 */
export const GlassMetric: React.FC<GlassMetricProps> = ({
  label,
  value,
  format = (n) => String(Math.round(n)),
  subtext,
  trend,
  icon: Icon,
  className = '',
}) => {
  return (
    <GlassSurface tier="02" className={`p-4 flex flex-col justify-between ${className}`}>
      <div className="flex items-center justify-between text-[11px] font-bold text-[var(--text-tertiary)] uppercase tracking-wider">
        <span>{label}</span>
        {Icon && <Icon className="w-3.5 h-3.5 text-[var(--color-accent)]" />}
      </div>
      <div className="my-2">
        <span className="text-2xl font-black font-mono tracking-tight text-[var(--text-primary)]">
          <NumberMorph value={value} format={format} />
        </span>
      </div>
      {(subtext || trend) && (
        <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] font-medium">
          {subtext && <span>{subtext}</span>}
          {trend && (
            <span
              className={`font-mono font-bold ${
                trend.isGood ? 'text-emerald-500' : 'text-rose-500'
              }`}
            >
              {trend.value >= 0 ? '+' : ''}
              {trend.value}%
            </span>
          )}
        </div>
      )}
    </GlassSurface>
  );
};

interface GlassChipProps {
  label: string;
  active?: boolean;
  onClick?: () => void;
  icon?: LucideIcon;
  className?: string;
}

/**
 * GlassChip — Filter/selector capsule with smooth glass morph.
 */
export const GlassChip: React.FC<GlassChipProps> = ({
  label,
  active = false,
  onClick,
  icon: Icon,
  className = '',
}) => {
  return (
    <button
      type="button"
      onClick={() => {
        triggerHaptic('light');
        onClick?.();
      }}
      className={`py-1.5 px-3.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer select-none ${
        active
          ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] shadow-xs'
          : 'bg-[var(--bg-surface-2)]/60 border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
      } ${className}`}
    >
      {Icon && <Icon className="w-3.5 h-3.5" />}
      <span>{label}</span>
    </button>
  );
};
