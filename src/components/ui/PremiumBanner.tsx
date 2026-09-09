import React from 'react';
import { motion } from 'motion/react';
import { prefersReducedMotion } from '../../styles/motion';

export type BannerVariant =
  | 'hero'
  | 'story'
  | 'capture'
  | 'money'
  | 'vault'
  | 'insight'
  | 'success';

interface PremiumBannerProps {
  variant?: BannerVariant;
  kicker?: string;
  headline: string;
  supportingText?: string;
  metric?: string;
  metricLabel?: string;
  actionText?: string;
  onAction?: () => void;
  artworkSlot?: React.ReactNode;
  className?: string;
}

/**
 * Editorial, edge-to-edge luxury hero banners for Nyvessa.
 * Combines SVG geometric textures, ambient lighting, and typography.
 */
export const PremiumBanner: React.FC<PremiumBannerProps> = ({
  variant = 'hero',
  kicker,
  headline,
  supportingText,
  metric,
  metricLabel,
  actionText,
  onAction,
  artworkSlot,
  className = '',
}) => {
  const reduce = prefersReducedMotion();

  // Variant gradient themes
  const gradients: Record<BannerVariant, string> = {
    hero: 'from-[var(--bg-surface-elevated)] via-[var(--bg-surface-1)] to-[var(--bg-surface-2)]/60',
    story: 'from-emerald-950/20 via-[var(--bg-surface-1)] to-[var(--bg-surface-2)]',
    capture: 'from-cyan-950/20 via-[var(--bg-surface-1)] to-[var(--bg-surface-2)]',
    money: 'from-amber-950/15 via-[var(--bg-surface-1)] to-[var(--bg-surface-2)]',
    vault: 'from-indigo-950/25 via-[var(--bg-surface-1)] to-[var(--bg-surface-2)]',
    insight: 'from-teal-950/20 via-[var(--bg-surface-1)] to-[var(--bg-surface-2)]',
    success: 'from-emerald-900/30 via-[var(--bg-surface-1)] to-[var(--bg-surface-2)]',
  };

  return (
    <div
      className={`relative w-full rounded-[32px] bg-gradient-to-b ${gradients[variant]} border border-[var(--border-glass)] p-6 sm:p-7 shadow-[0_16px_40px_-12px_rgba(0,0,0,0.08)] overflow-hidden ${className}`}
    >
      {/* Layered Architectural Geometry (SVG vector art) */}
      <svg
        className="pointer-events-none absolute right-0 top-0 h-full w-2/3 max-w-[280px] opacity-15"
        viewBox="0 0 200 200"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="160" cy="40" r="80" stroke="var(--color-accent)" strokeWidth="1.2" strokeDasharray="3 3" />
        <circle cx="160" cy="40" r="130" stroke="var(--color-accent)" strokeWidth="0.8" />
        <path d="M 0 160 Q 90 120 160 40" stroke="var(--color-accent)" strokeWidth="1.5" />
      </svg>

      {/* Ambient Glow */}
      <div
        className="pointer-events-none absolute -left-10 -bottom-10 w-44 h-44 rounded-full bg-[var(--color-accent)] opacity-[0.06] blur-2xl"
        aria-hidden="true"
      />

      <div className="relative z-10 flex flex-col justify-between h-full space-y-4">
        {/* Kicker & Headline */}
        <div>
          {kicker && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--color-accent-muted)] text-[var(--color-accent)] text-[10.5px] font-mono font-bold uppercase tracking-widest mb-2 border border-[var(--color-accent)]/20">
              <span>{kicker}</span>
            </div>
          )}
          <h2 className="text-[22px] sm:text-[26px] font-black tracking-tight text-[var(--text-primary)] leading-tight">
            {headline}
          </h2>
          {supportingText && (
            <p className="mt-1.5 text-[13px] sm:text-[14px] text-[var(--text-secondary)] leading-relaxed max-w-sm">
              {supportingText}
            </p>
          )}
        </div>

        {/* Custom Central Artwork Slot */}
        {artworkSlot && (
          <div className="py-2 flex items-center justify-center">
            {artworkSlot}
          </div>
        )}

        {/* Metric & CTA Footer */}
        {(metric || actionText) && (
          <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-4">
            {metric && (
              <div>
                <span className="block font-mono text-[20px] font-extrabold text-[var(--text-primary)] tracking-tight">
                  {metric}
                </span>
                {metricLabel && (
                  <span className="block text-[11px] text-[var(--text-tertiary)] uppercase font-semibold">
                    {metricLabel}
                  </span>
                )}
              </div>
            )}

            {actionText && onAction && (
              <motion.button
                type="button"
                whileTap={reduce ? undefined : { scale: 0.96 }}
                onClick={onAction}
                className="ml-auto px-4 py-2 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-[12px] font-bold shadow-sm cursor-pointer"
              >
                {actionText}
              </motion.button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
