import React from 'react';
import { ArrowLeft, Copy, Check, Trash2 } from 'lucide-react';
import { useNavigationStore } from '../../navigation/navigationStore';
import { useTransactionQueryStore } from '../../store/useTransactionQueryStore';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useToastStore } from '../../store/useToastStore';
import { formatMoney, formatDate, formatTime } from '../../utils/formatters';
import { useTranslation } from '../../i18n/useTranslation';
import { haptics } from '../../native/haptics';
import { SharedAxis } from '../scaffold/transitions';
import type { Transaction } from '../../types';

/**
 * 0.6.1 TransactionDetailRoute — Journal row → shared transition → detail route.
 * Amount hero + merchant, then direction/date/account/category/payment/reference/
 * source. Transfers show FROM → TO. Unknown stays unknown.
 */
export const TransactionDetailRoute: React.FC<{ id: string; routeKey: string }> = ({ id, routeKey }) => {
  const { t } = useTranslation();
  const pop = useNavigationStore((s) => s.pop);
  const getById = useTransactionQueryStore((s) => s.getById);
  const categories = useTransactionStore((s) => s.categories);
  const accounts = useTransactionStore((s) => s.accounts);
  const deleteTransaction = useTransactionStore((s) => s.deleteTransaction);
  const refreshQuery = useTransactionQueryStore((s) => s.refresh);
  const showToast = useToastStore((s) => s.showToast);
  const [tx, setTx] = React.useState<Transaction | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    let live = true;
    setLoading(true);
    setError(null);
    getById(id)
      .then((found) => {
        if (!live) return;
        if (!found) setError(t('detUnavailable'));
        setTx(found);
        setLoading(false);
      })
      .catch(() => {
        if (!live) return;
        setError(t('detUnavailable'));
        setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [id, getById, t]);

  const category = tx ? categories.find((c) => c.id === tx.categoryId) : undefined;
  const account = tx ? accounts.find((a) => a.id === tx.accountId) : undefined;
  const toAccount = tx?.toAccountId ? accounts.find((a) => a.id === tx.toAccountId) : undefined;

  const copyRef = async () => {
    if (!tx?.referenceNumber) return;
    try {
      await navigator.clipboard.writeText(tx.referenceNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      showToast(t('detUnavailable'));
    }
  };

  const handleDelete = async () => {
    if (!tx) return;
    if (!window.confirm(`"${tx.merchant || t('detUnknown')}"?`)) return;
    await haptics.destructive();
    await deleteTransaction(tx.id);
    await refreshQuery();
    showToast(t('detDelete'));
    pop();
  };

  const sourceLabel =
    tx?.source === 'screenshot'
      ? t('detScan')
      : tx?.source === 'statement'
        ? t('detStatement')
        : tx?.source === 'upi_share'
          ? t('detShare')
          : tx?.source === 'manual'
            ? t('detManual')
            : t('detUnknown');

  return (
    <SharedAxis routeKey={routeKey}>
      <div className="nyvessa-detail">
        <div className="nyvessa-detail-bar">
          <button
            type="button"
            aria-label={t('back')}
            onClick={() => pop()}
            className="nyvessa-back-btn"
          >
            <ArrowLeft className="w-5 h-5" aria-hidden />
          </button>
          <span className="nyvessa-detail-eyebrow">
            {tx ? (tx.type === 'income' ? t('detIn') : tx.type === 'transfer' ? t('detMoved') : t('detOut')) : t('detDetail')}
          </span>
          <span style={{ width: 44 }} aria-hidden />
        </div>

        {loading ? (
          <div role="status" aria-label="Loading transaction" className="nyvessa-detail-body">
            <div className="nyvessa-skeleton" style={{ height: 56, borderRadius: 16 }} />
            <div className="nyvessa-skeleton" style={{ height: 120, borderRadius: 20, marginTop: 12 }} />
            <span className="sr-only">Loading transaction detail</span>
          </div>
        ) : error || !tx ? (
          <div role="alert" className="nyvessa-detail-body">
            <h1>{t('detUnavailable')}</h1>
            <p>{error || t('detUnavailable')}</p>
            <button type="button" onClick={() => pop()} style={{ minHeight: 44 }}>
              {t('back')}
            </button>
          </div>
        ) : (
          <div className="nyvessa-detail-body">
            <p className="nyvessa-hero-merchant">{tx.merchant || t('detUnknown')}</p>
            <p
              className={`nyvessa-num nyvessa-hero-amount tone-${tx.type}`}
              aria-label={`Amount ${formatMoney(tx.amount)}`}
            >
              {tx.type === 'income' ? '+' : tx.type === 'expense' ? '−' : ''}
              {formatMoney(tx.amount)}
            </p>

            {tx.type === 'transfer' ? (
              <div className="nyvessa-transfer-flow" aria-label="Transfer accounts">
                <div>
                  <span className="nyvessa-field-label">{t('cmpFrom')}</span>
                  <p>{account?.name || t('detUnknown')}</p>
                </div>
                <span aria-hidden>→</span>
                <div>
                  <span className="nyvessa-field-label">{t('cmpTo')}</span>
                  <p>{toAccount?.name || t('detUnknown')}</p>
                </div>
              </div>
            ) : (
              <p className="nyvessa-detail-account">{account?.name || t('detUnknown')}</p>
            )}

            <dl className="nyvessa-fields">
              <div>
                <dt>{t('detDate')}</dt>
                <dd>{tx.date ? formatDate(tx.date) : t('detUnknown')}</dd>
              </div>
              <div>
                <dt>{t('detTime')}</dt>
                <dd>{tx.time ? formatTime(tx.time) : t('detUnknown')}</dd>
              </div>
              <div>
                <dt>{t('cmpCategory')}</dt>
                <dd>{category?.name || t('detUncategorized')}</dd>
              </div>
              <div>
                <dt>{t('cmpPayment')}</dt>
                <dd>{tx.paymentMethod && tx.paymentMethod !== 'Other' ? tx.paymentMethod : t('detUnknown')}</dd>
              </div>
              <div>
                <dt>{t('detReference')}</dt>
                <dd>
                  {tx.referenceNumber || t('detUnknown')}{' '}
                  {tx.referenceNumber && (
                    <button type="button" onClick={copyRef} aria-label="Copy reference" style={{ minHeight: 44, minWidth: 44 }}>
                      {copied ? <Check className="w-4 h-4" aria-hidden /> : <Copy className="w-4 h-4" aria-hidden />}
                    </button>
                  )}
                </dd>
              </div>
              <div>
                <dt>{t('detSource')}</dt>
                <dd>{sourceLabel}</dd>
              </div>
              {tx.notes && (
                <div>
                  <dt>{t('detNote')}</dt>
                  <dd>{tx.notes}</dd>
                </div>
              )}
            </dl>

            <div className="nyvessa-detail-actions">
              <button type="button" onClick={handleDelete} className="nyvessa-danger-btn" style={{ minHeight: 44 }}>
                <Trash2 className="w-4 h-4" aria-hidden /> {t('detDelete')}
              </button>
            </div>
          </div>
        )}
      </div>
    </SharedAxis>
  );
};
