import React from 'react';
import { Check, Building, Smartphone, CreditCard, Wallet } from 'lucide-react';
import { BottomSheet } from '../ui/BottomSheet';
import { Account } from '../../types';
import { useTransactionStore } from '../../store/useTransactionStore';
import { formatINR, maskSensitive } from '../../utils/formatters';
import { triggerHaptic } from '../../utils/haptics';

interface AccountPickerSheetProps {
  isOpen: boolean;
  onClose: () => void;
  selectedAccountId: string;
  onSelect: (accountId: string) => void;
  excludeAccountId?: string;
  title?: string;
}

export const AccountPickerSheet: React.FC<AccountPickerSheetProps> = ({
  isOpen,
  onClose,
  selectedAccountId,
  onSelect,
  excludeAccountId,
  title = 'Select Account',
}) => {
  const { accounts } = useTransactionStore();

  const availableAccounts = accounts.filter((a) => a.id !== excludeAccountId);

  const getAccountIcon = (type: string) => {
    switch (type) {
      case 'upi':
        return <Smartphone className="w-4 h-4 text-emerald-400" />;
      case 'bank':
        return <Building className="w-4 h-4 text-blue-400" />;
      case 'card':
        return <CreditCard className="w-4 h-4 text-indigo-400" />;
      default:
        return <Wallet className="w-4 h-4 text-neutral-400" />;
    }
  };

  const handleSelect = (accId: string) => {
    triggerHaptic('selection');
    onSelect(accId);
    onClose();
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title={title} subtitle="Choose payment source or destination">
      <div className="overflow-hidden rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] divide-y divide-[var(--border-subtle)]">
        {(availableAccounts || []).map((acc) => {
          if (!acc) return null;
          const isSelected = selectedAccountId === acc.id;

          return (
            <button
              key={acc.id}
              type="button"
              onClick={() => handleSelect(acc.id)}
              aria-pressed={isSelected}
              className={`w-full px-3.5 py-3 min-h-[68px] flex items-center justify-between transition-colors cursor-pointer text-left active:bg-[var(--bg-surface-2)] ${
                isSelected ? 'bg-[var(--color-accent-muted)]' : ''
              }`}
            >
              <div className="flex items-center gap-3 min-w-0 pr-3">
                <div className="w-9 h-9 rounded-xl glass-panel-subtle flex items-center justify-center shrink-0">
                  {getAccountIcon(acc.type || 'savings')}
                </div>
                <div className="truncate">
                  <div className="text-xs font-semibold text-slate-900 dark:text-neutral-200 truncate">{acc.name}</div>
                  <div className="text-[11px] text-slate-500 dark:text-neutral-400 font-mono mt-0.5">
                    {acc.accountNumberMask ? maskSensitive(acc.accountNumberMask) : acc.bankName || (acc.type ? acc.type.toUpperCase() : 'ACCOUNT')}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <div className="text-right">
                  <div className="text-xs font-bold font-mono text-slate-900 dark:text-neutral-100 tabular-nums">
                    {formatINR(acc.balance || 0)}
                  </div>
                  <div className="text-[10px] text-slate-400 dark:text-neutral-500 capitalize">{acc.type || 'account'}</div>
                </div>
                {isSelected && <Check className="w-4 h-4 text-emerald-500 dark:text-emerald-400 stroke-[2.5]" />}
              </div>
            </button>
          );
        })}
      </div>
    </BottomSheet>
  );
};
