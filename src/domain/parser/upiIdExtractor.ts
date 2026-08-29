import { ConfidenceLevel } from './types';

export interface UpiIdExtractionResult {
  upiId?: string;
  confidence: ConfidenceLevel;
}

// Known Indian UPI PSP and Bank Handles
const KNOWN_UPI_HANDLES = new Set([
  'okhdfcbank',
  'okaxis',
  'oksbi',
  'okicici',
  'icici',
  'hdfcbank',
  'sbi',
  'axisbank',
  'paytm',
  'ybl',
  'ibl',
  'axl',
  'apl',
  'postpe',
  'fam',
  'slice',
  'jupiteraxis',
  'fifederal',
  'airtel',
  'fbl',
  'kotak',
  'indus',
  'rbl',
  'federal',
  'idfcbank',
  'aubank',
  'citi',
  'dbs',
  'hsbc',
  'scb',
  'yesbank',
  'upi',
  'barodampay',
  'pnb',
  'cnrb',
  'boi',
  'unionbank',
  'indianbank',
  'idbi',
  'freecharge',
  'mobikwik',
  'cred',
  'navi',
]);

/**
 * Extracts Indian UPI Virtual Payment Addresses (VPAs).
 * Avoids regular email addresses like @gmail.com or @yahoo.com.
 */
export function extractUpiId(text: string): UpiIdExtractionResult {
  if (!text) {
    return { confidence: 'unknown' };
  }

  // Regex for general UPI VPA pattern: identifier@bank_handle
  const vpaRegex = /\b([a-zA-Z0-9.\-_]{2,50})@([a-zA-Z0-9]{2,30})\b/g;

  let match: RegExpExecArray | null;
  while ((match = vpaRegex.exec(text)) !== null) {
    const localPart = match[1];
    const handle = match[2].toLowerCase();

    // Check if handle matches known UPI handle list
    if (KNOWN_UPI_HANDLES.has(handle)) {
      return {
        upiId: `${localPart}@${match[2]}`,
        confidence: 'high',
      };
    }

    // If text explicitly mentions "UPI ID" or "VPA" right before it
    const preceding = text.substring(Math.max(0, match.index - 20), match.index).toLowerCase();
    if (preceding.includes('upi') || preceding.includes('vpa') || preceding.includes('id')) {
      // Exclude standard email domains
      if (!['gmail', 'yahoo', 'outlook', 'hotmail', 'icloud', 'proton', 'company'].includes(handle)) {
        return {
          upiId: match[0],
          confidence: 'high',
        };
      }
    }
  }

  return { confidence: 'unknown' };
}
