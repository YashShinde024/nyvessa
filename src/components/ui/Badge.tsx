import React from 'react';

export type BadgeVariant =
  | 'neutral'
  | 'accent'
  | 'expense'
  | 'income'
  | 'transfer'
  | 'warning'
  | 'outline';

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: 'sm' | 'md';
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({
  variant = 'neutral',
  size = 'sm',
  icon,
  children,
  className = '',
  ...props
}) => {
  const sizeStyles = {
    sm: 'text-[10px] px-2 py-0.5 rounded-md gap-1 font-semibold tracking-normal',
    md: 'text-xs px-2.5 py-1 rounded-lg gap-1.5 font-semibold tracking-normal',
  };

  const variantStyles = {
    neutral:
      'bg-[var(--bg-surface-2)] text-[var(--text-secondary)] border border-[var(--border-glass)]',
    accent:
      'bg-[var(--color-accent)]/15 text-[var(--color-accent)] border border-[var(--color-accent)]/30',
    income:
      'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20',
    expense:
      'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20',
    transfer:
      'bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border border-indigo-500/20',
    warning:
      'bg-amber-500/10 text-amber-600 dark:text-amber-300 border border-amber-500/20',
    outline:
      'bg-transparent text-[var(--text-secondary)] border border-[var(--border-glass)]',
  };

  return (
    <span
      className={`inline-flex items-center whitespace-nowrap select-none ${sizeStyles[size]} ${variantStyles[variant]} ${className}`}
      {...props}
    >
      {icon && <span className="shrink-0">{icon}</span>}
      <span>{children}</span>
    </span>
  );
};
