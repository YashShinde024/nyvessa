import React, { useState } from 'react';
import { Lock, Check, AlertCircle, X, Shield } from 'lucide-react';
import { triggerHaptic } from '../../utils/haptics';
import { CryptoService } from '../../security/cryptoService';
import { SecureStorage } from '../../security/secureStorage';
import { useAppStore } from '../../store/useAppStore';
import { useToastStore } from '../../store/useToastStore';

interface PinSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const PinSetupModal: React.FC<PinSetupModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const { updateSettings } = useAppStore();
  const { showToast } = useToastStore();

  const [step, setStep] = useState<'create' | 'confirm'>('create');
  const [firstPin, setFirstPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [targetLength, setTargetLength] = useState<number>(4);
  const [isProcessing, setIsProcessing] = useState(false);

  if (!isOpen) return null;

  const currentPin = step === 'create' ? firstPin : confirmPin;

  const handleDigit = (digit: string) => {
    if (isProcessing) return;
    triggerHaptic('selection');
    setError(null);

    if (step === 'create') {
      if (firstPin.length < 6) {
        const next = firstPin + digit;
        setFirstPin(next);

        // Auto-advance if 4 digits and user wants 4, or allow up to 6
        if (next.length === targetLength) {
          triggerHaptic('light');
          setTimeout(() => {
            setStep('confirm');
          }, 150);
        }
      }
    } else {
      if (confirmPin.length < targetLength) {
        const next = confirmPin + digit;
        setConfirmPin(next);

        if (next.length === targetLength) {
          if (next === firstPin) {
            handleComplete(next);
          } else {
            triggerHaptic('error');
            setError('PINs do not match. Please try again.');
            setConfirmPin('');
          }
        }
      }
    }
  };

  const handleBackspace = () => {
    if (isProcessing) return;
    triggerHaptic('light');
    setError(null);
    if (step === 'create') {
      setFirstPin((prev) => prev.slice(0, -1));
    } else {
      setConfirmPin((prev) => prev.slice(0, -1));
    }
  };

  const handleResetToStep1 = () => {
    triggerHaptic('light');
    setStep('create');
    setFirstPin('');
    setConfirmPin('');
    setError(null);
  };

  const handleComplete = async (validPin: string) => {
    setIsProcessing(true);
    try {
      const storedHash = await CryptoService.hashPin(validPin);
      await SecureStorage.savePinHash(storedHash);

      updateSettings({
        isPinLocked: true,
      });

      triggerHaptic('success');
      showToast('App Lock activated securely');
      onSuccess();
      onClose();
    } catch {
      triggerHaptic('error');
      setError('Could not secure PIN. Please try again.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCancel = () => {
    triggerHaptic('light');
    setStep('create');
    setFirstPin('');
    setConfirmPin('');
    setError(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto bg-slate-950/60 backdrop-blur-xl animate-in fade-in duration-150" style={{ paddingTop: 'max(16px, var(--safe-top))', paddingBottom: 'max(16px, var(--safe-bottom))' }}>
      <div className="w-full max-w-xs glass-elevated rounded-3xl p-6 space-y-5 text-center relative border border-white/[0.1] shadow-2xl">
        {/* Close button */}
        <button
          type="button"
          onClick={handleCancel}
          aria-label="Cancel PIN setup"
          className="absolute top-3 right-3 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-slate-400 hover:text-slate-200 hover:bg-white/[0.06] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Header Icon */}
        <div className="w-12 h-12 rounded-2xl bg-[var(--color-accent)]/10 border border-[var(--color-accent)]/20 text-[var(--color-accent)] mx-auto flex items-center justify-center shadow-xs">
          <Shield className="w-6 h-6" />
        </div>

        {/* Title & Step */}
        <div className="space-y-1">
          <h3 className="text-base font-bold tracking-tight text-slate-900 dark:text-neutral-100">
            {step === 'create' ? 'Create your PIN' : 'Confirm your PIN'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-neutral-400">
            {step === 'create'
              ? `Enter ${targetLength} digits to secure your financial vault`
              : 'Re-enter your PIN to verify'}
          </p>
        </div>

        {/* Length selector (only on create step before typing) */}
        {step === 'create' && firstPin.length === 0 && (
          <div className="flex items-center justify-center gap-2 text-[11px] text-slate-400">
            <span>Length:</span>
            {[4, 6].map((len) => (
              <button
                key={len}
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setTargetLength(len);
                }}
                className={`px-2 py-0.5 rounded-lg border transition-all cursor-pointer ${
                  targetLength === len
                    ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] border-transparent font-bold'
                    : 'border-slate-300 dark:border-white/[0.1] text-slate-600 dark:text-neutral-400'
                }`}
              >
                {len} Digits
              </button>
            ))}
          </div>
        )}

        {/* Masked Indicator Dots */}
        <div className="flex justify-center gap-3 py-1">
          {Array.from({ length: targetLength }).map((_, i) => (
            <div
              key={i}
              className={`w-3.5 h-3.5 rounded-full border transition-all duration-150 ${
                currentPin.length > i
                  ? 'bg-[var(--color-accent)] border-[var(--color-accent)] scale-110 shadow-xs'
                  : 'bg-transparent border-slate-300 dark:border-white/[0.2]'
              }`}
            />
          ))}
        </div>

        {error && (
          <div className="text-xs text-rose-500 dark:text-rose-400 flex items-center justify-center gap-1 font-medium animate-in fade-in">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Step Indicator & Back link */}
        {step === 'confirm' && (
          <button
            type="button"
            onClick={handleResetToStep1}
            className="text-[11px] text-[var(--color-accent)] hover:underline cursor-pointer"
          >
            ← Change original PIN
          </button>
        )}

        {/* Numeric Keypad */}
        <div className="grid grid-cols-3 gap-2.5 pt-1">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => handleDigit(digit)}
              className="w-14 h-14 rounded-2xl glass-card text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-neutral-100 mx-auto active:scale-95 transition-all select-none cursor-pointer flex items-center justify-center hover:bg-slate-100/50 dark:hover:bg-white/[0.08]"
            >
              {digit}
            </button>
          ))}
          <div />
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="w-14 h-14 rounded-2xl glass-card text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-neutral-100 mx-auto active:scale-95 transition-all select-none cursor-pointer flex items-center justify-center hover:bg-slate-100/50 dark:hover:bg-white/[0.08]"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            className="w-14 h-14 rounded-2xl glass-card text-xs font-semibold text-slate-500 dark:text-neutral-400 mx-auto flex items-center justify-center active:scale-95 transition-all select-none cursor-pointer hover:bg-slate-100/50 dark:hover:bg-white/[0.08]"
          >
            Del
          </button>
        </div>
      </div>
    </div>
  );
};
