import React, { useState, useMemo, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { motionDurations, motionEasings } from '../../styles/motion';
import {
  Trash2,
  Copy,
  Calendar,
  Tag,
  Wallet,
  CreditCard,
  Hash,
  FileText,
  CopyPlus,
  Edit2,
  Check,
  Smartphone,
  ScanLine,
  Receipt,
  ArrowLeftRight,
  Share2,
} from 'lucide-react';
import { Transaction } from '../../types';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useToastStore } from '../../store/useToastStore';
import { formatINR, formatDate, formatTime } from '../../utils/formatters';
import { localDateISO, localTimeHM } from '../../utils/dates';
import { BottomSheet } from '../ui/BottomSheet';
import { CategoryPickerSheet } from '../selectors/CategoryPickerSheet';
import { triggerHaptic } from '../../utils/haptics';

interface TransactionDetailModalProps {
  transaction?: Transaction | null;
  transactionId?: string | null;
  onClose: () => void;
}

export const TransactionDetailModal: React.FC<TransactionDetailModalProps> = ({
  transaction: propTransaction,
  transactionId,
  onClose,
}) => {
  const {
    transactions,
    categories,
    accounts,
    deleteTransaction,
    addTransaction,
    updateTransaction,
  } = useTransactionStore();
  const { showToast } = useToastStore();

  const [isEditing, setIsEditing] = useState(false);
  const [editMerchant, setEditMerchant] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [isActionLoading, setIsActionLoading] = useState(false);

  // Selector sheets
  const [isCategorySheetOpen, setIsCategorySheetOpen] = useState(false);

  // Copy → check icon morph (reverts after a beat; timer cleaned up)
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    },
    []
  );

  // Resolve live transaction from store state to avoid stale navigation snapshots
  const currentId = transactionId || propTransaction?.id;
  const transaction = useMemo(() => {
    if (!currentId) return propTransaction || null;
    return transactions.find((t) => t.id === currentId) || propTransaction || null;
  }, [transactions, currentId, propTransaction]);

  // Reset editing state when transaction changes or closes
  useEffect(() => {
    if (!transaction) {
      setIsEditing(false);
    }
  }, [transaction]);

  if (!transaction) return null;

  const cat = categories.find(
    (c) => c.id === (isEditing ? editCategoryId : transaction.categoryId)
  );
  const acc = accounts.find((a) => a.id === transaction.accountId);
  const toAcc = transaction.toAccountId
    ? accounts.find((a) => a.id === transaction.toAccountId)
    : null;
  const isIncome = transaction.type === 'income';
  const isTransfer = transaction.type === 'transfer';

  const startEdit = () => {
    triggerHaptic('light');
    setEditMerchant(transaction.merchant);
    setEditAmount(transaction.amount.toString());
    setEditCategoryId(transaction.categoryId);
    setEditNotes(transaction.notes || '');
    setIsEditing(true);
  };

  const handleSaveEdit = async () => {
    if (isActionLoading) return;
    const num = parseFloat(editAmount);
    if (isNaN(num) || num <= 0 || !editMerchant.trim()) {
      triggerHaptic('error');
      showToast('Please enter a valid amount and merchant');
      return;
    }

    try {
      setIsActionLoading(true);
      triggerHaptic('success');
      await updateTransaction(transaction.id, {
        merchant: editMerchant.trim(),
        amount: num,
        categoryId: editCategoryId,
        notes: editNotes.trim() || undefined,
      });

      showToast('Saved.');
      setIsEditing(false);
    } catch {
      showToast('Failed to update transaction');
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleDuplicate = async () => {
    if (isActionLoading) return;
    try {
      setIsActionLoading(true);
      triggerHaptic('medium');
      const now = new Date();
      const today = localDateISO(now);
      const timeNow = localTimeHM(now);

      await addTransaction({
        amount: transaction.amount,
        type: transaction.type,
        merchant: `${transaction.merchant} (Copy)`,
        categoryId: transaction.categoryId,
        subcategoryId: transaction.subcategoryId,
        accountId: transaction.accountId,
        toAccountId: transaction.toAccountId,
        paymentMethod: transaction.paymentMethod,
        date: today,
        time: timeNow,
        timestamp: Date.now(),
        notes: transaction.notes,
        source: transaction.source,
      });

      showToast(`Duplicated ${transaction.merchant}`);
      onClose();
    } catch {
      showToast('Failed to duplicate transaction');
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleDelete = async () => {
    if (isActionLoading) return;
    try {
      setIsActionLoading(true);
      triggerHaptic('medium');
      const backupTx = { ...transaction };
      const success = await deleteTransaction(transaction.id);

      if (success) {
        // Single-flight undo: the toast action is async and has no disabled
        // state, so a second tap while restoring must be a no-op (otherwise
        // rapid taps resurrect duplicates).
        let undoInFlight = false;
        showToast('Transaction deleted', {
          action: {
            label: 'Undo',
            onClick: async () => {
              if (undoInFlight) return;
              undoInFlight = true;
              try {
                const { id: _, createdAt: __, updatedAt: ___, ...txRest } = backupTx;
                await addTransaction(txRest);
                showToast('Transaction restored');
              } catch {
                showToast('Could not restore the transaction. Please re-enter it manually.', { type: 'error' });
              }
            },
          },
        });
        onClose();
      }
    } catch {
      showToast('Failed to delete transaction');
    } finally {
      setIsActionLoading(false);
    }
  };

  const copyToClipboard = (text: string, label: string) => {
    triggerHaptic('light');
    navigator.clipboard.writeText(text);
    setCopiedField(label);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopiedField(null), 1600);
    showToast(`Copied ${label} to clipboard`);
  };

  const CopyMorphIcon: React.FC<{ field: string }> = ({ field }) => (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={copiedField === field ? 'check' : 'copy'}
        initial={{ opacity: 0, scale: 0.7 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.7 }}
        transition={{ duration: motionDurations.micro, ease: motionEasings.out }}
        className="inline-flex"
      >
        {copiedField === field ? (
          <Check className="w-3 h-3 text-[var(--color-accent)]" />
        ) : (
          <Copy className="w-3 h-3 text-slate-400" />
        )}
      </motion.span>
    </AnimatePresence>
  );

  return (
    <>
      <BottomSheet
        isOpen={Boolean(transaction)}
        onClose={() => {
          setIsEditing(false);
          onClose();
        }}
        title="Transaction Details"
      >
        {/* Keyed entrance: opening a different transaction feels connected,
            not like an unrelated page. Transform/opacity only. */}
        <motion.div
          key={transaction.id}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: motionDurations.fast, ease: motionEasings.out }}
          className="space-y-5 pb-3"
        >
          {/* Focused Financial Hero Object */}
          <div className="nyx-hero-card rounded-3xl p-6 text-center space-y-2 relative overflow-hidden">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-neutral-400">
              {isIncome ? 'Income Received' : isTransfer ? 'Account Transfer' : 'Expense Record'}
            </div>

            {isEditing ? (
              <div className="space-y-3 py-2">
                <input
                  type="text"
                  value={editMerchant}
                  onChange={(e) => setEditMerchant(e.target.value)}
                  autoCapitalize="words"
                  autoCorrect="on"
                  spellCheck
                  enterKeyHint="next"
                  aria-label="Merchant name"
                  className="w-full text-center text-lg font-bold text-slate-900 dark:text-white bg-transparent border-b border-slate-300 dark:border-white/20 pb-1 focus:outline-none"
                  placeholder="Merchant"
                />
                <div className="flex items-center justify-center gap-1">
                  <span className="text-2xl font-mono text-slate-400">₹</span>
                  <input
                    type="number"
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    inputMode="decimal"
                    enterKeyHint="done"
                    aria-label="Transaction amount"
                    className="w-36 text-center text-3xl font-bold font-mono text-slate-900 dark:text-white bg-transparent border-b border-slate-300 dark:border-white/20 pb-1 focus:outline-none"
                    placeholder="0"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                <h3 className="text-xl font-bold tracking-tight text-slate-900 dark:text-neutral-100">
                  {transaction.merchant}
                </h3>
                <div
                  className={`text-4xl font-bold font-mono tracking-tight tabular-nums ${
                    isIncome
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : isTransfer
                      ? 'text-indigo-600 dark:text-indigo-400'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {isIncome ? `+${formatINR(transaction.amount)}` : isTransfer ? `${formatINR(transaction.amount)}` : `−${formatINR(transaction.amount)}`}
                </div>
              </div>
            )}

            <div className="flex items-center justify-center gap-2 pt-1 text-xs text-slate-500 dark:text-neutral-400">
              <span>{cat?.name || 'General'}</span>
              <span>·</span>
              <span>{transaction.paymentMethod}</span>
            </div>
          </div>

          {/* Transaction Metadata Rows */}
          <div className="glass-card rounded-3xl p-4 divide-y divide-slate-100 dark:divide-white/[0.04] text-xs">
            {/* Timestamp */}
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-slate-400 dark:text-neutral-400">Date & Time</span>
              <span className="font-medium text-slate-800 dark:text-neutral-200 font-mono">
                {formatDate(transaction.date)} · {formatTime(transaction.time)}
              </span>
            </div>

            {/* Account */}
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-slate-400 dark:text-neutral-400">Account</span>
              <span className="font-semibold text-slate-900 dark:text-neutral-100">
                {acc?.name || 'Primary Wallet'}
                {toAcc && ` → ${toAcc.name}`}
              </span>
            </div>

            {/* Category */}
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-slate-400 dark:text-neutral-400">Category</span>
              {isEditing ? (
                <button
                  type="button"
                  onClick={() => setIsCategorySheetOpen(true)}
                  className="font-semibold text-[var(--color-accent)] underline cursor-pointer"
                >
                  {cat?.name || 'Select category'}
                </button>
              ) : (
                <span className="font-semibold text-slate-900 dark:text-neutral-100">
                  {cat?.name || 'General Expense'}
                </span>
              )}
            </div>

            {/* Reference Number if present */}
            {transaction.referenceNumber && (
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-400 dark:text-neutral-400">Reference No.</span>
                <button
                  type="button"
                  onClick={() => copyToClipboard(transaction.referenceNumber!, 'Reference Number')}
                  aria-label="Copy reference number"
                  className="font-mono text-slate-700 dark:text-neutral-300 hover:underline flex items-center gap-1 cursor-pointer min-h-[44px]"
                >
                  <span>{transaction.referenceNumber}</span>
                  <CopyMorphIcon field="Reference Number" />
                </button>
              </div>
            )}

            {/* UPI ID if present */}
            {transaction.upiId && (
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-400 dark:text-neutral-400">UPI ID</span>
                <span className="font-mono text-slate-700 dark:text-neutral-300">
                  {transaction.upiId}
                </span>
              </div>
            )}

            {/* Source */}
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-slate-400 dark:text-neutral-400">Capture Source</span>
              <span className="font-medium capitalize text-slate-700 dark:text-neutral-300">
                {transaction.source === 'upi_share'
                  ? 'UPI Share Sheet'
                  : transaction.source === 'screenshot'
                  ? 'Receipt OCR'
                  : transaction.source === 'statement'
                  ? 'Bank Statement'
                  : 'Manual Entry'}
              </span>
            </div>

            {/* Notes */}
            {isEditing ? (
              <div className="py-2.5 space-y-1">
                <label className="text-slate-400 block">Notes</label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Add note..."
                  className="w-full px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-white/[0.04] text-xs text-slate-900 dark:text-neutral-100"
                />
              </div>
            ) : transaction.notes ? (
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-400 dark:text-neutral-400">Notes</span>
                <span className="text-slate-700 dark:text-neutral-300 italic">
                  {transaction.notes}
                </span>
              </div>
            ) : null}
          </div>

          {/* Action Controls — sticky so Save/Actions never hide behind the IME (Phase 8) */}
          <div className="sticky bottom-0 -mx-5 px-5 pt-3 pb-safe bg-gradient-to-t from-[var(--bg-canvas)] via-[var(--bg-canvas)]/95 to-transparent space-y-2">
            {isEditing ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="py-3 rounded-2xl glass-panel-subtle text-xs font-semibold text-slate-700 dark:text-neutral-300 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  disabled={isActionLoading}
                  className="py-3 rounded-2xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-bold shadow-xs cursor-pointer active:scale-[0.99] transition-all"
                >
                  Save Changes
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={startEdit}
                  className="py-3 rounded-2xl glass-panel-subtle text-xs font-semibold text-slate-700 dark:text-neutral-300 hover:text-slate-900 dark:hover:text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>

                <button
                  type="button"
                  onClick={handleDuplicate}
                  disabled={isActionLoading}
                  className="py-3 rounded-2xl glass-panel-subtle text-xs font-semibold text-slate-700 dark:text-neutral-300 hover:text-slate-900 dark:hover:text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <CopyPlus className="w-3.5 h-3.5" />
                  <span>Repeat</span>
                </button>

                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={isActionLoading}
                  className="py-3 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            )}
          </div>
        </motion.div>
      </BottomSheet>

      {/* Sub Category Picker */}
      <CategoryPickerSheet
        isOpen={isCategorySheetOpen}
        onClose={() => setIsCategorySheetOpen(false)}
        selectedCategoryId={editCategoryId}
        onSelect={(catId) => {
          setEditCategoryId(catId);
          setIsCategorySheetOpen(false);
        }}
        type={isIncome ? 'income' : 'expense'}
      />
    </>
  );
};
