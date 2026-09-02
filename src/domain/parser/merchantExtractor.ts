import { ConfidenceLevel } from './types';

export interface MerchantExtractionResult {
  merchant: string;
  confidence: ConfidenceLevel;
  matchedPattern?: string;
}

// Clean common trailing noise phrases from extracted merchant string
function cleanMerchantName(raw: string): string {
  let name = raw.trim();

  // Strip trailing punctuation
  name = name.replace(/[.,;:\-_/\\()]+$/, '').trim();

  // Strip trailing payment app / UPI / date noise
  name = name
    .replace(/\s+(?:using|via|on|through|by)\s+(?:google pay|gpay|phonepe|paytm|cred|bhim|amazon pay|upi|bank|card|netbanking).*$/i, '')
    .replace(/\s+(?:on|dated|at)\s+\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|[0-9]{1,2}).*$/i, '')
    .replace(/\s+(?:upi ref|ref no|txn id|utr|a\/c|account).*$/i, '')
    .replace(/\s+(?:successful|completed|failed|pending).*$/i, '')
    .replace(/\s+for\s+₹.*$/i, '')
    .replace(/\s+₹.*$/i, '');

  // Strip corporate suffixes for a cleaner display while retaining core name if helpful,
  // or keep clean title casing
  name = name
    .replace(/\s+(?:Private Limited|Pvt Ltd|Pvt\. Ltd\.|Limited|Ltd\.|LLP|Services|Systems India|Systems)\b/i, '')
    .trim();

  return name || 'Merchant';
}

export function extractMerchant(text: string): MerchantExtractionResult {
  if (!text) {
    return { merchant: 'Merchant', confidence: 'unknown' };
  }

  // Strategy 1: "Paid [amount]? to [Merchant]" / "Sent [amount]? to [Merchant]"
  // / "Payment of [amount] to [Merchant]" / "Payment to [Merchant]"
  const toRegex = /(?:paid(?:\s+₹\s*[\d,.]+|\s+[\d,.]+)?\s+to|payment\s+of\s+(?:₹\s*)?[\d,.]+\s+to|payment\s+to|sent(?:\s+₹\s*[\d,.]+|\s+[\d,.]+)?\s+to|transferred\s+to)\s+([A-Za-z0-9&'.\-\s]+?)(?=(?:\s+using|\s+via|\s+on|\s+at|\s+through|\s+for|\s+with|\s+is\s+complete|\s+completed|\s+UPI|\s+Ref|\s+Txn|\s+A\/c|\s+from|\.|\n|\,|$))/i;
  const matchTo = text.match(toRegex);
  if (matchTo && matchTo[1] && matchTo[1].trim().length > 1) {
    const cleaned = cleanMerchantName(matchTo[1]);
    if (cleaned && cleaned.toLowerCase() !== 'upi' && cleaned.toLowerCase() !== 'merchant') {
      return {
        merchant: cleaned,
        confidence: 'high',
        matchedPattern: 'paid_to',
      };
    }
  }

  // Strategy 2: Labeled fields: "Merchant: [Name]", "To: [Name]", "Beneficiary: [Name]", "Receiver: [Name]"
  const labeledRegex = /(?:Merchant|Beneficiary|Receiver|Recipient|To)\s*[:=-]\s*([A-Za-z0-9&'.\-\s]+?)(?=(?:\n|\r|\.|\,|UPI Ref|Txn ID|Ref No|UTR|$))/i;
  const matchLabeled = text.match(labeledRegex);
  if (matchLabeled && matchLabeled[1] && matchLabeled[1].trim().length > 1) {
    const cleaned = cleanMerchantName(matchLabeled[1]);
    if (cleaned && cleaned.toLowerCase() !== 'upi') {
      return {
        merchant: cleaned,
        confidence: 'high',
        matchedPattern: 'labeled',
      };
    }
  }

  // Strategy 3: Debit-SMS forms. "…towards [Merchant]" (ICICI style) and
  // "debited from [Bank] … to [Merchant]" (BHIM style). These must run
  // BEFORE the generic from-pattern, which would otherwise capture the
  // source bank instead of the payee.
  const towardsRegex = /\btowards\s+([A-Za-z0-9&'.\-\s]+?)(?=(?:\s+using|\s+via|\s+on\s+\d|\s+through|\s+for|\s+Ref|\s+UTR|\s+Txn|\s+UPI|\.|\n|\,|$))/i;
  const matchTowards = text.match(towardsRegex);
  if (matchTowards && matchTowards[1] && matchTowards[1].trim().length > 1) {
    const cleaned = cleanMerchantName(matchTowards[1]);
    if (cleaned && cleaned.toLowerCase() !== 'upi') {
      return {
        merchant: cleaned,
        confidence: 'high',
        matchedPattern: 'towards',
      };
    }
  }

  const debitedToRegex = /\bdebited\s+from\s+[^.\n]{1,80}?\s+to\s+([A-Za-z0-9&'.\-\s]+?)(?=(?:\s+on\s+\d|\s+using|\s+via|\s+through|\s+for|\s+Ref|\s+UTR|\s+Txn|\s+UPI|\.|\n|\,|$))/i;
  const matchDebitedTo = text.match(debitedToRegex);
  if (matchDebitedTo && matchDebitedTo[1] && matchDebitedTo[1].trim().length > 1) {
    const cleaned = cleanMerchantName(matchDebitedTo[1]);
    if (cleaned && cleaned.toLowerCase() !== 'upi') {
      return {
        merchant: cleaned,
        confidence: 'high',
        matchedPattern: 'debited_to',
      };
    }
  }

  // Strategy 4: "at [Merchant]" e.g., "Paid ₹420 at Starbucks Coffee" or a
  // debit SMS ending "… at Blue Tokai Coffee".
  const atRegex = /\bat\s+([A-Za-z0-9&'.\-\s]+?)(?=(?:\s+using|\s+via|\s+on|\s+through|\s+Ref|\s+Txn|\.|\n|\,|$))/i;
  const matchAt = text.match(atRegex);
  if (matchAt && matchAt[1] && matchAt[1].trim().length > 1) {
    const cleaned = cleanMerchantName(matchAt[1]);
    if (cleaned && cleaned.toLowerCase() !== 'upi') {
      return {
        merchant: cleaned,
        confidence: 'medium',
        matchedPattern: 'at_location',
      };
    }
  }

  // Strategy 5: Income: "Received [amount]? from [Sender]". The "from" MUST
  // be anchored to an income verb — a bare "from" would capture the source
  // bank in debit SMS ("debited from HDFC Bank …").
  const fromRegex = /(?:received|credited|got|income)\s+(?:₹\s*[\d,.]+|\s+[\d,.]+|[^f]{1,60}?)?\s*from\s+([A-Za-z0-9&'.\-\s]+?)(?=(?:\s+using|\s+via|\s+on|\s+at\s+\d|\s+through|\s+into|\s+A\/c|\.|\n|\,|$))/i;
  const matchFrom = text.match(fromRegex);
  if (matchFrom && matchFrom[1] && matchFrom[1].trim().length > 1) {
    const cleaned = cleanMerchantName(matchFrom[1]);
    if (cleaned && cleaned.toLowerCase() !== 'upi') {
      return {
        merchant: cleaned,
        confidence: 'high',
        matchedPattern: 'received_from',
      };
    }
  }

  // Strategy 6: VPA fallback (e.g. starbucks@icici -> Starbucks)
  const vpaRegex = /\b([a-zA-Z0-9.\-_]+)@(icici|okhdfcbank|okaxis|oksbi|paytm|ybl|ibl|barodampay|axl|upi)\b/i;
  const matchVpa = text.match(vpaRegex);
  if (matchVpa && matchVpa[1]) {
    const rawVpa = matchVpa[1].replace(/[0-9._-]+/g, ' ').trim();
    if (rawVpa.length > 2) {
      const formatted = rawVpa.charAt(0).toUpperCase() + rawVpa.slice(1);
      return {
        merchant: formatted,
        confidence: 'medium',
        matchedPattern: 'vpa_derived',
      };
    }
  }

  return { merchant: 'UPI Payment', confidence: 'unknown' };
}
