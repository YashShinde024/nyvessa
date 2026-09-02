import { toPaise } from '../../utils/money';

export interface ParsedAmountResult {
  amountRupees: number;
  amountPaise: number;
  explicitType?: 'expense' | 'income';
  isValid: boolean;
}

export class AmountNormalizer {
  /**
   * Normalizes any amount representation into strict integer minor units (Paise) and Rupees.
   */
  public static normalizeAmount(rawVal: string | number | null | undefined): ParsedAmountResult {
    if (rawVal === null || rawVal === undefined) {
      return { amountRupees: 0, amountPaise: 0, isValid: false };
    }

    if (typeof rawVal === 'number') {
      if (isNaN(rawVal) || !isFinite(rawVal)) {
        return { amountRupees: 0, amountPaise: 0, isValid: false };
      }
      const isNegative = rawVal < 0;
      const absRupees = Math.abs(rawVal);
      const roundedRupees = Math.round(absRupees * 100) / 100;
      const paise = toPaise(roundedRupees);

      return {
        amountRupees: roundedRupees,
        amountPaise: paise,
        explicitType: isNegative ? 'expense' : undefined,
        isValid: paise > 0,
      };
    }

    const rawStr = String(rawVal).trim();
    if (!rawStr) {
      return { amountRupees: 0, amountPaise: 0, isValid: false };
    }

    // 1. Detect credit / debit suffix flags
    const isExplicitDebit = /\b(?:DR|DEBIT|WDL|WITHDRAWAL)\b/i.test(rawStr);
    const isExplicitCredit = /\b(?:CR|CREDIT|DEP|DEPOSIT)\b/i.test(rawStr);

    // 2. Detect accounting parentheses e.g. (1,500.00) or leading minus
    const isParenthesesNegative = /^\(.*\)$/.test(rawStr);
    const isNegativeSign = /^[-−–]/.test(rawStr) || rawStr.endsWith('-');

    const isNegative = isParenthesesNegative || isNegativeSign || isExplicitDebit;

    // 3. Strip currency symbols, commas, spaces, letters, parentheses
    //    NOTE: "Rs." must consume its trailing dot, otherwise ".799" is
    //    misparsed as 0.799 (regression: "Rs. 799" -> 0.80).
    let cleaned = rawStr
      .replace(/[₹$€£¥]/g, '')
      .replace(/\b(?:INR|RUPEES?|RS)\.?\s*/gi, '')
      .replace(/[()]/g, '')
      .replace(/\s+/g, '')
      .trim();

    // 4. Handle European/Indian comma conventions:
    // If string has both comma and dot, e.g. "1,24,500.50" or "1.24.500,50"
    if (cleaned.includes(',') && cleaned.includes('.')) {
      const lastComma = cleaned.lastIndexOf(',');
      const lastDot = cleaned.lastIndexOf('.');
      if (lastDot > lastComma) {
        // Standard "1,24,500.50" -> remove commas
        cleaned = cleaned.replace(/,/g, '');
      } else {
        // European "1.24.500,50" -> remove dots, replace comma with dot
        cleaned = cleaned.replace(/\./g, '').replace(',', '.');
      }
    } else if (cleaned.includes(',')) {
      // If only commas, e.g. "1,24,500" or "124,50"
      const parts = cleaned.split(',');
      if (parts.length === 2 && parts[1].length === 2) {
        // Decimal comma e.g. "450,50" -> "450.50"
        cleaned = cleaned.replace(',', '.');
      } else {
        // Thousand separators e.g. "85,000" or "1,24,500"
        cleaned = cleaned.replace(/,/g, '');
      }
    }

    // Keep only numbers and optional single decimal point
    cleaned = cleaned.replace(/[^0-9.]/g, '');

    const parsedFloat = parseFloat(cleaned);
    if (isNaN(parsedFloat) || !isFinite(parsedFloat) || parsedFloat <= 0) {
      return { amountRupees: 0, amountPaise: 0, isValid: false };
    }

    const roundedRupees = Math.round(parsedFloat * 100) / 100;
    const paise = toPaise(roundedRupees);

    let explicitType: 'expense' | 'income' | undefined = undefined;
    if (isExplicitDebit) explicitType = 'expense';
    else if (isExplicitCredit) explicitType = 'income';
    else if (isNegative) explicitType = 'expense';

    return {
      amountRupees: roundedRupees,
      amountPaise: paise,
      explicitType,
      isValid: paise > 0,
    };
  }
}
