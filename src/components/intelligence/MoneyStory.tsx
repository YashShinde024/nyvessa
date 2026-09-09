import React from 'react';
import { formatMoney } from '../../utils/formatters';
import { PremiumSurface, PremiumSection } from '../ui/premium';
import { typeRoles } from '../../styles/typography';
import { MoneyFlowNodes } from '../ui/MoneyFlowNodes';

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
  return (
    <PremiumSection title="Money flow">
      <div className="rounded-[28px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] p-5 shadow-xs">
        <MoneyFlowNodes
          nodes={[
            {
              id: 'income',
              label: 'Inflow',
              value: Math.round(data.income),
              prefix: '+',
              tone: 'income',
            },
            {
              id: 'transfers',
              label: 'Transfers',
              value: Math.round(data.transfers),
              prefix: '',
              tone: 'transfer',
            },
            {
              id: 'spending',
              label: 'Outflow',
              value: Math.round(data.spending),
              prefix: '−',
              tone: 'expense',
            },
            {
              id: 'balance',
              label: 'Net Balance',
              value: Math.round(data.balance),
              prefix: data.balance >= 0 ? '+' : '',
              tone: 'primary',
              secondaryText: data.balance >= 0 ? 'Retained' : 'Deficit',
            },
          ]}
          activeId="balance"
          onSelectNode={(id) => {
            if (onSelectStage) {
              onSelectStage(id as 'income' | 'transfers' | 'spending' | 'balance');
            }
          }}
        />
      </div>
    </PremiumSection>
  );
};
