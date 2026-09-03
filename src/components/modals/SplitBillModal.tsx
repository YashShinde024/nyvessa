import React, { useMemo, useState } from 'react';
import { Minus, Plus, ReceiptText, Users, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useAppStore } from '../../store/useAppStore';
import { useToastStore } from '../../store/useToastStore';
import { triggerHaptic } from '../../utils/haptics';
import { useTranslation } from '../../i18n/useTranslation';

type SplitMode = 'equal' | 'amount' | 'percentage';

interface Props { isOpen: boolean; onClose: () => void; }

const today = () => new Date().toISOString().slice(0, 10);

export const SplitBillModal: React.FC<Props> = ({ isOpen, onClose }) => {
  const { t } = useTranslation();
  const { accounts, categories, addTransaction } = useTransactionStore();
  const { settings } = useAppStore();
  const { showToast } = useToastStore();
  const [amount, setAmount] = useState('');
  const [merchant, setMerchant] = useState('');
  const [people, setPeople] = useState(2);
  const [names, setNames] = useState<string[]>(['You', 'Person 2']);
  const [mode, setMode] = useState<SplitMode>('equal');
  const [values, setValues] = useState<string[]>(['', '']);
  const [accountId, setAccountId] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const total = Number(amount) || 0;
  const allocations = useMemo(() => {
    if (!total) return names.map(() => 0);
    if (mode === 'equal') {
      const base = Math.floor((total * 100) / people) / 100;
      return names.map((_, i) => i === 0 ? Number((total - base * (people - 1)).toFixed(2)) : base);
    }
    return values.map((value) => mode === 'percentage' ? Math.max(0, ((total * (Number(value) || 0)) / 100).toFixed(2) as unknown as number) : Math.max(0, Number(value) || 0));
  }, [total, mode, names, people, values]);
  const allocated = allocations.reduce((sum, value) => sum + value, 0);
  const difference = Number((total - allocated).toFixed(2));
  const canSave = total > 0 && accountId && Math.abs(difference) < 0.01 && allocations[0] > 0 && allocations.every((a) => a >= 0) && !isSaving;

  if (!isOpen) return null;

  const changePeople = (next: number) => {
    const count = Math.max(2, Math.min(12, next));
    setPeople(count);
    setNames(Array.from({ length: count }, (_, i) => names[i] || (i === 0 ? 'You' : `Person ${i + 1}`)));
    setValues(Array.from({ length: count }, (_, i) => values[i] || ''));
    triggerHaptic('selection');
  };

  const save = async () => {
    if (!canSave) return;
    const expenseCategory = categories.find((category) => category.type === 'expense');
    if (!expenseCategory) return;
    setIsSaving(true);
    try {
      await addTransaction({
        amount: allocations[0], type: 'expense', merchant: merchant.trim() || 'Split bill',
        categoryId: expenseCategory.id, accountId, paymentMethod: 'Other', date: today(),
        time: new Date().toTimeString().slice(0, 5), timestamp: Date.now(), source: 'manual',
        notes: JSON.stringify({ kind: 'nyvessa_split_bill', total, mode, participants: names, allocations }),
        tags: ['split-bill'],
      });
      triggerHaptic('success');
      onClose();
    } catch (err: unknown) {
      triggerHaptic('error');
      showToast(err instanceof Error ? err.message : t('failedToSaveShare'), { type: 'error' });
    } finally { setIsSaving(false); }
  };

  return <div className="fixed inset-0 z-dialog bg-black/35 backdrop-blur-sm flex items-end sm:items-center justify-center" style={{ paddingTop: 'max(12px, var(--safe-top))', paddingBottom: 'max(12px, var(--safe-bottom))' }} role="dialog" aria-modal="true" aria-label="Split a bill">
    <motion.div initial={{ y: 28, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-t-[28px] sm:rounded-[28px] bg-[var(--bg-surface-elevated)] p-5 pb-8 shadow-2xl border border-[var(--border-glass)]">
      <div className="flex items-center justify-between mb-5"><div><p className="text-[11px] font-bold tracking-[.16em] uppercase text-[var(--color-accent)]">Nyvessa Capture</p><h2 className="text-xl font-bold">{t('splitBillTitle')}</h2></div><button onClick={onClose} className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/10" aria-label="Close split bill"><X className="w-5 h-5" /></button></div>
      <div className="nyvessa-wave-field rounded-3xl p-5 mb-5"><label className="text-xs font-semibold">{t('billAmount')}</label><div className="flex items-baseline gap-1 mt-1"><span className="text-xl text-[var(--text-secondary)]">{settings.currencySymbol || '₹'}</span><input inputMode="decimal" enterKeyHint="next" aria-label={t('billAmount')} value={amount} onChange={e => setAmount(e.target.value)} placeholder="0" className="w-full bg-transparent text-4xl font-bold tabular-nums outline-none" /></div><input value={merchant} onChange={e => setMerchant(e.target.value)} placeholder={t('billNamePlaceholder')} autoCapitalize="words" autoCorrect="on" spellCheck enterKeyHint="next" aria-label={t('billNamePlaceholder')} className="mt-3 w-full bg-transparent border-t border-[var(--border-subtle)] pt-3 text-sm outline-none" /></div>
      <div className="flex items-center justify-between mb-3"><div className="flex items-center gap-2"><Users className="w-4 h-4 text-[var(--color-accent)]"/><span className="text-sm font-semibold">{t('peopleLabel')}</span></div><div className="flex items-center gap-3"><button onClick={() => changePeople(people - 1)} aria-label="Remove person" className="flex min-h-[44px] min-w-[44px] items-center justify-center p-1.5 rounded-lg border border-[var(--border-glass)]"><Minus className="w-4 h-4"/></button><span className="font-bold tabular-nums">{people}</span><button onClick={() => changePeople(people + 1)} aria-label="Add person" className="flex min-h-[44px] min-w-[44px] items-center justify-center p-1.5 rounded-lg border border-[var(--border-glass)]"><Plus className="w-4 h-4"/></button></div></div>
      <div className="grid grid-cols-3 gap-2 mb-4">{(['equal','amount','percentage'] as SplitMode[]).map(item => <button key={item} onClick={() => { setMode(item); triggerHaptic('selection'); }} aria-pressed={mode === item} className={`rounded-xl py-2 min-h-[44px] text-xs font-semibold capitalize ${mode === item ? 'bg-[var(--color-accent)] text-[var(--color-accent-contrast)]' : 'glass-panel-subtle'}`}>{item === 'amount' ? t('splitCustom') : item === 'percentage' ? t('splitPercent') : t('splitEqual')}</button>)}</div>
      <div className="space-y-2">{names.map((name, index) => <div className="glass-panel-subtle p-3 flex items-center gap-3" key={index}><div className="w-8 h-8 rounded-full bg-[var(--color-accent-muted)] text-[var(--color-accent)] flex items-center justify-center text-xs font-bold">{name.slice(0,1)}</div><input value={name} disabled={index === 0} onChange={e => setNames(names.map((item, i) => i === index ? e.target.value : item))} autoCapitalize="words" enterKeyHint="next" aria-label={`Person ${index + 1} name`} className="min-w-0 flex-1 bg-transparent text-sm font-semibold outline-none disabled:opacity-100" />{mode === 'equal' ? <span className="text-sm font-bold tabular-nums">{settings.currencySymbol || '₹'}{allocations[index].toFixed(2)}</span> : <input inputMode="decimal" enterKeyHint="done" aria-label={mode === 'percentage' ? `Person ${index + 1} percentage` : `Person ${index + 1} amount`} value={values[index]} onChange={e => setValues(values.map((item, i) => i === index ? e.target.value : item))} placeholder={mode === 'percentage' ? '%' : '₹'} className="w-20 bg-transparent text-right text-sm font-bold outline-none" />}</div>)}</div>
      {mode === 'percentage' && <p className="mt-2 text-xs text-[var(--text-secondary)]">Percentages are converted from the bill total. Enter values that total 100.</p>}
      <div className={`mt-4 rounded-2xl p-3 text-sm ${Math.abs(difference) < .01 ? 'bg-[var(--color-accent-muted)]' : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'}`}><span className="font-semibold">{t('yourShare')}</span><span className="float-right font-bold tabular-nums">{settings.currencySymbol || '₹'}{allocations[0].toFixed(2)}</span><p className="text-xs mt-1 opacity-80">{Math.abs(difference) < .01 ? t('splitBalanced') : difference > 0 ? t('splitRemaining', { amount: `${settings.currencySymbol || '₹'}${Math.abs(difference).toFixed(2)}` }) : t('splitExcess', { amount: `${settings.currencySymbol || '₹'}${Math.abs(difference).toFixed(2)}` })}</p></div>
      <label className="block mt-4 text-xs font-semibold">{t('payFrom')}</label><select value={accountId} onChange={e => setAccountId(e.target.value)} className="mt-1 w-full rounded-xl bg-[var(--bg-surface-2)] p-3 text-sm outline-none border border-[var(--border-glass)]"><option value="">{t('selectAccount')}</option>{accounts.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}</select>{accounts.length === 0 && <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">{t('addAccountFirst')}</p>}
      <button disabled={!canSave} onClick={save} className="mt-5 w-full rounded-2xl bg-[var(--text-primary)] text-[var(--bg-canvas)] py-3.5 min-h-[52px] text-sm font-bold disabled:opacity-40 flex justify-center items-center gap-2"><ReceiptText className="w-4 h-4"/>{isSaving ? t('saving') : t('saveMyShare')}</button>
    </motion.div>
  </div>;
};
