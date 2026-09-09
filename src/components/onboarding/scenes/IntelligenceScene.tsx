import React from 'react';
import { motion } from 'motion/react';
import { TrendingUp, TrendingDown, Layers, Sparkles } from 'lucide-react';
import { OnboardingArtwork } from '../OnboardingArtwork';

interface IntelligenceSceneProps {
  onContinue: () => void;
  onSkip: () => void;
}

export const IntelligenceScene: React.FC<IntelligenceSceneProps> = ({ onContinue, onSkip }) => {
  return (
    <div className="flex flex-col justify-between h-full py-4 text-center">
      {/* Chapter Kicker */}
      <div className="pt-2">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--color-accent-muted)] text-[var(--color-accent)] text-[10.5px] font-mono font-bold uppercase tracking-widest border border-[var(--color-accent)]/20">
          CHAPTER 05 · INSIGHTS
        </span>
      </div>

      <div className="space-y-4 py-2">
        <div>
          <h2 className="text-[28px] sm:text-[34px] font-black tracking-tight text-[var(--text-primary)] leading-tight uppercase">
            Your money, explained.
          </h2>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
            Clear editorial stories. What changed, where money went, and what repeats.
          </p>
        </div>

        {/* Intelligence Flow Ribbons Graphic */}
        <div className="relative w-full max-w-[260px] mx-auto">
          <OnboardingArtwork kind="intelligence-ribbons" />
        </div>

        {/* Narrative Preview Card */}
        <div className="rounded-[24px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] p-4 max-w-sm mx-auto space-y-3 text-left shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-mono font-bold uppercase text-[var(--color-accent)]">
            <span className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Deterministic Insights</span>
            </span>
            <span>Zero Hallucination</span>
          </div>

          <div className="space-y-2">
            <div className="p-2.5 rounded-xl bg-[var(--bg-surface-2)] flex items-center justify-between">
              <div>
                <span className="block text-[12px] font-bold text-[var(--text-primary)]">Velocity Shifts</span>
                <span className="text-[11px] text-[var(--text-tertiary)]">Evidence-backed period comparison</span>
              </div>
              <TrendingDown className="w-4 h-4 text-emerald-500" />
            </div>

            <div className="p-2.5 rounded-xl bg-[var(--bg-surface-2)] flex items-center justify-between">
              <div>
                <span className="block text-[12px] font-bold text-[var(--text-primary)]">What Repeats</span>
                <span className="text-[11px] text-[var(--text-tertiary)]">Subscriptions confirmed by you</span>
              </div>
              <Layers className="w-4 h-4 text-indigo-400" />
            </div>
          </div>
        </div>
      </div>

      {/* Action CTA & Skip */}
      <div className="space-y-2 pt-4">
        <button
          type="button"
          onClick={onContinue}
          className="w-full py-4 rounded-[22px] btn-accent-gradient font-bold text-[15px] text-[var(--color-accent-contrast)] shadow-lg active:scale-98 transition-transform cursor-pointer"
        >
          Discover Sovereign Vault
        </button>
        <button
          type="button"
          onClick={onSkip}
          className="text-[12px] font-bold text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] cursor-pointer py-1"
        >
          Skip
        </button>
      </div>
    </div>
  );
};
