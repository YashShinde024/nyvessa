import React from 'react';
import { Check, QrCode, CreditCard, Banknote, Landmark, MoreHorizontal } from 'lucide-react';
import { BottomSheet } from '../ui/BottomSheet';
import { PaymentMethod } from '../../types';
import { triggerHaptic } from '../../utils/haptics';

interface PaymentMethodSheetProps {
  isOpen: boolean;
  onClose: () => void;
  selectedMethod: PaymentMethod;
  onSelect: (method: PaymentMethod) => void;
}

export const PaymentMethodSheet: React.FC<PaymentMethodSheetProps> = ({
  isOpen,
  onClose,
  selectedMethod,
  onSelect,
}) => {
  const methods: { id: PaymentMethod; label: string; description: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'UPI', label: 'UPI', description: 'Google Pay, PhonePe, Paytm, CRED, BHIM', icon: QrCode },
    { id: 'Card', label: 'Debit / Credit Card', description: 'Visa, Mastercard, RuPay, Amex', icon: CreditCard },
    { id: 'Cash', label: 'Cash', description: 'Physical cash withdrawal or spend', icon: Banknote },
    { id: 'Bank', label: 'Bank Transfer', description: 'NEFT, RTGS, IMPS, Net Banking', icon: Landmark },
    { id: 'Other', label: 'Other Method', description: 'Gift vouchers, points, store credit', icon: MoreHorizontal },
  ];

  const handleSelect = (m: PaymentMethod) => {
    triggerHaptic('selection');
    onSelect(m);
    onClose();
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Payment Method" subtitle="Select the transaction instrument">
      <div className="overflow-hidden rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] divide-y divide-[var(--border-subtle)]">
        {methods.map((item) => {
          const Icon = item.icon;
          const isSelected = selectedMethod === item.id;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              aria-pressed={isSelected}
              className={`w-full px-3.5 py-3 min-h-[68px] flex items-center justify-between transition-colors cursor-pointer text-left active:bg-[var(--bg-surface-2)] ${
                isSelected ? 'bg-[var(--color-accent-muted)]' : ''
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl glass-panel-subtle flex items-center justify-center shrink-0 text-slate-700 dark:text-neutral-300">
                  <Icon className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-neutral-200">{item.label}</div>
                  <div className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">{item.description}</div>
                </div>
              </div>

              {isSelected && <Check className="w-4 h-4 text-emerald-500 dark:text-emerald-400 stroke-[2.5]" />}
            </button>
          );
        })}
      </div>
    </BottomSheet>
  );
};
