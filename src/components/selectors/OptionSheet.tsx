import React from 'react';
import { Check } from 'lucide-react';
import { BottomSheet } from '../ui/BottomSheet';
import { triggerHaptic } from '../../utils/haptics';

export interface SheetOption<T> {
  value: T;
  label: string;
  description?: string;
  icon?: React.ComponentType<{ className?: string }>;
}

interface OptionSheetProps<T> {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  options: SheetOption<T>[];
  selectedValue: T;
  onSelect: (value: T) => void;
}

export function OptionSheet<T extends string | number>({
  isOpen,
  onClose,
  title,
  subtitle,
  options,
  selectedValue,
  onSelect,
}: OptionSheetProps<T>) {
  const handleSelect = (val: T) => {
    triggerHaptic('selection');
    onSelect(val);
    onClose();
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title={title} subtitle={subtitle}>
      <div className="glass-card rounded-2xl p-1 divide-y divide-slate-100 dark:divide-white/[0.04]">
        {options.map((opt) => {
          const Icon = opt.icon;
          const isSelected = selectedValue === opt.value;

          return (
            <button
              key={String(opt.value)}
              type="button"
              onClick={() => handleSelect(opt.value)}
              className={`w-full py-3 px-3.5 rounded-xl flex items-center justify-between transition-colors cursor-pointer text-left ${
                isSelected ? 'bg-slate-100 dark:bg-white/[0.08]' : 'hover:bg-slate-50/60 dark:hover:bg-white/[0.03]'
              }`}
            >
              <div className="flex items-center gap-3">
                {Icon && (
                  <div className="w-8 h-8 rounded-lg glass-panel-subtle flex items-center justify-center shrink-0 text-slate-700 dark:text-neutral-300">
                    <Icon className="w-4 h-4" />
                  </div>
                )}
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-neutral-200">{opt.label}</div>
                  {opt.description && (
                    <div className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">{opt.description}</div>
                  )}
                </div>
              </div>

              {isSelected && <Check className="w-4 h-4 text-emerald-500 dark:text-emerald-400 stroke-[2.5]" />}
            </button>
          );
        })}
      </div>
    </BottomSheet>
  );
}
