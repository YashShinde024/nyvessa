import React, { useState } from 'react';
import { Building, Smartphone, CreditCard, Wallet, ShieldCheck, Plus, Edit2, Check, X, Trash2, PowerOff } from 'lucide-react';
import { BottomSheet } from '../ui/BottomSheet';
import { NyvessaSection } from '../ui/primitives';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useToastStore } from '../../store/useToastStore';
import { formatINR, maskSensitive } from '../../utils/formatters';
import { triggerHaptic } from '../../utils/haptics';
import { Account, AccountType } from '../../types';

interface AccountsOverviewSheetProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AccountsOverviewSheet: React.FC<AccountsOverviewSheetProps> = ({
  isOpen,
  onClose,
}) => {
  const { accounts, addAccount, updateAccount, deactivateAccount } = useTransactionStore();
  const { showToast } = useToastStore();

  const [isAddingAccount, setIsAddingAccount] = useState(false);
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);

  // Form State
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('bank');
  const [bankName, setBankName] = useState('');
  const [initialBalance, setInitialBalance] = useState('');
  const [maskedIdentifier, setMaskedIdentifier] = useState('');

  const totalBalance = accounts.filter((a) => a.isActive !== false).reduce((sum, a) => sum + a.balance, 0);

  const resetForm = () => {
    setName('');
    setType('bank');
    setBankName('');
    setInitialBalance('');
    setMaskedIdentifier('');
    setIsAddingAccount(false);
    setEditingAccountId(null);
  };

  const handleStartEdit = (acc: Account) => {
    triggerHaptic('selection');
    setEditingAccountId(acc.id);
    setName(acc.name);
    setType(acc.type || 'bank');
    setBankName(acc.bankName || '');
    setInitialBalance(String(acc.balance || 0));
    setMaskedIdentifier(acc.maskedIdentifier || acc.accountNumberMask || '');
    setIsAddingAccount(true);
  };

  const handleSaveAccount = async () => {
    if (!name.trim()) {
      showToast('Please enter an account name');
      return;
    }

    const parsedBalance = parseFloat(initialBalance);
    const validBalance = !isNaN(parsedBalance) ? parsedBalance : 0;

    try {
      if (editingAccountId) {
        await updateAccount(editingAccountId, {
          name: name.trim(),
          type,
          bankName: bankName.trim() || undefined,
          initialBalance: validBalance,
          maskedIdentifier: maskedIdentifier.trim() || undefined,
        });
        showToast('Account updated');
      } else {
        await addAccount({
          name: name.trim(),
          type,
          bankName: bankName.trim() || undefined,
          balance: validBalance,
          initialBalance: validBalance,
          currency: 'INR',
          maskedIdentifier: maskedIdentifier.trim() || undefined,
          isActive: true,
        });
        showToast('Account created');
      }
      triggerHaptic('success');
      resetForm();
    } catch {
      triggerHaptic('error');
      showToast('Failed to save account');
    }
  };

  const handleDeactivate = async (id: string) => {
    triggerHaptic('medium');
    try {
      await deactivateAccount(id);
      showToast('Account deactivated');
      resetForm();
    } catch {
      showToast('Failed to deactivate account');
    }
  };

  const getAccountIcon = (accType?: string) => {
    switch (accType) {
      case 'upi':
        return <Smartphone className="w-4 h-4 text-emerald-400" />;
      case 'bank':
        return <Building className="w-4 h-4 text-blue-400" />;
      case 'card':
        return <CreditCard className="w-4 h-4 text-indigo-400" />;
      default:
        return <Wallet className="w-4 h-4 text-neutral-400" />;
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={() => {
        resetForm();
        onClose();
      }}
      title="Accounts & Wallets"
      subtitle="Manage your linked bank accounts and wallets"
    >
      <div className="space-y-4">
        {/* Total Header */}
        <div className="p-4 glass-card rounded-2xl text-center space-y-1">
          <div className="text-xs text-slate-500 dark:text-neutral-400 font-medium">Total Liquid Net Worth</div>
          <div className="text-3xl font-bold font-mono text-slate-900 dark:text-neutral-100 tabular-nums">
            {formatINR(totalBalance)}
          </div>
          <div className="text-[11px] text-slate-400 dark:text-neutral-500 flex items-center justify-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
            <span>Stored locally in SQLite on this device</span>
          </div>
        </div>

        {/* Add / Edit Form Modal Segment */}
        {isAddingAccount ? (
          <div className="p-4 glass-card rounded-2xl space-y-3 border border-[var(--color-accent)]/30 animate-in fade-in duration-200">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-slate-900 dark:text-neutral-100">
                {editingAccountId ? 'Edit Account' : 'Add New Account'}
              </div>
              <button
                type="button"
                onClick={resetForm}
                className="p-1 min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div>
                <label className="text-[11px] font-medium text-slate-400 dark:text-neutral-500">Account Name</label>
                <input
                  type="text"
                  placeholder="e.g. HDFC Salary, Cash, Amex Card"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full mt-1 glass-panel-subtle rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-[var(--color-accent)]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-medium text-slate-400 dark:text-neutral-500">Account Type</label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as AccountType)}
                    className="w-full mt-1 glass-panel-subtle rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-neutral-100 focus:outline-none"
                  >
                    <option value="bank">Bank Account</option>
                    <option value="upi">UPI Wallet</option>
                    <option value="card">Credit / Debit Card</option>
                    <option value="cash">Cash / Physical</option>
                    <option value="savings">Savings</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-medium text-slate-400 dark:text-neutral-500">Starting Balance (₹)</label>
                  <input
                    type="number"
                    placeholder="0"
                    value={initialBalance}
                    onChange={(e) => setInitialBalance(e.target.value)}
                    className="w-full mt-1 glass-panel-subtle rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-[var(--color-accent)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-medium text-slate-400 dark:text-neutral-500">Bank / Provider</label>
                  <input
                    type="text"
                    placeholder="e.g. HDFC Bank, GPay"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    className="w-full mt-1 glass-panel-subtle rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-neutral-100 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-medium text-slate-400 dark:text-neutral-500">Account Last 4</label>
                  <input
                    type="text"
                    placeholder="e.g. 4829"
                    maxLength={4}
                    value={maskedIdentifier}
                    onChange={(e) => setMaskedIdentifier(e.target.value)}
                    className="w-full mt-1 glass-panel-subtle rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-neutral-100 focus:outline-none"
                  />
                </div>
              </div>

              <div className="sticky bottom-0 -mx-5 px-5 pt-2 pb-safe bg-gradient-to-t from-[var(--bg-canvas)] via-[var(--bg-canvas)]/95 to-transparent flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveAccount}
                  className="flex-1 py-2 px-4 min-h-[44px] rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shadow-sm active:scale-[0.99] transition-transform"
                >
                  <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>{editingAccountId ? 'Save Changes' : 'Create Account'}</span>
                </button>

                {editingAccountId && (
                  <button
                    type="button"
                    onClick={() => handleDeactivate(editingAccountId)}
                    className="py-2 px-3 min-h-[44px] rounded-xl bg-rose-500/10 text-rose-500 text-xs font-semibold flex items-center gap-1 cursor-pointer active:scale-[0.99] transition-transform"
                    title="Deactivate Account"
                  >
                    <PowerOff className="w-3.5 h-3.5" />
                    <span>Deactivate</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setIsAddingAccount(true);
            }}
            className="w-full py-2.5 px-3 min-h-[44px] rounded-xl glass-panel-subtle border border-dashed border-slate-300 dark:border-white/10 flex items-center justify-center gap-2 text-xs font-semibold text-slate-700 dark:text-neutral-300 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4 text-[var(--color-accent)]" />
            <span>Add New Bank or Wallet</span>
          </button>
        )}

        {/* Accounts List */}
        <NyvessaSection title={`Linked Accounts (${(accounts || []).length})`}>

          <div className="space-y-1.5 divide-y divide-slate-100 dark:divide-white/[0.04]">
            {(accounts || []).map((acc) => {
              if (!acc) return null;
              return (
                <div
                  key={acc.id}
                  onClick={() => handleStartEdit(acc)}
                  className="py-3 px-3 min-h-[60px] rounded-xl glass-panel-subtle flex items-center justify-between cursor-pointer active:scale-[0.99] transition-transform"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-white/[0.04] flex items-center justify-center shrink-0">
                      {getAccountIcon(acc.type || 'bank')}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-slate-900 dark:text-neutral-200">{acc.name}</span>
                        {!acc.isActive && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 font-semibold">
                            Inactive
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-neutral-500 font-mono mt-0.5">
                        {acc.accountNumberMask
                          ? maskSensitive(acc.accountNumberMask)
                          : acc.bankName || (acc.type ? acc.type.toUpperCase() : 'WALLET')}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <div className="text-right">
                      <div className="text-xs font-bold font-mono text-slate-900 dark:text-neutral-100 tabular-nums">
                        {formatINR(acc.balance || 0)}
                      </div>
                      <div className="text-[10px] text-slate-400 dark:text-neutral-500 capitalize">{acc.type || 'account'}</div>
                    </div>
                    <Edit2 className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-600" />
                  </div>
                </div>
              );
            })}
          </div>
        </NyvessaSection>
      </div>
    </BottomSheet>
  );
};
