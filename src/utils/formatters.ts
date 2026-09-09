import { getCurrencyConfig, formatCurrencyAmount } from '../constants/currencies';
import { localDateISO } from './dates';

/**
 * Active display currency. Centralized here so every formatINR/formatCompactINR
 * call site follows the user's Settings currency selection without each screen
 * needing to thread it through.
 */
let activeCurrencyCode = 'INR';

export function setActiveCurrency(code?: string): void {
  activeCurrencyCode = code && code.trim().length >= 3 ? code.trim().toUpperCase() : 'INR';
}

export function getActiveCurrencyCode(): string {
  return activeCurrencyCode;
}

/**
 * Canonical display helpers (v0.4). PREFER these everywhere.
 * formatINR / formatCompactINR remain as backward-compatible aliases.
 */
export function formatMoney(amount: number, includeDecimals = false): string {
  return formatCurrencyAmount(amount, activeCurrencyCode, includeDecimals);
}

/** Canonical compact money (active currency). */
export function formatCompactMoney(amount: number): string {
  return formatCompactINR(amount);
}

/**
 * Formats an amount in the ACTIVE currency (defaults to INR with Indian
 * grouping, e.g. ₹1,24,500). Despite the legacy name, this is currency-aware:
 * changing Settings > Currency re-formats the entire app on next render.
 * @deprecated Prefer formatMoney(). Kept as alias for backward compatibility.
 */
export function formatINR(amount: number, includeDecimals = false): string {
  return formatCurrencyAmount(amount, activeCurrencyCode, includeDecimals);
}

/**
 * Compact currency formatting in the ACTIVE currency (e.g. 1.2L, 45K, 2.5Cr for INR)
 * @deprecated Prefer formatCompactMoney(). Kept as alias.
 */
export function formatCompactINR(amount: number): string {
  const config = getCurrencyConfig(activeCurrencyCode);
  const symbol = config.symbol;
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';

  if (config.useIndianGrouping) {
    if (abs >= 10000000) {
      return `${sign}${symbol}${(abs / 10000000).toFixed(2)}Cr`;
    }
    if (abs >= 100000) {
      return `${sign}${symbol}${(abs / 100000).toFixed(2)}L`;
    }
    if (abs >= 1000) {
      return `${sign}${symbol}${(abs / 1000).toFixed(1)}k`;
    }
    return `${sign}${symbol}${abs.toFixed(0)}`;
  }

  if (abs >= 1000000) {
    return `${sign}${symbol}${(abs / 1000000).toFixed(2)}M`;
  }
  if (abs >= 1000) {
    return `${sign}${symbol}${(abs / 1000).toFixed(1)}k`;
  }
  return `${sign}${symbol}${abs.toFixed(0)}`;
}

/**
 * Formats standard ISO YYYY-MM-DD date to human friendly relative or short date
 */
export function formatDate(dateString: string): string {
  if (!dateString) return '';
  try {
    const todayStr = localDateISO();
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = localDateISO(yesterday);

    if (dateString === todayStr) {
      return 'Today';
    }
    if (dateString === yesterdayStr) {
      return 'Yesterday';
    }

    const [year, month, day] = dateString.split('-').map(Number);
    const dateObj = new Date(year, month - 1, day);

    return dateObj.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: dateObj.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
    });
  } catch {
    return dateString;
  }
}

/**
 * Format 24-hr time string HH:mm or HH:mm:ss to friendly 12-hr AM/PM
 */
export function formatTime(timeStr: string): string {
  if (!timeStr) return '';
  const parts = timeStr.split(':');
  if (parts.length < 2) return timeStr;
  
  let hours = parseInt(parts[0], 10);
  const minutes = parts[1];
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  return `${hours}:${minutes} ${ampm}`;
}

/**
 * Mask sensitive account identifiers for privacy
 */
export function maskSensitive(text?: string): string {
  if (!text) return '';
  if (text.length <= 4) return text;
  return `•••• ${text.slice(-4)}`;
}

/**
 * Sanitize merchant string (clean extra numbers, trailing UPI IDs, etc.)
 */
export function cleanMerchantName(merchant: string): string {
  if (!merchant) return 'Unknown Merchant';
  let cleaned = merchant.trim();
  
  // Remove common prefixes
  cleaned = cleaned.replace(/^(paid to|payment to|to|sent to|vpa:?)\s+/i, '');
  
  // Strip trailing UPI handles e.g. "Swiggy (swiggy@icici)" -> "Swiggy"
  cleaned = cleaned.replace(/\s*\([^)]+@[^)]+\)/gi, '');
  
  // Strip trailing transaction tags like "- POS", "- UPI"
  cleaned = cleaned.replace(/[-–]\s*(POS|UPI|IMPS|NEFT|RTGS|ECOM)$/i, '');
  
  return cleaned.trim() || merchant;
}
