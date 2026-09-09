import React from 'react';
import { formatMoney } from '../../utils/formatters';
import { PremiumSurface, PremiumSection } from '../ui/premium';
import { typeRoles } from '../../styles/typography';

/**
 * Money Story — signature flow: income → accounts → transfers → spending → balance.
 * Real ledger totals only; nodes are interactive via onSelectStage.
 */
export interface MoneyStoryData {
  income: number;
  transfers: number;
  spending: number;
  balance: number;
}

export const MoneyStory: React.FC<{
  data: MoneyStoryData;
  onSelectStage?: (stage: 'income' | 'transfers' | 'spending' | 'balance') => void;
}> = ({ data, onSelectStage }) => {
  const nodes = [
    { id: 'income' as const, label: 'Income', value: data.income, x: 20, prefix: '+' },
    { id: 'transfers' as const, label: 'Transfers', value: data.transfers, x: 85, prefix: '' },
    { id: 'spending' as const, label: 'Spending', value: data.spending, x: 150, prefix: '−' },
    { id: 'balance' as const, label: 'Remaining', value: data.balance, x: 215, prefix: '' },
  ];
  return (
    <PremiumSection title="Money story">
      <PremiumSurface tone="surface" className="p-4">
        <svg viewBox="0 0 235 120" role="img" aria-label={`Money flow: income ${formatMoney(data.income)}, spending ${formatMoney(data.spending)}, remaining ${formatMoney(data.balance)}`} className="w-full h-auto">
          <path d="M20 60 C 45 60, 50 45, 72 45 S 100 60, 118 60 S 145 60, 162 45 S 195 45, 215 60" fill="none" stroke="var(--color-accent)" strokeWidth="2.5" strokeLinecap="round" opacity="0.9" />
          <path d="M20 78 C 55 78, 65 92, 100 92 S 150 92, 180 74 S 205 68, 215 68" fill="none" stroke="var(--color-accent)" strokeWidth="1.5" strokeLinecap="round" opacity="0.4" strokeDasharray="5 5" className="nyvessa-flow-dash" />
          {nodes.map((n) => (
            <g key={n.id} onClick={() => onSelectStage?.(n.id)} role={onSelectStage ? 'button' : undefined} tabIndex={onSelectStage ? 0 : undefined}
               onKeyDown={(e) => { if (onSelectStage && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onSelectStage(n.id); } }}
               aria-label={onSelectStage ? `${n.label} ${formatMoney(n.value)}` : undefined}
               style={onSelectStage ? { cursor: 'pointer' } : undefined}>
              <circle cx={n.x} cy={60} r={13} fill="var(--bg-surface-2)" stroke="var(--color-accent)" strokeWidth="2" />
              <text x={n.x} y={64} textAnchor="middle" fontSize="9" fontWeight="bold" fill="var(--text-primary)">
                {n.prefix === '+' ? '+' : n.prefix === '−' ? '−' : '='}
              </text>
            </g>
          ))}
        </svg>
        <div className="mt-2 grid grid-cols-4 gap-2">
          {nodes.map((n) => (
            <button key={n.id} type="button" onClick={() => onSelectStage?.(n.id)}
              className="rounded-2xl px-1 py-2 text-center active:bg-[var(--bg-surface-2)] min-h-[52px]" aria-label={`${n.label} ${formatMoney(n.value)}`}>
              <span className={`block ${typeRoles.caption} text-[var(--text-tertiary)]`}>{n.label}</span>
              <span className="block tabular-nums text-[13px] font-bold text-[var(--text-primary)] truncate">
                {n.prefix}{formatMoney(n.value)}
              </span>
            </button>
          ))}
        </div>
      </PremiumSurface>
    </PremiumSection>
  );
};
