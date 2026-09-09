import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { motionDurations, motionEasings } from '../../styles/motion';
import {
  Search,
  SlidersHorizontal,
  ArrowUpDown,
  X,
} from 'lucide-react';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useTransactionViewStore } from '../../store/useTransactionViewStore';
import { formatMoney, formatTime } from '../../utils/formatters';
import { CoreCalculations } from '../../finance/calculations/coreCalculations';
import { localDateISO, localDatePlusDays, monthRangeLocal } from '../../utils/dates';
import { useActiveCurrency } from '../../utils/useActiveCurrency';
import { Transaction } from '../../types';
import { FilterSheet } from '../selectors/FilterSheet';
import { SortSheet } from '../selectors/SortSheet';
import { triggerHaptic } from '../../utils/haptics';
import { typeRoles } from '../../styles/typography';
import { useTranslation } from '../../i18n/useTranslation';
import { FadeThrough } from '../../styles/motionPrimitives';
import { EmptyComposition, LoadingComposition } from '../ui/screens';
import { NyvessaSkeleton } from '../ui/Skeleton';

interface TransactionsScreenProps {
  onSelectTransaction: (tx: Transaction) => void;
  onOpenCapture: () => void;
}

const INITIAL_RENDER_LIMIT = 120;
const RENDER_LIMIT_STEP = 120;

/**
 * JournalRow — a timeline object: time rail + merchant/category/method +
 * stable tabular amount. Tap expands into the detail story.
 */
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
  // Honest metadata: unknown stays unknown — never invent category/account.
  const categoryLabel = categoryName || 'Uncategorized';
  const methodLabel = tx.paymentMethod && tx.paymentMethod !== 'Other' ? tx.paymentMethod : null;
  const sourceLabel =
    tx.source === 'screenshot' ? 'Scan' : tx.source === 'statement' ? 'Statement' : tx.source === 'upi_share' ? 'Share' : null;
  const meta = [categoryLabel, accountName, methodLabel, sourceLabel].filter(Boolean).join(' · ');
  return (
    <motion.button
      type="button"
      exit={{ opacity: 0 }}
      transition={{ duration: motionDurations.micro, ease: motionEasings.out }}
      onClick={() => {
        triggerHaptic('selection');
        onSelect(tx);
      }}
      aria-label={`${tx.merchant}, ${formatMoney(tx.amount)}`}
      className="relative grid w-full grid-cols-[52px_1fr_auto] items-center gap-3 px-1 py-3 min-h-[64px] text-left active:bg-[var(--bg-surface-1)] rounded-2xl transition-colors"
    >
      {/* Time rail */}
      <span className="flex flex-col items-center gap-1" aria-hidden>
        <span className={`tabular-nums text-[11px] font-semibold ${firstOfDay ? 'text-[var(--color-accent)]' : 'text-[var(--text-tertiary)]'}`}>
          {tx.time ? formatTime(tx.time).replace(' ', '') : '··:··'}
        </span>
        <span className="w-px flex-1 bg-[var(--border-subtle)]" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-bold text-[var(--text-primary)]">
          <HighlightText text={tx.merchant} query={highlight} />
        </span>
        <span className="mt-0.5 block truncate text-[12.5px] text-[var(--text-secondary)]">
          {meta}
        </span>
      </span>
      <span
        className={`shrink-0 tabular-nums text-[15px] font-bold ${
          isIncome ? 'text-emerald-600 dark:text-emerald-400' : isTransfer ? 'text-[var(--text-secondary)]' : 'text-[var(--text-primary)]'
        }`}
      >
        {isIncome ? `+${formatMoney(tx.amount)}` : isTransfer ? formatMoney(tx.amount) : `−${formatMoney(tx.amount)}`}
      </span>
    </motion.button>
  );
});
JournalRow.displayName = 'JournalRow';

/** Subtle search-match highlight — accent wash, never layout-shifting. */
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
 * v0.5 TRANSACTIONS — a financial journal, rebuilt from zero.
 * Date mastheads → time-railed rows → day totals. Search + type rail +
 * sort/filter stay quiet until needed.
 */
export const TransactionsScreen: React.FC<TransactionsScreenProps> = ({
  onSelectTransaction,
  onOpenCapture,
}) => {
  const transactions = useTransactionStore((s) => s.transactions);
  const categories = useTransactionStore((s) => s.categories);
  const accounts = useTransactionStore((s) => s.accounts);
  const isLoading = useTransactionStore((s) => s.isLoading);
  const { t } = useTranslation();
  const currency = useActiveCurrency();
  void currency;

  const [searchInput, setSearchInput] = [useTransactionViewStore((s) => s.searchInput), useTransactionViewStore((s) => s.setSearchInput)];
  const [debouncedQuery, setDebouncedQuery] = useState(useTransactionViewStore.getState().searchInput);
  const [isFilterSheetOpen, setIsFilterSheetOpen] = useState(false);
  const [isSortSheetOpen, setIsSortSheetOpen] = useState(false);
  const [currentSort, setCurrentSort] = [useTransactionViewStore((s) => s.currentSort), useTransactionViewStore((s) => s.setCurrentSort)];
  const [renderLimit, setRenderLimit] = useState(INITIAL_RENDER_LIMIT);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput);
      setRenderLimit(INITIAL_RENDER_LIMIT);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const [activeFilter, setActiveFilter] = [useTransactionViewStore((s) => s.activeFilter), useTransactionViewStore((s) => s.setActiveFilter)];

  useEffect(() => {
    setRenderLimit(INITIAL_RENDER_LIMIT);
  }, [activeFilter, currentSort]);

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

  const formatDayMasthead = useMemo(() => {
    return (dateStr: string) => {
      if (dateStr === todayStr) return { day: 'Today', date: formatDayDate(dateStr) };
      if (dateStr === yesterdayStr) return { day: 'Yesterday', date: formatDayDate(dateStr) };
      try {
        const d = new Date(dateStr + 'T12:00:00');
        return {
          day: d.toLocaleDateString('en-US', { weekday: 'long' }),
          date: d.toLocaleDateString('en-US', { day: 'numeric', month: 'long' }),
        };
      } catch {
        return { day: dateStr, date: '' };
      }
    };
  }, [todayStr, yesterdayStr]);

  const processedTransactions = useMemo(() => {
    let list = [...(transactions || [])].filter((t): t is Transaction => Boolean(t && t.id));
    const q = debouncedQuery.toLowerCase().trim();
    if (q) {
      list = list.filter((t) => {
        const catName = t.categoryId ? categoryMap.get(t.categoryId) : undefined;
        return (
          (t.merchant && t.merchant.toLowerCase().includes(q)) ||
          (t.notes && t.notes.toLowerCase().includes(q)) ||
          (t.referenceNumber && t.referenceNumber.toLowerCase().includes(q)) ||
          (t.upiId && t.upiId.toLowerCase().includes(q)) ||
          (catName && catName.toLowerCase().includes(q)) ||
          t.amount.toString().includes(q)
        );
      });
    }
    if (activeFilter.type && activeFilter.type !== 'all') {
      list = list.filter((t) => t.type === activeFilter.type);
    }
    if (activeFilter.categoryId) {
      list = list.filter((t) => t.categoryId === activeFilter.categoryId);
    }
    if (activeFilter.accountId) {
      list = list.filter(
        (t) => t.accountId === activeFilter.accountId || t.toAccountId === activeFilter.accountId
      );
    }
    if (activeFilter.paymentMethod) {
      list = list.filter((t) => t.paymentMethod === activeFilter.paymentMethod);
    }
    if (activeFilter.startDate) {
      list = list.filter((t) => t.date && t.date >= activeFilter.startDate!);
    }
    if (activeFilter.endDate) {
      list = list.filter((t) => t.date && t.date <= activeFilter.endDate!);
    }
    if (activeFilter.minAmount !== undefined && !isNaN(activeFilter.minAmount)) {
      list = list.filter((t) => t.amount >= activeFilter.minAmount!);
    }
    if (activeFilter.maxAmount !== undefined && !isNaN(activeFilter.maxAmount)) {
      list = list.filter((t) => t.amount <= activeFilter.maxAmount!);
    }
    list.sort((a, b) => {
      switch (currentSort) {
        case 'date-asc':
          return (a.timestamp || 0) - (b.timestamp || 0);
        case 'amount-desc':
          return (b.amount || 0) - (a.amount || 0);
        case 'amount-asc':
          return (a.amount || 0) - (b.amount || 0);
        case 'merchant-asc':
          return (a.merchant || '').localeCompare(b.merchant || '');
        case 'date-desc':
        default:
          return (b.timestamp || 0) - (a.timestamp || 0);
      }
    });
    return list;
  }, [transactions, categoryMap, debouncedQuery, activeFilter, currentSort]);

  const { groupedTransactions, totalMatching } = useMemo(() => {
    const groups: {
      label: { day: string; date: string };
      date: string;
      items: Transaction[];
      totalExpense: number;
      totalIncome: number;
    }[] = [];
    let count = 0;
    for (const tx of processedTransactions) {
      if (!tx) continue;
      if (count >= renderLimit) break;
      count++;
      const label = formatDayMasthead(tx.date);
      let group = groups[groups.length - 1];
      if (!group || group.date !== tx.date) {
        group = { label, date: tx.date, items: [], totalExpense: 0, totalIncome: 0 };
        groups.push(group);
      }
      group.items.push(tx);
      if (tx.type === 'expense') group.totalExpense += CoreCalculations.txPaise(tx) / 100;
      if (tx.type === 'income') group.totalIncome += CoreCalculations.txPaise(tx) / 100;
    }
    return { groupedTransactions: groups, totalMatching: processedTransactions.length };
  }, [processedTransactions, renderLimit, formatDayMasthead]);

  useEffect(() => {
    const el = loadMoreSentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setRenderLimit((prev) =>
            prev < totalMatching ? prev + RENDER_LIMIT_STEP : prev
          );
        }
      },
      { rootMargin: '600px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [totalMatching]);

  const handleSelect = useCallback(
    (tx: Transaction) => onSelectTransaction(tx),
    [onSelectTransaction]
  );

  const activeFilterCount =
    (activeFilter.type && activeFilter.type !== 'all' ? 1 : 0) +
    (activeFilter.categoryId ? 1 : 0) +
    (activeFilter.accountId ? 1 : 0) +
    (activeFilter.paymentMethod ? 1 : 0) +
    (activeFilter.startDate || activeFilter.endDate ? 1 : 0) +
    (activeFilter.minAmount !== undefined || activeFilter.maxAmount !== undefined ? 1 : 0);

  const typeOptions = [
    { id: 'all' as const, label: 'All' },
    { id: 'expense' as const, label: 'Out' },
    { id: 'income' as const, label: 'In' },
    { id: 'transfer' as const, label: 'Moved' },
  ];

  const handleResetFilters = () => {
    triggerHaptic('light');
    useTransactionViewStore.getState().resetFilters();
  };

  const hasAnyTransactionsInDb = (transactions || []).length > 0;

  // Month money story — deterministic, paise-based, transfers excluded.
  const monthStory = useMemo(() => {
    const { start, end } = monthRangeLocal(localDateISO());
    let spentPaise = 0;
    let receivedPaise = 0;
    for (const tx of transactions || []) {
      if (!tx || !tx.date || tx.date < start || tx.date > end) continue;
      if (tx.type === 'expense') spentPaise += CoreCalculations.txPaise(tx);
      else if (tx.type === 'income') receivedPaise += CoreCalculations.txPaise(tx);
    }
    return { spentPaise, receivedPaise };
  }, [transactions]);

  return (
    <>
      <FadeThrough className="mx-auto w-full max-w-md px-5 pt-2 pb-28">
        {/* Masthead */}
        <div className="flex items-end justify-between px-1">
          <div>
            <h1 className={`${typeRoles.headline} text-[var(--text-primary)]`}>Journal</h1>
            <p className={`mt-0.5 ${typeRoles.bodySmall} tabular-nums text-[var(--text-tertiary)]`}>
              {processedTransactions.length} of {transactions.length} records
            </p>
            {hasAnyTransactionsInDb && (
              <p className="mt-1 text-[13px] font-semibold tabular-nums text-[var(--text-secondary)]" aria-live="off">
                <span>{t('periodThisMonth')} </span>
                <span>−{formatMoney(monthStory.spentPaise / 100)}</span>
                <span className="text-[var(--text-tertiary)]"> {t('monthSpent')} · </span>
                <span>+{formatMoney(monthStory.receivedPaise / 100)}</span>
                <span className="text-[var(--text-tertiary)]"> {t('monthReceived')}</span>
              </p>
            )}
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

        {/* Quiet search */}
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

        {/* Type rail — text tabs, quiet until active */}
        <div className="mt-1 flex gap-5 overflow-x-auto px-1" role="tablist" aria-label="Transaction type">
          {typeOptions.map((opt) => {
            const active = (activeFilter.type ?? 'all') === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  triggerHaptic('selection');
                  setActiveFilter((prev) => ({ ...prev, type: opt.id }));
                }}
                className={`relative min-h-[44px] py-2 text-[14px] transition-colors ${
                  active ? 'font-bold text-[var(--text-primary)]' : 'font-medium text-[var(--text-tertiary)]'
                }`}
              >
                {opt.label}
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

        {/* Timeline */}
        <div className="mt-4">
          {isLoading && !hasAnyTransactionsInDb ? (
            <LoadingComposition label="Loading journal" lines={5} />
          ) : !hasAnyTransactionsInDb ? (
            <EmptyComposition
              artwork="emptyTransactions"
              title="Your money story starts here"
              body="Every payment you capture becomes part of this journal."
              actionLabel="Add expense"
              onAction={() => {
                triggerHaptic('medium');
                onOpenCapture();
              }}
            />
          ) : processedTransactions.length === 0 ? (
            <EmptyComposition
              artwork="emptyTransactions"
              title="Nothing matches"
              body="Try a different search or reset your filters."
              actionLabel="Reset filters"
              onAction={handleResetFilters}
            />
          ) : (
            <div className="space-y-7">
              {groupedTransactions.map((group) => (
                <section key={group.date} aria-label={`${group.label.day}, ${group.label.date}`}>
                  <div className="sticky top-0 z-[20] -mx-1 bg-[var(--bg-canvas)]/95 px-2 py-1.5 backdrop-blur-sm flex items-baseline justify-between">
                    <h2 className={`${typeRoles.sectionHeading} text-[var(--text-primary)]`}>
                      {group.label.day}
                      <span className="ml-2 font-medium normal-case tracking-normal text-[var(--text-tertiary)]">
                        {group.label.date}
                      </span>
                    </h2>
                    {(group.totalExpense > 0 || group.totalIncome > 0) && (
                      <p className={`${typeRoles.numericSmall} text-[var(--text-tertiary)]`}>
                        {group.totalExpense > 0 ? `−${formatMoney(group.totalExpense)}` : ''}
                        {group.totalExpense > 0 && group.totalIncome > 0 ? ' · ' : ''}
                        {group.totalIncome > 0 ? `+${formatMoney(group.totalIncome)}` : ''}
                      </p>
                    )}
                  </div>
                  <div className="mt-1 divide-y divide-[var(--border-subtle)]">
                    <AnimatePresence initial={false}>
                      {group.items.map((tx, i) => {
                        if (!tx) return null;
                        return (
                          <JournalRow
                            key={tx.id}
                            tx={tx}
                            categoryName={tx.categoryId ? categoryMap.get(tx.categoryId) : undefined}
                            accountName={accountMap.get(tx.accountId)}
                            highlight={debouncedQuery}
                            onSelect={handleSelect}
                            firstOfDay={i === 0}
                          />
                        );
                      })}
                    </AnimatePresence>
                  </div>
                </section>
              ))}
              <div ref={loadMoreSentinelRef} aria-hidden className="h-2" />
              {renderLimit < totalMatching && (
                <div className="flex justify-center py-2" aria-hidden>
                  <NyvessaSkeleton variant="line" className="w-24" />
                </div>
              )}
            </div>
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

function formatDayDate(dateStr: string): string {
  try {
    const d = new Date(dateStr + 'T12:00:00');
    return d.toLocaleDateString('en-US', { day: 'numeric', month: 'long' });
  } catch {
    return '';
  }
}
