import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Tag,
  CreditCard,
  Wallet,
  Calendar,
  Clock,
  Sparkles,
  ArrowRight,
  TrendingDown,
  TrendingUp,
  ArrowLeftRight,
  Users,
} from 'lucide-react';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useToastStore } from '../../store/useToastStore';
import { PaymentMethod, TransactionType } from '../../types';
import { BottomSheet } from '../ui/BottomSheet';
import { CategoryPickerSheet } from '../selectors/CategoryPickerSheet';
import { AccountPickerSheet } from '../selectors/AccountPickerSheet';
import { PaymentMethodSheet } from '../selectors/PaymentMethodSheet';
import { DatePickerSheet } from '../selectors/DatePickerSheet';
import { SplitBillSheet } from './SplitBillSheet';
import { formatINR, formatDate, formatTime } from '../../utils/formatters';
import { triggerHaptic } from '../../utils/haptics';
import { dbQueries } from '../../database/queries';

interface ManualAddModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialType?: TransactionType;
}

export const ManualAddModal: React.FC<ManualAddModalProps> = ({
  isOpen,
  onClose,
  initialType = 'expense',
}) => {
  const { categories, accounts, transactions, addTransaction } = useTransactionStore();
  const { showToast } = useToastStore();

  const [type, setType] = useState<TransactionType>(initialType);
  const [amount, setAmount] = useState<string>('');
  const [merchant, setMerchant] = useState<string>('');
  const [categoryId, setCategoryId] = useState<string>('cat_food');
  const [accountId, setAccountId] = useState<string>(accounts[0]?.id || 'acc_hdfc');
  const [toAccountId, setToAccountId] = useState<string>(accounts[1]?.id || 'acc_icici_cc');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [date, setDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [time, setTime] = useState<string>(
    `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`
  );
  const [notes, setNotes] = useState<string>('');
  const [referenceNumber, setReferenceNumber] = useState<string>('');
  const [showMoreDetails, setShowMoreDetails] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState(false);

  // Sub-selector sheets
  const [isCategorySheetOpen, setIsCategorySheetOpen] = useState(false);
  const [isAccountSheetOpen, setIsAccountSheetOpen] = useState(false);
  const [isToAccountSheetOpen, setIsToAccountSheetOpen] = useState(false);
  const [isMethodSheetOpen, setIsMethodSheetOpen] = useState(false);
  const [isDateSheetOpen, setIsDateSheetOpen] = useState(false);
  const [isSplitBillSheetOpen, setIsSplitBillSheetOpen] = useState(false);

  const amountInputRef = useRef<HTMLInputElement>(null);
  const merchantInputRef = useRef<HTMLInputElement>(null);

  // Quick contextual suggestions map
  const merchantSuggestions: Record<
    string,
    { categoryId: string; payment: PaymentMethod; label: string }
  > = {
    swiggy: { categoryId: 'cat_food', payment: 'UPI', label: 'Food · UPI' },
    zomato: { categoryId: 'cat_food', payment: 'UPI', label: 'Food · UPI' },
    blinkit: { categoryId: 'cat_groceries', payment: 'UPI', label: 'Groceries · UPI' },
    zepto: { categoryId: 'cat_groceries', payment: 'UPI', label: 'Groceries · UPI' },
    instamart: { categoryId: 'cat_groceries', payment: 'UPI', label: 'Groceries · UPI' },
    uber: { categoryId: 'cat_transport', payment: 'UPI', label: 'Transport · UPI' },
    ola: { categoryId: 'cat_transport', payment: 'UPI', label: 'Transport · UPI' },
    amazon: { categoryId: 'cat_shopping', payment: 'Card', label: 'Shopping · Card' },
    flipkart: { categoryId: 'cat_shopping', payment: 'Card', label: 'Shopping · Card' },
    airtel: { categoryId: 'cat_bills', payment: 'UPI', label: 'Bills · UPI' },
    jio: { categoryId: 'cat_bills', payment: 'UPI', label: 'Bills · UPI' },
    starbucks: { categoryId: 'cat_food', payment: 'Card', label: 'Coffee · Card' },
    salary: { categoryId: 'cat_salary', payment: 'Bank', label: 'Salary · Bank' },
    freelance: { categoryId: 'cat_freelance', payment: 'Bank', label: 'Freelance · Bank' },
  };

  // Recent merchants from local user history
  const recentMerchants = useMemo(() => {
    if (type === 'income') {
      return ['Salary', 'Freelance Project', 'Consulting', 'Dividend', 'Refund'];
    }
    const seen = new Set<string>();
    const list: string[] = [];
    for (const t of transactions || []) {
      if (t && t.type === 'expense' && t.merchant && !seen.has(t.merchant.toLowerCase())) {
        seen.add(t.merchant.toLowerCase());
        list.push(t.merchant);
        if (list.length >= 6) break;
      }
    }
    if (list.length === 0) {
      return ['Swiggy', 'Zomato', 'Blinkit', 'Uber', 'Amazon', 'Airtel'];
    }
    return list;
  }, [transactions, type]);

  useEffect(() => {
    if (isOpen) {
      setType(initialType);
      setAmount('');
      setMerchant('');
      setDate(new Date().toISOString().split('T')[0]);
      setTime(
        `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`
      );
      setNotes('');
      setReferenceNumber('');
      setShowMoreDetails(false);
      setPaymentMethod(initialType === 'income' ? 'Bank' : 'UPI');
      setCategoryId(initialType === 'income' ? 'cat_salary' : 'cat_food');

      setTimeout(() => {
        amountInputRef.current?.focus();
      }, 100);
    }
  }, [isOpen, initialType]);

  // Learned category and suggested context lookup
  const handleMerchantChange = async (val: string) => {
    setMerchant(val);
    const key = val.trim().toLowerCase();
    if (!key) return;

    if (merchantSuggestions[key]) {
      setCategoryId(merchantSuggestions[key].categoryId);
      setPaymentMethod(merchantSuggestions[key].payment);
      return;
    }

    const learned = await dbQueries.getLearnedCategory(val.trim());
    if (learned) {
      setCategoryId(learned);
    }
  };

  const handleSelectRecentMerchant = async (name: string) => {
    triggerHaptic('selection');
    setMerchant(name);
    const key = name.trim().toLowerCase();
    if (merchantSuggestions[key]) {
      setCategoryId(merchantSuggestions[key].categoryId);
      setPaymentMethod(merchantSuggestions[key].payment);
    } else {
      const learned = await dbQueries.getLearnedCategory(name);
      if (learned) {
        setCategoryId(learned);
      }
    }
  };

  const addQuickAmount = (delta: number) => {
    triggerHaptic('light');
    const current = parseFloat(amount) || 0;
    setAmount(String(current + delta));
  };

  const selectedCategory = categories.find((c) => c.id === categoryId);
  const selectedAccount = accounts.find((a) => a.id === accountId);
  const selectedToAccount = accounts.find((a) => a.id === toAccountId);

  const numAmount = parseFloat(amount) || 0;
  const isTransferValid = type === 'transfer' ? accountId !== toAccountId : true;
  const isFormValid = numAmount > 0 && isTransferValid && (type === 'transfer' || merchant.trim().length > 0);

  // Active contextual suggestion hint
  const activeSuggestion = useMemo(() => {
    const key = merchant.trim().toLowerCase();
    return merchantSuggestions[key] || null;
  }, [merchant]);

  const handleSave = async () => {
    if (type === 'transfer' && accountId === toAccountId) {
      triggerHaptic('error');
      showToast('Source and destination accounts must be different');
      return;
    }

    if (!isFormValid || isSaving) {
      if (!isFormValid) {
        triggerHaptic('error');
        showToast('Please enter an amount and merchant');
      }
      return;
    }

    try {
      setIsSaving(true);
      triggerHaptic('success');
      const finalMerchant =
        type === 'transfer'
          ? `Transfer to ${selectedToAccount?.name || 'Account'}`
          : merchant.trim();

      await addTransaction({
        amount: numAmount,
        type,
        merchant: finalMerchant,
        categoryId: type === 'transfer' ? 'cat_transfer' : categoryId,
        accountId,
        toAccountId: type === 'transfer' ? toAccountId : undefined,
        paymentMethod,
        date,
        time,
        timestamp: new Date(`${date}T${time}:00`).getTime() || Date.now(),
        notes: notes.trim() || undefined,
        referenceNumber: referenceNumber.trim() || undefined,
        source: 'manual',
      });

      const feedbackAmount =
        type === 'income'
          ? `+${formatINR(numAmount)}`
          : type === 'transfer'
          ? `${formatINR(numAmount)}`
          : `−${formatINR(numAmount)}`;

      showToast(`Saved · ${finalMerchant} · ${feedbackAmount}`);
      onClose();
    } catch {
      showToast('Failed to record transaction');
    } finally {
      setIsSaving(false);
    }
  };

  const formattedDateLabel = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    const yesterdayDate = new Date();
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yesterdayStr = yesterdayDate.toISOString().split('T')[0];

    if (date === todayStr) return 'Today';
    if (date === yesterdayStr) return 'Yesterday';
    return formatDate(date);
  }, [date]);

  return (
    <>
      <BottomSheet
        isOpen={isOpen}
        onClose={onClose}
        title={type === 'expense' ? 'Expense' : type === 'income' ? 'Income' : 'Transfer'}
        subtitle={
          type === 'expense'
            ? 'Record what you spent'
            : type === 'income'
            ? 'Log incoming payment'
            : 'Move funds between accounts'
        }
      >
        <div className="space-y-4 pb-4">
          {/* Spatial Type Switcher */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl glass-card">
            {(['expense', 'income', 'transfer'] as TransactionType[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setType(t);
                  if (t === 'income') setCategoryId('cat_salary');
                  else if (t === 'expense') setCategoryId('cat_food');
                }}
                className={`py-2 min-h-[44px] rounded-xl text-xs font-bold capitalize transition-colors cursor-pointer ${
                  type === t
                    ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] shadow-xs'
                    : 'text-slate-500 dark:text-neutral-400'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {/* 1. HERO AMOUNT INPUT OBJECT */}
          <div className="text-center py-3 space-y-2 nyx-hero-card rounded-3xl p-5 relative overflow-hidden">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-neutral-400">
              Amount
            </div>
            <div className="flex items-center justify-center gap-1">
              <span className="text-3xl sm:text-4xl font-bold font-mono text-slate-400 dark:text-neutral-500">
                ₹
              </span>
              <input
                ref={amountInputRef}
                type="text"
                inputMode="decimal"
                enterKeyHint="next"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoFocus
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                aria-label="Amount"
                className="w-48 sm:w-64 text-5xl font-bold font-mono tabular-nums text-center text-slate-900 dark:text-white bg-transparent focus:outline-none placeholder:text-slate-300 dark:placeholder:text-neutral-700"
              />
            </div>

            {/* Quick denomination chips */}
            <div className="flex items-center justify-center gap-1.5 pt-1">
              {[100, 500, 1000, 2000].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => addQuickAmount(d)}
                  className="px-3 py-1 min-h-[44px] rounded-xl glass-panel-subtle text-[11px] font-mono font-semibold text-slate-700 dark:text-neutral-300 transition-colors cursor-pointer"
                >
                  +{d}
                </button>
              ))}
            </div>
          </div>

          {/* 2. WHAT WAS IT? (MERCHANT & CONTEXTUAL SUGGESTIONS) */}
          {type !== 'transfer' ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <label className="text-xs font-bold text-slate-900 dark:text-neutral-200">
                  What was it?
                </label>
                {activeSuggestion && (
                  <span className="text-[11px] font-medium text-[var(--color-accent)] flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    Suggested: {activeSuggestion.label}
                  </span>
                )}
              </div>
              <input
                ref={merchantInputRef}
                type="text"
                value={merchant}
                onChange={(e) => handleMerchantChange(e.target.value)}
                autoComplete="off"
                autoCapitalize="words"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="next"
                aria-label="Merchant or source"
                placeholder={type === 'income' ? 'Source (e.g. Salary, Client payout...)' : 'Merchant (e.g. Swiggy, Uber, Groceries...)'}
                className="w-full px-4 py-3 rounded-2xl bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] text-xs sm:text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-slate-400 dark:focus:border-white/25 placeholder:text-slate-400 dark:placeholder:text-neutral-500"
              />

              {/* Instant Recent Merchant Suggestions */}
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {recentMerchants.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleSelectRecentMerchant(m)}
                    className="px-3 py-1 min-h-[44px] rounded-xl bg-slate-100 dark:bg-white/[0.04] text-xs font-semibold text-slate-700 dark:text-neutral-300 border border-slate-200/60 dark:border-white/[0.06] transition-colors cursor-pointer"
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            /* TRANSFER DUAL ACCOUNT SELECTOR */
            <div className="grid grid-cols-2 gap-2.5 p-3 rounded-2xl glass-card">
              <button
                type="button"
                onClick={() => setIsAccountSheetOpen(true)}
                className="p-3 rounded-xl bg-slate-100 dark:bg-white/[0.04] text-left active:scale-[0.98] transition-transform cursor-pointer"
              >
                <div className="text-[10px] text-slate-400 dark:text-neutral-400 font-medium">From Account</div>
                <div className="text-xs font-bold text-slate-900 dark:text-neutral-100 truncate mt-0.5">
                  {selectedAccount?.name || 'Select Account'}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-neutral-400 font-mono mt-0.5">
                  {formatINR(selectedAccount?.balance || 0)}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setIsToAccountSheetOpen(true)}
                className="p-3 rounded-xl bg-slate-100 dark:bg-white/[0.04] text-left active:scale-[0.98] transition-transform cursor-pointer"
              >
                <div className="text-[10px] text-slate-400 dark:text-neutral-400 font-medium">To Account</div>
                <div className="text-xs font-bold text-slate-900 dark:text-neutral-100 truncate mt-0.5">
                  {selectedToAccount?.name || 'Select Account'}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-neutral-400 font-mono mt-0.5">
                  {formatINR(selectedToAccount?.balance || 0)}
                </div>
              </button>
            </div>
          )}

          {/* 3. PRIMARY METADATA SELECTORS */}
          <div className="p-3.5 rounded-2xl glass-card space-y-2">
            <div className="flex items-center justify-between text-[11px] text-slate-400 dark:text-neutral-400 font-bold uppercase tracking-wider">
              <span>Attributes</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-normal">Context</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {/* Category selector */}
              {type !== 'transfer' && (
                <button
                  type="button"
                  onClick={() => setIsCategorySheetOpen(true)}
                  className="p-2.5 rounded-xl bg-slate-100 dark:bg-white/[0.04] text-left active:scale-[0.98] transition-transform cursor-pointer"
                >
                  <div className="text-[10px] text-slate-400 dark:text-neutral-400 font-medium">Category</div>
                  <div className="text-xs font-bold text-slate-900 dark:text-neutral-100 truncate mt-0.5">
                    {selectedCategory?.name || 'Select category'}
                  </div>
                </button>
              )}

              {/* Payment Method selector */}
              <button
                type="button"
                onClick={() => setIsMethodSheetOpen(true)}
                className="p-2.5 rounded-xl bg-slate-100 dark:bg-white/[0.04] text-left active:scale-[0.98] transition-transform cursor-pointer"
              >
                <div className="text-[10px] text-slate-400 dark:text-neutral-400 font-medium">Payment</div>
                <div className="text-xs font-bold text-slate-900 dark:text-neutral-100 truncate mt-0.5">
                  {paymentMethod}
                </div>
              </button>

              {/* Account selector (for non-transfer) */}
              {type !== 'transfer' && (
                <button
                  type="button"
                  onClick={() => setIsAccountSheetOpen(true)}
                  className="p-2.5 rounded-xl bg-slate-100 dark:bg-white/[0.04] text-left hover:bg-slate-200/80 dark:hover:bg-white/[0.08] transition-colors cursor-pointer col-span-2 sm:col-span-1"
                >
                  <div className="text-[10px] text-slate-400 dark:text-neutral-400 font-medium">Account</div>
                  <div className="text-xs font-bold text-slate-900 dark:text-neutral-100 truncate mt-0.5">
                    {selectedAccount?.name || 'Account'}
                  </div>
                </button>
              )}

              {/* Date & Time Selector Button */}
              <button
                type="button"
                onClick={() => setIsDateSheetOpen(true)}
                className="p-2.5 rounded-xl bg-slate-100 dark:bg-white/[0.04] text-left active:scale-[0.98] transition-transform cursor-pointer"
              >
                <div className="text-[10px] text-slate-400 dark:text-neutral-400 font-medium">When</div>
                <div className="text-xs font-bold text-slate-900 dark:text-neutral-100 truncate mt-0.5">
                  {formattedDateLabel} · {formatTime(time)}
                </div>
              </button>
            </div>
          </div>

          {/* 4. PROGRESSIVE DISCLOSURE: MORE DETAILS */}
          <div>
            <button
              type="button"
              onClick={() => setShowMoreDetails(!showMoreDetails)}
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-neutral-400 cursor-pointer px-1 py-1 min-h-[44px]"
            >
              <span>{showMoreDetails ? 'Fewer details' : 'More details'}</span>
              {showMoreDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            <AnimatePresence>
              {showMoreDetails && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="space-y-3 pt-2 overflow-hidden"
                >
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 dark:text-neutral-300 block mb-1">
                      Notes
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      autoComplete="on"
                      autoCapitalize="sentences"
                      autoCorrect="on"
                      spellCheck
                      enterKeyHint="done"
                      placeholder="Dinner with team, groceries..."
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] text-xs text-slate-900 dark:text-neutral-100 placeholder:text-slate-400"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 dark:text-neutral-300 block mb-1">
                      Reference / UTR ID
                    </label>
                    <input
                      type="text"
                      value={referenceNumber}
                      onChange={(e) => setReferenceNumber(e.target.value)}
                      placeholder="e.g. 41234902192"
                      autoCapitalize="characters"
                      autoCorrect={false}
                      spellCheck={false}
                      autoComplete="off"
                      inputMode="numeric"
                      enterKeyHint="done"
                      aria-label="Reference or UTR ID"
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] text-xs font-mono text-slate-900 dark:text-neutral-100 placeholder:text-slate-400"
                    />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* 5. SPLIT BILL ACTION */}
          {type === 'expense' && (
            <div className="pt-1 pb-2">
              <button
                type="button"
                onClick={() => {
                  if (numAmount <= 0) {
                    showToast('Enter an amount first');
                    return;
                  }
                  setIsSplitBillSheetOpen(true);
                }}
                className="w-full py-2.5 min-h-[44px] rounded-xl glass-panel-subtle text-slate-800 dark:text-neutral-200 font-semibold text-xs flex items-center justify-center gap-2 border border-slate-200/60 dark:border-white/5 cursor-pointer active:scale-[0.98] transition-transform"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Split with friends</span>
              </button>
            </div>
          )}

          {/* 6. PRIMARY SAVE ACTION — sticky bottom, keyboard-aware via BottomSheet inset */}
          <div className="sticky bottom-0 -mx-1 px-1 pt-2 pb-safe bg-[var(--bg-surface-1)]/95 backdrop-blur border-t border-[var(--border-subtle)]">
            <button
              type="button"
              disabled={!isFormValid || isSaving}
              onClick={handleSave}
              className="w-full py-3.5 min-h-[52px] rounded-2xl bg-[var(--text-primary)] text-[var(--bg-canvas)] font-bold text-xs flex items-center justify-center gap-2 shadow-lg disabled:opacity-40 cursor-pointer active:scale-[0.99] transition-transform"
            >
              {isSaving ? (
                <span>Recording...</span>
              ) : (
                <>
                  <span>
                    Save {type === 'expense' ? 'expense' : type === 'income' ? 'income' : 'transfer'}
                  </span>
                  <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                </>
              )}
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* Sub-sheets */}
      <CategoryPickerSheet
        isOpen={isCategorySheetOpen}
        onClose={() => setIsCategorySheetOpen(false)}
        selectedCategoryId={categoryId}
        onSelect={(catId) => setCategoryId(catId)}
        type={type === 'income' ? 'income' : 'expense'}
      />

      <PaymentMethodSheet
        isOpen={isMethodSheetOpen}
        onClose={() => setIsMethodSheetOpen(false)}
        selectedMethod={paymentMethod}
        onSelect={(m) => setPaymentMethod(m)}
      />

      <AccountPickerSheet
        isOpen={isAccountSheetOpen}
        onClose={() => setIsAccountSheetOpen(false)}
        selectedAccountId={accountId}
        onSelect={(accId) => setAccountId(accId)}
        title={type === 'transfer' ? 'Select source account' : 'Select account'}
      />

      <AccountPickerSheet
        isOpen={isToAccountSheetOpen}
        onClose={() => setIsToAccountSheetOpen(false)}
        selectedAccountId={toAccountId}
        onSelect={(accId) => setToAccountId(accId)}
        title="Select destination account"
      />

      <DatePickerSheet
        isOpen={isDateSheetOpen}
        onClose={() => setIsDateSheetOpen(false)}
        selectedDate={date}
        selectedTime={time}
        onSelect={(newDate, newTime) => {
          setDate(newDate);
          if (newTime) setTime(newTime);
        }}
      />

      <SplitBillSheet
        isOpen={isSplitBillSheetOpen}
        onClose={() => setIsSplitBillSheetOpen(false)}
        totalAmount={numAmount}
        onConfirm={(participants) => {
          // Format split notes
          const splitNotes = participants.map(p => `${p.name}: ${formatINR(p.amount)}`).join(', ');
          setNotes(prev => prev ? `${prev} | Split: ${splitNotes}` : `Split: ${splitNotes}`);
          showToast('Split applied to notes');
        }}
      />
    </>
  );
};
