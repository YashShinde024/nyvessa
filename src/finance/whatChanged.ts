/**
 * WHAT CHANGED (v0.4 signature) — current vs previous period, evidence-backed.
 * Never shows unsupported claims: null when data insufficient.
 */
import type { PeriodComparison } from './periodSummary';

export interface WhatChangedRow {
  categoryId: string;
  name: string;
  current: number;
  previous: number;
  pctChange: number | null;
  label: string; // e.g. "Food +18%" or "Food — not enough history"
}

export function buildWhatChanged(comparison: PeriodComparison | null): WhatChangedRow[] {
  if (!comparison || !comparison.isDataSufficient) return [];
  return (comparison.perCategory || []).slice(0, 6).map((c) => ({
    categoryId: c.categoryId,
    name: c.name,
    current: c.current,
    previous: c.previous,
    pctChange: c.pctChange,
    label:
      c.pctChange === null
        ? `${c.name} — not enough history`
        : `${c.name} ${c.pctChange >= 0 ? '+' : ''}${Math.round(c.pctChange)}%`,
  }));
}
