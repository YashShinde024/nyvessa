import React from 'react';
import { ArrowUpRight, ArrowDownRight, Minus } from 'lucide-react';

interface MetricBlockProps {
  label: string;
  value: string;
  subValue?: string;
  direction?: 'up' | 'down' | 'neutral';
  trend?: string;
  tone?: 'default' | 'income' | 'expense' | 'neutral';
  className?: string;
}

export const MetricBlock: React.FC<MetricBlockProps> = ({
  label,
  value,
  subValue,
  direction,
  trend,
  tone = 'default',
  className = '',
}) => {
  const toneValueColors = {
    default: 'text-[var(--text-primary)]',
    income: 'text-emerald-600 dark:text-emerald-400',
    expense: 'text-rose-600 dark:text-rose-400',
    neutral: 'text-[var(--text-secondary)]',
  };

  return (
    <div className={`space-y-1 ${className}`} role="group" aria-label={`${label}: ${value}`}>
      <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-tertiary)]">
        {label}
      </div>
      <div className={`text-xl font-bold tracking-tight font-mono tabular-nums ${toneValueColors[tone]}`}>
        {value}
      </div>
      {(subValue || trend) && (
        <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
          {direction === 'up' && <ArrowUpRight className="w-3 h-3 text-emerald-600 dark:text-emerald-400" aria-hidden />}
          {direction === 'down' && <ArrowDownRight className="w-3 h-3 text-rose-600 dark:text-rose-400" aria-hidden />}
          {direction === 'neutral' && <Minus className="w-3 h-3 text-[var(--text-tertiary)]" aria-hidden />}
          {trend && <span className="font-mono text-[11px]">{trend}</span>}
          {subValue && <span>{subValue}</span>}
        </div>
      )}
    </div>
  );
};
