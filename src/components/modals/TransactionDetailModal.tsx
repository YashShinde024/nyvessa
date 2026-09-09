import React, { useState, useMemo, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { motionDurations, motionEasings } from '../../styles/motion';
import {
  Trash2,
  Copy,
  Check,
  Edit2,
  CopyPlus,
} from 'lucide-react';
import { Transaction } from '../../types';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useToastStore } from '../../store/useToastStore';
import { formatMoney, formatDate, formatTime, getActiveCurrencyCode } from '../../utils/formatters';
import { getCurrencyConfig } from '../../constants/currencies';
import { localDateISO, localTimeHM } from '../../utils/dates';
import { BottomSheet } from '../ui/BottomSheet';
import { CategoryPickerSheet } from '../selectors/CategoryPickerSheet';
import { triggerHaptic } from '../../utils/haptics';
import { typeRoles } from '../../styles/typography';
import { FieldModule } from '../ui/screens';

interface TransactionDetailModalProps {
  transaction?: Transaction | null;
  transactionId?: string | null;
  onClose: () => void;
}

/**
 * v0.5 TRANSACTION STORY — full-screen premium surface, rebuilt from zero.
 * Amount → merchant → category → status → date/time → account → method →
 * reference → source → confidence → actions. No form-modal appearance.
 */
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
  const [isCategorySheetOpen, setIsCategorySheetOpen] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    },
    []
  );

  const currentId = transactionId || propTransaction?.id;
  const transaction = useMemo(() => {
    if (!currentId) return propTransaction || null;
    return transactions.find((t) => t.id === currentId) || propTransaction || null;
  }, [transactions, currentId, propTransaction]);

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
  const status = isIncome ? 'Received' : isTransfer ? 'Moved' : 'Paid';
  const sourceLabel =
    transaction.source === 'upi_share'
      ? 'Shared payment text'
      : transaction.source === 'screenshot'
      ? 'Screenshot import'
      : transaction.source === 'camera'
      ? 'Camera import'
      : transaction.source === 'statement'
      ? 'Statement import'
      : 'Entered by you';
  const confidence = (transaction as unknown as { confidence?: number }).confidence;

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
      await addTransaction({
        amount: transaction.amount,
        type: transaction.type,
        merchant: `${transaction.merchant} (Copy)`,
        categoryId: transaction.categoryId,
        subcategoryId: transaction.subcategoryId,
        accountId: transaction.accountId,
        toAccountId: transaction.toAccountId,
        paymentMethod: transaction.paymentMethod,
        date: localDateISO(now),
        time: localTimeHM(now),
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
        aria-hidden
      >
        {copiedField === field ? (
          <Check className="h-3.5 w-3.5 text-[var(--color-accent)]" />
        ) : (
          <Copy className="h-3.5 w-3.5 text-[var(--text-tertiary)]" />
        )}
      </motion.span>
    </AnimatePresence>
  );

  const symbol = getCurrencyConfig(getActiveCurrencyCode()).symbol;

  return (
    <>
      <BottomSheet
        isOpen={Boolean(transaction)}
        onClose={() => {
          setIsEditing(false);
          onClose();
        }}
        title="Transaction"
      >
        <motion.div
          key={transaction.id}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: motionDurations.fast, ease: motionEasings.out }}
          className="space-y-6 pb-3"
        >
          {/* STORY HERO — amount dominates */}
          <div className="px-1 pt-1 text-center">
            <p className={`${typeRoles.sectionHeading} text-[var(--text-tertiary)]`}>{status}</p>
            {isEditing ? (
              <div className="mx-auto mt-2 max-w-[240px] space-y-3">
                <input
                  type="text"
                  value={editMerchant}
                  onChange={(e) => setEditMerchant(e.target.value)}
                  autoCapitalize="words"
                  autoCorrect="on"
                  spellCheck
                  enterKeyHint="next"
                  aria-label="Merchant name"
                  placeholder="Merchant"
                  className="w-full border-b border-[var(--border-strong)] bg-transparent pb-1 text-center text-[19px] font-bold text-[var(--text-primary)] focus:border-[var(--color-accent)] focus:outline-none"
                />
                <div className="flex items-center justify-center gap-1">
                  <span className="font-mono text-2xl text-[var(--text-tertiary)]" aria-hidden>{symbol}</span>
                  <input
                    type="number"
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    inputMode="decimal"
                    enterKeyHint="done"
                    aria-label="Transaction amount"
                    placeholder="0"
                    className="w-36 border-b border-[var(--border-strong)] bg-transparent pb-1 text-center font-mono text-4xl font-bold tabular-nums text-[var(--text-primary)] focus:border-[var(--color-accent)] focus:outline-none"
                  />
                </div>
              </div>
            ) : (
              <>
                <p
                  className={`${typeRoles.heroAmount} mt-1 ${
                    isIncome
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : isTransfer
                      ? 'text-indigo-500 dark:text-indigo-400'
                      : 'text-[var(--text-primary)]'
                  }`}
                >
                  {isIncome ? `+${formatMoney(transaction.amount)}` : isTransfer ? formatMoney(transaction.amount) : `−${formatMoney(transaction.amount)}`}
                </p>
                <h3 className={`mt-1 ${typeRoles.subheadline} text-[var(--text-primary)]`}>{transaction.merchant}</h3>
                <p className={`mt-0.5 ${typeRoles.bodySmall} text-[var(--text-secondary)]`}>
                  {cat?.name || 'General'} · {formatDate(transaction.date)}
                  {transaction.time ? ` · ${formatTime(transaction.time)}` : ''}
                </p>
              </>
            )}
          </div>

          {/* STORY FIELDS */}
          <div className="grid grid-cols-2 gap-2">
            <FieldModule
              label="Paid from"
              value={toAcc ? `${acc?.name || 'Account'} → ${toAcc.name}` : acc?.name || 'Account'}
            />
            <FieldModule label="Method" value={transaction.paymentMethod || 'Other'} />
            {isEditing ? (
              <button
                type="button"
                onClick={() => setIsCategorySheetOpen(true)}
                className="rounded-2xl border border-[var(--color-accent)]/40 bg-[var(--bg-surface-1)] px-4 py-3 text-left min-h-[60px]"
              >
                <span className={`${typeRoles.caption} font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]`}>Category</span>
                <span className="mt-0.5 block truncate text-[15px] font-semibold text-[var(--color-accent)]">
                  {cat?.name || 'Select category'}
                </span>
              </button>
            ) : (
              <FieldModule label="Category" value={cat?.name || 'General'} />
            )}
            <FieldModule
              label="Source"
              value={sourceLabel}
              hint="Entered by you"
            />
            {transaction.referenceNumber ? (
              <button
                type="button"
                onClick={() => copyToClipboard(transaction.referenceNumber!, 'Reference Number')}
                aria-label="Copy reference number"
                className="col-span-2 flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] px-4 py-3 text-left min-h-[60px] active:bg-[var(--bg-surface-2)]"
              >
                <span className="min-w-0">
                  <span className={`${typeRoles.caption} font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]`}>Reference</span>
                  <span className="mt-0.5 block truncate font-mono text-[14px] font-semibold text-[var(--text-primary)]">
                    {transaction.referenceNumber}
                  </span>
                </span>
                <CopyMorphIcon field="Reference Number" />
              </button>
            ) : null}
            {transaction.upiId ? (
              <FieldModule label="UPI ID" value={transaction.upiId} />
            ) : null}
            {typeof confidence === 'number' ? (
              <FieldModule
                label="Confidence"
                value={confidence >= 0.75 ? 'High' : confidence >= 0.5 ? 'Checked' : 'Needs a closer check'}
                uncertain={confidence < 0.5}
              />
            ) : (
              <FieldModule label="Confidence" value="Verified" />
            )}
            {isEditing ? (
              <div className="col-span-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] px-4 py-3">
                <label htmlFor="tx-detail-notes" className={`${typeRoles.caption} font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]`}>Notes</label>
                <input
                  id="tx-detail-notes"
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Add note"
                  className="mt-1 w-full bg-transparent text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none"
                />
              </div>
            ) : transaction.notes ? (
              <FieldModule label="Notes" value={transaction.notes} />
            ) : null}
          </div>

          {/* ACTIONS */}
          <div className="sticky bottom-0 -mx-5 px-5 pt-3 pb-safe bg-gradient-to-t from-[var(--bg-canvas)] via-[var(--bg-canvas)]/95 to-transparent">
            {isEditing ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="min-h-[52px] rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] text-[14px] font-semibold text-[var(--text-secondary)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  disabled={isActionLoading}
                  className="min-h-[52px] rounded-[20px] bg-[var(--color-accent)] text-[14px] font-bold text-[var(--color-accent-contrast)] disabled:opacity-50"
                >
                  Save changes
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={startEdit}
                  className="flex min-h-[52px] items-center justify-center gap-1.5 rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] text-[13px] font-semibold text-[var(--text-primary)]"
                >
                  <Edit2 className="h-4 w-4" aria-hidden />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={handleDuplicate}
                  disabled={isActionLoading}
                  className="flex min-h-[52px] items-center justify-center gap-1.5 rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] text-[13px] font-semibold text-[var(--text-primary)] disabled:opacity-50"
                >
                  <CopyPlus className="h-4 w-4" aria-hidden />
                  Repeat
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={isActionLoading}
                  className="flex min-h-[52px] items-center justify-center gap-1.5 rounded-[20px] bg-rose-500/10 text-[13px] font-semibold text-rose-600 dark:text-rose-400 disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                  Delete
                </button>
              </div>
            )}
          </div>
        </motion.div>
      </BottomSheet>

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
