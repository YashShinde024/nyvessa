import { ConfidenceLevel } from './types';

export interface AmountExtractionResult {
  amount: number;
  confidence: ConfidenceLevel;
  matchedText?: string;
}

/**
 * Extracts financial transaction amounts in Indian Rupees (INR).
 * Correctly avoids phone numbers, UTR numbers, account numbers, and timestamps.
 */
export function extractAmount(text: string): AmountExtractionResult {
  if (!text) {
    return { amount: 0, confidence: 'unknown' };
  }

  // Strategy 1: Explicit Currency Symbol match (e.g., ₹ 349.00, ₹ 1,179, ₹ 85,000)
  // Our normalizer ensures all currency variants are mapped to '₹'.
  // Grouped-with-commas requires >=1 comma group; otherwise the FULL plain
  // digit run matches (so "₹7990" reads 7990, never a truncated "799").
  const currencyRegex = /₹\s*([0-9]{1,3}(?:,[0-9]{2,3})+(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)/g;
  const currencyMatches: Array<{ val: number; raw: string; index: number }> = [];

  let match: RegExpExecArray | null;
  while ((match = currencyRegex.exec(text)) !== null) {
    const rawNum = match[1].replace(/,/g, '');
    const val = parseFloat(rawNum);
    if (!isNaN(val) && val > 0 && val < 100000000) {
      currencyMatches.push({ val, raw: match[0], index: match.index });
    }
  }

  if (currencyMatches.length > 0) {
    // If multiple currency amounts exist (e.g., "Paid ₹349, Balance ₹15,400"),
    // prefer the one associated with payment action verbs ("Paid", "Sent", "Debited", "Payment of", "Total")
    for (const item of currencyMatches) {
      const preceding = text.substring(Math.max(0, item.index - 40), item.index).toLowerCase();
      if (
        preceding.includes('paid') ||
        preceding.includes('sent') ||
        preceding.includes('debit') ||
        preceding.includes('payment') ||
        preceding.includes('total') ||
        preceding.includes('amount') ||
        preceding.includes('received') ||
        preceding.includes('credited')
      ) {
        return {
          amount: item.val,
          confidence: 'high',
          matchedText: item.raw,
        };
      }
    }

    // Default to the first currency match
    return {
      amount: currencyMatches[0].val,
      confidence: 'high',
      matchedText: currencyMatches[0].raw,
    };
  }

  // Strategy 2: Look for labeled amounts without currency symbol
  // e.g. "Amount: 349.00", "Amt: 1179"
  const labeledRegex = /\b(?:amount|amt|total|paid|sum)\s*(?::|=|-)?\s*([0-9]{1,3}(?:,[0-9]{2,3})+(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)\b/i;
  const labeledMatch = text.match(labeledRegex);
  if (labeledMatch && labeledMatch[1]) {
    const val = parseFloat(labeledMatch[1].replace(/,/g, ''));
    if (!isNaN(val) && val > 0 && val < 100000000) {
      return {
        amount: val,
        confidence: 'medium',
        matchedText: labeledMatch[0],
      };
    }
  }

  // Strategy 3: Isolated decimal or integer payment amount before "debited" or "credited"
  // e.g. "349.00 has been debited"
  const debitedRegex = /\b([0-9]+(?:\.[0-9]{1,2})?)\s+(?:has been|is)?\s*(?:debited|credited|transferred)\b/i;
  const debitedMatch = text.match(debitedRegex);
  if (debitedMatch && debitedMatch[1]) {
    const val = parseFloat(debitedMatch[1]);
    if (!isNaN(val) && val > 0) {
      return {
        amount: val,
        confidence: 'medium',
        matchedText: debitedMatch[0],
      };
    }
  }

  return { amount: 0, confidence: 'unknown' };
}
