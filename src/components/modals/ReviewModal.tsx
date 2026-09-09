import React, { useState, useEffect } from 'react';
import {
  Check,
  Hash,
  Calendar,
  Tag,
  Wallet,
  CreditCard,
  ChevronRight,
  Edit3,
  Sparkles,
  AlertTriangle,
  ArrowLeftRight,
  AtSign,
  Camera,
  Image as ImageIcon,
  ChevronDown,
} from 'lucide-react';
import { useReviewStore } from '../../store/useReviewStore';
import { OcrDebugPanel } from '../dev/OcrDebugPanel';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useToastStore } from '../../store/useToastStore';
import { BottomSheet } from '../ui/BottomSheet';
import { SheetCTA } from '../ui/primitives';
import { CategoryPickerSheet } from '../selectors/CategoryPickerSheet';
import { AccountPickerSheet } from '../selectors/AccountPickerSheet';
import { PaymentMethodSheet } from '../selectors/PaymentMethodSheet';
import { DatePickerSheet } from '../selectors/DatePickerSheet';
import { formatINR, formatMoney, formatDate, formatTime, getActiveCurrencyCode } from '../../utils/formatters';
import { getCurrencyConfig } from '../../constants/currencies';
import { saveMerchantCorrection } from '../../domain/ocr/merchantDictionary';
import { localDateISO, localTimeHM } from '../../utils/dates';
import { PaymentMethod, TransactionType } from '../../types';
import { triggerHaptic } from '../../utils/haptics';
import { useTranslation } from '../../i18n/useTranslation';

const LOW_CONFIDENCE_THRESHOLD = 0.6;

export const ReviewModal: React.FC = () => {
  const { t } = useTranslation();
  const { pendingTransaction, isOpen, clear } = useReviewStore();
  const { categories, accounts, addTransaction } = useTransactionStore();
  const { showToast } = useToastStore();

  const [amount, setAmount] = useState<number>(0);
  const [merchant, setMerchant] = useState<string>('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [subcategoryId, setSubcategoryId] = useState<string | undefined>();
  const [accountId, setAccountId] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Other');
  const [type, setType] = useState<TransactionType>('expense');
  const [date, setDate] = useState<string>('');
  const [time, setTime] = useState<string>('');
  const [referenceNumber, setReferenceNumber] = useState<string>('');
  const [upiId, setUpiId] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [isEditingAmount, setIsEditingAmount] = useState(false);
  const [isEditingMerchant, setIsEditingMerchant] = useState(false);
  const [showImagePreview, setShowImagePreview] = useState(false);

  // Sub-selector bottom sheet states
  const [isCategorySheetOpen, setIsCategorySheetOpen] = useState(false);
  const [isAccountSheetOpen, setIsAccountSheetOpen] = useState(false);
  const [isMethodSheetOpen, setIsMethodSheetOpen] = useState(false);
  const [isDateSheetOpen, setIsDateSheetOpen] = useState(false);

  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (pendingTransaction) {
      setAmount(pendingTransaction.amount);
      setMerchant(pendingTransaction.merchant || '');
      setType(pendingTransaction.type || 'expense');
      setCategoryId(pendingTransaction.suggestedCategoryId || 'cat_food');
      setSubcategoryId(pendingTransaction.suggestedSubcategoryId);

      // Smart account match if bank name was detected
      let matchedAcc = accounts[0];
      if (pendingTransaction.bank) {
        const found = accounts.find((a) =>
          a.name.toLowerCase().includes(pendingTransaction.bank!.toLowerCase()) ||
          (a.bankName && a.bankName.toLowerCase().includes(pendingTransaction.bank!.toLowerCase()))
        );
        if (found) matchedAcc = found;
      }
      setAccountId(matchedAcc?.id || accounts[0]?.id || 'acc_upi_wallet');

      setPaymentMethod(pendingTransaction.paymentMethod || 'Other');
      setDate(pendingTransaction.date || localDateISO());
      setTime(
        pendingTransaction.time ||
          localTimeHM()
      );
      setReferenceNumber(pendingTransaction.referenceNumber || '');
      setUpiId(pendingTransaction.upiId || '');
      setNotes('');
      setIsEditingAmount(false);
      setIsEditingMerchant(false);
      setShowImagePreview(false);
    }
  }, [pendingTransaction, accounts]);

  if (!isOpen || !pendingTransaction) return null;

  const isScreenshotSource = pendingTransaction.appSource === 'Scan' || pendingTransaction.appSource === 'Screenshot' || !!pendingTransaction.imagePreviewUri;

  const cd = pendingTransaction.confidenceDetails || {};
  const isLowConfidence = (v: number | undefined) =>
    typeof v === 'number' && v > 0 && v < LOW_CONFIDENCE_THRESHOLD;
  const amountUncertain = isScreenshotSource && isLowConfidence(cd.amount);
  const merchantUncertain = isScreenshotSource && (isLowConfidence(cd.merchant) || !pendingTransaction.merchant);
  const dateUncertain = isScreenshotSource && isLowConfidence(cd.date);
  const paymentUncertain = isScreenshotSource && isLowConfidence(cd.payment);
  const hasUncertainFields = amountUncertain || merchantUncertain || dateUncertain || paymentUncertain;

  const handleConfirm = async () => {
    if (amount <= 0 || !merchant.trim() || isSaving) {
      if (amount <= 0 || !merchant.trim()) {
        triggerHaptic('error');
      }
      return;
    }
    // A transfer needs two account legs, which Review cannot collect.
    // Never persist a one-legged transfer — direct the user instead.
    if (type === 'transfer') {
      triggerHaptic('warning');
      showToast('Transfers need two accounts — please save this via Add → Transfer.', { type: 'warning', duration: 6000 });
      return;
    }

    try {
      setIsSaving(true);
      triggerHaptic('success');

      // Local-only correction learning: remember how the user fixed OCR output
      // so future scans with the same raw merchant normalize identically.
      if (isScreenshotSource && pendingTransaction.rawText) {
        const originalMerchant = pendingTransaction.merchant || '';
        const userChangedMerchant =
          merchant.trim().toLowerCase() !== originalMerchant.trim().toLowerCase();
        const userChangedCategory = categoryId !== pendingTransaction.suggestedCategoryId;
        const userChangedMethod = paymentMethod !== pendingTransaction.paymentMethod;
        if (userChangedMerchant || userChangedCategory || userChangedMethod) {
          saveMerchantCorrection(originalMerchant || merchant.trim(), {
            merchant: userChangedMerchant ? merchant.trim() : undefined,
            categoryId: userChangedCategory ? categoryId : undefined,
            paymentMethod: userChangedMethod ? paymentMethod : undefined,
          });
        }
      }

      await addTransaction({
        amount: Number(amount),
        type,
        merchant: merchant.trim(),
        categoryId,
        subcategoryId,
        accountId: accountId || accounts[0]?.id || 'acc_upi_wallet',
        paymentMethod,
        date,
        time,
        timestamp: new Date(`${date}T${time || '00:00'}:00`).getTime() || Date.now(),
        referenceNumber: referenceNumber || undefined,
        upiId: upiId || undefined,
        notes: notes.trim() || undefined,
        source: isScreenshotSource ? 'screenshot' : 'upi_share',
      });

      // Smart merchant memory: user-confirmed choice improves future
      // suggestions. Never applied silently — only recorded on save.
      try {
        const { recordMerchantChoice } = await import('../../finance/merchantMemory');
        if (type === 'expense' && merchant.trim() && categoryId) {
          recordMerchantChoice(merchant.trim(), categoryId);
        }
      } catch {
        // Memory is advisory; the save already succeeded.
      }

      // Deliberate confirmation feedback
      showToast(`Saved · ${merchant} · ${formatINR(amount)}`);
      clear();
    } catch {
      showToast('Failed to save transaction');
    } finally {
      setIsSaving(false);
    }
  };

  const selectedCategory = categories.find((c) => c.id === categoryId);
  const selectedAccount = accounts.find((a) => a.id === accountId);

  const LowConfidenceDot = () => (
    <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0 ml-1" aria-label="Please verify this value" />
  );

  return (
    <>
      <BottomSheet
        isOpen={isOpen}
        onClose={clear}
        title="Review Transaction"
        subtitle={isScreenshotSource ? "Extracted from receipt · please verify" : "Detected payment ready to organize"}
        size="full"
      >
        <div className="space-y-4">
          {/* POSSIBLE DUPLICATE WARNING */}
          {pendingTransaction.isDuplicate && (
            <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-2.5 text-xs text-amber-700 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-semibold">This transaction may already exist</div>
                <div className="text-[11px] text-amber-600/90 dark:text-amber-400/90">
                  {pendingTransaction.duplicateMessage ||
                    'A matching transaction already exists. Review the details before saving.'}
                </div>
              </div>
            </div>
          )}

          {/* SELF-TRANSFER HINT — language suggests both legs are yours.
              Transfers need two accounts, so we never auto-resolve; the
              user saves here or recreates it as a Transfer. */}
          {pendingTransaction.receiptMeta?.transferSuspected && (
            <div className="p-3 rounded-2xl bg-indigo-500/10 border border-indigo-500/25 flex items-start gap-2.5 text-xs text-indigo-700 dark:text-indigo-300">
              <ArrowLeftRight className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="text-[11px] leading-relaxed">
                This looks like a transfer between your own accounts. If so, save it as a Transfer (Add → Transfer) instead.
              </div>
            </div>
          )}

          {/* CLOSER-CHECK NOTICE — shown when engines disagreed or a fallback
              ran weak. Plain language only: never engine names or percentages. */}
          {pendingTransaction.receiptMeta?.needsCloserCheck && (
            <div className="p-3 rounded-2xl bg-sky-500/10 border border-sky-500/25 flex items-start gap-2.5 text-xs text-sky-700 dark:text-sky-300">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="text-[11px] leading-relaxed">
                Some details needed a closer check. Please verify the highlighted fields before saving.
              </div>
            </div>
          )}

          {/* DIRECTION EVIDENCE — shown when confidence is not high.
              Never auto-saves an uncertain direction; user confirms type. */}
          {pendingTransaction.receiptMeta?.directionEvidence &&
            (pendingTransaction.receiptMeta.directionEvidence.needsConfirmation ||
              pendingTransaction.receiptMeta.directionEvidence.direction === 'unknown') && (
              <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-2.5 text-xs text-amber-700 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-semibold">Direction needs confirmation</div>
                  <div className="text-[11px] leading-relaxed">
                    Detected: {pendingTransaction.receiptMeta.directionEvidence.direction} —{' '}
                    {pendingTransaction.receiptMeta.directionEvidence.evidence.join(' · ')}. Please confirm expense or income below before saving.
                  </div>
                </div>
              </div>
            )}

          {/* UNCERTAIN AMOUNT CARD */}
          {amountUncertain && (
            <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-700 dark:text-amber-300 space-y-2">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Couldn't confidently identify the total</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setIsEditingAmount(true);
                }}
                className="w-full py-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-[11px] font-bold text-amber-700 dark:text-amber-300 cursor-pointer min-h-[44px]"
              >
                Choose amount
              </button>
            </div>
          )}

          {/* SIGNATURE HERO REVIEW CARD — open composition, amount dominates */}
          <div className="text-center px-4 pt-2 pb-4 space-y-2">
            <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold mb-1 border ${
              hasUncertainFields || amountUncertain
                ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
            }`}>
              {isScreenshotSource ? (
                <Camera className="w-3.5 h-3.5" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>
                {isScreenshotSource
                  ? (amountUncertain ? 'Scan complete · review needed' : 'Scan complete')
                  : (pendingTransaction.paymentApp || pendingTransaction.bank
                    ? `${pendingTransaction.paymentApp || 'UPI'} · ${pendingTransaction.bank || 'Detected'}`
                    : 'Extracted & Organized')}
              </span>
            </div>

            {/* Hero Amount */}
            {isEditingAmount ? (
              <div className="flex items-center justify-center gap-1 font-mono nyvessa-amount-display text-slate-900 dark:text-neutral-100">
                <span aria-hidden>{getCurrencyConfig(getActiveCurrencyCode()).symbol}</span>
                <input
                  type="text"
                  inputMode="decimal"
                  enterKeyHint="done"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-label="Transaction amount"
                  autoFocus
                  value={amount || ''}
                  onChange={(e) => setAmount(Number(e.target.value))}
                  onBlur={() => setIsEditingAmount(false)}
                  className="w-40 bg-transparent text-center nyvessa-amount-display text-slate-900 dark:text-neutral-100 focus:outline-none border-b border-slate-400 dark:border-white/40 tabular-nums"
                />
              </div>
            ) : (
              <div>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setIsEditingAmount(true);
                  }}
                  className="nyvessa-amount-display font-mono text-slate-900 dark:text-neutral-100 tabular-nums inline-flex items-center gap-2 cursor-pointer active:scale-[0.99] transition-transform min-h-[44px]"
                >
                  <span>{amount > 0 ? formatMoney(amount) : `${getCurrencyConfig(getActiveCurrencyCode()).symbol} —`}</span>
                  <Edit3 className="w-4 h-4 text-slate-400 dark:text-neutral-500" />
                </button>
              </div>
            )}

            {/* Merchant */}
            <div className="pt-0.5">
              {isEditingMerchant ? (
                <input
                  type="text"
                  inputMode="text"
                  enterKeyHint="done"
                  autoCapitalize="words"
                  autoCorrect="on"
                  spellCheck={true}
                  aria-label="Merchant name"
                  autoFocus
                  value={merchant}
                  onChange={(e) => setMerchant(e.target.value)}
                  onBlur={() => setIsEditingMerchant(false)}
                  placeholder="Enter merchant"
                  className="glass-panel-subtle rounded-xl text-center text-sm font-semibold text-slate-900 dark:text-neutral-100 px-3 py-1.5 w-full max-w-xs focus:outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setIsEditingMerchant(true)}
                  className="text-base font-semibold text-slate-800 dark:text-neutral-200 cursor-pointer inline-flex items-center gap-1.5 min-h-[44px]"
                >
                  <span className={merchant ? '' : 'text-slate-400 dark:text-neutral-500 italic'}>
                    {merchant || 'Enter merchant'}
                  </span>
                  {merchantUncertain && <LowConfidenceDot />}
                  <Edit3 className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500" />
                </button>
              )}
            </div>

            <div className="text-xs text-slate-500 dark:text-neutral-400 font-mono">
              {formatDate(date)} {time ? `· ${formatTime(time)}` : ''}
              {dateUncertain && <LowConfidenceDot />}
            </div>

            {/* Optional Screenshot inspection drawer */}
            {pendingTransaction.imagePreviewUri && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setShowImagePreview(!showImagePreview);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 min-h-[44px] rounded-lg glass-panel-subtle text-[11px] text-slate-600 dark:text-neutral-400 cursor-pointer"
                >
                  <ImageIcon className="w-3 h-3" />
                  <span>{showImagePreview ? 'Hide Receipt Preview' : 'Inspect Receipt Photo'}</span>
                  <ChevronDown className={`w-3 h-3 transition-transform ${showImagePreview ? 'rotate-180' : ''}`} />
                </button>

                {showImagePreview && (
                  <div className="mt-2.5 max-h-44 overflow-hidden rounded-xl border border-slate-200/80 dark:border-white/[0.1] bg-slate-950/20 p-1">
                    <img
                      src={pendingTransaction.imagePreviewUri}
                      alt="Source Receipt"
                      className="w-full h-auto object-contain max-h-40 rounded-lg mx-auto"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                )}
              </div>
            )}

            {/* DEV-only OCR diagnostics (see OcrDebugPanel) */}
            {import.meta.env.DEV && (
              <OcrDebugPanel
                docType={pendingTransaction.receiptMeta?.sourceType}
                overallConfidence={pendingTransaction.confidence}
                fieldConfidences={pendingTransaction.confidenceDetails}
                debug={pendingTransaction.receiptMeta?.debug}
                rawText={pendingTransaction.rawText}
              />
            )}
          </div>

          {/* MERCHANT / DATE / PAYMENT — 2-col grid cards */}
          <div className="grid grid-cols-2 gap-2">
            {/* Merchant card */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setIsEditingMerchant(true);
              }}
              className={`p-3 rounded-2xl bg-[var(--bg-surface-1)] border border-[var(--border-glass)] text-left min-h-[64px] active:scale-[0.99] transition-transform ${merchantUncertain ? 'ring-2 ring-amber-500/40' : ''}`}
            >
              <div className="text-[11px] text-slate-500 dark:text-neutral-400 flex items-center gap-1.5">
                <span>Merchant</span>
                {merchantUncertain && (
                  <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold">Verify</span>
                )}
              </div>
              <div className="text-[13px] font-semibold text-slate-900 dark:text-neutral-100 truncate mt-0.5">
                {merchant || 'Enter merchant'}
              </div>
            </button>

            {/* Date card */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setIsDateSheetOpen(true);
              }}
              className={`p-3 rounded-2xl bg-[var(--bg-surface-1)] border border-[var(--border-glass)] text-left min-h-[64px] active:scale-[0.99] transition-transform ${dateUncertain ? 'ring-2 ring-amber-500/40' : ''}`}
            >
              <div className="text-[11px] text-slate-500 dark:text-neutral-400 flex items-center gap-1.5">
                <span>Date</span>
                {dateUncertain && (
                  <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold">Verify</span>
                )}
              </div>
              <div className="text-[13px] font-semibold font-mono text-slate-900 dark:text-neutral-100 truncate mt-0.5">
                {date}{time ? ` · ${time}` : ''}
              </div>
            </button>

            {/* Payment card */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setIsMethodSheetOpen(true);
              }}
              className={`p-3 rounded-2xl bg-[var(--bg-surface-1)] border border-[var(--border-glass)] text-left min-h-[64px] active:scale-[0.99] transition-transform ${paymentUncertain ? 'ring-2 ring-amber-500/40' : ''}`}
            >
              <div className="text-[11px] text-slate-500 dark:text-neutral-400 flex items-center gap-1.5">
                <span>Payment</span>
                {paymentUncertain && (
                  <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold">Verify</span>
                )}
              </div>
              <div className="text-[13px] font-semibold text-slate-900 dark:text-neutral-100 truncate mt-0.5">
                {paymentMethod}{pendingTransaction.paymentApp ? ` (${pendingTransaction.paymentApp})` : ''}
              </div>
            </button>

            {/* Account card */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setIsAccountSheetOpen(true);
              }}
              className="p-3 rounded-2xl bg-[var(--bg-surface-1)] border border-[var(--border-glass)] text-left min-h-[64px] active:scale-[0.99] transition-transform"
            >
              <div className="text-[11px] text-slate-500 dark:text-neutral-400">Account</div>
              <div className="text-[13px] font-semibold text-slate-900 dark:text-neutral-100 truncate mt-0.5">
                {selectedAccount?.name || 'Select account'}
              </div>
            </button>
          </div>

          {/* EDITABLE PROPERTY ROWS */}
          <div className="space-y-1 glass-card rounded-2xl p-1.5 divide-y divide-slate-100 dark:divide-white/[0.04] overflow-hidden">
            {/* Category Row */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setIsCategorySheetOpen(true);
              }}
              className="w-full py-2.5 px-3 min-h-[44px] rounded-xl flex items-center justify-between active:bg-[var(--bg-surface-2)] transition-colors cursor-pointer text-left"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg glass-panel-subtle flex items-center justify-center text-slate-700 dark:text-neutral-300">
                  <Tag className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-neutral-400">Category</div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-neutral-200">
                    {selectedCategory?.name || 'Select category'}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 dark:text-neutral-500" />
            </button>

            {/* Payment Method / App */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setIsMethodSheetOpen(true);
              }}
              className="w-full py-2.5 px-3 min-h-[44px] rounded-xl flex items-center justify-between active:bg-[var(--bg-surface-2)] transition-colors cursor-pointer text-left"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg glass-panel-subtle flex items-center justify-center text-slate-700 dark:text-neutral-300">
                  <CreditCard className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-neutral-400">Payment Instrument</div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-neutral-200">
                    {paymentMethod} {pendingTransaction.paymentApp ? `(${pendingTransaction.paymentApp})` : ''}
                    {paymentUncertain && <LowConfidenceDot />}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 dark:text-neutral-500" />
            </button>

            {/* Account Row */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setIsAccountSheetOpen(true);
              }}
              className="w-full py-2.5 px-3 min-h-[44px] rounded-xl flex items-center justify-between active:bg-[var(--bg-surface-2)] transition-colors cursor-pointer text-left"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg glass-panel-subtle flex items-center justify-center text-slate-700 dark:text-neutral-300">
                  <Wallet className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-neutral-400">Account</div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-neutral-200">
                    {selectedAccount?.name || 'Select account'}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 dark:text-neutral-500" />
            </button>

            {/* Date & Time */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setIsDateSheetOpen(true);
              }}
              className="w-full py-2.5 px-3 min-h-[44px] rounded-xl flex items-center justify-between active:bg-[var(--bg-surface-2)] transition-colors cursor-pointer text-left"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg glass-panel-subtle flex items-center justify-center text-slate-700 dark:text-neutral-300">
                  <Calendar className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-neutral-400">Date & Time</div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-neutral-200 font-mono">
                    {date} {time ? `· ${time}` : ''}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 dark:text-neutral-500" />
            </button>

            {/* Reference Number / UTR */}
            {referenceNumber && (
              <div className="py-2.5 px-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg glass-panel-subtle flex items-center justify-center text-slate-700 dark:text-neutral-300">
                    <Hash className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-neutral-400">Reference / UTR</div>
                    <div className="text-xs font-mono text-slate-800 dark:text-neutral-200">{referenceNumber}</div>
                  </div>
                </div>
              </div>
            )}

            {/* UPI ID */}
            {upiId && (
              <div className="py-2.5 px-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg glass-panel-subtle flex items-center justify-center text-slate-700 dark:text-neutral-300">
                    <AtSign className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-neutral-400">Merchant UPI ID</div>
                    <div className="text-xs font-mono text-slate-800 dark:text-neutral-200">{upiId}</div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* DIRECTION CONFIRMATION — expense / income / transfer.
              Preselected from actor evidence; user is the authority. */}
          <div role="radiogroup" aria-label="Transaction direction" className="grid grid-cols-3 gap-2">
            {(['expense', 'income', 'transfer'] as TransactionType[]).map((opt) => (
              <button
                key={opt}
                type="button"
                role="radio"
                aria-checked={type === opt}
                onClick={() => {
                  triggerHaptic('selection');
                  setType(opt);
                }}
                className={`py-2.5 min-h-[44px] rounded-2xl text-xs font-bold capitalize border transition-colors cursor-pointer ${
                  type === opt
                    ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] border-transparent'
                    : 'bg-[var(--bg-surface-1)] text-slate-600 dark:text-neutral-300 border-[var(--border-glass)]'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>

          {/* CONFIRMATION ACTION BUTTON (Visually Dominant, sticky) */}
          <SheetCTA>
            <div className="space-y-2">
            <button
              type="button"
              disabled={isSaving || amount <= 0 || !merchant.trim()}
              onClick={handleConfirm}
              className="w-full py-3.5 px-4 min-h-[52px] rounded-2xl bg-[var(--text-primary)] text-[var(--bg-canvas)] font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-transform cursor-pointer active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSaving ? (
                <span>{t('saving')}</span>
              ) : (
                <>
                  <Check className="w-4 h-4 stroke-[2.5]" />
                  <span>Save Transaction</span>
                </>
              )}
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setIsEditingAmount(true);
                }}
                className="py-2.5 min-h-[44px] rounded-2xl text-xs font-semibold text-slate-600 dark:text-neutral-300 active:bg-[var(--bg-surface-2)] transition-colors cursor-pointer"
              >
                Edit details
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  clear();
                }}
                className="py-2.5 min-h-[44px] rounded-2xl text-xs font-semibold text-slate-600 dark:text-neutral-300 active:bg-[var(--bg-surface-2)] transition-colors cursor-pointer"
              >
                Rescan / Discard
              </button>
            </div>
          </div>
          </SheetCTA>
        </div>
      </BottomSheet>

      {/* Linked Selection Sheets */}
      <CategoryPickerSheet
        isOpen={isCategorySheetOpen}
        onClose={() => setIsCategorySheetOpen(false)}
        selectedCategoryId={categoryId}
        selectedSubcategory={subcategoryId}
        onSelect={(catId, subcat) => {
          setCategoryId(catId);
          setSubcategoryId(subcat);
        }}
      />

      <AccountPickerSheet
        isOpen={isAccountSheetOpen}
        onClose={() => setIsAccountSheetOpen(false)}
        selectedAccountId={accountId}
        onSelect={(accId) => setAccountId(accId)}
      />

      <PaymentMethodSheet
        isOpen={isMethodSheetOpen}
        onClose={() => setIsMethodSheetOpen(false)}
        selectedMethod={paymentMethod}
        onSelect={(m) => setPaymentMethod(m)}
      />

      <DatePickerSheet
        isOpen={isDateSheetOpen}
        onClose={() => setIsDateSheetOpen(false)}
        selectedDate={date}
        selectedTime={time}
        onSelect={(d, t) => {
          setDate(d);
          setTime(t);
        }}
      />
    </>
  );
};
