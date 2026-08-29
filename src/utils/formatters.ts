/**
 * Formats a numeric amount to Indian Rupee (INR) currency format (e.g. ₹1,24,500.00 or ₹350)
 */
export function formatINR(amount: number, includeDecimals = false): string {
  if (isNaN(amount)) return '₹0';
  
  const absAmount = Math.abs(amount);
  const isNegative = amount < 0;
  
  const formatted = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: includeDecimals ? 2 : 0,
    maximumFractionDigits: includeDecimals ? 2 : 0,
  }).format(absAmount);
  
  return isNegative ? `-${formatted}` : formatted;
}

/**
 * Compact Indian currency formatting (e.g. 1.2L, 45K, 2.5Cr)
 */
export function formatCompactINR(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';

  if (abs >= 10000000) {
    return `${sign}₹${(abs / 10000000).toFixed(2)}Cr`;
  }
  if (abs >= 100000) {
    return `${sign}₹${(abs / 100000).toFixed(2)}L`;
  }
  if (abs >= 1000) {
    return `${sign}₹${(abs / 1000).toFixed(1)}k`;
  }
  return `${sign}₹${abs.toFixed(0)}`;
}

/**
 * Formats standard ISO YYYY-MM-DD date to human friendly relative or short date
 */
export function formatDate(dateString: string): string {
  if (!dateString) return '';
  try {
    const today = new Date();
    const todayStr = today.toISOString().split('T')[0];
    
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().split('T')[0];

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
      year: dateObj.getFullYear() !== today.getFullYear() ? 'numeric' : undefined,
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
