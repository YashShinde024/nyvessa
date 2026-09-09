import React from 'react';
import { motion } from 'motion/react';
import { Building2, Smartphone, Wallet } from 'lucide-react';
import { OnboardingArtwork } from '../OnboardingArtwork';
import { triggerHaptic } from '../../../utils/haptics';

interface AccountsSceneProps {
  accountChoice: 'bank' | 'upi' | 'cash' | 'skip';
  onChangeAccountChoice: (c: 'bank' | 'upi' | 'cash' | 'skip') => void;
  accountName: string;
  onChangeAccountName: (v: string) => void;
  currencySymbol: string;
  startingBalance: string;
  onContinue: () => void;
  onSkip: () => void;
}

export const AccountsScene: React.FC<AccountsSceneProps> = ({
  accountChoice,
  onChangeAccountChoice,
  accountName,
  onChangeAccountName,
  currencySymbol,
  startingBalance,
  onContinue,
  onSkip,
}) => {
  const options = [
    { id: 'bank' as const, label: 'Bank Account', icon: Building2, defaultName: 'Primary Bank' },
    { id: 'upi' as const, label: 'UPI / Wallet', icon: Smartphone, defaultName: 'UPI Wallet' },
    { id: 'cash' as const, label: 'Physical Cash', icon: Wallet, defaultName: 'Cash in Hand' },
  ];

  return (
    <div className="flex flex-col justify-between h-full py-4 text-center">
      {/* Chapter Kicker */}
      <div className="pt-2">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--color-accent-muted)] text-[var(--color-accent)] text-[10.5px] font-mono font-bold uppercase tracking-widest border border-[var(--color-accent)]/20">
          CHAPTER 03 · ACCOUNTS
        </span>
      </div>

      <div className="space-y-4 py-2">
        <div>
          <h2 className="text-[28px] sm:text-[34px] font-black tracking-tight text-[var(--text-primary)] leading-tight uppercase">
            Where does your money live?
          </h2>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
            Create your primary container. It joins your financial network instantly.
          </p>
        </div>

        {/* Constellation Vector Graphic */}
        <div className="relative w-full max-w-[260px] mx-auto">
          <OnboardingArtwork kind="accounts-formation" currencySymbol={currencySymbol} />
        </div>

        {/* Floating Financial Container Selector */}
        <div className="grid grid-cols-3 gap-2.5 max-w-sm mx-auto">
          {options.map((opt) => {
            const isSelected = accountChoice === opt.id;
            const Icon = opt.icon;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  onChangeAccountChoice(opt.id);
                  if (!accountName) onChangeAccountName(opt.defaultName);
                }}
                className={`p-3.5 rounded-2xl border flex flex-col items-center justify-center gap-2 cursor-pointer transition-all ${
                  isSelected
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent-muted)] scale-102 shadow-sm'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface-1)] hover:bg-[var(--bg-surface-2)]/60'
                }`}
              >
                <Icon
                  className={`w-5 h-5 ${isSelected ? 'text-[var(--color-accent)]' : 'text-[var(--text-tertiary)]'}`}
                />
                <span
                  className={`text-[12px] font-bold ${
                    isSelected ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {opt.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Account Name Field */}
        <div className="max-w-xs mx-auto space-y-1">
          <label htmlFor="onb-acc-name" className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-tertiary)] block text-left px-1">
            Account Name
          </label>
          <input
            id="onb-acc-name"
            type="text"
            value={accountName}
            onChange={(e) => onChangeAccountName(e.target.value)}
            placeholder={
              accountChoice === 'bank'
                ? 'e.g. HDFC / Chase'
                : accountChoice === 'upi'
                ? 'e.g. GPay / PhonePe'
                : 'Cash in Hand'
            }
            className="w-full px-4 py-3 rounded-xl bg-[var(--bg-surface-1)] border border-[var(--border-strong)] text-[14px] font-bold text-[var(--text-primary)] focus:border-[var(--color-accent)] focus:outline-none transition-colors"
          />
        </div>
      </div>

      {/* Action CTA & Skip */}
      <div className="space-y-2 pt-4">
        <button
          type="button"
          onClick={onContinue}
          className="w-full py-4 rounded-[22px] btn-accent-gradient font-bold text-[15px] text-[var(--color-accent-contrast)] shadow-lg active:scale-98 transition-transform cursor-pointer"
        >
          Form Financial Node
        </button>
        <button
          type="button"
          onClick={onSkip}
          className="text-[12px] font-bold text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] cursor-pointer py-1"
        >
          Configure accounts later
        </button>
      </div>
    </div>
  );
};
