/**
 * Canonical transaction validation — the ONE authority every entry path uses:
 * manual entry, OCR review, share-text, statement import, bulk import, updates.
 * No screen may invent its own financial rules.
 */
import { isValidLocalDate, parseLocalTime } from '../../utils/dates';
import { MAX_PAISE } from '../../utils/money';

export const VALID_TYPES = ['expense', 'income', 'transfer'] as const;
export const VALID_METHODS = ['UPI', 'Card', 'Cash', 'Bank', 'Other'] as const;
export const VALID_SOURCES = ['manual', 'upi_share', 'screenshot', 'statement'] as const;

export interface ValidatableTransaction {
  amount?: number;
  amountPaise?: number;
  type?: string;
  merchant?: string;
  categoryId?: string;
  accountId?: string;
  toAccountId?: string;
  paymentMethod?: string;
  date?: string;
  time?: string;
  referenceNumber?: string;
  source?: string;
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  /** Normalized paise when amount is valid. */
  amountPaise?: number;
}

/** Explicit unresolved category states — never silently rewritten to Food. */
export const UNCATEGORIZED_IDS = new Set(['', 'uncategorized', 'cat_uncategorized', null, undefined]);

function toPaiseSafe(amount?: number, amountPaise?: number): number | null {
  // Strict canonical: amountPaise must already be a positive safe integer.
  // Never Math.round() fractional paise into existence — reject ambiguity.
  if (typeof amountPaise === 'number') {
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0 || amountPaise > MAX_PAISE) return null;
  }
  const fromPaise: number | null = typeof amountPaise === 'number' ? amountPaise : null;
  // Legacy float rupees accepted only via strict decimal parsing (no binary float math).
  let fromAmount: number | null = null;
  if (typeof amount === 'number' && Number.isFinite(amount)) {
    const s = amount.toString();
    const m = /^(\d+)(?:\.(\d{1,3}))?$/.exec(s.replace(/,/g, ''));
    if (!m) return null;
    const whole = Number(m[1]);
    const frac = (m[2] || '') + '00';
    let p = whole * 100 + Number(frac.slice(0, 2));
    if ((m[2] || '').length > 2 && Number(m[2][2]) >= 5) p += 1;
    if (!Number.isSafeInteger(p) || p <= 0 || p > MAX_PAISE) return null;
    fromAmount = p;
  }
  // Batch imports must NOT trust caller amountPaise when it contradicts amount.
  if (fromPaise !== null && fromAmount !== null && fromPaise !== fromAmount) return null;
  return fromPaise ?? fromAmount;
}

export function validateTransaction(input: ValidatableTransaction): ValidationResult {
  const errors: string[] = [];

  const amountPaise = toPaiseSafe(input.amount, input.amountPaise);
  if (amountPaise === null || !Number.isFinite(amountPaise) || amountPaise <= 0) {
    errors.push(
      input.amountPaise !== undefined &&
        input.amount !== undefined &&
        Math.round(input.amountPaise) !== Math.round(input.amount * 100)
        ? 'Amount and amountPaise disagree; refusing to guess.'
        : 'Amount must be greater than zero.'
    );
  }

  if (!input.accountId || typeof input.accountId !== 'string' || !input.accountId.trim()) {
    errors.push('A valid account is required.');
  }

  if (!input.type || !(VALID_TYPES as readonly string[]).includes(input.type)) {
    errors.push('A valid transaction type is required.');
  }

  if (input.type === 'transfer') {
    if (!input.toAccountId) errors.push('Transfer requires a destination account.');
    else if (input.toAccountId === input.accountId) errors.push('Transfer source and destination must differ.');
  } else if (input.toAccountId) {
    errors.push('Only transfers may carry a destination account.');
  }

  if (input.paymentMethod !== undefined && !(VALID_METHODS as readonly string[]).includes(input.paymentMethod)) {
    errors.push('Payment method is not recognized. Unknown must be Other.');
  }

  if (!input.date || !isValidLocalDate(input.date)) {
    errors.push('A valid date (YYYY-MM-DD) is required.');
  }

  if (input.time !== undefined && input.time !== '') {
    if (!parseLocalTime(input.time)) errors.push('Time is invalid.');
  }

  if (input.source !== undefined && input.source !== '' && !(VALID_SOURCES as readonly string[]).includes(input.source)) {
    errors.push('Source is not recognized.');
  }

  if (input.merchant !== undefined && typeof input.merchant === 'string' && input.merchant.trim().length === 0) {
    errors.push('Merchant cannot be blank.');
  }

  // Category: valid id OR explicit uncategorized — never silently invented.
  if (
    input.categoryId !== undefined &&
    input.categoryId !== null &&
    input.categoryId !== '' &&
    input.categoryId !== 'uncategorized' &&
    input.categoryId !== 'cat_uncategorized' &&
    (typeof input.categoryId !== 'string' || !input.categoryId.trim())
  ) {
    errors.push('Category must be a valid category or explicitly uncategorized.');
  }

  if (input.referenceNumber !== undefined && typeof input.referenceNumber === 'string' && input.referenceNumber.length > 64) {
    errors.push('Reference is too long.');
  }

  return { ok: errors.length === 0, errors, amountPaise: amountPaise ?? undefined };
}

export function assertValidTransaction(input: ValidatableTransaction): number {
  const r = validateTransaction(input);
  if (!r.ok) throw new Error(r.errors[0]);
  return r.amountPaise as number;
}
