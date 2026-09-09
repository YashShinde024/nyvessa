import React from 'react';
import { motion } from 'motion/react';
import { Sparkles, ArrowRight } from 'lucide-react';
import { OnboardingArtwork } from '../OnboardingArtwork';
import { formatCurrencyAmount } from '../../../constants/currencies';

interface CompletionSceneProps {
  name: string;
  currency: string;
  currencySymbol: string;
  startingBalance: string;
  accountName: string;
  onEnterNyvessa: () => void;
}

export const CompletionScene: React.FC<CompletionSceneProps> = ({
  name,
  currency,
  currencySymbol,
  startingBalance,
  accountName,
  onEnterNyvessa,
}) => {
  const numBalance = parseFloat(startingBalance) || 0;
  const displayName = name.trim() || 'You';

  return (
    <div className="flex flex-col justify-between h-full py-4 text-center">
      {/* Chapter Kicker */}
      <div className="pt-2">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10.5px] font-mono font-bold uppercase tracking-widest border border-emerald-500/20">
          EPILOGUE · SPACE READY
        </span>
      </div>

      <div className="space-y-6 py-2">
        <div>
          <h2 className="text-[32px] sm:text-[38px] font-black tracking-tight text-[var(--text-primary)] leading-tight uppercase">
            You're ready.
          </h2>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)] font-medium">
            Your financial space is configured and sovereign.
          </p>
        </div>

        {/* Completion Morph Universe Vector Graphic */}
        <div className="relative w-full max-w-[260px] mx-auto">
          <OnboardingArtwork kind="completion-morph" />
        </div>

        {/* Space Configuration Summary */}
        <div className="rounded-[28px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] p-5 max-w-sm mx-auto space-y-3 text-left shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono font-bold uppercase text-[var(--text-tertiary)]">Sanctuary Owner</span>
            <span className="text-[13px] font-bold text-[var(--text-primary)]">{displayName}</span>
          </div>

          <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-2.5">
            <span className="text-[11px] font-mono font-bold uppercase text-[var(--text-tertiary)]">Starting Position</span>
            <span className="font-mono text-[14px] font-extrabold text-[var(--color-accent)]">
              {formatCurrencyAmount(numBalance, currency)}
            </span>
          </div>

          <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-2.5">
            <span className="text-[11px] font-mono font-bold uppercase text-[var(--text-tertiary)]">Primary Anchor</span>
            <span className="text-[13px] font-bold text-[var(--text-primary)]">{accountName || 'Primary Bank'}</span>
          </div>
        </div>
      </div>

      {/* Action CTA: Enter NYVESSA */}
      <div className="pt-4">
        <button
          type="button"
          onClick={onEnterNyvessa}
          className="w-full py-4 rounded-[22px] btn-accent-gradient font-bold text-[16px] text-[var(--color-accent-contrast)] shadow-xl active:scale-98 transition-transform cursor-pointer flex items-center justify-center gap-2"
        >
          <span>Enter Nyvessa</span>
          <ArrowRight className="w-5 h-5 stroke-[2.5]" />
        </button>
      </div>
    </div>
  );
};
