import React from 'react';

/**
 * Windowed list with optional variable row heights.
 * Fixed mode: uniform rowHeight (fast path). Variable mode: getRowHeight(i).
 * Keeps Journal/Search smooth at 1k–50k rows without a DOM per row.
 */
export function VirtualList<T>({
  items,
  rowHeight,
  getRowHeight,
  height,
  overscan = 8,
  renderRow,
  onNearEnd,
  label,
}: {
  items: T[];
  rowHeight?: number;
  getRowHeight?: (index: number) => number;
  height: number | string;
  overscan?: number;
  renderRow: (item: T, index: number) => React.ReactNode;
  onNearEnd?: () => void;
  label?: string;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = React.useState(0);
  const viewportH = typeof height === 'number' ? height : 640;

  const offsets = React.useMemo(() => {
    if (!getRowHeight) return null;
    const arr = new Array<number>(items.length + 1);
    arr[0] = 0;
    for (let i = 0; i < items.length; i++) arr[i + 1] = arr[i] + Math.max(24, getRowHeight(i));
    return arr;
  }, [items.length, getRowHeight]);

  const totalH = offsets
    ? offsets[offsets.length - 1]
    : items.length * (rowHeight ?? 72);

  let start = 0;
  let end = items.length;
  if (offsets) {
    // Binary search first visible.
    let lo = 0;
    let hi = items.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((offsets[mid + 1] ?? 0) < scrollTop - overscan * 72) lo = mid + 1;
      else hi = mid;
    }
    start = Math.max(0, lo - 1);
    let y = offsets[start] ?? 0;
    end = start;
    while (end < items.length && y < scrollTop + viewportH + overscan * 72) {
      y += Math.max(24, getRowHeight?.(end) ?? rowHeight ?? 72);
      end += 1;
    }
  } else {
    const rh = rowHeight ?? 72;
    start = Math.max(0, Math.floor(scrollTop / rh) - overscan);
    end = Math.min(items.length, start + Math.ceil(viewportH / rh) + overscan * 2);
  }
  const slice = items.slice(start, end);

  const topOf = (i: number) => (offsets ? (offsets[i] ?? 0) : i * (rowHeight ?? 72));
  const heightOf = (i: number) =>
    offsets ? (offsets[i + 1] ?? 0) - (offsets[i] ?? 0) : (rowHeight ?? 72);

  const handleScroll = React.useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setScrollTop(el.scrollTop);
    if (onNearEnd && el.scrollHeight - el.scrollTop - el.clientHeight < 640) onNearEnd();
  }, [onNearEnd]);

  const rowKey = (item: T, i: number) => {
    const rec = item as unknown as { id?: unknown; key?: unknown };
    if (typeof rec.key === 'string') return rec.key;
    if (typeof rec.id === 'string') return `${rec.id}:${i}`;
    return `row:${i}`;
  };

  return (
    <div
      ref={ref}
      role="feed"
      aria-label={label ?? 'Transactions'}
      aria-busy={false}
      onScroll={handleScroll}
      style={{ height, overflowY: 'auto', position: 'relative', WebkitOverflowScrolling: 'touch' }}
    >
      <div style={{ height: totalH, position: 'relative' }}>
        {slice.map((item, k) => {
          const i = start + k;
          return (
            <div
              key={rowKey(item, i)}
              style={{ position: 'absolute', top: topOf(i), left: 0, right: 0, height: heightOf(i) }}
            >
              {renderRow(item, i)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
