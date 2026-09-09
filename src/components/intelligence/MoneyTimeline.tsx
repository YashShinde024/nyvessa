import React from 'react';
import type { Transaction } from '../../types';
import { formatMoney, formatDate } from '../../utils/formatters';
import { PremiumSection, PremiumSurface, TransactionRow } from '../ui/premium';

/** Money Timeline — chronological story: income, transfers, large expenses, balance shifts. Real data only. */
export const MoneyTimeline: React.FC<{
  transactions: Transaction[];
  onSelect?: (tx: Transaction) => void;
  limit?: number;
}> = ({ transactions, onSelect, limit = 12 }) => {
  const rows = [...(transactions || [])]
    .filter((t) => t && t.date)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.timestamp ?? 0) - (a.timestamp ?? 0)))
    .slice(0, limit);
  if (!rows.length) return null;
  return (
    <PremiumSection title="Money timeline">
      <PremiumSurface tone="surface" className="p-1 overflow-hidden divide-y divide-[var(--border-subtle)]">
        {rows.map((t) => (
          <TransactionRow
            key={t.id}
            merchant={t.merchant || 'Unknown'}
            category={undefined}
            meta={`${formatDate(t.date)}${t.paymentMethod ? ` · ${t.paymentMethod}` : ''}`}
            amount={formatMoney(t.amount)}
            direction={t.type === 'expense' || t.type === 'income' || t.type === 'transfer' ? t.type : 'unknown'}
            onPress={() => onSelect?.(t)}
          />
        ))}
      </PremiumSurface>
    </PremiumSection>
  );
};
