import React, { useState } from 'react';
import { Lock, Check, AlertCircle, X, ShieldCheck } from 'lucide-react';
import { triggerHaptic } from '../../utils/haptics';
import { CryptoService } from '../../security/cryptoService';
import { SecureStorage } from '../../security/secureStorage';
import { useToastStore } from '../../store/useToastStore';

interface PinChangeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const PinChangeModal: React.FC<PinChangeModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const { showToast } = useToastStore();

  const [step, setStep] = useState<'current' | 'new' | 'confirm'>('current');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [targetLength, setTargetLength] = useState<number>(4);
  const [error, setError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  if (!isOpen) return null;

  const activePin = step === 'current' ? currentPin : step === 'new' ? newPin : confirmPin;

  const handleDigit = async (digit: string) => {
    if (isProcessing) return;
    triggerHaptic('selection');
    setError(null);

    if (step === 'current') {
      const next = currentPin + digit;
      setCurrentPin(next);

      if (next.length >= 4) {
        // Attempt verification
        const stored = await SecureStorage.getPinHash();
        if (stored) {
          if (next.length === stored.length || next.length === 6) {
            const isValid = await CryptoService.verifyPin(next, stored);
            if (isValid) {
              triggerHaptic('success');
              setStep('new');
              setError(null);
            } else if (next.length === 6 || (stored.length === 4 && next.length === 4)) {
              triggerHaptic('error');
              setError('Current PIN is incorrect');
              setCurrentPin('');
            }
          }
        }
      }
    } else if (step === 'new') {
      if (newPin.length < 6) {
        const next = newPin + digit;
        setNewPin(next);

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
          if (next === newPin) {
            handleComplete(next);
          } else {
            triggerHaptic('error');
            setError('New PINs do not match');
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
    if (step === 'current') setCurrentPin((prev) => prev.slice(0, -1));
    else if (step === 'new') setNewPin((prev) => prev.slice(0, -1));
    else setConfirmPin((prev) => prev.slice(0, -1));
  };

  const handleComplete = async (validPin: string) => {
    setIsProcessing(true);
    try {
      const storedHash = await CryptoService.hashPin(validPin);
      await SecureStorage.savePinHash(storedHash);

      triggerHaptic('success');
      showToast('PIN updated successfully');
      onSuccess();
      onClose();
    } catch {
      triggerHaptic('error');
      setError('Failed to save new PIN');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCancel = () => {
    triggerHaptic('light');
    setStep('current');
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setError(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto bg-slate-950/60 backdrop-blur-xl animate-in fade-in duration-150" style={{ paddingTop: 'max(16px, var(--safe-top))', paddingBottom: 'max(16px, var(--safe-bottom))' }}>
      <div className="w-full max-w-xs glass-elevated rounded-3xl p-6 space-y-5 text-center relative border border-white/[0.1] shadow-2xl">
        <button
          type="button"
          onClick={handleCancel}
          aria-label="Cancel PIN change"
          className="absolute top-3 right-3 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-slate-400 hover:text-slate-200 hover:bg-white/[0.06] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-500 mx-auto flex items-center justify-center shadow-xs">
          <ShieldCheck className="w-6 h-6" />
        </div>

        <div className="space-y-1">
          <h3 className="text-base font-bold tracking-tight text-slate-900 dark:text-neutral-100">
            {step === 'current'
              ? 'Enter Current PIN'
              : step === 'new'
              ? 'Enter New PIN'
              : 'Confirm New PIN'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-neutral-400">
            {step === 'current'
              ? 'Verify your identity to change PIN'
              : step === 'new'
              ? `Choose a new ${targetLength}-digit PIN`
              : 'Re-enter your new PIN'}
          </p>
        </div>

        {/* Indicators */}
        <div className="flex justify-center gap-3 py-1">
          {Array.from({ length: step === 'current' ? 4 : targetLength }).map((_, i) => (
            <div
              key={i}
              className={`w-3.5 h-3.5 rounded-full border transition-all duration-150 ${
                activePin.length > i
                  ? 'bg-slate-900 border-slate-900 dark:bg-indigo-400 dark:border-indigo-400 scale-110 shadow-xs'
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
