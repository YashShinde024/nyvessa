import React from 'react';

interface SkeletonProps {
  className?: string;
  variant?: 'line' | 'card' | 'circle' | 'amount';
}

/** Lightweight shimmer — transform/opacity only, bounded, no infinite heavy blur. */
export const NyvessaSkeleton: React.FC<SkeletonProps> = ({ className = '', variant = 'line' }) => {
  const base =
    'nyvessa-skeleton relative overflow-hidden bg-[var(--bg-surface-2)] border border-[var(--border-subtle)]';
  const shapes: Record<string, string> = {
    line: 'h-3.5 rounded-lg w-full',
    card: 'h-24 rounded-[var(--radius-card)] w-full',
    circle: 'h-11 w-11 rounded-full shrink-0',
    amount: 'h-9 rounded-xl w-40',
  };
  return <div aria-hidden className={`${base} ${shapes[variant]} ${className}`} role="status" />;
};

export const SkeletonGroup: React.FC<{ lines?: number; className?: string }> = ({
  lines = 3,
  className = '',
}) => (
  <div className={`space-y-2.5 ${className}`} aria-hidden role="status">
    {Array.from({ length: lines }).map((_, i) => (
      <NyvessaSkeleton key={i} variant="line" className={i === lines - 1 ? 'w-2/3' : ''} />
    ))}
  </div>
);
