import React, { useState } from 'react';
import {
  Calendar,
  FileText,
  Download,
  Share2,
  ChevronRight,
  AlertCircle,
  Sparkles,
  Check,
} from 'lucide-react';
import { BottomSheet } from '../ui/BottomSheet';
import { SheetCTA } from '../ui/primitives';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useAppStore } from '../../store/useAppStore';
import { useToastStore } from '../../store/useToastStore';
import { PdfReportGenerator } from '../../services/pdfReportGenerator';
import { TransactionRepository } from '../../database/repositories/TransactionRepository';
import type { Transaction } from '../../types';
import { CoreCalculations } from '../../finance/calculations/coreCalculations';
import { formatCurrencyAmount } from '../../constants/currencies';
import { triggerHaptic } from '../../utils/haptics';
import { localDateISO } from '../../utils/dates';
import { useTranslation } from '../../i18n/useTranslation';

interface PdfReportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type PeriodChoice = 'this_week' | 'this_month' | 'last_month' | 'custom';

export const PdfReportModal: React.FC<PdfReportModalProps> = ({ isOpen, onClose }) => {
  const { t } = useTranslation();
  const ledgerRevision = useTransactionStore((s) => s.ledgerRevision);
  const { categories, accounts } = useTransactionStore();
  const { settings } = useAppStore();
  const { showToast } = useToastStore();

  const now = new Date();
  const todayStr = localDateISO(now);

  // Calculate default month start (local calendar — never UTC-shifted)
  const firstDayThisMonth = localDateISO(new Date(now.getFullYear(), now.getMonth(), 1));

  const [period, setPeriod] = useState<PeriodChoice>('this_month');
  const [startDate, setStartDate] = useState(firstDayThisMonth);
  const [endDate, setEndDate] = useState(todayStr);
  const [isGenerating, setIsGenerating] = useState(false);

  const handlePeriodChange = (choice: PeriodChoice) => {
    triggerHaptic('selection');
    setPeriod(choice);

    const curr = new Date();
    if (choice === 'this_week') {
      const day = curr.getDay() || 7; // 1 = Monday
      const monday = new Date(curr.getFullYear(), curr.getMonth(), curr.getDate() - day + 1);
      setStartDate(localDateISO(monday));
      setEndDate(localDateISO(curr));
    } else if (choice === 'this_month') {
      const firstDay = new Date(curr.getFullYear(), curr.getMonth(), 1);
      setStartDate(localDateISO(firstDay));
      setEndDate(localDateISO(curr));
    } else if (choice === 'last_month') {
      const firstDayLastMonth = new Date(curr.getFullYear(), curr.getMonth() - 1, 1);
      const lastDayLastMonth = new Date(curr.getFullYear(), curr.getMonth(), 0);
      setStartDate(localDateISO(firstDayLastMonth));
      setEndDate(localDateISO(lastDayLastMonth));
    }
  };

  const isRangeValid = startDate <= endDate;

  // Range-bounded preview (0.6.3): user-initiated export reads only the
  // selected window from the repository — never the global array.
  const [rangeTxs, setRangeTxs] = React.useState<Transaction[]>([]);
  React.useEffect(() => {
    if (!isOpen || !isRangeValid) return;
    let live = true;
    TransactionRepository.getTransactions({ startDate, endDate })
      .then((r) => live && setRangeTxs(r || []))
      .catch(() => live && setRangeTxs([]));
    return () => {
      live = false;
    };
  }, [isOpen, isRangeValid, startDate, endDate, ledgerRevision]);

  // Filter preview counts (v0.4: canonical paise math, never float).
  const matchingTxs = rangeTxs;
  const totalExpense = matchingTxs
    .filter((tx) => tx.type === 'expense')
    .reduce((sum, tx) => sum + CoreCalculations.txPaise(tx) / 100, 0);
  const totalIncome = matchingTxs
    .filter((tx) => tx.type === 'income')
    .reduce((sum, tx) => sum + CoreCalculations.txPaise(tx) / 100, 0);

  const getPeriodLabel = () => {
    if (period === 'this_week') return t('periodThisWeek');
    if (period === 'this_month') return t('periodThisMonth');
    if (period === 'last_month') return t('periodLastMonth');
    return `${startDate} — ${endDate}`;
  };

  const handleGenerate = async () => {
    if (!isRangeValid) {
      showToast(t('startDateBeforeEnd'));
      return;
    }

    triggerHaptic('medium');
    setIsGenerating(true);

    try {
      await PdfReportGenerator.exportReport({
        startDate,
        endDate,
        periodLabel: getPeriodLabel(),
        transactions: rangeTxs || [],
        categories: categories || [],
        accounts: accounts || [],
        currency: settings.currency || 'INR',
        userName: settings.userName,
        labels: {
          reportPreparedFor: t('reportPreparedFor'),
          reportConfidential: t('reportConfidential'),
          reportRange: t('reportRange'),
          reportTo: t('reportTo'),
          reportPeriod: t('reportPeriod'),
          reportGenerated: t('reportGenerated'),
          totalInflow: t('totalInflow'),
          totalOutflow: t('totalOutflow'),
          netFlow: t('netFlow'),
          categoryDistribution: t('categoryDistribution'),
          categories: t('categories'),
          topPayees: t('topPayees'),
          itemizedTransactions: t('itemizedTransactions'),
          entries: t('entries'),
          reportDate: t('reportDate'),
          reportMerchantDetails: t('reportMerchantDetails'),
          reportCategory: t('reportCategory'),
          reportType: t('reportType'),
          reportAmount: t('reportAmount'),
          noTransactionsInPeriod: t('noTransactionsInPeriod'),
          directTransfer: t('directTransfer'),
          reportGeneral: t('reportGeneral'),
          reportIncome: t('reportIncome'),
          reportExpense: t('reportExpense'),
          footerPrivateByDefault: t('footerPrivateByDefault'),
          footerGeneratedLocally: t('footerGeneratedLocally'),
        },
      });

      showToast(t('reportGeneratedToast'));
      triggerHaptic('success');
      onClose();
    } catch (err: any) {
      showToast(err?.message || t('couldNotExport'));
      triggerHaptic('error');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={t('exportReport')}
      subtitle={t('pdfSubtitle')}
    >
      <div className="space-y-5 pb-6">
        {/* Period Selector Pills */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-tertiary)] px-1">
            {t('choosePeriod')}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[
              { id: 'this_week' as const, label: t('periodThisWeek') },
              { id: 'this_month' as const, label: t('periodThisMonth') },
              { id: 'last_month' as const, label: t('periodLastMonth') },
              { id: 'custom' as const, label: t('periodCustom') },
            ].map((p) => {
              const isSelected = period === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handlePeriodChange(p.id)}
                  className={`py-2.5 px-3 rounded-2xl text-xs font-semibold flex items-center justify-between transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] font-bold shadow-md'
                      : 'glass-panel-subtle hover:bg-slate-200/60 dark:hover:bg-white/[0.04] text-[var(--text-primary)]'
                  }`}
                >
                  <span>{p.label}</span>
                  {isSelected && <Check className="w-3.5 h-3.5" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Date Inputs */}
        <div className="glass-card rounded-2xl p-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                {t('startDate')}
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPeriod('custom');
                }}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-glass)] text-xs font-mono font-medium text-[var(--text-primary)] focus:outline-none focus:border-[var(--color-accent)]"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                {t('endDate')}
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setPeriod('custom');
                }}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-glass)] text-xs font-mono font-medium text-[var(--text-primary)] focus:outline-none focus:border-[var(--color-accent)]"
              />
            </div>
          </div>

          {!isRangeValid && (
            <div className="flex items-center gap-1.5 text-xs text-rose-500 font-semibold pt-1">
              <AlertCircle className="w-3.5 h-3.5" />
              <span>{t('startDateBeforeEnd')}</span>
            </div>
          )}
        </div>

        {/* Report cover preview — wordmark · prepared for · period · confidential */}
        <div className="rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-5 space-y-1.5" aria-label="Report preview">
          <p className="text-[15px] font-extrabold tracking-tight text-[var(--text-primary)]">NYVESSA</p>
          <p className="text-[12px] text-[var(--text-secondary)]">Know Your Money.</p>
          <div className="flex items-baseline justify-between gap-3 pt-1">
            <div className="min-w-0">
              <p className="truncate text-[13px] font-bold text-[var(--text-primary)]">
                {settings.userName ? `Prepared for ${settings.userName}` : 'Prepared for you'}
              </p>
              <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--text-tertiary)]">
                {startDate} → {endDate} · {t('transactionsCount', { n: matchingTxs.length })}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="tabular-nums text-[13px] font-bold text-emerald-600 dark:text-emerald-400">+{formatCurrencyAmount(totalIncome, settings.currency || 'INR')}</p>
              <p className="tabular-nums text-[13px] font-bold text-[var(--text-primary)]">−{formatCurrencyAmount(totalExpense, settings.currency || 'INR')}</p>
            </div>
          </div>
          <p className="pt-1 text-[11px] text-[var(--text-tertiary)]">Confidential · generated on this device</p>
        </div>

        {/* Generate Button — canonical sticky CTA */}
        <SheetCTA>
          <button
            type="button"
            disabled={!isRangeValid || isGenerating}
            onClick={handleGenerate}
            className="w-full py-3.5 rounded-2xl bg-[var(--text-primary)] text-[var(--bg-canvas)] font-bold text-xs flex items-center justify-center gap-2 shadow-lg disabled:opacity-40 cursor-pointer active:scale-[0.99] transition-all min-h-[52px]"
          >
            {isGenerating ? (
              <span role="status">Preparing report — cover · snapshot · ledger</span>
            ) : (
              <>
                <FileText className="w-4 h-4" />
                <span>{t('generatePdf')}</span>
              </>
            )}
          </button>
        </SheetCTA>
      </div>
    </BottomSheet>
  );
};
