import React, { useState } from 'react';
import { Building, Smartphone, CreditCard, Wallet, ShieldCheck, Plus, Edit2, Check, X, Trash2, PowerOff } from 'lucide-react';
import { BottomSheet } from '../ui/BottomSheet';
import { NumberMorph } from '../../styles/motionPrimitives';
import { typeRoles } from '../../styles/typography';
import { PremiumArtwork } from '../ui/PremiumArtwork';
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

  // Authoritative net-worth: integer paise only, never float balances.
  const totalBalancePaise = accounts
    .filter((a) => a.isActive !== false)
    .reduce(
      (sum, a) =>
        sum +
        (typeof a.balancePaise === 'number' && Number.isFinite(a.balancePaise)
          ? Math.round(a.balancePaise)
          : Math.round((a.balance || 0) * 100)),
      0
    );
  const totalBalance = totalBalancePaise / 100;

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
      <div className="space-y-5">
        {/* Landscape total — open, artwork breathing */}
        <div className="relative px-1 pt-1 text-center">
          <PremiumArtwork variant="account" animated={false} className="pointer-events-none absolute left-1/2 top-0 h-24 w-auto -translate-x-1/2 opacity-[0.14]" />
          <p className={`relative ${typeRoles.sectionHeading} text-[var(--text-tertiary)]`}>Total across accounts</p>
          <NumberMorph
            value={Math.round(totalBalance)}
            format={(v) => formatINR(Math.round(v))}
            className={`relative mt-1 block ${typeRoles.heroAmount} text-[var(--text-primary)]`}
            label={`Total balance ${formatINR(Math.round(totalBalance))}`}
          />
          <p className={`relative mt-1 flex items-center justify-center gap-1 ${typeRoles.caption} text-[var(--text-tertiary)]`}>
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" aria-hidden />
            Stored only on this device
          </p>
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

        {/* Account landscape — role, share, activity affordance */}
        <div className="space-y-1">
          <p className={`px-1 ${typeRoles.sectionHeading} text-[var(--text-secondary)]`}>
            Where your money lives ({(accounts || []).length})
          </p>
          <div className="space-y-2">
            {(accounts || []).map((acc) => {
              if (!acc) return null;
              const share = totalBalance > 0 ? Math.max(0, Math.min(1, (acc.balance || 0) / totalBalance)) : 0;
              return (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => handleStartEdit(acc)}
                  aria-label={`Edit ${acc.name}, balance ${formatINR(acc.balance || 0)}`}
                  className="block w-full rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-4 text-left active:scale-[0.99] transition-transform min-h-[76px]"
                >
                  <span className="flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--bg-surface-2)]" aria-hidden>
                      {getAccountIcon(acc.type || 'bank')}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-[15px] font-bold text-[var(--text-primary)]">{acc.name}</span>
                        {acc.isActive === false && (
                          <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-amber-600 dark:text-amber-400">
                            Inactive
                          </span>
                        )}
                      </span>
                      <span className="mt-0.5 block truncate font-mono text-[11px] text-[var(--text-tertiary)]">
                        {acc.accountNumberMask
                          ? maskSensitive(acc.accountNumberMask)
                          : acc.bankName || (acc.type ? acc.type.toUpperCase() : 'WALLET')}
                        {' '}· {(acc.type || 'account').toLowerCase()}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block tabular-nums text-[16px] font-bold text-[var(--text-primary)]">
                        {formatINR(acc.balance || 0)}
                      </span>
                      <span className="mt-0.5 block tabular-nums text-[11px] text-[var(--text-tertiary)]">
                        {Math.round(share * 100)}%
                      </span>
                    </span>
                  </span>
                  <span className="mt-2.5 block h-1 overflow-hidden rounded-full bg-[var(--bg-surface-3)]" aria-hidden>
                    <span className="block h-full rounded-full bg-[var(--color-accent)]" style={{ width: `${Math.max(2, share * 100)}%` }} />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </BottomSheet>
  );
};
