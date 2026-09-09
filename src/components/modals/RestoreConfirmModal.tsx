import React from 'react';
import {
  RotateCcw,
  AlertTriangle,
  Receipt,
  Landmark,
  PiggyBank,
  Calendar,
  Layers,
  X,
  ShieldCheck,
  Tags,
  Wallet,
} from 'lucide-react';
import { RestorePreviewInfo, BackupPackage } from '../../domain/backup/types';
import { formatINRFromPaise } from '../../utils/money';
import { triggerHaptic } from '../../utils/haptics';

interface RestoreConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  preview: RestorePreviewInfo;
  backupPackage: BackupPackage;
  warnings?: string[];
  onConfirmRestore: () => void;
  isRestoring: boolean;
}

export const RestoreConfirmModal: React.FC<RestoreConfirmModalProps> = ({
  isOpen,
  onClose,
  preview,
  onConfirmRestore,
  warnings,
  isRestoring,
}) => {
  if (!isOpen) return null;

  const handleConfirm = () => {
    triggerHaptic('medium');
    onConfirmRestore();
  };

  const formattedDate = new Date(preview.createdAt).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto" style={{ paddingTop: 'max(16px, var(--safe-top))', paddingBottom: 'max(16px, var(--safe-bottom))' }}>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-md transition-opacity"
        onClick={() => !isRestoring && onClose()}
      />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-sm glass-card bg-white/95 dark:bg-[#0E1015]/95 rounded-2xl p-5 shadow-2xl border border-slate-200/80 dark:border-white/[0.08] z-10 space-y-4 animate-in fade-in zoom-in-95 duration-200">
        {/* Staged flow: inspect → confirm → restore */}
        <ol className="flex items-center gap-1.5" aria-label="Restore progress">
          {['Inspect', 'Confirm', 'Restore'].map((s, i) => {
            const activeIdx = isRestoring ? 2 : 1;
            const done = i < activeIdx;
            return (
              <li key={s} className="flex flex-1 items-center gap-1.5" aria-current={i === activeIdx ? 'step' : undefined}>
                <span className={`h-1 flex-1 rounded-full ${done || i === activeIdx ? 'bg-[var(--color-accent)]' : 'bg-[var(--border-subtle)]'}`} aria-hidden />
                <span className={`text-[10px] font-bold ${i === activeIdx ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'}`}>{s}</span>
              </li>
            );
          })}
        </ol>
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-500 flex items-center justify-center shrink-0">
              <RotateCcw className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-neutral-100">
                Confirm Data Restore
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                Preview decrypted backup contents
              </p>
            </div>
          </div>
          {!isRestoring && (
            <button
              type="button"
              onClick={onClose}
              className="p-1 text-slate-400 hover:text-slate-600 dark:text-neutral-500 dark:hover:text-neutral-300 rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Warning Banner */}
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-300 text-[11px] space-y-1">
          <div className="font-semibold flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            Will replace current local data
          </div>
          <p className="text-[10px] text-amber-700/80 dark:text-amber-300/80 leading-relaxed">
            Restoring replaces your device's current transactions with this snapshot. An automated safety backup is taken before replacing.
          </p>
        </div>

        {/* Backup Summary Grid */}
        <div className="space-y-2">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-neutral-400 uppercase tracking-wider px-0.5">
            Backup Information
          </div>

          <div className="glass-panel-subtle rounded-xl p-3 divide-y divide-slate-200/50 dark:divide-white/[0.04] text-xs">
            {/* Created Timestamp */}
            <div className="flex items-center justify-between py-2 first:pt-0">
              <span className="text-slate-500 dark:text-neutral-400 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                Created At
              </span>
              <span className="font-medium text-slate-900 dark:text-neutral-200 font-mono text-[11px]">
                {formattedDate}
              </span>
            </div>

            {/* Transactions Count */}
            <div className="flex items-center justify-between py-2">
              <span className="text-slate-500 dark:text-neutral-400 flex items-center gap-1.5">
                <Receipt className="w-3.5 h-3.5 text-indigo-400" />
                Transactions
              </span>
              <span className="font-semibold text-slate-900 dark:text-neutral-100 font-mono">
                {preview.transactionCount.toLocaleString()}
              </span>
            </div>

            {/* Accounts Count */}
            <div className="flex items-center justify-between py-2">
              <span className="text-slate-500 dark:text-neutral-400 flex items-center gap-1.5">
                <Landmark className="w-3.5 h-3.5 text-emerald-400" />
                Accounts
              </span>
              <span className="font-medium text-slate-900 dark:text-neutral-200 font-mono">
                {preview.accountCount}
              </span>
            </div>

            {/* Budgets Count */}
            <div className="flex items-center justify-between py-2">
              <span className="text-slate-500 dark:text-neutral-400 flex items-center gap-1.5">
                <PiggyBank className="w-3.5 h-3.5 text-amber-400" />
                Budgets
              </span>
              <span className="font-medium text-slate-900 dark:text-neutral-200 font-mono">
                {preview.budgetCount}
              </span>
            </div>

            {/* Categories */}
            <div className="flex items-center justify-between py-2">
              <span className="text-slate-500 dark:text-neutral-400 flex items-center gap-1.5">
                <Tags className="w-3.5 h-3.5 text-violet-400" />
                Categories
              </span>
              <span className="font-medium text-slate-900 dark:text-neutral-200 font-mono">
                {preview.categoryCount}
              </span>
            </div>

            {/* Learned merchant rules */}
            <div className="flex items-center justify-between py-2">
              <span className="text-slate-500 dark:text-neutral-400 flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-sky-400" />
                Merchant rules
              </span>
              <span className="font-medium text-slate-900 dark:text-neutral-200 font-mono">
                {preview.merchantRuleCount ?? 0}
              </span>
            </div>

            {/* Totals */}
            <div className="flex items-center justify-between py-2">
              <span className="text-slate-500 dark:text-neutral-400">Total income</span>
              <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                {formatINRFromPaise(preview.totalIncomePaise || 0)}
              </span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-slate-500 dark:text-neutral-400">Total expenses</span>
              <span className="font-mono font-semibold text-rose-600 dark:text-rose-400">
                {formatINRFromPaise(preview.totalExpensePaise || 0)}
              </span>
            </div>

            {/* App Version */}
            <div className="flex items-center justify-between py-2 last:pb-0">
              <span className="text-slate-500 dark:text-neutral-400 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5" />
                Created with App
              </span>
              <span className="text-slate-600 dark:text-neutral-400 font-mono text-[11px]">
                v{preview.appVersion}
              </span>
            </div>
          </div>
        </div>

        {/* Date Range if present */}
        {preview.dateRange.earliest && preview.dateRange.latest && (
          <div className="px-3 py-2 rounded-xl bg-slate-100/70 dark:bg-white/[0.02] border border-slate-200/40 dark:border-white/[0.03] flex items-center justify-between text-[11px]">
            <span className="text-slate-500 dark:text-neutral-400">Activity Range</span>
            <span className="font-mono text-slate-700 dark:text-neutral-300">
              {preview.dateRange.earliest} → {preview.dateRange.latest}
            </span>
          </div>
        )}

        {/* Warnings from validation (zero-amount, unknown account/category) */}
        {warnings && warnings.length > 0 && (
          <div className="px-3 py-2 rounded-xl bg-sky-500/10 border border-sky-500/20 text-[11px] text-sky-800 dark:text-sky-300 space-y-1">
            <div className="font-semibold">Backup warnings ({warnings.length})</div>
            <ul className="list-disc pl-4 space-y-0.5 max-h-24 overflow-y-auto">
              {warnings.slice(0, 8).map((w, i) => (
                <li key={i}>{w}</li>
              ))}
              {warnings.length > 8 && <li>…and {warnings.length - 8} more</li>}
            </ul>
          </div>
        )}

        {/* Actions */}
        <div className="flex gap-2 pt-1">
          <button
            type="button"
            disabled={isRestoring}
            onClick={onClose}
            className="flex-1 py-2.5 px-3 rounded-xl text-xs font-medium text-slate-600 dark:text-neutral-400 hover:bg-slate-100 dark:hover:bg-neutral-800/80 transition-colors cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isRestoring}
            onClick={handleConfirm}
            className="flex-1 py-2.5 px-3 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm hover:shadow transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {isRestoring ? (
              <span className="flex items-center gap-1.5" role="status">
                <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" aria-hidden />
                Restoring — verifying as it lands
              </span>
            ) : (
              <>
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restore this Backup</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
