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
    'relative inline-flex items-center justify-center font-semibold transition-[transform,opacity,background-color,border-color] select-none cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-canvas)] active:scale-[0.97] whitespace-nowrap touch-manipulation';

  const sizeStyles: Record<ButtonSize, string> = {
    sm: 'h-9 px-3.5 text-[13px] rounded-xl gap-1.5 min-h-[36px]',
    md: 'h-11 px-4 text-sm rounded-2xl gap-2 min-h-[44px]',
    lg: 'h-[52px] px-5 text-[15px] rounded-2xl gap-2.5 font-bold min-h-[52px]',
    'icon-sm': 'w-9 h-9 rounded-xl p-0 min-h-[36px] min-w-[36px]',
    'icon-md': 'w-11 h-11 rounded-xl p-0 min-h-[44px] min-w-[44px]',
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
