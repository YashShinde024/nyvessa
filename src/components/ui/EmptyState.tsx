import React from 'react';
import { LucideIcon, Inbox, SearchX, Wallet, ReceiptText, ChartNoAxesColumn, CloudOff } from 'lucide-react';
import { Button } from './Button';

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

const presetIcons: Record<string, LucideIcon> = {
  transactions: ReceiptText,
  accounts: Wallet,
  search: SearchX,
  statements: Inbox,
  analytics: ChartNoAxesColumn,
  backup: CloudOff,
};

/** Premium useful empty states: what is missing + what to do next + CTA. */
export const NyvessaEmptyState: React.FC<EmptyStateProps & { preset?: keyof typeof presetIcons }> = ({
  icon,
  preset,
  title,
  body,
  actionLabel,
  onAction,
  className = '',
}) => {
  const Icon = icon ?? (preset ? presetIcons[preset] : Inbox);
  return (
    <div
      className={`flex flex-col items-center text-center px-8 py-10 rounded-[var(--radius-card)] bg-[var(--bg-surface-1)] border border-[var(--border-glass)] ${className}`}
      role="status"
    >
      <span className="flex h-14 w-14 items-center justify-center rounded-3xl bg-[var(--color-accent-muted)] text-[var(--color-accent)]">
        <Icon className="h-6 w-6" aria-hidden />
      </span>
      <h3 className="mt-4 text-[16px] font-bold tracking-tight text-[var(--text-primary)]">{title}</h3>
      <p className="mt-1.5 max-w-[26ch] text-[13.5px] leading-relaxed text-[var(--text-secondary)]">{body}</p>
      {actionLabel && onAction && (
        <Button variant="accent" size="md" className="mt-5" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
};
