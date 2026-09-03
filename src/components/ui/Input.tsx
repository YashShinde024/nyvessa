import React, { forwardRef } from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  prefixSymbol?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  isMono?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      error,
      hint,
      prefixSymbol,
      leftIcon,
      rightIcon,
      isMono = false,
      className = '',
      id,
      ...props
    },
    ref
  ) => {
    const inputId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);

    return (
      <div className="w-full space-y-1.5">
        {label && (
          <div className="flex items-center justify-between">
            <label htmlFor={inputId} className="text-xs font-semibold text-[var(--text-secondary)]">
              {label}
            </label>
            {hint && <span className="text-[11px] text-[var(--text-tertiary)] font-normal">{hint}</span>}
          </div>
        )}

        <div className="relative flex items-center">
          {prefixSymbol && (
            <div className="absolute left-3.5 pointer-events-none text-[var(--text-tertiary)] font-mono font-bold text-sm select-none">
              {prefixSymbol}
            </div>
          )}

          {leftIcon && !prefixSymbol && (
            <div className="absolute left-3.5 pointer-events-none text-[var(--text-tertiary)] select-none flex items-center justify-center">
              {leftIcon}
            </div>
          )}

          <input
            id={inputId}
            ref={ref}
            // Free-text inputs should retain Android/Samsung suggestions by
            // default. Sensitive identifiers opt out explicitly at call sites.
            spellCheck={props.spellCheck ?? true}
            autoCapitalize={props.autoCapitalize ?? 'sentences'}
            className={`w-full bg-[var(--bg-surface-1)] border ${
              error
                ? 'border-rose-500/60 focus:border-rose-500 ring-1 ring-rose-500/20'
                : 'border-[var(--border-glass)] focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent)]/20'
            } rounded-2xl py-2.5 text-xs sm:text-sm font-medium text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] outline-none transition-all ${
              prefixSymbol || leftIcon ? 'pl-9' : 'px-3.5'
            } ${rightIcon ? 'pr-10' : 'pr-3.5'} ${isMono ? 'font-mono' : ''} ${className}`}
            {...props}
          />

          {rightIcon && (
            <div className="absolute right-3.5 flex items-center justify-center text-[var(--text-tertiary)]">
              {rightIcon}
            </div>
          )}
        </div>

        {error && (
          <p className="text-[11px] font-medium text-rose-500 dark:text-rose-400 flex items-center gap-1">
            {error}
          </p>
        )}
      </div>
    );
  }
);

Input.displayName = 'Input';
