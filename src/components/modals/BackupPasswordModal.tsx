import React, { useState } from 'react';
import { Lock, Eye, EyeOff, ShieldCheck, AlertCircle, KeyRound, X } from 'lucide-react';
import { triggerHaptic } from '../../utils/haptics';

interface BackupPasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (password: string) => void;
  title?: string;
  subtitle?: string;
  isConfirmRequired?: boolean;
  actionButtonLabel?: string;
}

export const BackupPasswordModal: React.FC<BackupPasswordModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  title = 'Create Backup Password',
  subtitle = 'Set a password to encrypt your financial data locally before storing.',
  isConfirmRequired = true,
  actionButtonLabel = 'Encrypt & Backup',
}) => {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!password || password.length < 6) {
      setError('Password must be at least 6 characters long.');
      triggerHaptic('error');
      return;
    }

    if (isConfirmRequired && password !== confirmPassword) {
      setError('Passwords do not match.');
      triggerHaptic('error');
      return;
    }

    triggerHaptic('success');
    onSubmit(password);
    setPassword('');
    setConfirmPassword('');
  };

  const handleClose = () => {
    setPassword('');
    setConfirmPassword('');
    setError(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto" style={{ paddingTop: 'max(16px, var(--safe-top))', paddingBottom: 'max(16px, var(--safe-bottom))' }}>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-md transition-opacity"
        onClick={handleClose}
      />

      {/* Dialog */}
      <div className="relative w-full max-w-sm glass-card bg-white/95 dark:bg-[#0E1015]/95 rounded-2xl p-5 shadow-2xl border border-slate-200/80 dark:border-white/[0.08] z-10 space-y-4 animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-500 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-neutral-100">{title}</h3>
              <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1 text-slate-400 hover:text-slate-600 dark:text-neutral-500 dark:hover:text-neutral-300 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Informational Security Notice */}
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/60 dark:border-white/[0.04] space-y-1 text-[11px]">
          <div className="font-semibold text-slate-800 dark:text-neutral-200 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            Client-Side AES-256-GCM
          </div>
          <p className="text-[10px] text-slate-500 dark:text-neutral-400 leading-relaxed">
            This password derives an isolated cryptographic key on your device. We cannot recover it if lost.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {/* Password Input */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-slate-700 dark:text-neutral-300">
              {isConfirmRequired ? 'Backup Password' : 'Password'}
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Enter 6+ characters"
                autoFocus
                className="w-full h-10 px-3 pr-10 text-xs rounded-xl bg-slate-100 dark:bg-neutral-900/90 border border-slate-200 dark:border-neutral-800 text-slate-900 dark:text-neutral-100 placeholder:text-slate-400 dark:placeholder:text-neutral-600 focus:outline-none focus:border-indigo-500 dark:focus:border-indigo-400 transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:text-neutral-500 dark:hover:text-neutral-300 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Confirm Password (if required) */}
          {isConfirmRequired && (
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-slate-700 dark:text-neutral-300">
                Confirm Password
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Re-enter backup password"
                className="w-full h-10 px-3 text-xs rounded-xl bg-slate-100 dark:bg-neutral-900/90 border border-slate-200 dark:border-neutral-800 text-slate-900 dark:text-neutral-100 placeholder:text-slate-400 dark:placeholder:text-neutral-600 focus:outline-none focus:border-indigo-500 dark:focus:border-indigo-400 transition-colors"
              />
            </div>
          )}

          {error && (
            <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-[11px] flex items-center gap-1.5 animate-in fade-in">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={handleClose}
              className="flex-1 py-2.5 px-3 rounded-xl text-xs font-medium text-slate-600 dark:text-neutral-400 hover:bg-slate-100 dark:hover:bg-neutral-800/80 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 py-2.5 px-3 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm hover:shadow transition-all flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{actionButtonLabel}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
