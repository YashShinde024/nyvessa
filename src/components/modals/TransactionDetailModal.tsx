import React, { useState, useMemo, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { motionDurations, motionEasings } from '../../styles/motion';
import {
  Trash2,
  Copy,
  Check,
  Edit2,
  CopyPlus,
  ArrowRight,
  ShieldCheck,
  Building,
  CreditCard,
  Smartphone,
  Wallet,
  Calendar,
  Clock,
  Tag,
  Hash,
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

interface TransactionDetailModalProps {
  transaction?: Transaction | null;
  transactionId?: string | null;
  onClose: () => void;
}

/**
 * NYVESSA Transaction Detail — Full-Screen Financial Story (Round 3 Rebuild).
 * Features:
 * - Hero amount and merchant identity.
 * - Visual Money-Flow Diagram:
 *     Expense: YOU ──(method)──▶ Counterparty
 *     Income:  Sender ──(method)──▶ YOU
 *     Transfer: Account A ──▶ Account B
 * - Editorial "What Happened" verification ledger.
 * - Single-tap copy for reference number and UPI ID.
 * - Bottom tactile action bar: Edit, Repeat/Duplicate, Delete.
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
  const isExpense = !isIncome && !isTransfer;

  const sourceLabel =
    transaction.source === 'upi_share'
      ? 'Payment Share Intent'
      : transaction.source === 'screenshot'
      ? 'Screenshot OCR'
      : transaction.source === 'camera'
      ? 'Camera Scan'
      : transaction.source === 'statement'
      ? 'Bank Statement'
      : 'Manual Entry';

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
                showToast('Could not restore transaction.', { type: 'error' });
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

  const symbol = getCurrencyConfig(getActiveCurrencyCode()).symbol;

  return (
    <>
      <BottomSheet
        isOpen={Boolean(transaction)}
        onClose={() => {
          setIsEditing(false);
          onClose();
        }}
        title="Transaction Story"
        size="full"
      >
        <motion.div
          key={transaction.id}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: motionDurations.fast, ease: motionEasings.out }}
          className="space-y-6 pb-4"
        >
          {/* 1. HERO AMOUNT & TITLE */}
          <div className="text-center pt-2 px-2 space-y-1">
            {isEditing ? (
              <div className="mx-auto max-w-[260px] space-y-3">
                <input
                  type="text"
                  value={editMerchant}
                  onChange={(e) => setEditMerchant(e.target.value)}
                  autoCapitalize="words"
                  autoCorrect="on"
                  spellCheck
                  enterKeyHint="next"
                  aria-label="Merchant name"
                  placeholder="Merchant name"
                  className="w-full border-b border-[var(--border-strong)] bg-transparent pb-1 text-center text-[20px] font-bold text-[var(--text-primary)] focus:border-[var(--color-accent)] focus:outline-none"
                />
                <div className="flex items-center justify-center gap-1">
                  <span className="font-mono text-2xl text-[var(--text-tertiary)]" aria-hidden>
                    {symbol}
                  </span>
                  <input
                    type="number"
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    inputMode="decimal"
                    enterKeyHint="done"
                    aria-label="Transaction amount"
                    placeholder="0"
                    className="w-36 border-b border-[var(--border-strong)] bg-transparent pb-1 text-center font-mono text-4xl font-extrabold tabular-nums text-[var(--text-primary)] focus:border-[var(--color-accent)] focus:outline-none"
                  />
                </div>
              </div>
            ) : (
              <>
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider mb-1 bg-[var(--bg-surface-2)] text-[var(--text-secondary)]">
                  {isIncome ? 'Money Received' : isTransfer ? 'Internal Movement' : 'Payment Out'}
                </div>
                <h2
                  className={`${typeRoles.heroAmount} ${
                    isIncome
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : isTransfer
                      ? 'text-indigo-500 dark:text-indigo-400'
                      : 'text-[var(--text-primary)]'
                  }`}
                >
                  {isIncome
                    ? `+${formatMoney(transaction.amount)}`
                    : isTransfer
                    ? formatMoney(transaction.amount)
                    : `−${formatMoney(transaction.amount)}`}
                </h2>
                <h3 className="text-[19px] font-bold text-[var(--text-primary)] mt-1">
                  {transaction.merchant}
                </h3>
                <p className="text-[12.5px] text-[var(--text-secondary)]">
                  {formatDate(transaction.date)}
                  {transaction.time ? ` · ${formatTime(transaction.time)}` : ''}
                </p>
              </>
            )}
          </div>

          {/* 2. VISUAL MONEY FLOW DIAGRAM — Floating Glass Ledger (Item 17) */}
          <div className="rounded-[28px] bg-[var(--bg-surface-elevated)]/85 border border-[var(--border-glass)] p-5 shadow-[0_16px_36px_-8px_rgba(0,0,0,0.12),inset_0_1px_0_0_rgba(255,255,255,0.15)] backdrop-blur-xl relative overflow-hidden">
            {/* Ambient subtle glow */}
            <div className="pointer-events-none absolute -right-6 -top-6 w-32 h-32 rounded-full bg-[var(--color-accent)] opacity-[0.1] blur-xl" />

            <div className="flex items-center justify-between mb-4 relative z-10">
              <span className="text-[10px] font-mono font-bold tracking-widest text-[var(--color-accent)] uppercase bg-[var(--color-accent-muted)] px-2 py-0.5 rounded-md">
                Ledger Flow Vector
              </span>
              <span className="text-[11px] font-semibold text-[var(--text-tertiary)]">
                {isIncome ? 'Direct Credit' : isTransfer ? 'Internal Transfer' : 'Cleared Payment'}
              </span>
            </div>

            <div className="relative flex items-center justify-between gap-3 px-2 py-2">
              {/* SENDER NODE */}
              <div className="flex flex-col items-center gap-2 min-w-0 flex-1 text-center">
                <div className="relative">
                  <span className="w-12 h-12 rounded-2xl bg-[var(--bg-surface-2)] border-2 border-[var(--border-strong)] flex items-center justify-center font-extrabold text-[14px] text-[var(--text-primary)] shadow-xs">
                    {isIncome ? transaction.merchant.slice(0, 2).toUpperCase() : 'YOU'}
                  </span>
                  <div className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  </div>
                </div>
                <div className="min-w-0 max-w-full">
                  <span className="block text-[13px] font-bold text-[var(--text-primary)] truncate">
                    {isIncome ? transaction.merchant : 'Your Wallet'}
                  </span>
                  <span className="block text-[11px] font-mono text-[var(--text-tertiary)] truncate">
                    {acc?.name || 'Primary'}
                  </span>
                </div>
              </div>

              {/* VECTOR CONNECTOR ARROW WITH FLOWING DASHES */}
              <div className="flex flex-col items-center justify-center px-1 flex-1 relative">
                <span className="text-[10.5px] font-mono font-bold text-[var(--color-accent)] bg-[var(--color-accent-muted)] px-2.5 py-0.5 rounded-full mb-1.5 border border-[var(--color-accent)]/20">
                  {transaction.paymentMethod || 'Other'}
                </span>
                <svg className="w-full h-6 overflow-visible" viewBox="0 0 100 24" fill="none">
                  <path
                    d="M 10 12 L 80 12"
                    stroke="var(--color-accent)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeDasharray="4 3"
                    className="nyvessa-flow-dash"
                  />
                  <polygon
                    points="78,8 88,12 78,16"
                    fill="var(--color-accent)"
                  />
                </svg>
                <span className="text-[10px] text-[var(--text-tertiary)] font-mono">
                  {formatMoney(transaction.amount)}
                </span>
              </div>

              {/* RECEIVER NODE */}
              <div className="flex flex-col items-center gap-2 min-w-0 flex-1 text-center">
                <div className="relative">
                  <span className="w-12 h-12 rounded-2xl bg-[var(--bg-surface-2)] border-2 border-[var(--border-strong)] flex items-center justify-center font-extrabold text-[14px] text-[var(--text-primary)] shadow-xs">
                    {isIncome ? 'YOU' : isTransfer && toAcc ? toAcc.name.slice(0, 2).toUpperCase() : transaction.merchant.slice(0, 2).toUpperCase()}
                  </span>
                </div>
                <div className="min-w-0 max-w-full">
                  <span className="block text-[13px] font-bold text-[var(--text-primary)] truncate">
                    {isIncome ? 'Your Account' : isTransfer && toAcc ? toAcc.name : transaction.merchant}
                  </span>
                  <span className="block text-[11px] font-mono text-[var(--text-tertiary)] truncate">
                    {isTransfer && toAcc ? 'Destination' : isIncome ? acc?.name || 'Primary' : 'Counterparty'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* 3. DETAILS / WHAT HAPPENED */}
          <div className="space-y-2">
            <div className="px-1 text-[11px] font-bold uppercase tracking-wider text-[var(--text-tertiary)]">
              What Happened
            </div>

            <div className="rounded-[24px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] overflow-hidden">
              {/* Account */}
              <div className="p-3.5 flex items-center justify-between">
                <span className="text-[13px] text-[var(--text-secondary)]">Account</span>
                <span className="text-[13.5px] font-bold text-[var(--text-primary)]">
                  {toAcc ? `${acc?.name || 'Account'} → ${toAcc.name}` : acc?.name || 'Account'}
                </span>
              </div>

              {/* Category */}
              <div className="p-3.5 flex items-center justify-between">
                <span className="text-[13px] text-[var(--text-secondary)]">Category</span>
                {isEditing ? (
                  <button
                    type="button"
                    onClick={() => setIsCategorySheetOpen(true)}
                    className="text-[13.5px] font-bold text-[var(--color-accent)] underline cursor-pointer"
                  >
                    {cat?.name || 'Select category'}
                  </button>
                ) : (
                  <span className="text-[13.5px] font-bold text-[var(--text-primary)]">
                    {cat?.name || 'Uncategorized'}
                  </span>
                )}
              </div>

              {/* Payment Method */}
              <div className="p-3.5 flex items-center justify-between">
                <span className="text-[13px] text-[var(--text-secondary)]">Payment Method</span>
                <span className="text-[13.5px] font-bold text-[var(--text-primary)]">
                  {transaction.paymentMethod || 'Other'}
                </span>
              </div>

              {/* Source & Provenance */}
              <div className="p-3.5 flex items-center justify-between">
                <span className="text-[13px] text-[var(--text-secondary)]">Origin</span>
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[var(--color-accent)]" />
                  <span className="text-[13px] font-semibold text-[var(--text-primary)]">{sourceLabel}</span>
                </div>
              </div>

              {/* Provenance Verification Note */}
              <div className="p-3.5 bg-[var(--bg-surface-2)]/60 text-[12px] space-y-1">
                <div className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Why this entry is verified</span>
                </div>
                <p className="text-[var(--text-secondary)] leading-relaxed">
                  {transaction.source === 'screenshot' || transaction.source === 'camera'
                    ? 'Captured via on-device machine perception with verified amount and counterparty spatial confirmation. Zero cloud telemetry.'
                    : transaction.source === 'upi_share'
                    ? 'Direct UPI intent payload captured on-device with authentic system transaction metadata.'
                    : transaction.source === 'statement'
                    ? 'Imported from deterministic statement ledger parsing with mathematical check digit validation.'
                    : 'Manually logged by user directly to the on-device encrypted SQLite/IndexedDB journal.'}
                </p>
              </div>

              {/* Reference Number */}
              {transaction.referenceNumber && (
                <div className="p-3.5 flex items-center justify-between gap-2">
                  <span className="text-[13px] text-[var(--text-secondary)]">Reference / UTR</span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(transaction.referenceNumber!, 'Reference')}
                    className="inline-flex items-center gap-1.5 font-mono text-[12.5px] font-semibold text-[var(--text-primary)] bg-[var(--bg-surface-2)] px-2.5 py-1 rounded-lg active:scale-95 transition-transform"
                  >
                    <span>{transaction.referenceNumber}</span>
                    {copiedField === 'Reference' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-[var(--text-tertiary)]" />
                    )}
                  </button>
                </div>
              )}

              {/* Notes */}
              {isEditing ? (
                <div className="p-3.5 space-y-1">
                  <label htmlFor="tx-notes-field" className="text-[12px] font-medium text-[var(--text-secondary)]">
                    Notes
                  </label>
                  <input
                    id="tx-notes-field"
                    type="text"
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Add personal note"
                    className="w-full bg-[var(--bg-surface-2)] rounded-xl p-2.5 text-[13px] text-[var(--text-primary)] focus:outline-none"
                  />
                </div>
              ) : transaction.notes ? (
                <div className="p-3.5 flex items-start justify-between">
                  <span className="text-[13px] text-[var(--text-secondary)]">Notes</span>
                  <span className="text-[13px] text-[var(--text-primary)] max-w-xs text-right italic">
                    "{transaction.notes}"
                  </span>
                </div>
              ) : null}
            </div>
          </div>

          {/* 4. ACTIONS DOCK */}
          <div className="pt-2">
            {isEditing ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="py-3.5 rounded-2xl bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] text-[14px] font-semibold text-[var(--text-secondary)] active:scale-98 transition-transform cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  disabled={isActionLoading}
                  className="py-3.5 rounded-2xl btn-accent-gradient text-[14px] font-bold text-white shadow-md active:scale-98 transition-transform disabled:opacity-50 cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={startEdit}
                  className="flex items-center justify-center gap-1.5 py-3.5 rounded-2xl bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] text-[13px] font-bold text-[var(--text-primary)] active:scale-95 transition-transform cursor-pointer"
                >
                  <Edit2 className="w-4 h-4" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={handleDuplicate}
                  disabled={isActionLoading}
                  className="flex items-center justify-center gap-1.5 py-3.5 rounded-2xl bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] text-[13px] font-bold text-[var(--text-primary)] active:scale-95 transition-transform disabled:opacity-50 cursor-pointer"
                >
                  <CopyPlus className="w-4 h-4" />
                  <span>Repeat</span>
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={isActionLoading}
                  className="flex items-center justify-center gap-1.5 py-3.5 rounded-2xl bg-rose-500/10 text-[13px] font-bold text-rose-600 dark:text-rose-400 active:scale-95 transition-transform disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Delete</span>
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
