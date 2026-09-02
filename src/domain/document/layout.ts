/**
 * Layout-aware table reconstruction.
 *
 * Converts positioned text lines (from selectable-PDF text items or native ML
 * Kit line boxes, both normalized to page fractions) into a structured table:
 * rows -> cells -> typed columns (DATE | DESCRIPTION | DEBIT | CREDIT | BALANCE).
 *
 * Deterministic rules only:
 *  - header row detected by fuzzy ledger keyword scoring
 *  - columns built from header cell x-spans
 *  - data cells assigned by x-overlap
 *  - repeated headers, page markers, account metadata and balance-summary
 *    lines removed (but Opening/Closing Balance values are captured for
 *    arithmetic validation)
 *  - continuation fragments merged conservatively
 */

import {
  ColumnRole,
  ColumnSpec,
  DocLine,
  ScannedDocument,
  StatementTable,
  TableCell,
  TableRow,
} from './types';

const HEADER_KEYWORDS: Array<{ role: ColumnRole; pattern: RegExp }> = [
  { role: 'date', pattern: /^(?:txn|transaction|value|post|effective|operating)\s*date$|^date$/i },
  { role: 'balance', pattern: /balance/i },
  { role: 'credit', pattern: /^credit$|^deposits?$|^cr$|^money\s+in$|^paid\s*in$/i },
  { role: 'debit', pattern: /^debits?$|^withdrawals?$|^dr$|^money\s+out$|^paid\s*out$/i },
  { role: 'amount', pattern: /^amounts?$|^amt$|^value$/i },
  { role: 'reference', pattern: /^ref(?:erence)?\s*(?:no\.?|#)?$|^chq|^cheque$|^utr$|^rrn$/i },
  { role: 'description', pattern: /^(?:description|narration|particulars|details|transaction\s+remarks|remarks|to|from|description\s*\/?\s*remarks)$/i },
];

/** Common OCR confusions in header words, e.g. "Batance" -> "Balance". */
function fuzzyHeaderNormalize(text: string): string {
  return text
    .replace(/rn/g, 'm')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Tolerant garble patterns applied ONLY when the exact match fails:
 * l/I/1 and O/0 confusions (e.g. "Batance", "W1thdrawal", "Cred1t").
 */
const FUZZY_HEADER_PATTERNS: Array<{ role: ColumnRole; pattern: RegExp }> = [
  { role: 'date', pattern: /^(?:txn|transaction|value|post|effective|operating)\s?date$|^d[a1]te$/i },
  { role: 'balance', pattern: /b[a1][lt]ance|ba1ance/i },
  { role: 'credit', pattern: /^cred[i1]t$|^depos[i1]ts?$|^cr$|^money\s+in$|^pa[i1]d\s*in$/i },
  { role: 'debit', pattern: /^deb[i1]ts?$|^w[i1]thdraw[a1][lt]s?$|^dr$|^money\s+out$|^pa[i1]d\s*out$/i },
  { role: 'amount', pattern: /^amounts?$|^am0unts?$|^amt$|^va[l1]ue$/i },
  { role: 'reference', pattern: /^ref(?:erence)?\s*(?:no\.?|#)?$|^chq|^cheque$|^utr$|^rrn$/i },
  { role: 'description', pattern: /^(?:descr[i1]pt[i1]on|narrat[i1]on|part[i1]culars|deta[i1]ls|transaction\s+remarks|remarks|to|from|descr[i1]pt[i1]on\s*\/?\s*remarks)$/i },
];

function matchHeaderRole(cellText: string): ColumnRole | null {
  const raw = cellText.replace(/[:*.]/g, '').trim();
  if (!raw || raw.length > 26) return null;
  // Exact match first — fuzzy substitution must never corrupt real words
  // (e.g. "Balance" must not become "BaIance").
  for (const kw of HEADER_KEYWORDS) {
    if (kw.pattern.test(raw)) return kw.role;
  }
  const t = fuzzyHeaderNormalize(raw);
  for (const kw of FUZZY_HEADER_PATTERNS) {
    if (kw.pattern.test(t)) return kw.role;
  }
  return null;
}

export { matchHeaderRole };

const AMOUNT_CELL_RE = /^(?:₹|rs\.?|inr)?\s?[-−]?\(?\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?\)?\s*(?:dr|cr)?$/i;
const NUMERIC_HINT_RE = /\d/;
const DATE_CELL_RE = /^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$|^\d{1,2}[-\s][A-Za-z]{3,9}[-\s,.]?\d{2,4}$|^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/;

export function isAmountCellText(text: string): boolean {
  return AMOUNT_CELL_RE.test(text.trim());
}

export function isDateCellText(text: string): boolean {
  return DATE_CELL_RE.test(text.trim());
}

const PAGE_MARKER_RE = /page\s*\d+\s*(?:of|\/)\s*\d+|page\s*\d+/i;
const OPENING_RE = /opening\s+balance|opening\s+b[a1][lt]ance/i;
const CLOSING_RE = /closing\s+balance|closing\s+b[a1][lt]ance/i;
const METADATA_RE = /\b(?:ifsc|micr|branch\s*(?:code|address)|statement\s+period|account\s+(?:no|number|statement|name|type)|nominee|regd|cin\b|google\s+pay|phonepe|paytm)/i;

function parseAmountLoose(text: string): number | null {
  const cleaned = text.replace(/[₹]|rs\.?|inr/gi, '').replace(/[()]/g, '').trim();
  const m = cleaned.match(/-?\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?|-?\d+(?:\.\d{1,2})?/);
  if (!m) return null;
  const num = parseFloat(m[0].replace(/,/g, ''));
  return isNaN(num) ? null : num;
}

function extractBalanceValues(doc: ScannedDocument): { opening?: number; closing?: number } {
  let opening: number | undefined;
  let closing: number | undefined;
  for (const line of doc.allLines) {
    const text = line.text;
    if (OPENING_RE.test(text)) {
      const v = parseAmountLoose(text.split(OPENING_RE)[1] ?? text);
      if (v !== null) opening = v;
    }
    if (CLOSING_RE.test(text)) {
      const v = parseAmountLoose(text.split(CLOSING_RE)[1] ?? text);
      if (v !== null) closing = v;
    }
  }
  return { opening, closing };
}

/** Groups lines of one page into visual rows by vertical overlap. */
function groupPageRows(lines: DocLine[], page: number): TableRow[] {
  const sorted = [...lines].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  const rows: TableRow[] = [];
  let current: { lines: DocLine[]; y0: number; y1: number } | null = null;

  const overlap = (a0: number, a1: number, b0: number, b1: number) =>
    Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

  for (const line of sorted) {
    const lineH = Math.max(0.001, line.y1 - line.y0);
    if (
      current &&
      overlap(current.y0, current.y1, line.y0, line.y1) > 0.4 * Math.min(current.y1 - current.y0, lineH)
    ) {
      current.lines.push(line);
      current.y0 = Math.min(current.y0, line.y0);
      current.y1 = Math.max(current.y1, line.y1);
    } else {
      if (current) rows.push(buildRow(current, page));
      current = { lines: [line], y0: line.y0, y1: line.y1 };
    }
  }
  if (current) rows.push(buildRow(current, page));
  return rows;
}

function buildRow(bucket: { lines: DocLine[]; y0: number; y1: number }, page: number): TableRow {
  // Prefer cell-level boxes (pdf.js text items / ML Kit line boxes) so column
  // structure survives; fall back to one cell per line.
  const cells: TableCell[] = [];
  for (const line of bucket.lines) {
    if (line.cells && line.cells.length > 0) {
      for (const c of line.cells) {
        const text = c.text.trim();
        if (text) cells.push({ text, x0: c.x0, x1: c.x1, role: null, columnIndex: null });
      }
    } else {
      const text = line.text.trim();
      if (text) cells.push({ text, x0: line.x0, x1: line.x1, role: null, columnIndex: null });
    }
  }
  cells.sort((a, b) => a.x0 - b.x0);
  return {
    page,
    y0: bucket.y0,
    y1: bucket.y1,
    cells,
    rawText: cells.map((c) => c.text).join(' '),
  };
}

function scoreHeaderRow(row: TableRow): { score: number; roles: Array<ColumnRole | null> } {
  let score = 0;
  const roles: Array<ColumnRole | null> = [];
  const seen = new Set<ColumnRole>();
  for (const cell of row.cells) {
    const role = matchHeaderRole(cell.text);
    roles.push(role);
    if (role && !seen.has(role)) {
      seen.add(role);
      score += role === 'date' || role === 'balance' ? 2 : 1.5;
    }
  }
  // Header rows contain no amounts.
  if (row.cells.some((c) => isAmountCellText(c.text))) score = 0;
  return { score, roles };
}

function buildColumns(headerRow: TableRow): { columns: ColumnSpec[]; headerConfidence: number } {
  const columns: ColumnSpec[] = [];
  let matched = 0;
  headerRow.cells.forEach((cell, idx) => {
    const role = matchHeaderRole(cell.text);
    if (role) {
      matched += 1;
      columns.push({
        index: idx,
        role,
        label: cell.text,
        x0: cell.x0,
        x1: cell.x1,
      });
    }
  });
  // De-duplicate roles (keep the first / widest span for each role)
  const byRole = new Map<ColumnRole, ColumnSpec>();
  for (const col of columns) {
    const existing = byRole.get(col.role);
    if (!existing || col.x1 - col.x0 > existing.x1 - existing.x0) {
      byRole.set(col.role, col);
    }
  }
  const deduped = Array.from(byRole.values()).sort((a, b) => a.x0 - b.x0);
  deduped.forEach((c, i) => (c.index = i));
  return { columns: deduped, headerConfidence: Math.min(1, matched / 3) };
}

function assignCellsToColumns(row: TableRow, columns: ColumnSpec[]): void {
  for (const cell of row.cells) {
    cell.role = null;
    cell.columnIndex = null;
    if (columns.length === 0) continue;
    let best: ColumnSpec | null = null;
    let bestOverlap = 0;
    for (const col of columns) {
      const overlap = Math.min(cell.x1, col.x1) - Math.max(cell.x0, col.x0);
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        best = col;
      }
    }
    if (!best) {
      // Assign by nearest center for narrow strays
      const cellCenter = (cell.x0 + cell.x1) / 2;
      let bestDist = Infinity;
      for (const col of columns) {
        const colCenter = (col.x0 + col.x1) / 2;
        const dist = Math.abs(cellCenter - colCenter);
        const colW = Math.max(col.x1 - col.x0, 0.02);
        if (dist < colW * 1.4 && dist < bestDist) {
          bestDist = dist;
          best = col;
        }
      }
    }
    if (best) {
      cell.columnIndex = best.index;
      // Description column never claims date-shaped tokens when a date column exists
      const dateCol = columns.find((c) => c.role === 'date');
      if (best.role === 'description' && dateCol && isDateCellText(cell.text)) {
        continue; // don't claim date tokens for description
      }
      cell.role = best.role;
    }
  }
}

function isNonDataRow(row: TableRow): boolean {
  const text = row.rawText;
  if (!text.trim()) return true;
  if (PAGE_MARKER_RE.test(text)) return true;
  if (OPENING_RE.test(text) || CLOSING_RE.test(text)) return true;
  if (METADATA_RE.test(text)) return true;
  // Repeated header row (>= 2 header-role matches, no amounts)
  let headerMatches = 0;
  for (const cell of row.cells) {
    if (matchHeaderRole(cell.text)) headerMatches += 1;
  }
  const hasAmounts = row.cells.some((c) => isAmountCellText(c.text));
  if (headerMatches >= 2 && !hasAmounts) return true;
  if (!hasAmounts && !row.cells.some((c) => isDateCellText(c.text))) return true;
  return false;
}

/**
 * Reconstructs a typed statement table from positioned document lines.
 * Handles multi-page docs: repeated headers are removed, continuation
 * fragments merged, and boundary-duplicated rows collapsed.
 */
export function reconstructStatementTable(doc: ScannedDocument): {
  table: StatementTable;
  openingBalance?: number;
  closingBalance?: number;
} {
  const rowsByPage: TableRow[] = [];
  for (const page of doc.pages) {
    rowsByPage.push(...groupPageRows(page.lines, page.index));
  }

  // Detect header model across all rows
  let headerRow: TableRow | null = null;
  let headerScore = 0;
  for (const row of rowsByPage) {
    const { score } = scoreHeaderRow(row);
    if (score > headerScore) {
      headerScore = score;
      headerRow = row;
    }
  }

  let columns: ColumnSpec[] = [];
  let headerConfidence = 0;
  if (headerRow && headerScore >= 3) {
    const built = buildColumns(headerRow);
    columns = built.columns;
    headerConfidence = built.headerConfidence;
  }

  const dataRows: TableRow[] = [];
  for (const row of rowsByPage) {
    if (headerRow && row === headerRow) continue;
    if (columns.length > 0) assignCellsToColumns(row, columns);
    if (isNonDataRow(row)) continue;
    dataRows.push(row);
  }

  // Merge continuation fragments: a row with no amount cells but text right
  // after a data row is a wrapped description.
  const merged: TableRow[] = [];
  for (const row of dataRows) {
    const hasAmounts = row.cells.some((c) => isAmountCellText(c.text));
    const prev = merged[merged.length - 1];
    if (!hasAmounts && prev && row.page === prev.page) {
      prev.cells.push(...row.cells);
      prev.rawText = `${prev.rawText} ${row.rawText}`.trim();
      continue;
    }
    // Row missing a date but the previous row has one and this row has amounts:
    // inherit date (date column may have been dropped in the layout).
    if (columns.length > 0) {
      const dateCol = columns.find((c) => c.role === 'date');
      if (dateCol && !row.cells.some((c) => c.role === 'date' && isDateCellText(c.text)) && prev && isDateCellText(prev.cells.find((c) => c.role === 'date')?.text ?? '')) {
        const prevDateCell = prev.cells.find((c) => c.role === 'date');
        if (prevDateCell) {
          row.cells.unshift({ ...prevDateCell, text: prevDateCell.text });
        }
      }
    }
    merged.push(row);
  }

  // Collapse boundary duplicates: identical consecutive raw rows
  // (repeated page-break rows) are kept once.
  const deduped: TableRow[] = [];
  for (const row of merged) {
    const prev = deduped[deduped.length - 1];
    if (prev && prev.rawText.trim() === row.rawText.trim()) continue;
    deduped.push(row);
  }

  const { opening, closing } = extractBalanceValues(doc);

  return {
    table: {
      columns,
      headerRow,
      rows: deduped,
      pageCount: doc.pageCount,
      headerConfidence,
    },
    openingBalance: opening,
    closingBalance: closing,
  };
}
