/**
 * Statement row extraction + normalization + balance validation.
 *
 * Converts reconstructed table rows into transaction candidates with
 * field-level confidence. Direction (debit vs credit) is resolved through a
 * strict priority chain:
 *   1. explicit Debit/Credit columns
 *   2. Dr/Cr suffix on the amount
 *   3. sign (negative / parentheses = debit in signed-amount statements)
 *   4. running balance arithmetic (opening -> rows -> closing)
 *   5. narration keywords
 * and each source contributes differently to row confidence. Values are never
 * modified to force the balance to match — mismatch only lowers confidence.
 */

import { AmountNormalizer } from '../statement/amountNormalizer';
import { DateNormalizer } from '../statement/dateNormalizer';
import { MerchantNormalizer } from '../statement/merchantNormalizer';
import {
  BalanceValidationResult,
  ColumnRole,
  StatementRowExtraction,
  StatementTable,
  TableRow,
} from './types';

const CREDIT_KEYWORD_RE = /\b(?:credit|deposit|salary|interest|refund|recd|received|cr)\b/i;
const DEBIT_KEYWORD_RE = /\b(?:debit|withdrawal|atm|pos|purchase|paid|payment to|dr)\b/i;
const TRANSFER_HINT_RE = /\b(?:self\s+transfer|own\s+a\/?c|trf\s+to|trf\s+from|transfer\s+to|transfer\s+from|imd|neft to own|imps to own)\b/i;

/** Rows whose balance does not chain (±₹1 tolerance) get flagged. */
const BALANCE_TOLERANCE_PAISE = 100;

interface RawRow {
  dateRaw?: string;
  debitRaw?: string;
  creditRaw?: string;
  amountRaw?: string;
  balanceRaw?: string;
  descriptionText: string;
}

function cellTextByRole(row: TableRow, role: ColumnRole): string | undefined {
  const cell = row.cells.find((c) => c.role === role);
  return cell?.text;
}

function extractRawCells(table: StatementTable): RawRow[] {
  const hasColumnModel = table.columns.length > 0;
  const out: RawRow[] = [];
  for (const row of table.rows) {
    const dateRaw = hasColumnModel ? cellTextByRole(row, 'date') : undefined;
    out.push({
      dateRaw: dateRaw ?? (row.cells.length > 0 ? row.cells[0].text : undefined),
      debitRaw: hasColumnModel ? cellTextByRole(row, 'debit') : undefined,
      creditRaw: hasColumnModel ? cellTextByRole(row, 'credit') : undefined,
      amountRaw: hasColumnModel ? cellTextByRole(row, 'amount') : undefined,
      balanceRaw: hasColumnModel ? cellTextByRole(row, 'balance') : undefined,
      descriptionText: (
        (hasColumnModel ? cellTextByRole(row, 'description') : undefined) ?? row.rawText
      ).trim(),
    });
  }
  return out;
}

interface DirectionDecision {
  type: 'expense' | 'income' | 'transfer';
  source: StatementRowExtraction['directionSource'];
  confidence: number;
}

function decideDirection(raw: RawRow, hasSeparateColumns: boolean): DirectionDecision {
  // 1. Explicit columns
  if (hasSeparateColumns) {
    const debitRes = raw.debitRaw ? AmountNormalizer.normalizeAmount(raw.debitRaw) : null;
    const creditRes = raw.creditRaw ? AmountNormalizer.normalizeAmount(raw.creditRaw) : null;
    const dOk = !!debitRes?.isValid && debitRes.amountPaise > 0;
    const cOk = !!creditRes?.isValid && creditRes.amountPaise > 0;
    if (dOk && !cOk) return { type: 'expense', source: 'columns', confidence: 0.97 };
    if (cOk && !dOk) return { type: 'income', source: 'columns', confidence: 0.97 };
    if (dOk && cOk) return { type: 'expense', source: 'columns', confidence: 0.55 };
  }

  // 2. Dr/Cr suffix on amount
  const amountRaw = raw.amountRaw ?? raw.debitRaw ?? raw.creditRaw;
  if (amountRaw && /\b(?:dr|cr)\b/i.test(amountRaw)) {
    const isCr = /\bcr\b/i.test(amountRaw);
    return { type: isCr ? 'income' : 'expense', source: 'suffix', confidence: 0.93 };
  }

  // 3. Sign convention (negative or parentheses = debit in signed-amount statements)
  if (amountRaw) {
    const t = amountRaw.trim();
    if (/^[-−(]/.test(t) || t.endsWith('-') || /^\(.*\)$/.test(t)) {
      return { type: 'expense', source: 'sign', confidence: 0.88 };
    }
  }

  // 5. Narration keywords
  const desc = raw.descriptionText;
  if (CREDIT_KEYWORD_RE.test(desc) && !DEBIT_KEYWORD_RE.test(desc)) {
    return { type: 'income', source: 'keyword', confidence: 0.6 };
  }
  if (DEBIT_KEYWORD_RE.test(desc) && !CREDIT_KEYWORD_RE.test(desc)) {
    return { type: 'expense', source: 'keyword', confidence: 0.6 };
  }

  // Unknown stays uncertain: never silently book as expense. Callers must
  // require confirmation (row is deselected + flagged direction_uncertain).
  return { type: 'expense', source: 'unknown', confidence: 0.2 };
}

function fieldConfidence(issues: StatementRowExtraction['issues'], dateAmbiguous?: boolean): number {
  let c = 1.0;
  if (issues.includes('date_invalid')) c -= 0.25;
  if (dateAmbiguous) c -= 0.05;
  return Math.max(0.2, c);
}

export interface ExtractRowsOutput {
  rows: StatementRowExtraction[];
  droppedRowCount: number;
  chainResolvedCount: number;
  balanceMismatchRows: number;
  documentBalanceOk: boolean | null;
  computedClosingPaise?: number;
  mismatchPaise?: number;
}

export function extractStatementRows(
  table: StatementTable,
  openingBalance?: number,
  closingBalance?: number,
): ExtractRowsOutput {
  const hasSeparateColumns =
    table.columns.some((c) => c.role === 'debit') && table.columns.some((c) => c.role === 'credit');
  const hasBalanceColumn = table.columns.some((c) => c.role === 'balance');

  const rawRows = extractRawCells(table);
  const rows: StatementRowExtraction[] = [];
  let dropped = 0;

  interface Pending {
    amountPaise: number;
    decision: DirectionDecision;
    base: Omit<StatementRowExtraction, 'type' | 'directionSource' | 'amountPaise' | 'debitPaise' | 'creditPaise'>;
  }
  const pending: Pending[] = [];

  for (let idx = 0; idx < rawRows.length && idx < table.rows.length; idx++) {
    const raw = rawRows[idx];
    const tableRow = table.rows[idx];

    const amountSourceRaw = raw.amountRaw ?? raw.debitRaw ?? raw.creditRaw;
    const amountRes = amountSourceRaw ? AmountNormalizer.normalizeAmount(amountSourceRaw) : null;
    if (!amountRes || !amountRes.isValid || amountRes.amountPaise <= 0) {
      dropped += 1;
      continue;
    }

    const dateRes = raw.dateRaw ? DateNormalizer.normalizeDate(raw.dateRaw) : null;
    const merchantRes = MerchantNormalizer.normalize(raw.descriptionText);

    const issues: StatementRowExtraction['issues'] = [];
    if (!dateRes || !dateRes.isValid) {
      issues.push('date_invalid');
    }

    const balancePaise = (() => {
      if (!raw.balanceRaw) return undefined;
      const balRes = AmountNormalizer.normalizeAmount(raw.balanceRaw);
      return balRes.isValid ? balRes.amountPaise : undefined;
    })();

    const decision = decideDirection(raw, hasSeparateColumns);

    pending.push({
      amountPaise: amountRes.amountPaise,
      decision,
      base: {
        row: tableRow,
        dateRaw: raw.dateRaw,
        date: dateRes?.isValid ? dateRes.date : undefined,
        time: dateRes?.time ?? '12:00',
        timestamp: dateRes?.timestamp ?? Date.now(),
        isDateAmbiguous: dateRes?.isAmbiguous,
        rawDescription: raw.descriptionText,
        merchant: merchantRes.merchant,
        balanceAfterPaise: balancePaise,
        referenceNumber: merchantRes.referenceNumber,
        confidence: 0,
        issues,
      },
    });
  }

  // ---------------- Balance chain validation ----------------
  let chainResolved = 0;
  let mismatchedRows = 0;

  const openingPaise =
    openingBalance !== undefined && isFinite(openingBalance) ? Math.round(openingBalance * 100) : undefined;

  if (hasBalanceColumn && pending.length > 0) {
    let prevBalance: number | undefined = openingPaise;
    for (const p of pending) {
      const bal = p.base.balanceAfterPaise;
      if (bal !== undefined) {
        if (prevBalance !== undefined) {
          const delta = bal - prevBalance;
          // Row-level chain check (±100 paise tolerance, matching the
          // document-level tolerance; absorbs rounding in printed balances).
          if (Math.abs(Math.abs(delta) - p.amountPaise) <= BALANCE_TOLERANCE_PAISE && delta !== 0) {
            const chainType = delta > 0 ? 'income' : 'expense';
            if (p.decision.source === 'columns' || p.decision.source === 'suffix' || p.decision.source === 'sign') {
              if (p.decision.type !== chainType) {
                p.base.issues.push('balance_mismatch');
                p.decision.confidence = Math.min(p.decision.confidence, 0.5);
                mismatchedRows += 1;
              } else {
                chainResolved += 1;
                p.decision.confidence = Math.min(0.99, p.decision.confidence + 0.05);
              }
            } else {
              p.decision = { type: chainType, source: 'balance_chain', confidence: 0.9 };
              chainResolved += 1;
            }
          } else {
            p.base.issues.push('balance_mismatch');
            mismatchedRows += 1;
            p.decision.confidence = Math.min(p.decision.confidence, 0.6);
          }
        }
        prevBalance = bal;
      } else if (prevBalance !== undefined) {
        prevBalance =
          p.decision.type === 'income' ? prevBalance + p.amountPaise : prevBalance - p.amountPaise;
      }
    }
  }

  // ---------------- Document-level balance check ----------------
  const closingPaise =
    closingBalance !== undefined && isFinite(closingBalance) ? Math.round(closingBalance * 100) : undefined;

  let computedClosing: number | undefined;
  if (openingPaise !== undefined) {
    computedClosing = openingPaise;
    for (const p of pending) {
      computedClosing += p.decision.type === 'income' ? p.amountPaise : -p.amountPaise;
    }
  }

  let documentBalanceOk: boolean | null = null;
  let mismatchPaise: number | undefined;
  if (openingPaise !== undefined && closingPaise !== undefined && computedClosing !== undefined) {
    mismatchPaise = Math.abs(computedClosing - closingPaise);
    documentBalanceOk = mismatchPaise <= BALANCE_TOLERANCE_PAISE;
  }

  // ---------------- Finalize rows ----------------
  for (const p of pending) {
    let conf = p.decision.confidence * 0.6 + fieldConfidence(p.base.issues, p.base.isDateAmbiguous) * 0.4;
    if (documentBalanceOk === false) conf -= 0.12;
    if (documentBalanceOk === true) conf += 0.05;
    if (p.decision.source === 'unknown') {
      // No direction evidence: flag uncertain so review must confirm.
      if (!p.base.issues.includes('direction_uncertain')) p.base.issues.push('direction_uncertain');
      conf = Math.min(conf, 0.3);
    }
    if (TRANSFER_HINT_RE.test(p.base.rawDescription) && p.decision.source !== 'columns') {
      p.base.issues.push('direction_uncertain');
      conf -= 0.15;
    }
    rows.push({
      ...p.base,
      type: p.decision.type,
      directionSource: p.decision.source,
      debitPaise: p.decision.type === 'expense' ? p.amountPaise : undefined,
      creditPaise: p.decision.type === 'income' ? p.amountPaise : undefined,
      amountPaise: p.amountPaise,
      confidence: Math.max(0.05, Math.min(0.99, Math.round(conf * 100) / 100)),
    });
  }

  return {
    rows,
    droppedRowCount: dropped,
    chainResolvedCount: chainResolved,
    balanceMismatchRows: mismatchedRows,
    documentBalanceOk,
    computedClosingPaise: computedClosing,
    mismatchPaise,
  };
}

export function buildBalanceValidation(
  opening?: number,
  closing?: number,
  output?: ExtractRowsOutput,
): BalanceValidationResult {
  return {
    openingBalancePaise: opening !== undefined ? Math.round(opening * 100) : undefined,
    closingBalancePaise: closing !== undefined ? Math.round(closing * 100) : undefined,
    computedClosingPaise: output?.computedClosingPaise,
    documentBalanceOk: output?.documentBalanceOk ?? null,
    mismatchPaise: output?.mismatchPaise,
    mismatchedRowCount: output?.balanceMismatchRows ?? 0,
    chainResolvedRows: output?.chainResolvedCount ?? 0,
  };
}
