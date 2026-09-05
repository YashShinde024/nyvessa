import React from 'react';
import { Inbox, Check, X, Ban, ArrowRight } from 'lucide-react';
import { BottomSheet } from '../ui/BottomSheet';
import { SheetCTA } from '../ui/primitives';
import type { InboxItem } from '../../domain/inbox/inboxBuilder';
import { inboxHeadline } from '../../domain/inbox/inboxBuilder';
import { triggerHaptic } from '../../utils/haptics';
import { useTranslation } from '../../i18n/useTranslation';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useToastStore } from '../../store/useToastStore';
import { recordMerchantChoice, ignoreMerchant } from '../../finance/merchantMemory';
import { setRecurringFeedback } from '../../finance/recurringFeedback';
import type { Transaction } from '../../types';

interface MoneyInboxSheetProps {
  isOpen: boolean;
  onClose: () => void;
  items: InboxItem[];
  /** Full context for actions (category apply needs ids/names). */
  actionContext: {
    categorySuggestions: Array<{ transactionId: string; merchant: string; suggestedCategoryId: string; suggestedCategoryName: string }>;
    recurring: Array<{ merchant: string; amount: number; interval: string }>;
  };
  onSelectTransaction: (tx: Transaction) => void;
  onOpenBackup: () => void;
}

export const MoneyInboxSheet: React.FC<MoneyInboxSheetProps> = ({
  isOpen,
  onClose,
  items,
  actionContext,
  onSelectTransaction,
  onOpenBackup,
}) => {
  const { t } = useTranslation();
  const transactions = useTransactionStore((s) => s.transactions);
  const { showToast } = useToastStore();
  const [localDismissed, setLocalDismissed] = React.useState<Set<string>>(new Set());

  const visible = items.filter((i) => !localDismissed.has(i.id));
  const headline = inboxHeadline(visible.length);

  const dismiss = (id: string) => {
    triggerHaptic('light');
    setLocalDismissed((s) => new Set(s).add(id));
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={t('moneyInbox')}
      subtitle={headline || t('inboxEmpty')}
      size="form"
      surfaceId="money-inbox"
    >
      <div className="space-y-2 pb-2">
        {visible.length === 0 && (
          <div className="glass-panel-subtle rounded-2xl p-6 text-center space-y-2">
            <Inbox className="w-6 h-6 mx-auto text-[var(--color-accent)]" aria-hidden />
            <p className="text-xs text-[var(--text-secondary)]">{t('inboxEmpty')}</p>
          </div>
        )}
        {visible.map((item) => (
          <div key={item.id} className="glass-panel-subtle rounded-2xl p-3.5 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--text-primary)]">{item.title}</div>
                <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                  {item.detail}
                </div>
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label={t('dismissBtn')}
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[var(--text-tertiary)] active:text-[var(--text-primary)] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {item.kind === 'category-suggestion' && (
              <CategoryActions
                itemId={item.id}
                ctx={actionContext.categorySuggestions.find((c) => `inbox-cat-${c.transactionId}` === item.id)}
                onDone={() => dismiss(item.id)}
              />
            )}
            {item.kind === 'recurring-suggestion' && (
              <RecurringActions itemId={item.id} merchant={actionContext.recurring.find((r) => item.id.endsWith(r.merchant.toLowerCase().replace(/[^a-z0-9]+/g, '-')))?.merchant || ''} onDone={() => dismiss(item.id)} />
            )}
            {(item.kind === 'duplicate' || item.kind === 'uncertain-direction') && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  const dupId = item.kind === 'duplicate' ? item.id.replace('inbox-dup-', '') : null;
                  const tx = dupId ? transactions.find((x) => x.id === dupId) : undefined;
                  if (tx) {
                    onClose();
                    onSelectTransaction(tx);
                  } else {
                    onClose();
                    showToast(item.kind === 'duplicate' ? 'Open the transaction to resolve it.' : 'Open Review to confirm direction.');
                  }
                }}
                className="flex items-center gap-1 text-[11px] font-bold text-[var(--color-accent)] cursor-pointer min-h-[36px]"
              >
                <span>{t('viewDetails')}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden />
              </button>
            )}
            {item.kind === 'backup-warning' && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  onClose();
                  onOpenBackup();
                }}
                className="flex items-center gap-1 text-[11px] font-bold text-[var(--color-accent)] cursor-pointer min-h-[36px]"
              >
                <span>{t('viewDetails')}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden />
              </button>
            )}
          </div>
        ))}
        <SheetCTA>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onClose();
            }}
            className="w-full py-3 rounded-2xl bg-[var(--text-primary)] text-[var(--bg-canvas)] font-bold text-xs cursor-pointer min-h-[48px] active:scale-[0.99] transition-transform"
          >
            {t('wrappedDone')}
          </button>
        </SheetCTA>
      </div>
    </BottomSheet>
  );

  function CategoryActions({
    itemId: _itemId,
    ctx,
    onDone,
  }: {
    itemId: string;
    ctx?: { transactionId: string; merchant: string; suggestedCategoryId: string; suggestedCategoryName: string };
    onDone: () => void;
  }) {
    const { t: tc } = useTranslation();
    const { showToast: toast } = useToastStore();
    const update = useTransactionStore((s) => s.updateTransaction);
    if (!ctx) return null;
    return (
      <div className="flex gap-2">
        <button
          type="button"
          onClick={async () => {
            triggerHaptic('success');
            try {
              await update(ctx.transactionId, { categoryId: ctx.suggestedCategoryId });
              recordMerchantChoice(ctx.merchant, ctx.suggestedCategoryId);
              toast(`Categorized as ${ctx.suggestedCategoryName}`);
            } catch {
              toast('Could not apply the suggestion.');
            }
            onDone();
          }}
          className="flex-1 py-2 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-[11px] font-bold cursor-pointer min-h-[40px] flex items-center justify-center gap-1"
        >
          <Check className="w-3.5 h-3.5" aria-hidden />
          {tc('applyBtn')} · {ctx.suggestedCategoryName}
        </button>
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            ignoreMerchant(ctx.merchant);
            onDone();
          }}
          className="flex-1 py-2 rounded-xl glass-panel-subtle text-[11px] font-semibold cursor-pointer min-h-[40px]"
        >
          {tc('dismissBtn')}
        </button>
      </div>
    );
  }

  function RecurringActions({ merchant, onDone }: { itemId: string; merchant: string; onDone: () => void }) {
    const { t: tr } = useTranslation();
    const { showToast: toast2 } = useToastStore();
    if (!merchant) return null;
    return (
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            triggerHaptic('success');
            setRecurringFeedback(merchant, 'confirmed');
            toast2('Tracked. Find it under Insights → Bills Hub.');
            onDone();
          }}
          className="flex-1 py-2 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-[11px] font-bold cursor-pointer min-h-[40px]"
        >
          {tr('confirmBtn')}
        </button>
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setRecurringFeedback(merchant, 'ignored');
            onDone();
          }}
          className="flex-1 py-2 rounded-xl glass-panel-subtle text-[11px] font-semibold cursor-pointer min-h-[40px]"
        >
          {tr('ignoreBtn')}
        </button>
        <button
          type="button"
          aria-label={tr('neverBtn')}
          title={tr('neverBtn')}
          onClick={() => {
            triggerHaptic('light');
            setRecurringFeedback(merchant, 'never');
            onDone();
          }}
          className="py-2 px-2.5 rounded-xl glass-panel-subtle cursor-pointer min-h-[40px] flex items-center justify-center"
        >
          <Ban className="w-3.5 h-3.5" aria-hidden />
        </button>
      </div>
    );
  }
};
