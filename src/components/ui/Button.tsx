import React from 'react';
import { Loader2 } from 'lucide-react';
import { triggerHaptic } from '../../utils/haptics';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'accent' | 'danger' | 'outline';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon-sm' | 'icon-md';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  children?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  isLoading = false,
  leftIcon,
  rightIcon,
  children,
  className = '',
  disabled,
  onClick,
  ...props
}) => {
  const baseStyles =
    'relative inline-flex items-center justify-center font-semibold transition-all duration-150 select-none cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 outline-none focus-visible:ring-2 focus-visible:ring-slate-400 dark:focus-visible:ring-white/20 active:scale-[0.98] whitespace-nowrap';

  const sizeStyles: Record<ButtonSize, string> = {
    sm: 'h-8 px-3 text-xs rounded-xl gap-1.5',
    md: 'h-10 px-4 text-xs rounded-xl gap-2',
    lg: 'h-12 px-5 text-sm rounded-2xl gap-2.5 font-bold',
    'icon-sm': 'w-8 h-8 rounded-xl p-0',
    'icon-md': 'w-10 h-10 rounded-xl p-0',
  };

  const variantStyles: Record<ButtonVariant, string> = {
    primary:
      'bg-[var(--text-primary)] text-[var(--bg-canvas)] hover:opacity-90 shadow-sm border border-transparent',
    secondary:
      'bg-[var(--bg-surface-1)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] border border-[var(--border-glass)]',
    ghost:
      'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]',
    accent:
      'bg-[var(--color-accent)] text-[var(--color-accent-contrast)] border border-[var(--color-accent)] hover:opacity-95 shadow-sm',
    danger:
      'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/25 hover:bg-rose-500/20 active:bg-rose-500/30',
    outline:
      'bg-transparent text-[var(--text-primary)] border border-[var(--border-glass)] hover:bg-[var(--bg-surface-1)]',
  };

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!disabled && !isLoading) {
      triggerHaptic('light');
      onClick?.(e);
    }
  };

  return (
    <button
      className={`${baseStyles} ${sizeStyles[size]} ${variantStyles[variant]} ${className}`}
      disabled={disabled || isLoading}
      onClick={handleClick}
      {...props}
    >
      {isLoading ? (
        <Loader2 className="w-4 h-4 animate-spin text-current shrink-0" />
      ) : (
        <>
          {leftIcon && <span className="shrink-0">{leftIcon}</span>}
          {children}
          {rightIcon && <span className="shrink-0">{rightIcon}</span>}
        </>
      )}
    </button>
  );
};
