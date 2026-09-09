import React from 'react';
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight, BadgeCheck, BadgeAlert, BadgeHelp } from 'lucide-react';
import { nyvessaEditorial } from '../../styles/designSystem';
import { useTranslation } from '../../i18n/useTranslation';
import { PremiumArtwork } from './PremiumArtwork';

/**
 * NYVESSA editorial primitives (v0.5.x).
 * Sections are typographic, not cards. Direction/confidence are never
 * color-only: every state pairs glyph + label text.
 */

/** Kicker eyebrow + title + optional trailing action. */
export const SectionHeading: React.FC<{
  kicker: string;
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ kicker, title, actionLabel, onAction }) => (
  <div className="flex items-baseline justify-between gap-3 px-1">
    <div className="min-w-0">
      <p className={nyvessaEditorial.kicker}>{kicker}</p>
      <h3 className={`${nyvessaEditorial.title} mt-1`}>{title}</h3>
    </div>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="shrink-0 text-[12.5px] font-bold text-[var(--color-accent)] active:scale-95 transition-transform min-h-[44px] px-2"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

/** Direction mark: glyph + word. Works in monochrome / screen readers. */
export const DirectionMark: React.FC<{ type: 'income' | 'expense' | 'transfer'; size?: number }> = ({
  type,
  size = 14,
}) => {
  const { t } = useTranslation();
  const Icon = type === 'income' ? ArrowDownLeft : type === 'expense' ? ArrowUpRight : ArrowLeftRight;
  const label = type === 'income' ? t('directionIncome') : type === 'expense' ? t('directionExpense') : t('directionTransfer');
  const tone =
    type === 'income'
      ? 'text-emerald-600 dark:text-emerald-400'
      : type === 'expense'
        ? 'text-[var(--text-primary)]'
        : 'text-[var(--text-secondary)]';
  return (
    <span className={`inline-flex items-center gap-1 ${tone}`} role="img" aria-label={label}>
      <Icon style={{ width: size, height: size }} aria-hidden />
      <span className="text-[11.5px] font-bold">{label}</span>
    </span>
  );
};

/** Field confidence: glyph + word, honest unknown state. */
export const ConfidenceBadge: React.FC<{ level: 'high' | 'medium' | 'low' | 'unknown' }> = ({ level }) => {
  const { t } = useTranslation();
  const Icon = level === 'high' ? BadgeCheck : level === 'unknown' ? BadgeHelp : BadgeAlert;
  const label =
    level === 'high'
      ? t('confHigh')
      : level === 'medium'
        ? t('confMedium')
        : level === 'low'
          ? t('confLow')
          : t('confUnknown');
  const tone =
    level === 'high'
      ? 'text-emerald-600 dark:text-emerald-400'
      : level === 'unknown'
        ? 'text-[var(--text-tertiary)]'
        : 'text-amber-600 dark:text-amber-400';
  return (
    <span className={`inline-flex items-center gap-1 ${tone}`}>
      <Icon className="w-3.5 h-3.5" aria-hidden />
      <span className="text-[11.5px] font-bold">{label}</span>
    </span>
  );
};

/** Honest insufficient-data state: never fabricates insight. */
export const InsufficientData: React.FC<{ body?: string; actionLabel?: string; onAction?: () => void }> = ({
  body,
  actionLabel,
  onAction,
}) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center text-center px-8 py-8" role="status">
      <PremiumArtwork variant="emptyInsights" className="w-28 opacity-90" aria-hidden />
      <h4 className="mt-3 text-[15px] font-bold tracking-tight text-[var(--text-primary)]">{t('insufficientTitle')}</h4>
      <p className="mt-1 max-w-[30ch] text-[13px] leading-relaxed text-[var(--text-secondary)]">
        {body || t('insufficientBody')}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 px-4 py-2.5 rounded-2xl bg-[var(--color-accent-muted)] text-[var(--color-accent)] text-[13px] font-bold active:scale-95 transition-transform min-h-[44px]"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
};
