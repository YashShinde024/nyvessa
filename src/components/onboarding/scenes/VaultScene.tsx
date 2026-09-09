import React from 'react';
import { motion } from 'motion/react';
import { ShieldCheck, Lock, EyeOff, KeyRound, Check } from 'lucide-react';
import { OnboardingArtwork } from '../OnboardingArtwork';
import { triggerHaptic } from '../../../utils/haptics';

interface VaultSceneProps {
  termsAccepted: boolean;
  onToggleTerms: (val: boolean) => void;
  screenPrivacy: boolean;
  onToggleScreenPrivacy: (val: boolean) => void;
  pinDone: boolean;
  onOpenPinSetup: () => void;
  onViewLegal: (doc: 'terms' | 'privacy') => void;
  onContinue: () => void;
}

export const VaultScene: React.FC<VaultSceneProps> = ({
  termsAccepted,
  onToggleTerms,
  screenPrivacy,
  onToggleScreenPrivacy,
  pinDone,
  onOpenPinSetup,
  onViewLegal,
  onContinue,
}) => {
  return (
    <div className="flex flex-col justify-between h-full py-4 text-center">
      {/* Chapter Kicker */}
      <div className="pt-2">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--color-accent-muted)] text-[var(--color-accent)] text-[10.5px] font-mono font-bold uppercase tracking-widest border border-[var(--color-accent)]/20">
          CHAPTER 06 · VAULT
        </span>
      </div>

      <div className="space-y-4 py-2">
        <div>
          <h2 className="text-[28px] sm:text-[34px] font-black tracking-tight text-[var(--text-primary)] leading-tight uppercase">
            Your money stays yours.
          </h2>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
            Encrypted on your hardware. Zero tracking, zero third-party brokers.
          </p>
        </div>

        {/* Fortress Vault Vector Graphic */}
        <div className="relative w-full max-w-[260px] mx-auto">
          <OnboardingArtwork kind="vault-sanctuary" />
        </div>

        {/* Security Controls */}
        <div className="rounded-[24px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] p-4 max-w-sm mx-auto space-y-3 text-left shadow-xs">
          {/* PIN Setup Toggle */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[var(--bg-surface-2)] flex items-center justify-center text-[var(--color-accent)]">
                <KeyRound className="w-4 h-4" />
              </div>
              <div>
                <span className="block text-[13px] font-bold text-[var(--text-primary)]">Hardware PIN Lock</span>
                <span className="text-[11px] text-[var(--text-tertiary)]">Biometric & passkey protection</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onOpenPinSetup();
              }}
              className="px-3 py-1.5 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-[11px] font-bold text-[var(--color-accent)] cursor-pointer active:scale-95 transition-transform"
            >
              {pinDone ? 'Configured' : 'Setup PIN'}
            </button>
          </div>

          {/* Screen Privacy Toggle */}
          <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[var(--bg-surface-2)] flex items-center justify-center text-[var(--color-accent)]">
                <EyeOff className="w-4 h-4" />
              </div>
              <div>
                <span className="block text-[13px] font-bold text-[var(--text-primary)]">Screen Privacy</span>
                <span className="text-[11px] text-[var(--text-tertiary)]">Blurs in app switcher</span>
              </div>
            </div>

            <input
              type="checkbox"
              checked={screenPrivacy}
              onChange={(e) => onToggleScreenPrivacy(e.target.checked)}
              className="w-4 h-4 accent-[var(--color-accent)] cursor-pointer"
            />
          </div>

          {/* Terms & Privacy explicit consent check */}
          <div className="pt-2 border-t border-[var(--border-subtle)] flex items-start gap-2.5">
            <input
              id="onb-terms-check"
              type="checkbox"
              checked={termsAccepted}
              onChange={(e) => {
                triggerHaptic('selection');
                onToggleTerms(e.target.checked);
              }}
              className="mt-1 w-4 h-4 accent-[var(--color-accent)] cursor-pointer"
            />
            <label htmlFor="onb-terms-check" className="text-[11px] text-[var(--text-secondary)] leading-relaxed cursor-pointer">
              I agree to the{' '}
              <button
                type="button"
                onClick={() => onViewLegal('terms')}
                className="font-bold underline text-[var(--text-primary)]"
              >
                Terms
              </button>{' '}
              and acknowledge the offline{' '}
              <button
                type="button"
                onClick={() => onViewLegal('privacy')}
                className="font-bold underline text-[var(--text-primary)]"
              >
                Privacy Principles
              </button>
              .
            </label>
          </div>
        </div>
      </div>

      {/* Action CTA */}
      <div className="pt-4">
        <button
          type="button"
          disabled={!termsAccepted}
          onClick={onContinue}
          className="w-full py-4 rounded-[22px] btn-accent-gradient font-bold text-[15px] text-[var(--color-accent-contrast)] shadow-lg disabled:opacity-40 active:scale-98 transition-transform cursor-pointer"
        >
          Secure My Space
        </button>
      </div>
    </div>
  );
};
