import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { motionDurations, motionEasings } from '../../styles/motion';
import {
  Search,
  SlidersHorizontal,
  ArrowUpDown,
  X,
  Plus,
} from 'lucide-react';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useTransactionViewStore } from '../../store/useTransactionViewStore';
import { formatINR, formatTime } from '../../utils/formatters';
import { useActiveCurrency } from '../../utils/useActiveCurrency';
import { Transaction } from '../../types';
import { FilterSheet } from '../selectors/FilterSheet';
import { SortSheet } from '../selectors/SortSheet';
import { triggerHaptic } from '../../utils/haptics';
import { NyvessaChip } from '../ui/primitives';
import { NyvessaEmptyState } from '../ui/EmptyState';
import { NyvessaSkeleton, SkeletonGroup } from '../ui/Skeleton';

/** Small circle skeleton for the loading row (avatar-shaped placeholder). */
const SkeletonCircle: React.FC = () => (
  <div aria-hidden className="nyvessa-skeleton relative overflow-hidden h-11 w-11 rounded-full shrink-0 bg-[var(--bg-surface-2)] border border-[var(--border-subtle)]" />
);

interface TransactionsScreenProps {
  onSelectTransaction: (tx: Transaction) => void;
  onOpenCapture: () => void;
}

const INITIAL_RENDER_LIMIT = 120;
const RENDER_LIMIT_STEP = 120;

const TransactionRow = React.memo<{
  tx: Transaction;
  categoryName?: string;
  currency: string;
  highlight?: string;
  onSelect: (tx: Transaction) => void;
}>(({ tx, categoryName, currency, highlight, onSelect }) => {
  const isIncome = tx.type === 'income';
  const isTransfer = tx.type === 'transfer';

  return (
    <motion.div
      exit={{ opacity: 0 }}
      transition={{ duration: motionDurations.micro, ease: motionEasings.out }}
      onClick={() => {
        triggerHaptic('selection');
        onSelect(tx);
      }}
      className="py-3 min-h-[64px] flex items-center justify-between cursor-pointer rounded-2xl px-2.5 -mx-2.5 active:scale-[0.99] active:bg-[var(--bg-surface-2)] transition-transform"
    >
      <div className="space-y-0.5 max-w-[65%]">
        <div className="text-[15px] font-bold text-slate-900 dark:text-neutral-100 truncate">
          <HighlightText text={tx.merchant} query={highlight} />
        </div>
        <div className="text-[13px] text-slate-500 dark:text-neutral-400 flex items-center gap-1.5 truncate">
          <span>
            {categoryName || (isIncome ? 'Income' : isTransfer ? 'Transfer' : 'Expense')}
          </span>
          <span>·</span>
          <span>{tx.paymentMethod}</span>
          {tx.time && (
            <>
              <span>·</span>
              <span>{formatTime(tx.time)}</span>
            </>
          )}
        </div>
      </div>

      <div
        className={`text-sm font-bold font-mono tabular-nums text-right shrink-0 ${
          isIncome
            ? 'text-income'
            : isTransfer
            ? 'text-transfer'
            : 'text-slate-900 dark:text-neutral-100'
        }`}
      >
        {isIncome ? `+${formatINR(tx.amount)}` : isTransfer ? `${formatINR(tx.amount)}` : `−${formatINR(tx.amount)}`}
      </div>
    </motion.div>
  );
});
TransactionRow.displayName = 'TransactionRow';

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

export const TransactionsScreen: React.FC<TransactionsScreenProps> = ({
  onSelectTransaction,
  onOpenCapture,
}) => {
  // Granular store subscriptions — avoid whole-tree rerenders on unrelated state changes
  const transactions = useTransactionStore((s) => s.transactions);
  const categories = useTransactionStore((s) => s.categories);
  const isLoading = useTransactionStore((s) => s.isLoading);
  // Currency subscription re-formats all amounts when Settings > Currency changes
  const currency = useActiveCurrency();

  const [searchInput, setSearchInput] = [useTransactionViewStore((s) => s.searchInput), useTransactionViewStore((s) => s.setSearchInput)];
  const [debouncedQuery, setDebouncedQuery] = useState(useTransactionViewStore.getState().searchInput);
  const [isFilterSheetOpen, setIsFilterSheetOpen] = useState(false);
  const [isSortSheetOpen, setIsSortSheetOpen] = useState(false);
  const [currentSort, setCurrentSort] = [useTransactionViewStore((s) => s.currentSort), useTransactionViewStore((s) => s.setCurrentSort)];
  const [renderLimit, setRenderLimit] = useState(INITIAL_RENDER_LIMIT);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);

  // Debounce search so keystrokes don't refilter/re-render the entire list
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput);
      setRenderLimit(INITIAL_RENDER_LIMIT);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Filter state lives in the view store so it survives tab switches
  const [activeFilter, setActiveFilter] = [useTransactionViewStore((s) => s.activeFilter), useTransactionViewStore((s) => s.setActiveFilter)];

  // Reset render window when filters/sort change
  useEffect(() => {
    setRenderLimit(INITIAL_RENDER_LIMIT);
  }, [activeFilter, currentSort]);

  // O(1) category lookups instead of find() inside loops
  const categoryMap = useMemo(() => {
    const map = new Map<string, string>();
    (categories || []).forEach((c) => map.set(c.id, c.name));
    return map;
  }, [categories]);

  const now = new Date();
  const todayStr = now.toISOString().split('T')[0];
  const yesterdayDate = new Date(now);
  yesterdayDate.setDate(now.getDate() - 1);
  const yesterdayStr = yesterdayDate.toISOString().split('T')[0];

  const formatTimelineHeader = useMemo(() => {
    return (dateStr: string) => {
      if (dateStr === todayStr) return 'TODAY';
      if (dateStr === yesterdayStr) return 'YESTERDAY';
      try {
        const d = new Date(dateStr + 'T12:00:00');
        return d.toLocaleDateString('en-US', {
          weekday: 'long',
          day: 'numeric',
          month: 'short',
        });
      } catch {
        return dateStr;
      }
    };
  }, [todayStr, yesterdayStr]);

  // Filtered & Sorted Transactions
  const processedTransactions = useMemo(() => {
    let list = [...(transactions || [])].filter((t): t is Transaction => Boolean(t && t.id));

    // 1. Search Query filter (merchant, notes, reference, upi, category)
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

    // 2. Type filter
    if (activeFilter.type && activeFilter.type !== 'all') {
      list = list.filter((t) => t.type === activeFilter.type);
    }

    // 3. Category filter
    if (activeFilter.categoryId) {
      list = list.filter((t) => t.categoryId === activeFilter.categoryId);
    }

    // 4. Account filter
    if (activeFilter.accountId) {
      list = list.filter(
        (t) => t.accountId === activeFilter.accountId || t.toAccountId === activeFilter.accountId
      );
    }

    // 5. Payment method filter
    if (activeFilter.paymentMethod) {
      list = list.filter((t) => t.paymentMethod === activeFilter.paymentMethod);
    }

    // 6. Min & Max Amount
    if (activeFilter.minAmount !== undefined && !isNaN(activeFilter.minAmount)) {
      list = list.filter((t) => t.amount >= activeFilter.minAmount!);
    }
    if (activeFilter.maxAmount !== undefined && !isNaN(activeFilter.maxAmount)) {
      list = list.filter((t) => t.amount <= activeFilter.maxAmount!);
    }

    // 7. Sorting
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

  // Group transactions by date (bounded by renderLimit for smooth scrolling at scale)
  const { groupedTransactions, totalMatching } = useMemo(() => {
    const groups: {
      label: string;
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

      const label = formatTimelineHeader(tx.date);

      let group = groups[groups.length - 1];
      if (!group || group.date !== tx.date) {
        group = { label, date: tx.date, items: [], totalExpense: 0, totalIncome: 0 };
        groups.push(group);
      }
      group.items.push(tx);
      if (tx.type === 'expense') group.totalExpense += tx.amount || 0;
      if (tx.type === 'income') group.totalIncome += tx.amount || 0;
    }

    return { groupedTransactions: groups, totalMatching: processedTransactions.length };
  }, [processedTransactions, renderLimit, formatTimelineHeader]);

  // Incrementally render more rows when the sentinel scrolls into view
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
    (activeFilter.minAmount !== undefined || activeFilter.maxAmount !== undefined ? 1 : 0);

  const typeOptions = [
    { id: 'all' as const, label: 'All' },
    { id: 'expense' as const, label: 'Expenses' },
    { id: 'income' as const, label: 'Income' },
    { id: 'transfer' as const, label: 'Transfers' },
  ];

  const handleResetFilters = () => {
    triggerHaptic('light');
    useTransactionViewStore.getState().resetFilters();
  };

  const hasAnyTransactionsInDb = (transactions || []).length > 0;

  return (
    <>
      <div className="max-w-md mx-auto px-5 pt-3 pb-28 space-y-5">
        {/* Header Context */}
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-neutral-100">
              Activity
            </h2>
            <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
              {processedTransactions.length} of {transactions.length} records
            </p>          </div>

          <div className="flex items-center gap-1.5">
            {/* Sort button */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setIsSortSheetOpen(true);
              }}
              className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl glass-panel-subtle text-slate-600 dark:text-neutral-400 cursor-pointer transition-colors"
              title="Sort transactions"
            >
              <ArrowUpDown className="w-4 h-4 stroke-[2.2]" />
            </button>

            {/* Filter drawer button */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setIsFilterSheetOpen(true);
              }}
              className={`p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl glass-panel-subtle relative cursor-pointer transition-colors ${
                activeFilterCount > 0
                  ? 'text-[var(--color-accent)] ring-1 ring-[var(--color-accent)]/30'
                  : 'text-slate-600 dark:text-neutral-400'
              }`}
              title="Filter transactions"
            >
              <SlidersHorizontal className="w-4 h-4 stroke-[2.2]" />
              {activeFilterCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[var(--color-accent)] text-[10px] font-bold text-[var(--color-accent-contrast)] flex items-center justify-center">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Search Bar */}
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 stroke-[2.2]" />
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
            placeholder="Search merchant, notes, UPI, ref, amount..."
            className="w-full pl-9 pr-8 py-2.5 rounded-2xl bg-[var(--bg-surface-1)] border border-[var(--border-glass)] text-xs font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:border-[var(--color-accent)] transition-all"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Type Segment Chips */}
        <div className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          {typeOptions.map((opt) => (
            <NyvessaChip
              key={opt.id}
              active={activeFilter.type === opt.id}
              onClick={() => {
                triggerHaptic('selection');
                setActiveFilter((prev) => ({ ...prev, type: opt.id }));
              }}
            >
              {opt.label}
            </NyvessaChip>
          ))}
        </div>

        {/* Loading State */}
        {isLoading && !hasAnyTransactionsInDb ? (
          <div className="glass-card rounded-3xl p-5 mt-4" role="status" aria-label="Loading activity">
            <div className="flex items-center gap-3 pb-4">
              <SkeletonCircle />
              <div className="flex-1 space-y-2">
                <NyvessaSkeleton variant="line" className="w-1/2" />
                <NyvessaSkeleton variant="line" className="w-1/3" />
              </div>
            </div>
            <SkeletonGroup lines={4} />
          </div>
        ) : !hasAnyTransactionsInDb ? (
          /* Empty State: Zero Transactions in App */
          <div className="glass-card rounded-3xl p-8 text-center space-y-3 mt-4">
            <div className="text-base font-bold text-slate-900 dark:text-neutral-100">
              Nothing here yet.
            </div>
            <p className="text-xs text-slate-500 dark:text-neutral-400 max-w-xs mx-auto">
              Add your first expense to start building your financial picture.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('medium');
                  onOpenCapture();
                }}
                className="px-4 py-2.5 min-h-[44px] rounded-2xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-bold shadow-xs active:scale-[0.99] transition-transform cursor-pointer"
              >
                Add expense
              </button>
            </div>
          </div>
        ) : processedTransactions.length === 0 ? (
          /* Empty State: Filter / Search has no results */
          <NyvessaEmptyState
            preset="search"
            title="No matching transactions"
            body="Try adjusting or resetting your search terms and filters."
            actionLabel="Reset Filters"
            onAction={handleResetFilters}
          />
        ) : (
          /* Timeline stream */
          <div className="space-y-6 pt-1">
            {groupedTransactions.map((group) => (
              <div key={group.date} className="space-y-2">
                {/* Timeline Header (TODAY / YESTERDAY / Monday, 17 Aug) */}
                <div className="flex items-center justify-between px-1">
                  <span className="text-[11px] font-bold tracking-wider uppercase text-slate-500 dark:text-neutral-400">
                    {group.label}
                  </span>
                  {group.totalExpense > 0 && (
                    <span className="text-xs font-mono font-semibold text-slate-500 dark:text-neutral-400">
                      −{formatINR(group.totalExpense)}
                    </span>
                  )}
                </div>

                {/* Elegant Timeline Rows (Strong financial typography).
                    glass-card (not glass-elevated): the list can contain
                    dozens of groups — blur surfaces here kill scroll FPS.
                    Exit-only motion: removals fade, entries appear instantly
                    so filtering never replays entrance animation. */}
                <div className="glass-card rounded-3xl px-4 py-1 divide-y divide-slate-100 dark:divide-white/[0.04]">
                  <AnimatePresence initial={false}>
                    {group.items.map((tx) => {
                      if (!tx) return null;
                      return (
                        <TransactionRow
                          key={tx.id}
                          tx={tx}
                          categoryName={tx.categoryId ? categoryMap.get(tx.categoryId) : undefined}
                          currency={currency}
                          highlight={debouncedQuery}
                          onSelect={handleSelect}
                        />
                      );
                    })}
                  </AnimatePresence>
                </div>
              </div>
            ))}
            {/* Sentinel: renders more history when scrolled near */}
            <div ref={loadMoreSentinelRef} aria-hidden="true" />
            {renderLimit < totalMatching && (
              <button
                type="button"
                onClick={() => setRenderLimit((prev) => prev + RENDER_LIMIT_STEP)}
                className="w-full py-2 min-h-[44px] text-xs font-semibold text-slate-500 dark:text-neutral-400 cursor-pointer"
              >
                Load older transactions ({totalMatching - renderLimit} more)
              </button>
            )}
          </div>
        )}
      </div>

      {/* Filter Sheet */}
      <FilterSheet
        isOpen={isFilterSheetOpen}
        onClose={() => setIsFilterSheetOpen(false)}
        filter={activeFilter}
        onApplyFilter={(updated) => setActiveFilter((prev) => ({ ...prev, ...updated }))}
        onResetFilter={() => useTransactionViewStore.getState().resetFilters()}
      />

      {/* Sort Sheet */}
      <SortSheet
        isOpen={isSortSheetOpen}
        onClose={() => setIsSortSheetOpen(false)}
        selectedSort={currentSort}
        onSelect={(s) => setCurrentSort(s)}
      />
    </>
  );
};
