import React, { useState, useEffect } from 'react';
import { Lock, Fingerprint, AlertCircle, ShieldAlert } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { triggerHaptic } from '../../utils/haptics';
import { CryptoService } from '../../security/cryptoService';
import { SecureStorage } from '../../security/secureStorage';
import { BiometricService } from '../../security/biometricService';
import { AutoLockManager } from '../../security/autoLockManager';

export const SecurityLockScreen: React.FC = () => {
  const { settings, isUnlocked, setIsUnlocked } = useAppStore();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutSeconds, setLockoutSeconds] = useState<number>(0);
  const [hasBiometrics, setHasBiometrics] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);

  // Check biometric hardware on mount
  useEffect(() => {
    let isMounted = true;
    BiometricService.checkAvailability().then((status) => {
      if (isMounted) {
        setHasBiometrics(status.isAvailable && Boolean(settings.isBiometricEnabled));
        // Auto-prompt biometrics once if enabled
        if (status.isAvailable && settings.isBiometricEnabled && !isUnlocked && settings.isPinLocked) {
          triggerBiometricUnlock();
        }
      }
    });
    return () => {
      isMounted = false;
    };
  }, [settings.isBiometricEnabled, isUnlocked, settings.isPinLocked]);

  // Lockout countdown timer
  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const timer = setInterval(() => {
      setLockoutSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutSeconds]);

  if (isUnlocked || !settings.isPinLocked) return null;

  const triggerBiometricUnlock = async () => {
    if (lockoutSeconds > 0 || isVerifying) return;
    setIsVerifying(true);
    triggerHaptic('light');

    const result = await BiometricService.authenticate('Unlock Nyvessa Vault');
    if (result.success) {
      triggerHaptic('success');
      AutoLockManager.recordActivity();
      setIsUnlocked(true);
      setPin('');
      setError(null);
      setFailedAttempts(0);
    } else if (result.error && result.error !== 'Authentication canceled') {
      triggerHaptic('error');
      setError('Biometric authentication failed');
    }
    setIsVerifying(false);
  };

  const handleDigit = async (digit: string) => {
    if (lockoutSeconds > 0 || isVerifying) return;
    triggerHaptic('selection');
    setError(null);

    const nextPin = pin + digit;
    setPin(nextPin);

    // Dynamic verification when 4 to 6 digits are typed
    if (nextPin.length >= 4) {
      const stored = await SecureStorage.getPinHash();

      if (stored) {
        // Test verification if length matches stored length or is at 4/6 digits
        if (nextPin.length === stored.length || nextPin.length === 6) {
          setIsVerifying(true);
          const isValid = await CryptoService.verifyPin(nextPin, stored);

          if (isValid) {
            triggerHaptic('success');
            AutoLockManager.recordActivity();
            setIsUnlocked(true);
            setPin('');
            setError(null);
            setFailedAttempts(0);
          } else {
            const nextFailed = failedAttempts + 1;
            setFailedAttempts(nextFailed);
            triggerHaptic('error');
            setPin('');

            if (nextFailed >= 5) {
              setLockoutSeconds(30);
              setError('Too many failed attempts. Locked for 30s.');
            } else {
              setError(`Incorrect PIN (${5 - nextFailed} attempts remaining)`);
            }
          }
          setIsVerifying(false);
        }
      } else {
        // Fallback for migration if no hash stored yet
        if (nextPin === (settings.pinHash || '0000')) {
          triggerHaptic('success');
          setIsUnlocked(true);
          setPin('');
        } else if (nextPin.length === 4) {
          triggerHaptic('error');
          setError('Incorrect PIN');
          setPin('');
        }
      }
    }
  };

  const handleBackspace = () => {
    if (lockoutSeconds > 0) return;
    triggerHaptic('light');
    setPin((prev) => prev.slice(0, -1));
    setError(null);
  };

  return (
    <div
      id="security-vault-lock-screen"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/80 backdrop-blur-2xl p-6 animate-in fade-in duration-200"
      style={{ paddingTop: 'max(24px, var(--safe-top))', paddingBottom: 'max(24px, var(--safe-bottom))' }}
    >
      <div className="w-full max-w-xs space-y-6 text-center glass-elevated p-6 rounded-3xl border border-white/[0.1] shadow-2xl">
        {/* Security Vault Emblem */}
        <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 mx-auto flex items-center justify-center shadow-lg">
          <Lock className="w-6 h-6" />
        </div>

        <div>
          <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-neutral-100">
            Nyvessa Vault
          </h2>
          <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
            {lockoutSeconds > 0
              ? `Temporarily locked (${lockoutSeconds}s)`
              : 'Enter PIN to unlock local data'}
          </p>
        </div>

        {/* Masked PIN Indicator Dots */}
        <div className="flex justify-center gap-3 py-1">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className={`w-3.5 h-3.5 rounded-full border transition-all duration-150 ${
                pin.length > i
                  ? 'bg-slate-900 border-slate-900 dark:bg-emerald-400 dark:border-emerald-400 scale-110 shadow-xs'
                  : 'bg-transparent border-slate-300 dark:border-white/[0.2]'
              }`}
            />
          ))}
        </div>

        {error && (
          <div className="text-xs text-rose-500 dark:text-rose-400 flex items-center justify-center gap-1 font-medium animate-in fade-in">
            {lockoutSeconds > 0 ? (
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{error}</span>
          </div>
        )}

        {/* Keypad */}
        <div className="grid grid-cols-3 gap-2.5 pt-1">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              disabled={lockoutSeconds > 0 || isVerifying}
              onClick={() => handleDigit(digit)}
              className="w-14 h-14 rounded-2xl glass-card text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-neutral-100 mx-auto active:scale-95 transition-all select-none cursor-pointer flex items-center justify-center hover:bg-slate-100/50 dark:hover:bg-white/[0.08] disabled:opacity-30 disabled:cursor-not-allowed"
            >
              {digit}
            </button>
          ))}

          {/* Biometric Button */}
          {hasBiometrics ? (
            <button
              type="button"
              disabled={lockoutSeconds > 0 || isVerifying}
              onClick={triggerBiometricUnlock}
              title="Unlock with Biometrics"
              className="w-14 h-14 rounded-2xl glass-card text-emerald-600 dark:text-emerald-400 mx-auto flex items-center justify-center active:scale-95 transition-all select-none cursor-pointer hover:bg-slate-100/50 dark:hover:bg-white/[0.08] disabled:opacity-30 disabled:cursor-not-allowed border border-emerald-500/20"
            >
              <Fingerprint className="w-6 h-6" />
            </button>
          ) : (
            <div />
          )}

          <button
            type="button"
            disabled={lockoutSeconds > 0 || isVerifying}
            onClick={() => handleDigit('0')}
            className="w-14 h-14 rounded-2xl glass-card text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-neutral-100 mx-auto active:scale-95 transition-all select-none cursor-pointer flex items-center justify-center hover:bg-slate-100/50 dark:hover:bg-white/[0.08] disabled:opacity-30 disabled:cursor-not-allowed"
          >
            0
          </button>

          <button
            type="button"
            disabled={lockoutSeconds > 0}
            onClick={handleBackspace}
            className="w-14 h-14 rounded-2xl glass-card text-xs font-semibold text-slate-500 dark:text-neutral-400 mx-auto flex items-center justify-center active:scale-95 transition-all select-none cursor-pointer hover:bg-slate-100/50 dark:hover:bg-white/[0.08] disabled:opacity-30 disabled:cursor-not-allowed"
          >
            Del
          </button>
        </div>
      </div>
    </div>
  );
};
