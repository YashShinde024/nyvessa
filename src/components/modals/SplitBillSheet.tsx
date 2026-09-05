import React, { useState, useMemo, useEffect } from 'react';
import {
  Users,
  Percent,
  Calculator,
  UserPlus,
  Trash2,
  CheckCircle2,
} from 'lucide-react';
import { BottomSheet } from '../ui/BottomSheet';
import { NyvessaSection } from '../ui/primitives';
import { formatINR } from '../../utils/formatters';
import { triggerHaptic } from '../../utils/haptics';

interface Participant {
  id: string;
  name: string;
  amount: number;
  percentage: number;
  isCurrentUser?: boolean;
}

interface SplitBillSheetProps {
  isOpen: boolean;
  onClose: () => void;
  totalAmount: number;
  onConfirm: (participants: Participant[]) => void;
}

type SplitType = 'equal' | 'exact' | 'percentage';

export const SplitBillSheet: React.FC<SplitBillSheetProps> = ({
  isOpen,
  onClose,
  totalAmount,
  onConfirm,
}) => {
  const [splitType, setSplitType] = useState<SplitType>('equal');
  const [participants, setParticipants] = useState<Participant[]>([
    { id: 'me', name: 'You', amount: totalAmount, percentage: 100, isCurrentUser: true },
  ]);
  const [newParticipantName, setNewParticipantName] = useState('');

  // Re-calculate equal split when amount or participants change
  useEffect(() => {
    if (splitType === 'equal' && totalAmount > 0 && participants.length > 0) {
      const splitAmount = parseFloat((totalAmount / participants.length).toFixed(2));
      const splitPercentage = parseFloat((100 / participants.length).toFixed(2));
      
      setParticipants((prev) => {
        let runningTotal = 0;
        return prev.map((p, index) => {
          // Adjust last person for rounding errors
          if (index === prev.length - 1) {
            const lastAmount = parseFloat((totalAmount - runningTotal).toFixed(2));
            return { ...p, amount: lastAmount, percentage: splitPercentage };
          }
          runningTotal += splitAmount;
          return { ...p, amount: splitAmount, percentage: splitPercentage };
        });
      });
    }
  }, [totalAmount, participants.length, splitType]);

  const addParticipant = () => {
    if (!newParticipantName.trim()) return;
    triggerHaptic('light');
    setParticipants((prev) => [
      ...prev,
      {
        id: Date.now().toString(),
        name: newParticipantName.trim(),
        amount: 0,
        percentage: 0,
      },
    ]);
    setNewParticipantName('');
  };

  const removeParticipant = (id: string) => {
    if (id === 'me') return; // Cannot remove self
    triggerHaptic('light');
    setParticipants((prev) => prev.filter((p) => p.id !== id));
  };

  const handleAmountChange = (id: string, value: string) => {
    if (splitType !== 'exact') return;
    const num = Math.max(0, parseFloat(value) || 0);
    
    setParticipants((prev) =>
      prev.map((p) => {
        if (p.id === id) {
          const perc = totalAmount > 0 ? (num / totalAmount) * 100 : 0;
          return { ...p, amount: num, percentage: perc };
        }
        return p;
      })
    );
  };

  const handlePercentageChange = (id: string, value: string) => {
    if (splitType !== 'percentage') return;
    const perc = Math.max(0, parseFloat(value) || 0);
    
    setParticipants((prev) =>
      prev.map((p) => {
        if (p.id === id) {
          const amt = (totalAmount * perc) / 100;
          return { ...p, amount: parseFloat(amt.toFixed(2)), percentage: perc };
        }
        return p;
      })
    );
  };

  const totalAllocated = participants.reduce((sum, p) => sum + p.amount, 0);
  const totalPercentage = participants.reduce((sum, p) => sum + p.percentage, 0);
  
  const isValid = useMemo(() => {
    if (totalAmount <= 0) return false;
    if (participants.some((p) => p.amount < 0 || p.percentage < 0)) return false;
    if (splitType === 'exact' && Math.abs(totalAllocated - totalAmount) > 0.01) return false;
    if (splitType === 'percentage' && Math.abs(totalPercentage - 100) > 0.01) return false;
    return true;
  }, [participants, totalAllocated, totalAmount, totalPercentage, splitType]);

  const handleConfirm = () => {
    if (!isValid) {
      triggerHaptic('error');
      return;
    }
    triggerHaptic('success');
    onConfirm(participants);
    onClose();
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Split Bill"
      subtitle={`Total Amount: ${formatINR(totalAmount)}`}
    >
      <div className="space-y-5 pb-6">
        {/* Split Type Selector */}
        <NyvessaSection title="Split method">
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl glass-card">
          {(['equal', 'exact', 'percentage'] as SplitType[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setSplitType(t);
              }}
              className={`py-2 min-h-[44px] rounded-xl text-xs font-bold capitalize transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                splitType === t
                  ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] shadow-xs'
                  : 'text-slate-500 dark:text-neutral-400'
              }`}
            >
              {t === 'equal' && <Users className="w-3.5 h-3.5" />}
              {t === 'exact' && <Calculator className="w-3.5 h-3.5" />}
              {t === 'percentage' && <Percent className="w-3.5 h-3.5" />}
              <span>{t}</span>
            </button>
          ))}
        </div>
        </NyvessaSection>

        {/* Add Participant Input */}
        <div className="flex gap-2">
          <input
            type="text"
            value={newParticipantName}
            onChange={(e) => setNewParticipantName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') addParticipant();
            }}
            placeholder="Friend's name..."
            className="flex-1 px-4 py-2.5 min-h-[44px] rounded-xl bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] text-xs font-semibold text-slate-900 dark:text-white focus:outline-none placeholder:text-slate-400 dark:placeholder:text-neutral-500"
          />
          <button
            type="button"
            onClick={addParticipant}
            disabled={!newParticipantName.trim()}
            className="px-4 py-2.5 min-h-[44px] rounded-xl glass-panel-subtle text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5 disabled:opacity-50 transition-transform active:scale-[0.98]"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add</span>
          </button>
        </div>

        {/* Participants List */}
        <NyvessaSection title={`Participants (${participants.length})`}>
          <div className="glass-card rounded-2xl divide-y divide-slate-100 dark:divide-white/[0.04] overflow-hidden max-h-[300px] overflow-y-auto">
            {participants.map((p) => (
              <div key={p.id} className="p-3.5 min-h-[60px] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 flex-1 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-[var(--color-accent)]/10 text-[var(--color-accent)] flex items-center justify-center font-bold text-xs shrink-0">
                    {p.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="font-semibold text-xs text-slate-900 dark:text-neutral-100 truncate">
                    {p.name} {p.isCurrentUser && '(You)'}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {splitType === 'equal' ? (
                    <div className="text-xs font-bold font-mono text-slate-900 dark:text-white tabular-nums px-2 py-1 rounded bg-slate-100 dark:bg-white/5">
                      {formatINR(p.amount)}
                    </div>
                  ) : splitType === 'exact' ? (
                    <div className="flex items-center gap-1 bg-slate-100 dark:bg-white/5 rounded-lg px-2 py-1">
                      <span className="text-xs text-slate-500 font-mono">₹</span>
                      <input
                        type="number"
                        value={p.amount || ''}
                        onChange={(e) => handleAmountChange(p.id, e.target.value)}
                        placeholder="0"
                        className="w-16 bg-transparent text-xs font-bold font-mono text-right text-slate-900 dark:text-white focus:outline-none"
                      />
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 bg-slate-100 dark:bg-white/5 rounded-lg px-2 py-1">
                      <input
                        type="number"
                        value={p.percentage || ''}
                        onChange={(e) => handlePercentageChange(p.id, e.target.value)}
                        placeholder="0"
                        className="w-12 bg-transparent text-xs font-bold font-mono text-right text-slate-900 dark:text-white focus:outline-none"
                      />
                      <span className="text-xs text-slate-500 font-mono">%</span>
                    </div>
                  )}

                  {!p.isCurrentUser && (
                    <button
                      type="button"
                      onClick={() => removeParticipant(p.id)}
                      className="p-1.5 min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 rounded-lg active:bg-rose-500/10 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </NyvessaSection>

        {/* Validation / Summary */}
        <div className={`p-3 rounded-xl border flex items-center justify-between text-xs transition-colors ${
          isValid 
            ? 'border-emerald-500/20 bg-emerald-500/[0.04] text-emerald-700 dark:text-emerald-400' 
            : 'border-rose-500/20 bg-rose-500/[0.04] text-rose-700 dark:text-rose-400'
        }`}>
          <div className="font-semibold flex items-center gap-1.5">
            {isValid ? (
              <><CheckCircle2 className="w-3.5 h-3.5" /> Split accurately matches total</>
            ) : (
              <span>Remaining to assign:</span>
            )}
          </div>
          <div className="font-mono font-bold">
            {isValid ? formatINR(totalAmount) : (
              splitType === 'percentage' 
                ? `${(100 - totalPercentage).toFixed(1)}%` 
                : formatINR(Math.abs(totalAmount - totalAllocated))
            )}
          </div>
        </div>

        {/* Action — sticky so Confirm never hides behind the IME (Phase 8) */}
        <div className="sticky bottom-0 -mx-5 px-5 pt-2 pb-safe bg-gradient-to-t from-[var(--bg-canvas)] via-[var(--bg-canvas)]/95 to-transparent">
          <button
            type="button"
            disabled={!isValid}
            onClick={handleConfirm}
            className="w-full py-3.5 min-h-[52px] rounded-2xl bg-[var(--text-primary)] text-[var(--bg-canvas)] font-bold text-xs shadow-lg disabled:opacity-40 cursor-pointer active:scale-[0.99] transition-transform"
          >
            Confirm Split
          </button>
        </div>
      </div>
    </BottomSheet>
  );
};
