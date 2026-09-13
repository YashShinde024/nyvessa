import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { motion } from 'motion/react';
import { Search, SlidersHorizontal, ArrowUpDown, X } from 'lucide-react';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useTransactionViewStore } from '../../store/useTransactionViewStore';
import { useTransactionQueryStore } from '../../store/useTransactionQueryStore';
import { useNavigationStore } from '../../navigation/navigationStore';
import { formatMoney, formatTime } from '../../utils/formatters';
import { localDateISO, localDatePlusDays } from '../../utils/dates';
import { Transaction } from '../../types';
import { FilterSheet } from '../selectors/FilterSheet';
import { SortSheet } from '../selectors/SortSheet';
import { triggerHaptic } from '../../utils/haptics';
import { typeRoles } from '../../styles/typography';
import { FadeThrough } from '../../styles/motionPrimitives';
import { EmptyComposition, LoadingComposition } from '../ui/screens';
import { VirtualList } from '../lists/VirtualList';

interface TransactionsScreenProps {
  onOpenCapture: () => void;
}

type FlatItem =
  | { key: string; kind: 'day'; date: string; day: string; dateLabel: string; expense: number; income: number }
  | { key: string; kind: 'tx'; tx: Transaction; firstOfDay: boolean };

const JournalRow = React.memo<{
  tx: Transaction;
  categoryName?: string;
  accountName?: string;
  highlight?: string;
  onSelect: (tx: Transaction) => void;
  firstOfDay: boolean;
}>(({ tx, categoryName, accountName, highlight, onSelect, firstOfDay }) => {
  const isIncome = tx.type === 'income';
  const isTransfer = tx.type === 'transfer';
  const categoryLabel = categoryName || 'Uncategorized';
  const methodLabel = tx.paymentMethod && tx.paymentMethod !== 'Other' ? tx.paymentMethod : null;
  const sourceLabel =
    tx.source === 'screenshot' ? 'Scan' : tx.source === 'statement' ? 'Statement' : tx.source === 'upi_share' ? 'Share' : null;
  const meta = [categoryLabel, accountName, methodLabel, sourceLabel].filter(Boolean).join(' · ');
  return (
    <button
      type="button"
      onClick={() => {
        triggerHaptic('selection');
        onSelect(tx);
      }}
      aria-label={`${tx.merchant || 'Unknown'}, ${tx.type}, ${formatMoney(tx.amount)}`}
      className="relative grid w-full grid-cols-[52px_1fr_auto] items-center gap-3 px-1 py-3 min-h-[64px] text-left active:bg-[var(--bg-surface-1)] rounded-2xl transition-colors"
      style={{ minHeight: 44 }}
    >
      <span className="flex flex-col items-center gap-1" aria-hidden>
        <span className={`tabular-nums text-[11px] font-semibold ${firstOfDay ? 'text-[var(--color-accent)]' : 'text-[var(--text-tertiary)]'}`}>
          {tx.time ? formatTime(tx.time).replace(' ', '') : '··:··'}
        </span>
        <span className="w-px flex-1 bg-[var(--border-subtle)]" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-bold text-[var(--text-primary)]">
          <HighlightText text={tx.merchant || 'Unknown'} query={highlight} />
        </span>
        <span className="mt-0.5 block truncate text-[12.5px] text-[var(--text-secondary)]">{meta}</span>
      </span>
      <span
        className={`nyvessa-num shrink-0 text-[15px] font-bold ${
          isIncome ? 'text-emerald-600 dark:text-emerald-400' : isTransfer ? 'text-[var(--text-secondary)]' : 'text-[var(--text-primary)]'
        }`}
      >
        {isIncome ? `+${formatMoney(tx.amount)}` : isTransfer ? formatMoney(tx.amount) : `−${formatMoney(tx.amount)}`}
      </span>
    </button>
  );
});
JournalRow.displayName = 'JournalRow';

const HighlightText: React.FC<{ text: string; query?: string }> = ({ text, query }) => {
  const q = (query ?? '').trim().toLowerCase();
  if (!q || q.length < 2) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(q);
  if (idx < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-[var(--color-accent-muted)] text-inherit rounded px-0.5">
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
};

/**
 * 0.6.1 JOURNAL — real timeline on the query architecture.
 * Cursor pagination + VirtualList + search/filter compose server-side.
 * Single filter owner: useTransactionViewStore; query store executes.
 */
export const TransactionsScreen: React.FC<TransactionsScreenProps> = ({ onOpenCapture }) => {
  const categories = useTransactionStore((s) => s.categories);
  const accounts = useTransactionStore((s) => s.accounts);
  const push = useNavigationStore((s) => s.push);

  const rows = useTransactionQueryStore((s) => s.rows);
  const nextCursor = useTransactionQueryStore((s) => s.nextCursor);
  const qLoading = useTransactionQueryStore((s) => s.isLoading);
  const qLoadingMore = useTransactionQueryStore((s) => s.isLoadingMore);
  const qError = useTransactionQueryStore((s) => s.error);
  const loadFirst = useTransactionQueryStore((s) => s.loadFirst);
  const loadMore = useTransactionQueryStore((s) => s.loadMore);
  const refresh = useTransactionQueryStore((s) => s.refresh);

  const searchInput = useTransactionViewStore((s) => s.searchInput);
  const setSearchInput = useTransactionViewStore((s) => s.setSearchInput);
  const currentSort = useTransactionViewStore((s) => s.currentSort);
  const setCurrentSort = useTransactionViewStore((s) => s.setCurrentSort);
  const activeFilter = useTransactionViewStore((s) => s.activeFilter);
  const setActiveFilter = useTransactionViewStore((s) => s.setActiveFilter);

  const [debouncedQuery, setDebouncedQuery] = useState(searchInput);
  const [isFilterSheetOpen, setIsFilterSheetOpen] = useState(false);
  const [isSortSheetOpen, setIsSortSheetOpen] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchInput), 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Compose query-store filter from the single view-owner filter + debounced search.
  const composed = useMemo(
    () => ({ ...activeFilter, query: debouncedQuery }),
    [activeFilter, debouncedQuery]
  );
  const composedKey = JSON.stringify(composed);
  useEffect(() => {
    void loadFirst(composed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [composedKey]);

  const categoryMap = useMemo(() => {
    const map = new Map<string, string>();
    (categories || []).forEach((c) => map.set(c.id, c.name));
    return map;
  }, [categories]);
  const accountMap = useMemo(() => {
    const map = new Map<string, string>();
    (accounts || []).forEach((a) => map.set(a.id, a.name));
    return map;
  }, [accounts]);

  const now = new Date();
  const todayStr = localDateISO(now);
  const yesterdayStr = localDatePlusDays(now, -1);

  const dayLabel = useCallback(
    (dateStr: string) => {
      if (dateStr === todayStr) return { day: 'Today', dateLabel: '' };
      if (dateStr === yesterdayStr) return { day: 'Yesterday', dateLabel: '' };
      try {
        const d = new Date(dateStr + 'T12:00:00');
        return {
          day: d.toLocaleDateString('en-US', { weekday: 'long' }),
          dateLabel: d.toLocaleDateString('en-US', { day: 'numeric', month: 'long' }),
        };
      } catch {
        return { day: dateStr, dateLabel: '' };
      }
    },
    [todayStr, yesterdayStr]
  );

  // Client-side sort only for non-canonical orders, over loaded rows.
  const sorted = useMemo(() => {
    const list = [...rows];
    switch (currentSort) {
      case 'date-asc':
        return list.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
      case 'amount-desc':
        return list.sort((a, b) => (b.amount || 0) - (a.amount || 0));
      case 'amount-asc':
        return list.sort((a, b) => (a.amount || 0) - (b.amount || 0));
      case 'merchant-asc':
        return list.sort((a, b) => (a.merchant || '').localeCompare(b.merchant || ''));
      default:
        return list;
    }
  }, [rows, currentSort]);

  const flat: FlatItem[] = useMemo(() => {
    const out: FlatItem[] = [];
    let lastDate = '';
    let dayFirstPushed = false;
    const dayTotals = new Map<string, { expense: number; income: number }>();
    for (const tx of sorted) {
      if (!tx) continue;
      const d = dayTotals.get(tx.date) || { expense: 0, income: 0 };
      if (tx.type === 'expense') d.expense += tx.amount || 0;
      if (tx.type === 'income') d.income += tx.amount || 0;
      dayTotals.set(tx.date, d);
    }
    for (const tx of sorted) {
      if (tx.date !== lastDate) {
        lastDate = tx.date;
        dayFirstPushed = false;
        const lbl = dayLabel(tx.date);
        const tot = dayTotals.get(tx.date) || { expense: 0, income: 0 };
        out.push({
          key: `day:${tx.date}`,
          kind: 'day',
          date: tx.date,
          day: lbl.day,
          dateLabel: lbl.dateLabel || tx.date,
          expense: tot.expense,
          income: tot.income,
        });
      }
      out.push({ key: `tx:${tx.id}`, kind: 'tx', tx, firstOfDay: !dayFirstPushed });
      dayFirstPushed = true;
    }
    return out;
  }, [sorted, dayLabel]);

  const handleSelect = useCallback(
    (tx: Transaction) => {
      push('TransactionDetail', { id: tx.id });
    },
    [push]
  );

  const activeFilterCount =
    (activeFilter.type && activeFilter.type !== 'all' ? 1 : 0) +
    (activeFilter.categoryId ? 1 : 0) +
    (activeFilter.accountId ? 1 : 0) +
    (activeFilter.paymentMethod ? 1 : 0) +
    (activeFilter.startDate || activeFilter.endDate ? 1 : 0) +
    (activeFilter.minAmount !== undefined || activeFilter.maxAmount !== undefined ? 1 : 0);

  const handleResetFilters = () => {
    triggerHaptic('light');
    useTransactionViewStore.getState().resetFilters();
  };

  const isEmpty = !qLoading && !qError && rows.length === 0;

  return (
    <>
      <FadeThrough className="nyvessa-journal w-full px-5 pt-2 pb-28">
        <div className="flex items-end justify-between px-1">
          <div>
            <h1 className={`${typeRoles.headline} text-[var(--text-primary)]`}>Journal</h1>
            <p className={`mt-0.5 ${typeRoles.bodySmall} tabular-nums text-[var(--text-tertiary)]`}>
              {rows.length} records{nextCursor ? ' · more below' : ''}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setIsSortSheetOpen(true);
              }}
              aria-label="Sort transactions"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-2xl text-[var(--text-secondary)] active:bg-[var(--bg-surface-1)] active:scale-95 transition-[transform,background-color]"
            >
              <ArrowUpDown className="h-[18px] w-[18px]" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setIsFilterSheetOpen(true);
              }}
              aria-label={`Filter transactions${activeFilterCount > 0 ? `, ${activeFilterCount} active` : ''}`}
              className={`relative flex min-h-[44px] min-w-[44px] items-center justify-center rounded-2xl active:bg-[var(--bg-surface-1)] active:scale-95 transition-[transform,background-color] ${
                activeFilterCount > 0 ? 'text-[var(--color-accent)]' : 'text-[var(--text-secondary)]'
              }`}
            >
              <SlidersHorizontal className="h-[18px] w-[18px]" aria-hidden />
              {activeFilterCount > 0 && (
                <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--color-accent)] px-1 text-[10px] font-bold text-[var(--color-accent-contrast)]" aria-hidden>
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>
        </div>

        <div className="relative mt-3">
          <Search className="absolute left-1 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-tertiary)]" aria-hidden />
          <input
            type="search"
            enterKeyHint="search"
            autoComplete="on"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-label="Search transactions"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search merchant, note, reference, amount"
            className="w-full border-b border-[var(--border-subtle)] bg-transparent py-3 pl-7 pr-10 text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--color-accent)] focus:outline-none"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput('')}
              aria-label="Clear search"
              className="absolute right-0 top-1/2 flex min-h-[44px] min-w-[44px] -translate-y-1/2 items-center justify-center text-[var(--text-tertiary)]"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
        </div>

        <div className="mt-1 flex gap-5 overflow-x-auto px-1" role="tablist" aria-label="Transaction type">
          {(['all', 'expense', 'income', 'transfer'] as const).map((id) => {
            const active = (activeFilter.type ?? 'all') === id;
            const label = id === 'all' ? 'All' : id === 'expense' ? 'Out' : id === 'income' ? 'In' : 'Moved';
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  triggerHaptic('selection');
                  setActiveFilter((prev) => ({ ...prev, type: id }));
                }}
                className={`relative min-h-[44px] py-2 text-[14px] transition-colors ${
                  active ? 'font-bold text-[var(--text-primary)]' : 'font-medium text-[var(--text-tertiary)]'
                }`}
              >
                {label}
                {active && (
                  <motion.span
                    layoutId="nyv-type-rail"
                    className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-[var(--color-accent)]"
                    aria-hidden
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-4">
          {qLoading ? (
            <LoadingComposition label="Loading journal" lines={5} />
          ) : qError ? (
            <div role="alert" className="nyvessa-state">
              <h2>Journal unavailable</h2>
              <p>{qError}</p>
              <button type="button" onClick={() => refresh()} style={{ minHeight: 44 }}>
                Retry
              </button>
            </div>
          ) : isEmpty ? (
            <EmptyComposition
              artwork="emptyTransactions"
              title={debouncedQuery || activeFilterCount > 0 ? 'Nothing matches' : 'Your money story starts here'}
              body={debouncedQuery || activeFilterCount > 0 ? 'Try a different search or reset your filters.' : 'Every payment you capture becomes part of this journal.'}
              actionLabel={debouncedQuery || activeFilterCount > 0 ? 'Reset filters' : 'Add expense'}
              onAction={() => {
                if (debouncedQuery || activeFilterCount > 0) handleResetFilters();
                else {
                  triggerHaptic('medium');
                  onOpenCapture();
                }
              }}
            />
          ) : (
            <>
              <VirtualList<FlatItem>
                items={flat}
                height="62vh"
                label="Journal timeline"
                getRowHeight={(i) => (flat[i]?.kind === 'day' ? 44 : 76)}
                onNearEnd={() => {
                  if (nextCursor && !qLoadingMore) void loadMore();
                }}
                renderRow={(item) => {
                  if (item.kind === 'day') {
                    return (
                      <div className="nyvessa-dayhead" role="heading" aria-level={2}>
                        <h2>
                          {item.day}
                          <span>{item.dateLabel}</span>
                        </h2>
                        {(item.expense > 0 || item.income > 0) && (
                          <p className="nyvessa-num">
                            {item.expense > 0 ? `−${formatMoney(item.expense)}` : ''}
                            {item.expense > 0 && item.income > 0 ? ' · ' : ''}
                            {item.income > 0 ? `+${formatMoney(item.income)}` : ''}
                          </p>
                        )}
                      </div>
                    );
                  }
                  return (
                    <JournalRow
                      tx={item.tx}
                      categoryName={item.tx.categoryId ? categoryMap.get(item.tx.categoryId) : undefined}
                      accountName={accountMap.get(item.tx.accountId)}
                      highlight={debouncedQuery}
                      onSelect={handleSelect}
                      firstOfDay={item.firstOfDay}
                    />
                  );
                }}
              />
              {qLoadingMore && (
                <p role="status" className="nyvessa-more">
                  Loading more…
                </p>
              )}
            </>
          )}
        </div>
      </FadeThrough>

      <FilterSheet
        isOpen={isFilterSheetOpen}
        onClose={() => setIsFilterSheetOpen(false)}
        filter={activeFilter}
        onApplyFilter={(patch) => setActiveFilter((prev) => ({ ...prev, ...patch }))}
        onResetFilter={handleResetFilters}
      />
      <SortSheet
        isOpen={isSortSheetOpen}
        onClose={() => setIsSortSheetOpen(false)}
        currentSort={currentSort}
        onSelectSort={(s) => setCurrentSort(s)}
      />
    </>
  );
};
