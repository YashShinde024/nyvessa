import React from 'react';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  variant?: 'surface1' | 'surface2' | 'interactive' | 'outline';
  padding?: 'none' | 'sm' | 'md' | 'lg';
  className?: string;
}

export const Card: React.FC<CardProps> = ({
  children,
  variant = 'surface1',
  padding = 'md',
  className = '',
  ...props
}) => {
  const variantStyles = {
    surface1: 'bg-[var(--bg-surface-1)] border border-[var(--border-glass)] text-[var(--text-primary)]',
    surface2: 'bg-[var(--bg-surface-2)] border border-[var(--border-glass)] text-[var(--text-primary)]',
    interactive:
      'bg-[var(--bg-surface-1)] border border-[var(--border-glass)] hover:bg-[var(--bg-surface-2)] active:scale-[0.99] transition-all cursor-pointer text-[var(--text-primary)]',
    outline: 'bg-transparent border border-[var(--border-glass)] text-[var(--text-primary)]',
  };

  const paddingStyles = {
    none: 'p-0',
    sm: 'p-3',
    md: 'p-4',
    lg: 'p-5',
  };

  return (
    <div
      className={`rounded-[var(--radius-card,1.5rem)] ${variantStyles[variant]} ${paddingStyles[padding]} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
};

export const CardHeader: React.FC<{
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}> = ({ title, subtitle, action, className = '' }) => {
  return (
    <div className={`flex items-center justify-between gap-3 mb-3 ${className}`}>
      <div>
        <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          {title}
        </div>
        {subtitle && <div className="text-[11px] text-[var(--text-tertiary)] mt-0.5">{subtitle}</div>}
      </div>
      {action && <div>{action}</div>}
    </div>
  );
};
