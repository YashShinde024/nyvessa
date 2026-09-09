/**
 * Canonical Money utilities for Nyvessa (v0.5.1).
 * Integer minor units (paise) are the ONLY authoritative representation:
 *   ₹1.00 = 100 paise.
 * Float rupees are DISPLAY values only — never sum/compare floats for ledger math.
 */

const PAISE_PER_RUPEE = 100;
/** Max safe ledger value: stay inside Number.MAX_SAFE_INTEGER with margin. */
export const MAX_PAISE = 9_000_000_000_000_00; // ₹9 lakh crore

/** Strict decimal string → paise without float drift ("349.50" → 34950). */
export function parseRupeesToPaise(input: number | string): number | null {
  let s: string;
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    s = input.toString();
  } else if (typeof input === 'string') {
    s = input.trim().replace(/,/g, '').replace(/^[₹Rs.\s]+/i, '');
    if (!/^\d+(\.\d{1,3})?$/.test(s)) return null;
  } else {
    return null;
  }
  const [whole, frac = ''] = s.split('.');
  const paise = Number(whole) * PAISE_PER_RUPEE + Number((frac + '00').slice(0, 2));
  // Round half-up the 3rd decimal place when present.
  const rounded = frac.length > 2 && Number(frac[2]) >= 5 ? paise + 1 : paise;
  if (!Number.isSafeInteger(rounded) || rounded < 0 || rounded > MAX_PAISE) return null;
  return rounded;
}

/** True only for finite positive integer paise within ledger bounds. */
export function isValidPositivePaise(p: unknown): p is number {
  return (
    typeof p === 'number' &&
    Number.isSafeInteger(p) &&
    p > 0 &&
    p <= MAX_PAISE
  );
}

/** Assert positive paise; throws a structured Error the UI can explain. */
export function assertPositivePaise(p: unknown, field = 'Amount'): number {
  if (!isValidPositivePaise(p)) throw new Error(`${field} must be greater than zero.`);
  return p;
}

/** Integer-safe add/sub — single place for overflow discipline. */
export function addPaise(a: number, b: number): number {
  const r = a + b;
  if (!Number.isSafeInteger(r)) throw new Error('Amount overflow.');
  return r;
}

export function subPaise(a: number, b: number): number {
  const r = a - b;
  if (!Number.isSafeInteger(r)) throw new Error('Amount overflow.');
  return r;
}

/**
 * Converts rupees (float or int) safely to integer paise without floating point rounding errors.
 * Example: 349.50 -> 34950
 * NOTE: legacy lenient wrapper — returns 0 on invalid (callers migrating to
 * parseRupeesToPaise/isValidPositivePaise). Ledger paths must NOT use this.
 */
export function toPaise(rupees: number | string): number {
  if (typeof rupees === 'string') {
    const parsed = parseFloat(rupees);
    if (isNaN(parsed)) return 0;
    rupees = parsed;
  }
  if (!isFinite(rupees)) return 0;
  return Math.round(rupees * 100);
}

/**
 * Converts integer paise back to rupees.
 * Example: 34950 -> 349.50
 */
export function toRupees(paise: number): number {
  if (!isFinite(paise)) return 0;
  return paise / 100;
}

import { formatCurrencyAmount, getCurrencyConfig } from '../constants/currencies';

/**
 * Canonical display helpers (v0.4). PREFER formatMoney / formatCompactMoney.
 * formatINR kept as temporary backward-compatible alias (same name as the
 * active-currency formatter in utils/formatters — both route to
 * formatCurrencyAmount so output stays consistent).
 */
export function formatMoney(amountInRupees: number, includeDecimals = false, currencyCode = 'INR'): string {
  return formatCurrencyAmount(amountInRupees, currencyCode, includeDecimals);
}

export function formatCompactMoney(amountInRupees: number, currencyCode = 'INR'): string {
  return formatCurrencyAmount(amountInRupees, currencyCode, false);
}

/**
 * Formats an amount (in rupees or paise) into standard currency format (Lakhs/Crores for INR).
 * Example: 124500 -> "₹1,24,500"
 * @deprecated Prefer formatMoney(). Temporary alias.
 */
export function formatINR(amountInRupees: number, includeDecimals = false, currencyCode = 'INR'): string {
  return formatCurrencyAmount(amountInRupees, currencyCode, includeDecimals);
}

/**
 * Formats an amount given in integer paise.
 */
export function formatINRFromPaise(paise: number, includeDecimals = false, currencyCode = 'INR'): string {
  return formatINR(toRupees(paise), includeDecimals, currencyCode);
}
