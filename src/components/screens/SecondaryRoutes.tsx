import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { useNavigationStore } from '../../navigation/navigationStore';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useTransactionQueryStore } from '../../store/useTransactionQueryStore';
import { useAppStore } from '../../store/useAppStore';
import { TransactionRepository } from '../../database/repositories/TransactionRepository';
import { buildMoneyStoryModel } from '../../finance/moneyStoryModel';
import { summarizePeriodScoped } from '../../finance/periodSummary';
import { BudgetEngine, BUDGET_THRESHOLDS } from '../../finance/budgets/budgetEngine';
import { getPeriodDateRange } from '../../finance/calculations/periods';
import { parseRupeesToPaise, toRupees } from '../../utils/money';
import { localDateISO, monthRangeLocal } from '../../utils/dates';
import { formatMoney, formatDate } from '../../utils/formatters';
import { useTranslation } from '../../i18n/useTranslation';
import { haptics } from '../../native/haptics';
import { SharedAxis } from '../scaffold/transitions';
import { VirtualList } from '../lists/VirtualList';
import { MoneyStory } from '../intelligence/MoneyStory';
import { MoneyTimeline } from '../intelligence/MoneyTimeline';
import { MonthlyReplay } from '../intelligence/MonthlyReplay';
import { FinancialHealthDimensions } from '../charts/FinancialHealthDimensions';
import { CaptureScreen } from './CaptureScreen';
import { ReviewModal } from '../modals/ReviewModal';
import { ProfileEditSheet } from '../modals/ProfileEditSheet';
import { BackupRestoreModal } from '../modals/BackupRestoreModal';
import { CategoryPickerSheet } from '../selectors/CategoryPickerSheet';
import { AccountPickerSheet } from '../selectors/AccountPickerSheet';
import { PaymentMethodSheet } from '../selectors/PaymentMethodSheet';
import { DatePickerSheet } from '../selectors/DatePickerSheet';
import { FilterSheet } from '../selectors/FilterSheet';
import { PdfReportModal } from '../modals/PdfReportModal';
import { useTransactionViewStore } from '../../store/useTransactionViewStore';
import { validateTransaction } from '../../domain/transactions/transactionValidator';
import { useToastStore } from '../../store/useToastStore';
import { useReviewStore } from '../../store/useReviewStore';
import type { Transaction, TransactionType, PaymentMethod } from '../../types';

/* ------------------------------------------------------------------ */
/* Route chrome: back bar + shared-axis continuity for every route.    */
/* ------------------------------------------------------------------ */

export function RouteChrome({
  routeKey,
  eyebrow,
  title,
  children,
}: {
  routeKey: string;
  eyebrow: string;
  title?: string;
  children: React.ReactNode;
}) {
  const pop = useNavigationStore((s) => s.pop);
  return (
    <SharedAxis routeKey={routeKey}>
      <div className="nyvessa-route">
        <div className="nyvessa-detail-bar">
          <button type="button" aria-label="Back" onClick={() => pop()} className="nyvessa-back-btn">
            <ArrowLeft className="w-5 h-5" aria-hidden />
          </button>
          <span className="nyvessa-detail-eyebrow">{eyebrow}</span>
          <span style={{ width: 44 }} aria-hidden />
        </div>
        {title ? <h1 className="nyvessa-route-title">{title}</h1> : null}
        <div className="nyvessa-route-body">{children}</div>
      </div>
    </SharedAxis>
  );
}

function useMonthScope(params?: Record<string, string>) {
  return React.useMemo(() => {
    const start = params?.start;
    const end = params?.end;
    if (start && end) return { start, end, label: params?.label || `${start} → ${end}` };
    const { start: s, end: e } = monthRangeLocal(localDateISO());
    const d = new Date();
    const label = d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    return { start: s, end: e, label };
  }, [params?.start, params?.end, params?.label]);
}

/* ------------------------------------------------------------------ */
/* Money Story route — editorial narrative + text alternative.         */
/* ------------------------------------------------------------------ */

export function MoneyStoryRoute({ routeKey, params }: { routeKey: string; params?: Record<string, string> }) {
  const { t } = useTranslation();
  const ledgerRevision = useTransactionStore((s) => s.ledgerRevision);
  const accounts = useTransactionStore((s) => s.accounts);
  const categories = useTransactionStore((s) => s.categories);
  const scope = useMonthScope(params);
  // Month-bounded legs — never the full ledger.
  const [rows, setRows] = React.useState<Transaction[] | null>(null);
  React.useEffect(() => {
    let live = true;
    TransactionRepository.getTransactions({ startDate: scope.start, endDate: scope.end })
      .then((r) => live && setRows(r || []))
      .catch(() => live && setRows([]));
    return () => {
      live = false;
    };
  }, [scope.start, scope.end, ledgerRevision]);
  const model = React.useMemo(
    () =>
      buildMoneyStoryModel({
        transactions: rows || [],
        accounts: accounts || [],
        categories: categories || [],
        startDate: scope.start,
        endDate: scope.end,
        periodLabel: scope.label,
        keyChange: null,
      }),
    [rows, accounts, categories, scope]
  );
  return (
    <RouteChrome routeKey={routeKey} eyebrow={t('msKicker') || 'Money story'}>
      {rows === null ? (
        <div role="status" aria-label="Loading money story">
          <div className="nyvessa-skeleton" style={{ height: 220, borderRadius: 20 }} />
          <span className="sr-only">Loading money story</span>
        </div>
      ) : (
        <MoneyStory model={model} />
      )}
      {/* Screen-reader narrative equivalent (spec §53). */}
      <p className="sr-only" aria-label="Money story narrative">
        {model.sufficient
          ? `From ${scope.label}: income ${formatMoney(toRupees(model.incomePaise))}, spending ${formatMoney(toRupees(model.expensePaise))}, closing ${formatMoney(toRupees(model.closingPaise))}.`
          : 'Not enough transactions yet for a money story.'}
      </p>
    </RouteChrome>
  );
}

/* ------------------------------------------------------------------ */
/* Timeline route — virtualized chronological exploration.             */
/* ------------------------------------------------------------------ */

export function MoneyTimelineRoute({ routeKey, params }: { routeKey: string; params?: Record<string, string> }) {
  const { t } = useTranslation();
  const push = useNavigationStore((s) => s.push);
  const rows = useTransactionQueryStore((s) => s.rows);
  const loadFirst = useTransactionQueryStore((s) => s.loadFirst);
  const loadMore = useTransactionQueryStore((s) => s.loadMore);
  const nextCursor = useTransactionQueryStore((s) => s.nextCursor);
  const isLoading = useTransactionQueryStore((s) => s.isLoading);
  const scope = useMonthScope(params);
  const key = `${scope.start}:${scope.end}`;

  React.useEffect(() => {
    void loadFirst({ query: '', type: 'all', startDate: scope.start, endDate: scope.end });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return (
    <RouteChrome routeKey={routeKey} eyebrow={t('routeTimeline')} title={scope.label}>
      {isLoading ? (
        <div role="status" aria-label="Loading timeline">
          <div className="nyvessa-skeleton" style={{ height: 120, borderRadius: 20 }} />
          <span className="sr-only">Loading timeline</span>
        </div>
      ) : rows.length === 0 ? (
        <div role="status" className="nyvessa-state">
          <h2>{t('emptyTitle')}</h2>
          <p>{t('emptyTimelineBody')}</p>
        </div>
      ) : (
        <MoneyTimeline
          transactions={rows}
          limit={Math.max(rows.length, 1)}
          onSelect={(tx) => push('TransactionDetail', { id: tx.id })}
        />
      )}
      {nextCursor ? (
        <button type="button" onClick={() => loadMore()} style={{ minHeight: 44 }} className="nyvessa-more-btn">
          {t('loadEarlier')}
        </button>
      ) : null}
    </RouteChrome>
  );
}

/* ------------------------------------------------------------------ */
/* Replay route — cinematic deterministic review.                      */
/* ------------------------------------------------------------------ */

export function MonthlyReplayRoute({ routeKey, params }: { routeKey: string; params?: Record<string, string> }) {
  const { t } = useTranslation();
  const ledgerRevision = useTransactionStore((s) => s.ledgerRevision);
  const scope = useMonthScope(params);
  // Month-bounded legs, deterministic chronological order — query-backed.
  const [monthTxs, setMonthTxs] = React.useState<Transaction[] | null>(null);
  React.useEffect(() => {
    let live = true;
    TransactionRepository.getTransactions({ startDate: scope.start, endDate: scope.end })
      .then((r) => {
        if (!live) return;
        setMonthTxs(
          [...(r || [])]
            .filter((tx) => tx && tx.date && tx.date >= scope.start && tx.date <= scope.end)
            .sort((a, b) =>
              a.date < b.date ? -1 : a.date > b.date ? 1 : (a.timestamp || 0) - (b.timestamp || 0) || (a.id < b.id ? -1 : 1)
            )
        );
      })
      .catch(() => live && setMonthTxs([]));
    return () => {
      live = false;
    };
  }, [scope.start, scope.end, ledgerRevision]);
  return (
    <RouteChrome routeKey={routeKey} eyebrow={t('routeReplay')} title={scope.label}>
      {monthTxs === null ? (
        <div role="status" aria-label="Loading replay">
          <div className="nyvessa-skeleton" style={{ height: 220, borderRadius: 20 }} />
          <span className="sr-only">Loading replay</span>
        </div>
      ) : monthTxs.length === 0 ? (
        <div role="status" className="nyvessa-state">
          <h2>{t('emptyTitle')}</h2>
          <p>{t('emptyReplayBody')}</p>
        </div>
      ) : (
        <MonthlyReplay transactions={monthTxs} />
      )}
      <p className="nyvessa-note">{t('replayNote')}</p>
    </RouteChrome>
  );
}

/* ------------------------------------------------------------------ */
/* Health route — evidence, never a score.                             */
/* ------------------------------------------------------------------ */

export function FinancialHealthRoute({ routeKey }: { routeKey: string }) {
  const { t } = useTranslation();
  const ledgerRevision = useTransactionStore((s) => s.ledgerRevision);
  const monthlyBudget = useAppStore((s) => s.settings.monthlyBudget) || 0;
  // Bounded recent window (query-backed) — evidence over the recent past,
  // never a full-history hydration.
  const [rows, setRows] = React.useState<Transaction[] | null>(null);
  React.useEffect(() => {
    let live = true;
    TransactionRepository.getTransactionsPage({ limit: 500, filter: { query: '', type: 'all' } })
      .then((p) => live && setRows(p.rows || []))
      .catch(() => live && setRows([]));
    return () => {
      live = false;
    };
  }, [ledgerRevision]);
  return (
    <RouteChrome routeKey={routeKey} eyebrow={t('routeHealth')} title={t('routeHealth')}>
      {rows === null ? (
        <div role="status" aria-label="Loading health">
          <div className="nyvessa-skeleton" style={{ height: 180, borderRadius: 20 }} />
          <span className="sr-only">Loading health</span>
        </div>
      ) : (
        <FinancialHealthDimensions transactions={rows} budgetLimit={monthlyBudget} />
      )}
      <p className="nyvessa-note">{t('healthNote')}</p>
    </RouteChrome>
  );
}

/* ------------------------------------------------------------------ */
/* Accounts hub + detail — real routes, lifecycle-correct balances.    */
/* ------------------------------------------------------------------ */

export function AccountsHubRoute({ routeKey }: { routeKey: string }) {
  const { t } = useTranslation();
  const accounts = useTransactionStore((s) => s.accounts);
  const push = useNavigationStore((s) => s.push);
  const totalPaise = (accounts || []).reduce(
    (s, a) => s + (typeof a.balancePaise === 'number' ? Math.round(a.balancePaise) : 0),
    0
  );
  return (
    <RouteChrome routeKey={routeKey} eyebrow={t('routeAccounts')} title={t('totalPosition')}>
      <p className="nyvessa-num nyvessa-hero-amount" aria-label={`Total ${formatMoney(toRupees(totalPaise))}`}>
        {formatMoney(toRupees(totalPaise))}
      </p>
      <p className="nyvessa-sub">
        Across {(accounts || []).length} {(accounts || []).length === 1 ? 'account' : 'accounts'}
      </p>
      <div className="nyvessa-account-list" role="list" aria-label="Accounts">
        {(accounts || []).map((a) => (
          <button
            key={a.id}
            type="button"
            role="listitem"
            onClick={() => {
              void haptics.selection();
              push('AccountDetail', { id: a.id });
            }}
            className="nyvessa-account-row"
            style={{ minHeight: 44 }}
            aria-label={`${a.name}, balance ${formatMoney(toRupees(typeof a.balancePaise === 'number' ? a.balancePaise : 0))}${a.isActive === false ? ', inactive' : ''}`}
          >
            <span className="nyvessa-account-id">
              <span className="nyvessa-account-name">{a.name}</span>
              <span className="nyvessa-account-meta">
                {a.type}
                {a.bankName ? ` · ${a.bankName}` : ''}
                {a.isActive === false ? ' · inactive' : ''}
              </span>
            </span>
            <span className="nyvessa-num nyvessa-account-bal">
              {formatMoney(toRupees(typeof a.balancePaise === 'number' ? a.balancePaise : 0))}
            </span>
          </button>
        ))}
      </div>
      {(accounts || []).length === 0 ? (
        <div role="status" className="nyvessa-state">
          <h2>{t('emptyTitle')}</h2>
          <p>{t('emptyAccountsBody')}</p>
        </div>
      ) : null}
    </RouteChrome>
  );
}

export function AccountDetailRoute({ routeKey, params }: { routeKey: string; params?: Record<string, string> }) {
  const { t } = useTranslation();
  const id = params?.id || '';
  const ledgerRevision = useTransactionStore((s) => s.ledgerRevision);
  const accounts = useTransactionStore((s) => s.accounts);
  const categories = useTransactionStore((s) => s.categories);
  const push = useNavigationStore((s) => s.push);
  const account = (accounts || []).find((a) => a.id === id);
  const scope = useMonthScope(undefined);
  const [recent, setRecent] = React.useState<Transaction[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [period, setPeriod] = React.useState<Awaited<ReturnType<typeof summarizePeriodScoped>> | null>(null);

  // Period movement from the canonical ledger (history-correct opening/closing
  // via scoped reads — never the full transaction array).
  React.useEffect(() => {
    let live = true;
    summarizePeriodScoped(accounts || [], categories || [], scope.start, scope.end)
      .then((p) => live && setPeriod(p))
      .catch(() => live && setPeriod(null));
    return () => {
      live = false;
    };
  }, [accounts, categories, scope.start, scope.end, ledgerRevision]);
  // Recent timeline: targeted cursor query scoped to this account (never full-table).
  React.useEffect(() => {
    let live = true;
    setLoading(true);
    TransactionRepository.getTransactionsPage({ limit: 30, filter: { query: '', type: 'all', accountId: id } })
      .then((p) => {
        if (live) {
          setRecent(p.rows);
          setLoading(false);
        }
      })
      .catch(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [id]);

  if (!account) {
    return (
      <RouteChrome routeKey={routeKey} eyebrow={t('routeAccount')}>
        <div role="alert" className="nyvessa-state">
          <h2>{t('detUnavailable')}</h2>
          <p>{t('emptyTitle')}</p>
        </div>
      </RouteChrome>
    );
  }
  const balPaise = typeof account.balancePaise === 'number' ? Math.round(account.balancePaise) : 0;
  return (
    <RouteChrome routeKey={routeKey} eyebrow={t('routeAccount')} title={account.name}>
      <p className="nyvessa-num nyvessa-hero-amount" aria-label={`Current balance ${formatMoney(toRupees(balPaise))}`}>
        {formatMoney(toRupees(balPaise))}
      </p>
      <p className="nyvessa-sub">
        {account.type}
        {account.bankName ? ` · ${account.bankName}` : ''} · {t('liveBalanceNote')}
      </p>
      <dl className="nyvessa-fields">
        <div>
          <dt>{t('fldOpening')}</dt>
          <dd className="nyvessa-num">{period ? formatMoney(period.openingBalance) : '…'}</dd>
        </div>
        <div>
          <dt>{t('fldClosing')}</dt>
          <dd className="nyvessa-num">{period ? formatMoney(period.closingBalance) : '…'}</dd>
        </div>
        <div>
          <dt>{t('fldInflow')}</dt>
          <dd className="nyvessa-num">{period ? `+${formatMoney(period.income)}` : '…'}</dd>
        </div>
        <div>
          <dt>{t('fldOutflow')}</dt>
          <dd className="nyvessa-num">{period ? `−${formatMoney(period.expense)}` : '…'}</dd>
        </div>
        <div>
          <dt>{t('fldTransfers')}</dt>
          <dd className="nyvessa-num">{period ? formatMoney(period.transfer) : '…'}</dd>
        </div>
      </dl>
      <h2 className="nyvessa-section-title">{t('recentActivity')}</h2>
      {loading ? (
        <div role="status" aria-label="Loading account activity">
          <div className="nyvessa-skeleton" style={{ height: 76, borderRadius: 16 }} />
          <span className="sr-only">Loading account activity</span>
        </div>
      ) : recent.length === 0 ? (
        <p className="nyvessa-sub" role="status">
          {t('emptyAccountTxBody')}
        </p>
      ) : (
        <VirtualList
          items={recent}
          height={380}
          rowHeight={72}
          label={`Recent activity for ${account.name}`}
          renderRow={(tx: Transaction) => (
            <button
              key={tx.id}
              type="button"
              onClick={() => push('TransactionDetail', { id: tx.id })}
              className="nyvessa-tx-row"
              style={{ minHeight: 44 }}
              aria-label={`${tx.merchant || 'Unknown'}, ${formatMoney(tx.amount)}`}
            >
              <span>{tx.merchant || 'Unknown'}</span>
              <span className="nyvessa-num">
                {tx.type === 'income' ? '+' : tx.type === 'expense' ? '−' : ''}
                {formatMoney(tx.amount)}
              </span>
            </button>
          )}
        />
      )}
    </RouteChrome>
  );
}

/* ------------------------------------------------------------------ */
/* Budget detail — trajectory, not just a progress bar.                */
/* ------------------------------------------------------------------ */

export function BudgetDetailRoute({ routeKey, params }: { routeKey: string; params?: Record<string, string> }) {
  const { t } = useTranslation();
  const ledgerRevision = useTransactionStore((s) => s.ledgerRevision);
  const budgets = useTransactionStore((s) => s.budgets);
  const categories = useTransactionStore((s) => s.categories);
  const budget = (budgets || []).find((b) => b.id === params?.id);
  const range = React.useMemo(() => getPeriodDateRange('this_month'), []);
  // Budget-period legs only (scoped read) — the paise-first engine does the math.
  const [rangeRows, setRangeRows] = React.useState<Transaction[] | null>(null);
  React.useEffect(() => {
    let live = true;
    TransactionRepository.getTransactions({ startDate: range.startDate, endDate: range.endDate })
      .then((r) => live && setRangeRows(r || []))
      .catch(() => live && setRangeRows([]));
    return () => {
      live = false;
    };
  }, [range.startDate, range.endDate, ledgerRevision]);
  const evaled = React.useMemo(
    () => (budget && rangeRows ? BudgetEngine.evaluateSingleBudget(budget, rangeRows, categories || [], range) : null),
    [budget, rangeRows, categories, range]
  );
  if (!budget || !evaled) {
    return (
      <RouteChrome routeKey={routeKey} eyebrow={t('routeBudget')}>
        {budget && rangeRows === null ? (
          <div role="status" aria-label="Loading budget">
            <div className="nyvessa-skeleton" style={{ height: 160, borderRadius: 20 }} />
            <span className="sr-only">Loading budget</span>
          </div>
        ) : (
          <div role="alert" className="nyvessa-state">
            <h2>{t('detUnavailable')}</h2>
            <p>{t('emptyTitle')}</p>
          </div>
        )}
      </RouteChrome>
    );
  }
  const trajectory =
    evaled.status === 'exceeded'
      ? t('trajOver')
      : evaled.isPaceWarning
        ? t('trajRisk')
        : evaled.percentage >= BUDGET_THRESHOLDS.HEALTHY_MAX
          ? t('trajOn')
          : t('trajUnder');
  const catName = budget.categoryId
    ? categories.find((c) => c.id === budget.categoryId)?.name || 'Category'
    : 'Overall';
  return (
    <RouteChrome routeKey={routeKey} eyebrow={t('routeBudget')} title={budget.name || catName}>
      <p className="nyvessa-num nyvessa-hero-amount" aria-label={`Spent ${formatMoney(evaled.spent)} of ${formatMoney(budget.amount)}`}>
        {formatMoney(evaled.spent)}
        <span className="nyvessa-hero-dim"> of {formatMoney(budget.amount)}</span>
      </p>
      <p className="nyvessa-sub" aria-live="off">
        {t('budgetStatusLine', {
          pct: Math.round(evaled.percentage),
          remaining: formatMoney(evaled.remaining),
          elapsed: evaled.daysElapsed,
          total: evaled.daysInPeriod,
        })}
      </p>
      <div
        className="nyvessa-trajectory"
        role="img"
        aria-label={`Trajectory ${trajectory}: projected ${formatMoney(evaled.projectedSpending)} at current pace of ${formatMoney(evaled.dailyPace)} per day`}
      >
        <div className="nyvessa-trajectory-bar">
          <span style={{ width: `${Math.min(100, evaled.percentage)}%` }} />
          <span className="nyvessa-trajectory-pace" style={{ width: `${Math.min(100, (evaled.daysElapsed / Math.max(1, evaled.daysInPeriod)) * 100)}%` }} />
        </div>
        <p>
          Trajectory: <strong>{trajectory}</strong> — solid is spent, marker is time elapsed.
        </p>
      </div>
      <p className="nyvessa-note">{evaled.explanation}</p>
    </RouteChrome>
  );
}

/* ------------------------------------------------------------------ */
/* Search route — native focused search over the query store.          */
/* ------------------------------------------------------------------ */

export function SearchRoute({ routeKey }: { routeKey: string }) {
  const { t } = useTranslation();
  const search = useTransactionQueryStore((s) => s.search);
  const push = useNavigationStore((s) => s.push);
  const [q, setQ] = React.useState('');
  const [debounced, setDebounced] = React.useState('');
  const [results, setResults] = React.useState<Transaction[]>([]);
  const [busy, setBusy] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 250);
    return () => clearTimeout(t);
  }, [q]);
  React.useEffect(() => {
    inputRef.current?.focus();
  }, []);
  React.useEffect(() => {
    let live = true;
    if (!debounced.trim()) {
      setResults([]);
      return;
    }
    setBusy(true);
    search(debounced)
      .then((r) => live && setResults(r))
      .catch(() => live && setResults([]))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [debounced, search]);

  return (
    <RouteChrome routeKey={routeKey} eyebrow={t('routeSearch')}>
      <input
        ref={inputRef}
        type="search"
        enterKeyHint="search"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        aria-label={t('routeSearch')}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t('searchHint')}
        className="nyvessa-search-field"
      />
      <button
        type="button"
        onClick={() => push('Filter')}
        style={{ minHeight: 44, alignSelf: 'flex-start' }}
        className="nyvessa-drillbtn"
      >
        {t('filter')}
      </button>
      {busy ? (
        <p role="status" className="nyvessa-sub">
          {t('routeSearch')}…
        </p>
      ) : debounced.trim() && results.length === 0 ? (
        <div role="status" className="nyvessa-state">
          <h2>{t('noMatchesTitle')}</h2>
          <p>{t('noMatchesBody')}</p>
        </div>
      ) : (
        <VirtualList
          items={results}
          height="60vh"
          rowHeight={72}
          label="Search results"
          renderRow={(tx: Transaction) => (
            <button
              key={tx.id}
              type="button"
              onClick={() => push('TransactionDetail', { id: tx.id })}
              className="nyvessa-tx-row"
              style={{ minHeight: 44 }}
              aria-label={`${tx.merchant || 'Unknown'}, ${formatMoney(tx.amount)}`}
            >
              <span>{tx.merchant || 'Unknown'}</span>
              <span className="nyvessa-num">{formatMoney(tx.amount)}</span>
            </button>
          )}
        />
      )}
    </RouteChrome>
  );
}

/* ------------------------------------------------------------------ */
/* Scanner + OCR review routes — real flows, route chrome.             */
/* ------------------------------------------------------------------ */

export function OCRScannerRoute({
  routeKey,
  onOpenManualAdd,
}: {
  routeKey: string;
  onOpenManualAdd: (type?: TransactionType) => void;
}) {
  const pop = useNavigationStore((s) => s.pop);
  return (
    <SharedAxis routeKey={routeKey}>
      <div className="nyvessa-route">
        <CaptureScreen onClose={() => pop()} onOpenManualAdd={onOpenManualAdd} />
      </div>
    </SharedAxis>
  );
}

export function OCRReviewRoute({ routeKey }: { routeKey: string }) {
  const { t } = useTranslation();
  return (
    <RouteChrome routeKey={routeKey} eyebrow={t('routeReview')} title={t('routeReview')}>
      <p className="nyvessa-sub">{t('reviewIntro')}</p>
      {/* Store-driven: renders the evidence-first editor when a capture is pending. */}
      <ReviewModal />
      <ReviewEmptyHint />
    </RouteChrome>
  );
}

function ReviewEmptyHint() {
  const { t } = useTranslation();
  const pending = useReviewStore((s) => s.pendingTransaction);
  if (pending) return null;
  return (
    <div role="status" className="nyvessa-state">
      <h2>{t('emptyTitle')}</h2>
      <p>{t('emptyReviewBody')}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Profile + Backup routes — existing sheets as nested destinations.   */
/* ------------------------------------------------------------------ */

export function ProfileRoute({ routeKey }: { routeKey: string }) {
  const { t } = useTranslation();
  const pop = useNavigationStore((s) => s.pop);
  const userName = useAppStore((s) => s.settings.userName);
  return (
    <RouteChrome routeKey={routeKey} eyebrow={t('routeProfile')} title={userName?.trim() || t('routeProfile')}>
      <ProfileEditSheet isOpen onClose={() => pop()} />
    </RouteChrome>
  );
}

export function BackupRestoreRoute({ routeKey }: { routeKey: string }) {
  const { t } = useTranslation();
  const pop = useNavigationStore((s) => s.pop);
  return (
    <RouteChrome routeKey={routeKey} eyebrow={t('routeBackup')} title={t('routeBackup')}>
      <p className="nyvessa-sub">{t('backupIntro')}</p>
      <BackupRestoreModal isOpen onClose={() => pop()} />
    </RouteChrome>
  );
}

/* ------------------------------------------------------------------ */
/* Filter + PDF report routes — sheet/modal flows as destinations.     */
/* ------------------------------------------------------------------ */

export function FilterRoute({ routeKey }: { routeKey: string }) {
  const pop = useNavigationStore((s) => s.pop);
  const activeFilter = useTransactionViewStore((s) => s.activeFilter);
  const setActiveFilter = useTransactionViewStore((s) => s.setActiveFilter);
  const resetFilters = useTransactionViewStore((s) => s.resetFilters);
  return (
    <FilterSheet
      isOpen
      onClose={() => pop()}
      filter={activeFilter}
      onApplyFilter={(patch) => {
        setActiveFilter((prev) => ({ ...prev, ...patch }));
        pop();
      }}
      onResetFilter={() => {
        resetFilters();
        pop();
      }}
    />
  );
}

export function PDFReportRoute({ routeKey }: { routeKey: string }) {
  const pop = useNavigationStore((s) => s.pop);
  void routeKey;
  return <PdfReportModal isOpen onClose={() => pop()} />;
}

/* ------------------------------------------------------------------ */
/* Manual composer — stepped flow, strict validation, no phantoms.     */
/* ------------------------------------------------------------------ */

type ComposeStage = 'amount' | 'direction' | 'party' | 'category' | 'account' | 'when' | 'review';

const STAGES: ComposeStage[] = ['amount', 'direction', 'party', 'category', 'account', 'when', 'review'];

export function ManualComposeRoute({
  routeKey,
  initialType,
}: {
  routeKey: string;
  initialType?: TransactionType;
}) {
  const pop = useNavigationStore((s) => s.pop);
  const categories = useTransactionStore((s) => s.categories);
  const accounts = useTransactionStore((s) => s.accounts);
  const addTransaction = useTransactionStore((s) => s.addTransaction);
  const refreshQuery = useTransactionQueryStore((s) => s.refresh);
  const showToast = useToastStore((s) => s.showToast);
  const { t } = useTranslation();

  const [stage, setStage] = React.useState<ComposeStage>('amount');
  const [amount, setAmount] = React.useState('');
  const [type, setType] = React.useState<TransactionType>(initialType || 'expense');
  const [merchant, setMerchant] = React.useState('');
  const [categoryId, setCategoryId] = React.useState('');
  const [accountId, setAccountId] = React.useState('');
  const [toAccountId, setToAccountId] = React.useState('');
  const [paymentMethod, setPaymentMethod] = React.useState<PaymentMethod>('Other');
  const [date, setDate] = React.useState(localDateISO());
  const [time, setTime] = React.useState('12:00');
  const [notes, setNotes] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [catOpen, setCatOpen] = React.useState(false);
  const [accOpen, setAccOpen] = React.useState(false);
  const [toAccOpen, setToAccOpen] = React.useState(false);
  const [methodOpen, setMethodOpen] = React.useState(false);
  const [dateOpen, setDateOpen] = React.useState(false);
  const amountRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (stage === 'amount') amountRef.current?.focus();
  }, [stage]);

  const paise = parseRupeesToPaise(amount);
  const idx = STAGES.indexOf(stage);
  const go = (d: 1 | -1) => {
    void haptics.selection();
    setStage(STAGES[Math.min(STAGES.length - 1, Math.max(0, idx + d))]);
  };

  const canNext =
    stage === 'amount'
      ? paise !== null
      : stage === 'direction'
        ? true
        : stage === 'party'
          ? type === 'transfer' || merchant.trim().length > 0
          : stage === 'category'
            ? type === 'transfer' || categoryId !== ''
            : stage === 'account'
              ? Boolean(accountId) && (type !== 'transfer' || (toAccountId && toAccountId !== accountId))
              : stage === 'when'
                ? Boolean(date)
                : true;

  const save = async () => {
    const v = validateTransaction({
      amount: paise ?? undefined,
      amountPaise: paise ?? undefined,
      type,
      merchant: type === 'transfer' ? `Transfer` : merchant.trim(),
      categoryId: type === 'transfer' ? undefined : categoryId || undefined,
      accountId: accountId || undefined,
      toAccountId: type === 'transfer' ? toAccountId || undefined : undefined,
      paymentMethod,
      date,
      time,
      source: 'manual',
    });
    if (!v.ok) {
      showToast(v.errors[0] || 'Check the details and try again.');
      return;
    }
    setSaving(true);
    try {
      await addTransaction({
        amount: (paise as number) / 100,
        type,
        merchant: type === 'transfer' ? `Transfer` : merchant.trim(),
        categoryId: type === 'transfer' ? 'cat_transfer' : categoryId,
        accountId,
        toAccountId: type === 'transfer' ? toAccountId : undefined,
        paymentMethod,
        date,
        time,
        timestamp: Date.now(),
        notes: notes.trim() || undefined,
        source: 'manual',
      });
      await refreshQuery();
      await haptics.success();
      showToast('Saved.');
      pop();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  };

  const account = accounts.find((a) => a.id === accountId);
  const toAccount = accounts.find((a) => a.id === toAccountId);
  const category = categories.find((c) => c.id === categoryId);

  return (
    <RouteChrome routeKey={routeKey} eyebrow={t('routeNew')}>
      {/* Progress */}
      <div className="nyvessa-steps" role="progressbar" aria-valuenow={idx + 1} aria-valuemin={1} aria-valuemax={STAGES.length} aria-label={t('composeStep', { current: idx + 1, total: STAGES.length })}>
        {STAGES.map((s, i) => (
          <span key={s} className={i <= idx ? 'on' : ''} aria-hidden />
        ))}
      </div>

      {stage === 'amount' && (
        <section aria-label={t('cmpAmount')}>
          <label className="nyvessa-field-label" htmlFor="compose-amount">
            {t('cmpAmount')}
          </label>
          <input
            ref={amountRef}
            id="compose-amount"
            inputMode="decimal"
            enterKeyHint="next"
            autoComplete="off"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))}
            className="nyvessa-amount-hero nyvessa-num"
            aria-describedby="compose-amount-hint"
          />
          <p id="compose-amount-hint" className="nyvessa-sub">
            {paise === null ? t('cmpAmountHint') : `${formatMoney(paise / 100)} · ${paise} paise`}
          </p>
        </section>
      )}

      {stage === 'direction' && (
        <section aria-label={t('cmpDirectionQ')}>
          <p className="nyvessa-field-label">{t('cmpDirectionQ')}</p>
          <div className="nyvessa-choice-col" role="radiogroup" aria-label={t('cmpDirectionQ')}>
            {(['expense', 'income', 'transfer'] as const).map((d) => (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={type === d}
                onClick={() => {
                  setType(d);
                  void haptics.selection();
                }}
                className={`nyvessa-choice ${type === d ? 'on' : ''}`}
                style={{ minHeight: 44 }}
              >
                {d === 'expense' ? t('cmpLeaving') : d === 'income' ? t('cmpComing') : t('cmpMoving')}
              </button>
            ))}
          </div>
        </section>
      )}

      {stage === 'party' && type !== 'transfer' && (
        <section aria-label={type === 'expense' ? t('cmpWhoLeft') : t('cmpWhoPaid')}>
          <label className="nyvessa-field-label" htmlFor="compose-party">
            {type === 'expense' ? t('cmpWhoLeft') : t('cmpWhoPaid')}
          </label>
          <input
            id="compose-party"
            value={merchant}
            onChange={(e) => setMerchant(e.target.value)}
            placeholder={type === 'expense' ? t('cmpWhoLeft') : t('cmpWhoPaid')}
            enterKeyHint="next"
            autoComplete="off"
            className="nyvessa-text-field"
          />
        </section>
      )}

      {stage === 'party' && type === 'transfer' && (
        <section aria-label="Transfer accounts">
          <p className="nyvessa-field-label">
            {t('cmpFrom')} · {t('cmpTo')}
          </p>
          <button type="button" onClick={() => setAccOpen(true)} className="nyvessa-pick" style={{ minHeight: 44 }}>
            {t('cmpFrom')}: {account?.name || t('detUnknown')}
          </button>
          <button type="button" onClick={() => setToAccOpen(true)} className="nyvessa-pick" style={{ minHeight: 44 }}>
            {t('cmpTo')}: {toAccount?.name || t('detUnknown')}
          </button>
        </section>
      )}

      {stage === 'category' && type !== 'transfer' && (
        <section aria-label={t('cmpCategory')}>
          <p className="nyvessa-field-label">{t('cmpCategory')}</p>
          <button type="button" onClick={() => setCatOpen(true)} className="nyvessa-pick" style={{ minHeight: 44 }}>
            {category?.name || t('cmpCategory')}
          </button>
        </section>
      )}
      {stage === 'category' && type === 'transfer' && (
        <section aria-label={t('cmpCategory')}>
          <p className="nyvessa-sub">{t('cmpTransferNoCat')}</p>
        </section>
      )}

      {stage === 'account' && (
        <section aria-label={`${t('cmpAccount')} / ${t('cmpPayment')}`}>
          {type !== 'transfer' && (
            <button type="button" onClick={() => setAccOpen(true)} className="nyvessa-pick" style={{ minHeight: 44 }}>
              {t('cmpAccount')}: {account?.name || t('detUnknown')}
            </button>
          )}
          {type === 'transfer' && (
            <p className="nyvessa-sub">
              {account?.name || '?'} → {toAccount?.name || '?'}
            </p>
          )}
          <button type="button" onClick={() => setMethodOpen(true)} className="nyvessa-pick" style={{ minHeight: 44 }}>
            {t('cmpPayment')}: {paymentMethod === 'Other' ? t('detUnknown') : paymentMethod}
          </button>
        </section>
      )}

      {stage === 'when' && (
        <section aria-label={t('cmpWhen')}>
          <p className="nyvessa-field-label">{t('cmpWhen')}</p>
          <button type="button" onClick={() => setDateOpen(true)} className="nyvessa-pick" style={{ minHeight: 44 }}>
            {date ? formatDate(date) : t('detUnknown')} · {time}
          </button>
          <label className="nyvessa-field-label" htmlFor="compose-notes">
            {t('cmpNoteOpt')}
          </label>
          <input
            id="compose-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t('cmpNoteOpt')}
            className="nyvessa-text-field"
          />
        </section>
      )}

      {stage === 'review' && (
        <section aria-label={t('routeReview')}>
          <dl className="nyvessa-fields">
            <div>
              <dt>{t('cmpAmount')}</dt>
              <dd className="nyvessa-num">{paise !== null ? formatMoney(paise / 100) : t('detUnknown')}</dd>
            </div>
            <div>
              <dt>Type</dt>
              <dd>{type}</dd>
            </div>
            <div>
              <dt>{type === 'transfer' ? `${t('cmpFrom')} → ${t('cmpTo')}` : t('cmpWhoPaid')}</dt>
              <dd>{type === 'transfer' ? `${account?.name || '?'} → ${toAccount?.name || '?'}` : merchant || t('detUnknown')}</dd>
            </div>
            <div>
              <dt>{t('cmpAccount')}</dt>
              <dd>{account?.name || t('detUnknown')}</dd>
            </div>
            <div>
              <dt>{t('cmpPayment')}</dt>
              <dd>{paymentMethod === 'Other' ? t('detUnknown') : paymentMethod}</dd>
            </div>
            <div>
              <dt>{t('cmpWhen')}</dt>
              <dd>
                {date ? formatDate(date) : t('detUnknown')} · {time}
              </dd>
            </div>
          </dl>
        </section>
      )}

      <div className="nyvessa-compose-nav">
        <button type="button" onClick={() => (idx === 0 ? pop() : go(-1))} style={{ minHeight: 44 }} className="nyvessa-ghost-btn">
          {idx === 0 ? t('cancel') : t('back')}
        </button>
        {stage !== 'review' ? (
          <button type="button" onClick={() => canNext && go(1)} disabled={!canNext} style={{ minHeight: 44 }} className="nyvessa-primary-btn">
            {t('continue')}
          </button>
        ) : (
          <button type="button" onClick={save} disabled={saving || !canNext} style={{ minHeight: 44 }} className="nyvessa-primary-btn">
            {saving ? t('saving') : t('save')}
          </button>
        )}
      </div>

      <CategoryPickerSheet
        isOpen={catOpen}
        onClose={() => setCatOpen(false)}
        selectedCategoryId={categoryId}
        onSelect={(id) => {
          setCategoryId(id);
          setCatOpen(false);
        }}
        type={type === 'income' ? 'income' : 'expense'}
      />
      <AccountPickerSheet
        isOpen={accOpen}
        onClose={() => setAccOpen(false)}
        selectedAccountId={accountId}
        onSelect={(id) => {
          setAccountId(id);
          setAccOpen(false);
        }}
      />
      <AccountPickerSheet
        isOpen={toAccOpen}
        onClose={() => setToAccOpen(false)}
        selectedAccountId={toAccountId}
        excludeAccountId={accountId}
        title="Destination account"
        onSelect={(id) => {
          setToAccountId(id);
          setToAccOpen(false);
        }}
      />
      <PaymentMethodSheet
        isOpen={methodOpen}
        onClose={() => setMethodOpen(false)}
        selectedMethod={paymentMethod}
        onSelect={(m) => {
          setPaymentMethod(m);
          setMethodOpen(false);
        }}
      />
      <DatePickerSheet
        isOpen={dateOpen}
        onClose={() => setDateOpen(false)}
        selectedDate={date}
        selectedTime={time}
        onSelect={(d, tm) => {
          setDate(d);
          setTime(tm);
          setDateOpen(false);
        }}
      />
    </RouteChrome>
  );
}
