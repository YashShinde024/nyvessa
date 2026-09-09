import React, { useState, useMemo, useEffect } from 'react';
import {
  Users,
  Percent,
  Calculator,
  UserPlus,
  Trash2,
} from 'lucide-react';
import { BottomSheet } from '../ui/BottomSheet';
import { NyvessaSection } from '../ui/primitives';
import { formatINR, formatMoney, getActiveCurrencyCode } from '../../utils/formatters';
import { getCurrencyConfig } from '../../constants/currencies';
import { NumberMorph } from '../../styles/motionPrimitives';
import { typeRoles } from '../../styles/typography';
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

  const remaining = totalAmount - totalAllocated;
  const remainingPct = 100 - totalPercentage;

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Split bill"
      subtitle={`Total ${formatMoney(totalAmount)}`}
    >
      <div className="space-y-5 pb-6">
        {/* TOTAL HERO — amount dominates */}
        <div className="px-1 pt-1 text-center">
          <p className={`${typeRoles.sectionHeading} text-[var(--text-tertiary)]`}>Total to split</p>
          <NumberMorph
            value={totalAmount}
            format={(v) => formatMoney(v)}
            className={`mt-1 block ${typeRoles.heroAmount} text-[var(--text-primary)]`}
            label={`Total ${formatMoney(totalAmount)}`}
          />
          <p className={`mt-1 tabular-nums text-[13px] font-semibold ${isValid ? 'text-emerald-600 dark:text-emerald-400' : 'text-[var(--text-secondary)]'}`} role="status">
            {isValid
              ? `Split matches · ${formatMoney(totalAmount)} assigned`
              : splitType === 'percentage'
              ? `${remainingPct.toFixed(1)}% left to assign`
              : `${formatMoney(Math.abs(remaining))} left to assign`}
          </p>
        </div>

        {/* Split Type Selector */}
        <NyvessaSection title="Split method">
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl glass-card" role="tablist" aria-label="Split method">
          {(['equal', 'exact', 'percentage'] as SplitType[]).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={splitType === t}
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
              {t === 'equal' && <Users className="w-3.5 h-3.5" aria-hidden />}
              {t === 'exact' && <Calculator className="w-3.5 h-3.5" aria-hidden />}
              {t === 'percentage' && <Percent className="w-3.5 h-3.5" aria-hidden />}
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
            placeholder="Friend's name"
            aria-label="New participant name"
            className="flex-1 px-4 py-2.5 min-h-[48px] rounded-2xl bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] text-[14px] font-semibold text-[var(--text-primary)] focus:outline-none focus:border-[var(--color-accent)] placeholder:text-[var(--text-tertiary)]"
          />
          <button
            type="button"
            onClick={addParticipant}
            disabled={!newParticipantName.trim()}
            className="px-4 py-2.5 min-h-[48px] rounded-2xl bg-[var(--color-accent)] text-[13px] font-bold text-[var(--color-accent-contrast)] flex items-center gap-1.5 disabled:opacity-50 transition-transform active:scale-[0.98]"
          >
            <UserPlus className="w-4 h-4" aria-hidden />
            <span>Add</span>
          </button>
        </div>

        {/* Participant nodes — visual amounts per person */}
        <NyvessaSection title={`People (${participants.length})`}>
          <div className="space-y-2">
            {participants.map((p) => (
              <div key={p.id} className="rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-3.5 min-h-[68px]">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--color-accent-muted)] font-bold text-[15px] text-[var(--color-accent)]" aria-hidden>
                      {p.name.charAt(0).toUpperCase()}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-bold text-[var(--text-primary)]">
                        {p.name} {p.isCurrentUser && <span className="font-medium text-[var(--text-tertiary)]">(You)</span>}
                      </span>
                      <span className="block tabular-nums text-[12px] text-[var(--text-secondary)]">
                        {splitType === 'percentage' ? `${p.percentage.toFixed(1)}%` : `${p.percentage.toFixed(0)}% of bill`}
                      </span>
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {splitType === 'equal' ? (
                      <span className="tabular-nums rounded-xl bg-[var(--bg-surface-2)] px-2.5 py-1.5 text-[14px] font-bold text-[var(--text-primary)]">
                        {formatMoney(p.amount)}
                      </span>
                    ) : splitType === 'exact' ? (
                      <span className="flex items-center gap-1 rounded-xl bg-[var(--bg-surface-2)] px-2 py-1.5">
                        <span className="font-mono text-[13px] text-[var(--text-tertiary)]" aria-hidden>{getCurrencyConfig(getActiveCurrencyCode()).symbol}</span>
                        <input
                          type="number"
                          value={p.amount || ''}
                          onChange={(e) => handleAmountChange(p.id, e.target.value)}
                          placeholder="0"
                          aria-label={`Amount for ${p.name}`}
                          className="w-20 bg-transparent text-right font-mono text-[14px] font-bold tabular-nums text-[var(--text-primary)] focus:outline-none"
                        />
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 rounded-xl bg-[var(--bg-surface-2)] px-2 py-1.5">
                        <input
                          type="number"
                          value={p.percentage || ''}
                          onChange={(e) => handlePercentageChange(p.id, e.target.value)}
                          placeholder="0"
                          aria-label={`Percentage for ${p.name}`}
                          className="w-14 bg-transparent text-right font-mono text-[14px] font-bold tabular-nums text-[var(--text-primary)] focus:outline-none"
                        />
                        <span className="font-mono text-[13px] text-[var(--text-tertiary)]" aria-hidden>%</span>
                      </span>
                    )}
                    {!p.isCurrentUser && (
                      <button
                        type="button"
                        onClick={() => removeParticipant(p.id)}
                        aria-label={`Remove ${p.name}`}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl p-1.5 text-[var(--text-tertiary)] active:bg-rose-500/10 active:text-rose-500 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden />
                      </button>
                    )}
                  </div>
                </div>
                {splitType !== 'equal' && (
                  <span className="mt-2 block tabular-nums text-right text-[13px] font-semibold text-[var(--text-secondary)]" aria-hidden>
                    = {formatMoney(p.amount)}
                  </span>
                )}
              </div>
            ))}
          </div>
        </NyvessaSection>

        {/* Action — sticky so Confirm never hides behind the IME */}
        <div className="sticky bottom-0 -mx-5 px-5 pt-2 pb-safe bg-gradient-to-t from-[var(--bg-canvas)] via-[var(--bg-canvas)]/95 to-transparent">
          <button
            type="button"
            disabled={!isValid}
            onClick={handleConfirm}
            className="w-full py-3.5 min-h-[52px] rounded-[20px] bg-[var(--color-accent)] text-[var(--color-accent-contrast)] font-bold text-[14px] shadow-lg disabled:opacity-40 cursor-pointer active:scale-[0.99] transition-transform"
          >
            Confirm split · {formatMoney(totalAmount)}
          </button>
        </div>
      </div>
    </BottomSheet>
  );
};
