/**
 * Safe Money Utilities for Nyvessa
 * All internal financial calculations are performed in integer minor units (Paise)
 * where ₹1.00 = 100 paise.
 */

/**
 * Converts rupees (float or int) safely to integer paise without floating point rounding errors.
 * Example: 349.50 -> 34950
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
  // Compact path delegates to the active-currency compact formatter semantics.
  // Keep simple here; components needing active-currency compact should import
  // formatCompactMoney from utils/formatters.
  void currencyCode;
  return formatCurrencyAmount(amountInRupees, 'INR', false);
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
