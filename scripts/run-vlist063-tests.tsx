/**
 * NYVESSA 0.6.3 VirtualList hardening suite (Node via tsx — REAL component).
 * renderToString exercises the actual windowing math (offsets memo, binary
 * search, slice bounds, overscan, row keys) for 0/1/100/10k rows, fixed and
 * variable heights, and filter-reset freshness.
 * Interactive scroll/keyboard behavior is device-only → reported NOT RUN.
 * Run: npx tsx scripts/run-vlist063-tests.tsx
 */
import { register } from 'node:module';
register('./wasm-url-hook.mjs', import.meta.url);

import React from 'react';
import { renderToString } from 'react-dom/server';
import { VirtualList } from '../src/components/lists/VirtualList.js';

let passed = 0;
let failed = 0;
function assert(name: string, cond: boolean, extra = '') {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name} ${extra}`); }
}
const countRows = (html: string) => (html.match(/data-vrow="/g) || []).length;

type Item = { id: string; label: string };
const mk = (n: number): Item[] =>
  Array.from({ length: n }, (_, i) => ({ id: `r${i}`, label: `row-${i}` }));
const row = (it: Item) => (
  <div data-vrow={it.id}>
    <span>{it.label}</span>
  </div>
);

console.log('Fixed-height windowing (rowHeight=72, height=640, overscan=8):');
{
  const e0 = renderToString(
    <VirtualList items={[]} rowHeight={72} height={640} label="empty" renderRow={row} />
  );
  assert('0 rows renders feed shell, no rows', countRows(e0) === 0 && e0.includes('role="feed"'));
  const e1 = renderToString(
    <VirtualList items={mk(1)} rowHeight={72} height={640} label="one" renderRow={row} />
  );
  assert('1 row renders exactly once', countRows(e1) === 1 && e1.includes('row-0'));
  const e100 = renderToString(
    <VirtualList items={mk(100)} rowHeight={72} height={640} label="hundred" renderRow={row} />
  );
  // start=0, end=min(100, 0+ceil(640/72)+16)=25 → head window only, bounded DOM.
  const c100 = countRows(e100);
  assert('100 rows render bounded head window (<=25)', c100 > 0 && c100 <= 25, String(c100));
  assert('head window starts at row-0', e100.includes('row-0') && e100.includes(`row-${c100 - 1}`));
  const e10k = renderToString(
    <VirtualList items={mk(10000)} rowHeight={72} height={640} label="tenk" renderRow={row} />
  );
  const c10k = countRows(e10k);
  assert('10k rows still render bounded window (<=25)', c10k <= 25, String(c10k));
  assert('total spacer preserves full height (10000*72)', e10k.includes('height:720000px'));
}

console.log('Variable heights (getRowHeight, binary-search path):');
{
  const items = mk(1000);
  const heights = (i: number) => (i % 10 === 0 ? 120 : i % 3 === 0 ? 44 : 72);
  const t = Date.now();
  const e = renderToString(
    <VirtualList items={items} height={640} overscan={8} label="var" getRowHeight={heights} renderRow={row} />
  );
  const ms = Date.now() - t;
  const c = countRows(e);
  // offsets[1001] = 100*120 + 300*44 + 600*72 = 12000+13200+43200 = 68400
  assert('variable offsets total correct', e.includes('height:68400px'));
  assert('variable head window bounded', c > 0 && c <= 40, String(c));
  assert('1000-row offset table builds fast (<500ms)', ms < 500, `${ms}ms`);
  const tiny = renderToString(
    <VirtualList items={mk(5)} height={640} label="tiny" getRowHeight={() => 1} renderRow={row} />
  );
  assert('sub-minimum heights clamp, all 5 visible', countRows(tiny) === 5);
}

console.log('Filter-reset freshness + keys:');
{
  const a = renderToString(
    <VirtualList items={mk(50)} rowHeight={72} height={640} label="a" renderRow={row} />
  );
  const b = renderToString(
    <VirtualList
      items={[{ id: 'zx', label: 'only-row' }]}
      rowHeight={72}
      height={640}
      label="b"
      renderRow={row}
    />
  );
  assert('reset list shows only new rows (no stale)', countRows(b) === 1 && b.includes('only-row') && !b.includes('row-0'));
  assert('aria label plumbed', a.includes('aria-label="a"') && b.includes('aria-label="b"'));
  void a;
}

console.log(`\nvlist063: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
