import React from 'react';
import { motion } from 'motion/react';
import { ScanLine, Sparkles, ShieldCheck } from 'lucide-react';
import { OnboardingArtwork } from '../OnboardingArtwork';

interface CaptureDemoSceneProps {
  onContinue: () => void;
  onSkip: () => void;
}

export const CaptureDemoScene: React.FC<CaptureDemoSceneProps> = ({ onContinue, onSkip }) => {
  return (
    <div className="flex flex-col justify-between h-full py-4 text-center">
      {/* Chapter Kicker */}
      <div className="pt-2">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--color-accent-muted)] text-[var(--color-accent)] text-[10.5px] font-mono font-bold uppercase tracking-widest border border-[var(--color-accent)]/20">
          CHAPTER 04 · CAPTURE
        </span>
      </div>

      <div className="space-y-4 py-2">
        <div>
          <h2 className="text-[28px] sm:text-[34px] font-black tracking-tight text-[var(--text-primary)] leading-tight uppercase">
            Show Nyvessa how you capture.
          </h2>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
            Turn payment receipts, camera snaps, and statements into verified ledger entries.
          </p>
        </div>

        {/* Capture Radar Vector Artwork */}
        <div className="relative w-full max-w-[260px] mx-auto">
          <OnboardingArtwork kind="capture-radar" />
        </div>

        {/* Real Product Capability Breakdown (Factual, Zero unsupported claims) */}
        <div className="rounded-[24px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] p-4 max-w-sm mx-auto space-y-2.5 text-left shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-mono font-bold uppercase text-[var(--color-accent)]">
            <span className="flex items-center gap-1.5">
              <ScanLine className="w-3.5 h-3.5" />
              <span>Adaptive Spatial OCR</span>
            </span>
            <span>On-Device</span>
          </div>

          <div className="grid grid-cols-2 gap-2 text-[12px]">
            <div className="p-2 rounded-xl bg-[var(--bg-surface-2)]">
              <span className="block font-bold text-[var(--text-primary)]">Dark Screenshots</span>
              <span className="text-[10.5px] text-[var(--text-tertiary)]">Contrast-boosted line isolation</span>
            </div>
            <div className="p-2 rounded-xl bg-[var(--bg-surface-2)]">
              <span className="block font-bold text-[var(--text-primary)]">Camera Viewfinder</span>
              <span className="text-[10.5px] text-[var(--text-tertiary)]">Live laser targeting</span>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1 text-[11px] text-[var(--text-secondary)]">
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>Images never leave your phone. Scanned entirely in local memory.</span>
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
          Explore Intelligence
        </button>
        <button
          type="button"
          onClick={onSkip}
          className="text-[12px] font-bold text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] cursor-pointer py-1"
        >
          Skip demo
        </button>
      </div>
    </div>
  );
};
