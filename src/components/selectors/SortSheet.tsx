import React from 'react';
import { Check, Calendar, TrendingUp, TrendingDown, ArrowDownAZ } from 'lucide-react';
import { BottomSheet } from '../ui/BottomSheet';
import { SortOption } from '../../types';
import { triggerHaptic } from '../../utils/haptics';

interface SortSheetProps {
  isOpen: boolean;
  onClose: () => void;
  selectedSort: SortOption;
  onSelect: (sort: SortOption) => void;
}

export const SortSheet: React.FC<SortSheetProps> = ({
  isOpen,
  onClose,
  selectedSort,
  onSelect,
}) => {
  const options: {
    id: SortOption;
    label: string;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'date-desc', label: 'Newest first', description: 'Most recent transactions on top', icon: Calendar },
    { id: 'date-asc', label: 'Oldest first', description: 'Earliest records first', icon: Calendar },
    { id: 'amount-desc', label: 'Highest amount', description: 'Largest transactions first', icon: TrendingUp },
    { id: 'amount-asc', label: 'Lowest amount', description: 'Smallest micro-spends first', icon: TrendingDown },
    { id: 'merchant-asc', label: 'Merchant A to Z', description: 'Alphabetical order by vendor name', icon: ArrowDownAZ },
  ];

  const handleSelect = (sort: SortOption) => {
    triggerHaptic('selection');
    onSelect(sort);
    onClose();
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Sort Transactions" subtitle="Choose ordering preference">
      <div className="glass-card rounded-2xl p-1 divide-y divide-slate-100 dark:divide-white/[0.04]">
        {options.map((item) => {
          const Icon = item.icon;
          const isSelected = selectedSort === item.id;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`w-full py-3 px-3.5 rounded-xl flex items-center justify-between transition-colors cursor-pointer text-left ${
                isSelected ? 'bg-slate-100 dark:bg-white/[0.08]' : 'hover:bg-slate-50/60 dark:hover:bg-white/[0.03]'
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
