import React from 'react';
import { motion } from 'motion/react';
import { OnboardingArtwork } from '../OnboardingArtwork';
import { typeRoles } from '../../../styles/typography';
import { APP_CONFIG } from '../../../constants/appConfig';

interface IntroSceneProps {
  onContinue: () => void;
}

export const IntroScene: React.FC<IntroSceneProps> = ({ onContinue }) => {
  return (
    <div className="flex flex-col justify-between h-full py-4 text-center">
      {/* Chapter Kicker */}
      <div className="pt-2">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--color-accent-muted)] text-[var(--color-accent)] text-[10.5px] font-mono font-bold uppercase tracking-widest border border-[var(--color-accent)]/20">
          PROLOGUE · DISCOVER
        </span>
      </div>

      {/* Center Cinematic Vector Visual & Logo Reveal (Rule 1 & Rule 56) */}
      <div className="py-4 flex flex-col items-center justify-center space-y-5">
        <div className="relative w-full max-w-[280px] flex items-center justify-center">
          <OnboardingArtwork kind="logo-reveal" />
        </div>

        <div className="space-y-2.5 max-w-sm mx-auto flex flex-col items-center">
          {/* Official NYVESSA Brand Wordmark */}
          <div className="relative p-2 rounded-2xl bg-[var(--bg-surface-elevated)]/40 border border-[var(--border-glass)] backdrop-blur-md shadow-[0_8px_24px_-4px_rgba(0,0,0,0.12)]">
            <img
              src="/brand/nyvessa-wordmark.png"
              alt={APP_CONFIG.APP_NAME}
              className="h-10 sm:h-12 w-auto object-contain drop-shadow-sm"
            />
          </div>

          <p className="text-[14px] sm:text-[15px] font-bold text-[var(--color-accent)] uppercase tracking-wider">
            {APP_CONFIG.APP_TAGLINE}
          </p>
          <p className="text-[11px] font-mono text-[var(--text-tertiary)] uppercase tracking-widest">
            by {APP_CONFIG.APP_COMPANY_NAME}
          </p>
        </div>
      </div>

      {/* Supporting Copy & Foundation Principles */}
      <div className="space-y-6">
        <p className={`${typeRoles.bodySmall} text-[var(--text-secondary)] max-w-xs mx-auto leading-relaxed`}>
          A quiet, sovereign financial operating system. On-device machine intelligence, private by default.
        </p>

        <div className="grid grid-cols-2 gap-3 max-w-xs mx-auto">
          <div className="p-3 rounded-2xl bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] text-center shadow-xs">
            <span className="block text-[10px] font-bold uppercase text-[var(--text-tertiary)] tracking-wider">Storage</span>
            <span className="block text-[13px] font-bold text-[var(--text-primary)] mt-0.5">100% On-Device</span>
          </div>
          <div className="p-3 rounded-2xl bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] text-center shadow-xs">
            <span className="block text-[10px] font-bold uppercase text-[var(--text-tertiary)] tracking-wider">Telemetry</span>
            <span className="block text-[13px] font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">Zero Cloud</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onContinue}
          className="w-full py-4 rounded-[22px] btn-accent-gradient font-bold text-[15px] text-[var(--color-accent-contrast)] shadow-lg active:scale-98 transition-transform cursor-pointer"
        >
          Begin Story
        </button>
      </div>
    </div>
  );
};
