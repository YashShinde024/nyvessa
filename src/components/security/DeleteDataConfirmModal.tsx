import React, { useState } from 'react';
import { Trash2, AlertTriangle, X } from 'lucide-react';
import { triggerHaptic } from '../../utils/haptics';
import { dbClient } from '../../database/client';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useToastStore } from '../../store/useToastStore';
import { SecureStorage } from '../../security/secureStorage';

interface DeleteDataConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const DeleteDataConfirmModal: React.FC<DeleteDataConfirmModalProps> = ({ isOpen, onClose }) => {
  const { loadAllData } = useTransactionStore();
  const { showToast } = useToastStore();
  const [confirmText, setConfirmText] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  if (!isOpen) return null;

  const isConfirmed = confirmText.trim().toUpperCase() === 'DELETE';

  const handleDelete = async () => {
    if (!isConfirmed || isDeleting) return;
    setIsDeleting(true);
    triggerHaptic('medium');

    try {
      // Clear SQLite database & credentials
      await dbClient.clearAllData();
      await SecureStorage.removePinHash();
      await loadAllData();

      triggerHaptic('success');
      showToast('All local financial records erased');
      onClose();
    } catch {
      triggerHaptic('error');
      showToast('Failed to erase data');
    } finally {
      setIsDeleting(false);
      setConfirmText('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto bg-slate-950/70 backdrop-blur-xl animate-in fade-in duration-150" style={{ paddingTop: 'max(16px, var(--safe-top))', paddingBottom: 'max(16px, var(--safe-bottom))' }}>
      <div className="w-full max-w-sm glass-elevated rounded-3xl p-6 space-y-5 text-center relative border border-rose-500/20 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Cancel data deletion"
          className="absolute top-3 right-3 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-slate-400 hover:text-slate-200 hover:bg-white/[0.06] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="w-12 h-12 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-500 mx-auto flex items-center justify-center shadow-xs">
          <AlertTriangle className="w-6 h-6" />
        </div>

        <div className="space-y-1.5 text-center">
          <h3 className="text-base font-bold tracking-tight text-slate-900 dark:text-neutral-100">
            Delete all local financial data?
          </h3>
          <p className="text-xs text-slate-500 dark:text-neutral-400 leading-relaxed">
            This will permanently remove all transactions, accounts, categories, and analytics stored on this device. <strong className="text-rose-500 font-semibold">This action cannot be undone.</strong>
          </p>
        </div>

        <div className="space-y-2 text-left">
          <label className="text-[11px] font-medium text-slate-500 dark:text-neutral-400">
            Type <span className="font-mono font-bold text-rose-500">DELETE</span> to confirm:
          </label>
          <input
            type="text"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="DELETE"
            className="w-full glass-panel-subtle rounded-xl px-3.5 py-2 text-xs font-mono text-center text-slate-900 dark:text-neutral-100 uppercase tracking-widest focus:outline-none focus:ring-1 focus:ring-rose-500/50"
          />
        </div>

        <div className="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="py-2 px-4 rounded-xl glass-card text-xs font-semibold text-slate-700 dark:text-neutral-300 hover:bg-slate-100/50 dark:hover:bg-white/[0.06] cursor-pointer transition-all"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!isConfirmed || isDeleting}
            onClick={handleDelete}
            className="py-2 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-md"
          >
            {isDeleting ? 'Deleting...' : 'Delete everything'}
          </button>
        </div>
      </div>
    </div>
  );
};
