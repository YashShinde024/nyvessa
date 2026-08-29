/**
 * Centralized Currencies Configuration for Nyvessa
 * Supports international currency locales, grouping rules, and symbols.
 */

export interface CurrencyConfig {
  code: string;
  symbol: string;
  name: string;
  locale: string;
  decimalPrecision: number;
  useIndianGrouping: boolean;
}

export const SUPPORTED_CURRENCIES: CurrencyConfig[] = [
  {
    code: 'INR',
    symbol: '₹',
    name: 'Indian Rupee',
    locale: 'en-IN',
    decimalPrecision: 0,
    useIndianGrouping: true,
  },
  {
    code: 'USD',
    symbol: '$',
    name: 'US Dollar',
    locale: 'en-US',
    decimalPrecision: 2,
    useIndianGrouping: false,
  },
  {
    code: 'EUR',
    symbol: '€',
    name: 'Euro',
    locale: 'de-DE',
    decimalPrecision: 2,
    useIndianGrouping: false,
  },
  {
    code: 'GBP',
    symbol: '£',
    name: 'British Pound',
    locale: 'en-GB',
    decimalPrecision: 2,
    useIndianGrouping: false,
  },
  {
    code: 'AED',
    symbol: 'د.إ',
    name: 'UAE Dirham',
    locale: 'ar-AE',
    decimalPrecision: 2,
    useIndianGrouping: false,
  },
  {
    code: 'SGD',
    symbol: 'S$',
    name: 'Singapore Dollar',
    locale: 'en-SG',
    decimalPrecision: 2,
    useIndianGrouping: false,
  },
  {
    code: 'CAD',
    symbol: 'C$',
    name: 'Canadian Dollar',
    locale: 'en-CA',
    decimalPrecision: 2,
    useIndianGrouping: false,
  },
  {
    code: 'AUD',
    symbol: 'A$',
    name: 'Australian Dollar',
    locale: 'en-AU',
    decimalPrecision: 2,
    useIndianGrouping: false,
  },
  {
    code: 'JPY',
    symbol: '¥',
    name: 'Japanese Yen',
    locale: 'ja-JP',
    decimalPrecision: 0,
    useIndianGrouping: false,
  },
  {
    code: 'CHF',
    symbol: 'CHF',
    name: 'Swiss Franc',
    locale: 'de-CH',
    decimalPrecision: 2,
    useIndianGrouping: false,
  },
  {
    code: 'CNY',
    symbol: '¥',
    name: 'Chinese Yuan',
    locale: 'zh-CN',
    decimalPrecision: 2,
    useIndianGrouping: false,
  },
  {
    code: 'NZD',
    symbol: 'NZ$',
    name: 'New Zealand Dollar',
    locale: 'en-NZ',
    decimalPrecision: 2,
    useIndianGrouping: false,
  },
  {
    code: 'ZAR',
    symbol: 'R',
    name: 'South African Rand',
    locale: 'en-ZA',
    decimalPrecision: 2,
    useIndianGrouping: false,
  },
];

export function getCurrencyConfig(code: string = 'INR'): CurrencyConfig {
  return (
    SUPPORTED_CURRENCIES.find((c) => c.code.toUpperCase() === code.toUpperCase()) ||
    SUPPORTED_CURRENCIES[0]
  );
}

/**
 * Format any currency value respecting its locale and formatting rules.
 */
export function formatCurrencyAmount(
  amount: number,
  currencyCode: string = 'INR',
  includeDecimals?: boolean
): string {
  if (isNaN(amount) || !isFinite(amount)) return '₹0';

  const config = getCurrencyConfig(currencyCode);
  const isNegative = amount < 0;
  const absAmount = Math.abs(amount);

  if (config.useIndianGrouping) {
    // Format Indian numbering: last 3 digits, then groups of 2 digits (e.g. ₹1,24,500)
    const fixed =
      includeDecimals !== undefined && includeDecimals
        ? absAmount.toFixed(2)
        : Math.round(absAmount).toString();
    const [whole, decimals] = fixed.split('.');

    let lastThree = whole.substring(whole.length - 3);
    const otherNumbers = whole.substring(0, whole.length - 3);

    let formatted = '';
    if (otherNumbers !== '') {
      const withCommas = otherNumbers.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
      formatted = withCommas + ',' + lastThree;
    } else {
      formatted = lastThree;
    }

    if (includeDecimals && decimals && decimals !== '00') {
      formatted += '.' + decimals;
    }

    return `${isNegative ? '-' : ''}${config.symbol}${formatted}`;
  }

  // Standard International formatting
  const showDecimals =
    includeDecimals !== undefined ? includeDecimals : config.decimalPrecision > 0 && absAmount % 1 !== 0;

  const formatted = new Intl.NumberFormat(config.locale, {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(absAmount);

  return `${isNegative ? '-' : ''}${config.symbol}${formatted}`;
}
