import React, { useState } from 'react';
import { Calendar, Clock, Check } from 'lucide-react';
import { BottomSheet } from '../ui/BottomSheet';
import { triggerHaptic } from '../../utils/haptics';

interface DatePickerSheetProps {
  isOpen: boolean;
  onClose: () => void;
  selectedDate: string; // YYYY-MM-DD
  selectedTime?: string; // HH:mm
  onSelect: (date: string, time: string) => void;
}

export const DatePickerSheet: React.FC<DatePickerSheetProps> = ({
  isOpen,
  onClose,
  selectedDate,
  selectedTime,
  onSelect,
}) => {
  const now = new Date();
  const todayStr = now.toISOString().split('T')[0];

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = yesterday.toISOString().split('T')[0];

  const twoDaysAgo = new Date();
  twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);
  const twoDaysAgoStr = twoDaysAgo.toISOString().split('T')[0];

  const currentTimeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const [customDate, setCustomDate] = useState(selectedDate || todayStr);
  const [customTime, setCustomTime] = useState(selectedTime || currentTimeStr);
  const [isCustomMode, setIsCustomMode] = useState(false);

  const quickDates = [
    { label: 'Today', date: todayStr, subtitle: 'Current date' },
    { label: 'Yesterday', date: yesterdayStr, subtitle: '1 day ago' },
    { label: '2 days ago', date: twoDaysAgoStr, subtitle: '2 days ago' },
  ];

  const handleQuickSelect = (date: string) => {
    triggerHaptic('selection');
    onSelect(date, customTime || currentTimeStr);
    onClose();
  };

  const handleCustomApply = () => {
    triggerHaptic('selection');
    onSelect(customDate, customTime);
    onClose();
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Date & Time" subtitle="Specify when the transaction occurred">
      <div className="space-y-4">
        {/* Quick Date Options */}
        <div className="glass-card rounded-2xl p-1 divide-y divide-slate-100 dark:divide-white/[0.04]">
          {quickDates.map((item) => {
            const isSelected = !isCustomMode && selectedDate === item.date;

            return (
              <button
                key={item.date}
                type="button"
                onClick={() => {
                  setIsCustomMode(false);
                  handleQuickSelect(item.date);
                }}
                className={`w-full py-3 px-3.5 rounded-xl flex items-center justify-between transition-colors cursor-pointer text-left ${
                  isSelected ? 'bg-slate-100 dark:bg-white/[0.08]' : 'hover:bg-slate-50/60 dark:hover:bg-white/[0.03]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl glass-panel-subtle flex items-center justify-center shrink-0 text-slate-700 dark:text-neutral-300">
                    <Calendar className="w-4 h-4 text-slate-400 dark:text-neutral-400" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-neutral-200">{item.label}</div>
                    <div className="text-[11px] text-slate-500 dark:text-neutral-400 font-mono mt-0.5">{item.date}</div>
                  </div>
                </div>

                {isSelected && <Check className="w-4 h-4 text-emerald-500 dark:text-emerald-400 stroke-[2.5]" />}
              </button>
            );
          })}
        </div>

        {/* Custom Date & Time toggle */}
        <div className="glass-panel-subtle rounded-2xl p-3.5 space-y-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-neutral-300">Custom Date & Time</div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <label className="text-[11px] text-slate-500 dark:text-neutral-400 block mb-1">Select date</label>
              <input
                type="date"
                value={customDate}
                onChange={(e) => {
                  setCustomDate(e.target.value);
                  setIsCustomMode(true);
                }}
                className="w-full glass-card rounded-xl px-3 py-2 text-slate-900 dark:text-neutral-100 focus:outline-none text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500 dark:text-neutral-400 block mb-1">Select time</label>
              <input
                type="time"
                value={customTime}
                onChange={(e) => {
                  setCustomTime(e.target.value);
                  setIsCustomMode(true);
                }}
                className="w-full glass-card rounded-xl px-3 py-2 text-slate-900 dark:text-neutral-100 focus:outline-none text-xs font-mono"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleCustomApply}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-900 text-white dark:bg-neutral-100 dark:text-neutral-950 hover:bg-slate-800 dark:hover:bg-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer active:scale-[0.99]"
          >
            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>Apply custom date</span>
          </button>
        </div>
      </div>
    </BottomSheet>
  );
};
