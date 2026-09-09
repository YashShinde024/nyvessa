import React from 'react';
import { formatMoney } from '../../utils/formatters';
import { PremiumSection } from '../ui/premium';
import { NumberMorph } from '../../styles/motionPrimitives';
import { PremiumArtwork } from '../ui/PremiumArtwork';
import { DirectionMark, InsufficientData } from '../ui/editorial';
import { useTranslation } from '../../i18n/useTranslation';
import type { MoneyStoryModel } from '../../finance/moneyStoryModel';

/**
 * Money Story — flagship narrative: OPENING → IN → TRANSFERS (net-neutral)
 * → OUT → LARGEST → REMAINING → KEY CHANGE. Real ledger data only.
 * Unmistakably NYVESSA: vertical flow rail, editorial type, amount morphs.
 */
export interface MoneyStoryData {
  income: number;
  transfers: number;
  spending: number;
  balance: number;
}

export const MoneyStory: React.FC<{
  data?: MoneyStoryData;
  model?: MoneyStoryModel | null;
  onSelectStage?: (stage: 'income' | 'transfers' | 'spending' | 'balance') => void;
}> = ({ data, model, onSelectStage }) => {
  const { t } = useTranslation();

  if (model) return <StoryNarrative model={model} onSelectStage={onSelectStage} />;

  // Legacy compact flow (kept for older callers).
  const d = data || { income: 0, transfers: 0, spending: 0, balance: 0 };
  const stages = [
    { id: 'income' as const, label: t('directionIncome'), value: d.income, prefix: '+' },
    { id: 'transfers' as const, label: t('directionTransfer'), value: d.transfers, prefix: '' },
    { id: 'spending' as const, label: t('directionExpense'), value: d.spending, prefix: '−' },
    { id: 'balance' as const, label: t('msRemaining'), value: d.balance, prefix: d.balance >= 0 ? '+' : '' },
  ];
  return (
    <PremiumSection title={t('msKicker')}>
      <div className="rounded-[28px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] p-5 shadow-xs space-y-1">
        {stages.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onSelectStage?.(s.id)}
            className="w-full flex items-center justify-between py-2.5 min-h-[48px] text-left active:opacity-70 transition-opacity"
          >
            <span className="text-[14px] font-bold text-[var(--text-primary)]">{s.label}</span>
            <span className="tabular-nums text-[15px] font-bold text-[var(--text-primary)]">
              {s.prefix}{formatMoney(s.value)}
            </span>
          </button>
        ))}
      </div>
    </PremiumSection>
  );
};

const StoryNarrative: React.FC<{
  model: MoneyStoryModel;
  onSelectStage?: (stage: 'income' | 'transfers' | 'spending' | 'balance') => void;
}> = ({ model, onSelectStage }) => {
  const { t } = useTranslation();

  if (!model.sufficient) {
    return (
      <PremiumSection title={t('msKicker')}>
        <div className="rounded-[28px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] px-2 py-2">
          <InsufficientData body={t('msTooEarly')} />
        </div>
      </PremiumSection>
    );
  }

  const retained = model.closingPaise >= model.openingPaise;
  return (
    <PremiumSection title={`${t('msKicker')} · ${model.periodLabel}`}>
      <div className="rounded-[32px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] p-5 shadow-xs overflow-hidden">
        <PremiumArtwork variant="story" className="w-full max-h-28 opacity-90" aria-hidden />

        {/* Entry: opening position */}
        <p className="mt-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--text-tertiary)]">
          {t('msOpening')}
        </p>
        <NumberMorph
          value={model.openingPaise / 100}
          format={(v) => formatMoney(v)}
          className="block font-extrabold tabular-nums tracking-tight text-[var(--text-primary)] text-[clamp(2rem,9vw,2.75rem)] leading-[1.05]"
          label={`${t('msOpening')} ${formatMoney(model.openingPaise / 100)}`}
        />

        {/* Flow rail */}
        <div className="mt-4 space-y-0" role="list" aria-label={t('msKicker')}>
          <FlowRow
            tone="income"
            label={t('msIn')}
            display={`+${formatMoney(model.incomePaise / 100)}`}
            onOpen={() => onSelectStage?.('income')}
          />
          <FlowRow
            tone="neutral"
            label={t('msTransfers')}
            display={formatMoney(model.transferPaise / 100)}
            note={t('msTransfersNote')}
            onOpen={() => onSelectStage?.('transfers')}
          />
          <FlowRow
            tone="expense"
            label={t('msOut')}
            display={`−${formatMoney(model.expensePaise / 100)}`}
            onOpen={() => onSelectStage?.('spending')}
          />
        </div>

        {/* Largest movements */}
        {model.largest.length > 0 && (
          <div className="mt-5">
            <p className="px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--text-tertiary)]">
              {t('msLargest')}
            </p>
            <div className="mt-1.5 divide-y divide-[var(--border-subtle)]">
              {model.largest.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-3 py-2.5 min-h-[52px]">
                  <div className="min-w-0">
                    <p className="truncate text-[14.5px] font-bold text-[var(--text-primary)]">{m.merchant}</p>
                    <DirectionMark type={m.type} />
                  </div>
                  <span className="shrink-0 tabular-nums text-[15px] font-bold text-[var(--text-primary)]">
                    {m.type === 'income' ? '+' : m.type === 'expense' ? '−' : ''}{formatMoney(m.amountPaise / 100)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Remaining */}
        <div className="mt-4 rounded-2xl bg-[var(--bg-surface-2)] p-4">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--text-tertiary)]">
            {t('msRemaining')}
          </p>
          <NumberMorph
            value={model.closingPaise / 100}
            format={(v) => formatMoney(v)}
            className="block font-extrabold tabular-nums tracking-tight text-[var(--text-primary)] text-[clamp(1.75rem,8vw,2.25rem)] leading-[1.05]"
            label={`${t('msRemaining')} ${formatMoney(model.closingPaise / 100)}`}
          />
          <p className="mt-1 text-[12.5px] font-semibold text-[var(--text-secondary)]">
            {retained ? t('msRetained') : t('msDeficit')}
          </p>
        </div>

        {/* Key change */}
        {model.keyChange && (
          <div className="mt-4">
            <p className="px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--text-tertiary)]">
              {t('msKeyChange')}
            </p>
            <p className="mt-1 px-1 text-[14.5px] leading-[21px] font-medium text-[var(--text-primary)]">
              {model.keyChange}
            </p>
          </div>
        )}
      </div>
    </PremiumSection>
  );
};

const FlowRow: React.FC<{
  tone: 'income' | 'expense' | 'neutral';
  label: string;
  display: string;
  note?: string;
  onOpen?: () => void;
}> = ({ tone, label, display, note, onOpen }) => {
  const dot = tone === 'income' ? 'bg-emerald-500' : tone === 'expense' ? 'bg-[var(--color-accent)]' : 'bg-[var(--text-tertiary)]';
  return (
    <div role="listitem" className="relative flex gap-3">
      <span className="flex flex-col items-center" aria-hidden>
        <span className={`mt-2 h-2.5 w-2.5 rounded-full ${dot}`} />
        <span className="w-px flex-1 min-h-[10px] bg-[var(--border-subtle)]" />
      </span>
      <button
        type="button"
        onClick={onOpen}
        className="flex-1 flex items-baseline justify-between gap-3 py-2 min-h-[48px] text-left active:opacity-70 transition-opacity"
      >
        <span>
          <span className="block text-[14px] font-bold text-[var(--text-primary)]">{label}</span>
          {note && <span className="block text-[11.5px] text-[var(--text-tertiary)]">{note}</span>}
        </span>
        <span className="tabular-nums text-[16px] font-bold text-[var(--text-primary)]">{display}</span>
      </button>
    </div>
  );
};
