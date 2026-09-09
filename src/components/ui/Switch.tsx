import React from 'react';
import { motion } from 'motion/react';
import { motionSprings } from '../../styles/motion';
import { triggerHaptic } from '../../utils/haptics';

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
  label?: string;
  description?: string;
  /** Bare mode: render only the switch control (aria-label only, no visible text). Use inside canonical settings rows. */
  bare?: boolean;
}

export const Switch: React.FC<SwitchProps> = ({
  checked,
  onChange,
  disabled = false,
  id,
  label,
  description,
  bare = false,
}) => {
  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (disabled) return;
    triggerHaptic('light');
    onChange(!checked);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      triggerHaptic('light');
      onChange(!checked);
    }
  };

  const switchId = id ?? React.useId();
  const switchButton = (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label ?? 'Toggle setting'}
      id={switchId}
      disabled={disabled}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-canvas)] min-h-[44px] min-w-[44px] justify-center p-0 bg-transparent`}
    >
      <span
        aria-hidden="true"
        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
          disabled ? 'opacity-40 cursor-not-allowed' : ''
        } ${
          checked
            ? 'bg-[var(--color-accent)]'
            : 'bg-[var(--border-strong)] hover:opacity-80'
        }`}
      >
        <motion.span
          layout
          transition={motionSprings.switch}
          className={`pointer-events-none inline-block h-4.5 w-4.5 rounded-full shadow-sm ring-0 transition-transform ${
            checked
              ? 'translate-x-5.5 bg-[var(--color-accent-contrast)]'
              : 'translate-x-0.5 bg-white dark:bg-neutral-300'
          }`}
        />
      </span>
    </button>
  );

  if (!label || bare) {
    return switchButton;
  }

  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <div className="space-y-0.5">
        <label htmlFor={switchId} className="text-xs font-semibold text-slate-900 dark:text-neutral-200 cursor-pointer">
          {label}
        </label>
        {description && (
          <p className="text-[11px] text-slate-400 dark:text-neutral-500">{description}</p>
        )}
      </div>
      {switchButton}
    </div>
  );
};
