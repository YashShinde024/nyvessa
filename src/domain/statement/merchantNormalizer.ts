import { PaymentMethod, TransactionType } from '../../types';

export interface NormalizedMerchantResult {
  merchant: string;
  referenceNumber?: string;
  paymentMethod: PaymentMethod;
  inferredType?: TransactionType;
  isTransferSuspect: boolean;
  transferReason?: string;
}

export class MerchantNormalizer {
  /**
   * Cleans noisy bank narrations and extracts merchant, reference, payment method, and transfer flags.
   */
  public static normalize(rawNarration: string, currentType?: TransactionType): NormalizedMerchantResult {
    if (!rawNarration || !rawNarration.trim()) {
      return {
        merchant: 'Unspecified Transaction',
        // Unknown rail stays Unknown — never silently reported as UPI (Phase 6).
        paymentMethod: 'Other',
        isTransferSuspect: false,
      };
    }

    const raw = rawNarration.trim();
    let merchant = raw;
    let referenceNumber: string | undefined = undefined;
    // Statement rows are bank-rail by default, but any narration with no rail
    // evidence must NOT become UPI. 'Other' until a pattern matches.
    let paymentMethod: PaymentMethod = 'Other';
    let isTransferSuspect = false;
    let transferReason: string | undefined = undefined;
    let inferredType: TransactionType | undefined = currentType;

    // 1. Detect Transfer Signals
    const transferPatterns = [
      { regex: /\b(?:SELF\s+TRANSFER|OWN\s+A\/?C|OWN\s+ACCOUNT)\b/i, reason: 'Self account transfer' },
      { regex: /\b(?:SWEEP\s+TRF|AUTO\s+SWEEP|FD\s+SWEEP)\b/i, reason: 'Auto sweep to/from FD' },
      { regex: /\b(?:TRF\s+TO\s+A\/?C|TRANSFER\s+TO|TRF\s+FROM)\b/i, reason: 'Account transfer' },
      { regex: /\b(?:INTERNAL\s+FUND\s+TRANSFER|IFT)\b/i, reason: 'Internal fund transfer' },
      { regex: /\b(?:CREDIT\s+CARD\s+PAYMENT|CC\s+BILL\s+PAYMENT|PAYMENT\s+TO\s+CREDIT\s+CARD)\b/i, reason: 'Credit card bill settlement' },
    ];

    for (const tp of transferPatterns) {
      if (tp.regex.test(raw)) {
        isTransferSuspect = true;
        transferReason = tp.reason;
        inferredType = 'transfer';
        break;
      }
    }

    // 2. UPI Pattern Extraction:
    // e.g. "UPI/423910284729/Swiggy Bangalore/swiggy@icici/UPI" or "UPI-SWIGGY-12345XYZ-HDFC"
    const upiMatch = raw.match(/UPI[-/](?:[A-Z0-9]+[-/])?([A-Za-z0-9\s.&'-]+?)[-/]([A-Za-z0-9@._-]+)/i);
    const upiSlashMatch = raw.match(/UPI\/(\d{8,16})\/([^/]+)\/([^/]+)/i);

    if (upiSlashMatch) {
      paymentMethod = 'UPI';
      referenceNumber = upiSlashMatch[1];
      merchant = upiSlashMatch[2].trim();
    } else if (upiMatch) {
      paymentMethod = 'UPI';
      merchant = upiMatch[1].trim();
      const possibleRef = raw.match(/\b(\d{10,16})\b/);
      if (possibleRef) referenceNumber = possibleRef[1];
    } else if (/\bUPI\b/i.test(raw)) {
      paymentMethod = 'UPI';
      const refMatch = raw.match(/\b(?:REF|RRN|UTR|TXN)?[:\s-]*([0-9]{10,16})\b/i);
      if (refMatch) referenceNumber = refMatch[1];
    }

    // 3. POS / Card Pattern Extraction:
    // e.g. "POS 4012398412 RELIANCE SMART MUMBAI IN" or "ECOM/AMAZON INDIA/401928"
    const posMatch = raw.match(/(?:POS|ECOM|CARD\s+TXN|DOMESTIC\s+POS)\s*[-/]?\s*([0-9]*)\s*([A-Za-z0-9\s.&'-]+)/i);
    if (posMatch) {
      paymentMethod = 'Card';
      if (posMatch[1]) referenceNumber = posMatch[1];
      if (posMatch[2]) merchant = posMatch[2].trim();
    }

    // 4. NEFT / IMPS / RTGS Pattern Extraction:
    // e.g. "NEFT-CR-HDFC0001234-ACME CORP SALARY-AUG26" or "IMPS/P2A/429182910291/KOTAK/RENT"
    const neftMatch = raw.match(/(?:NEFT|IMPS|RTGS|ACH)[-/](?:CR|DR|P2A|P2P)?[-/]?([A-Za-z0-9]+)[-/]([A-Za-z0-9\s.&'-]+)/i);
    if (neftMatch) {
      paymentMethod = 'Bank';
      referenceNumber = neftMatch[1];
      merchant = neftMatch[2].trim();
    }

    // 5. ATM / Cash Pattern:
    // e.g. "ATM-WDL-SBI-KORAMANGALA-0129" or "NFS*CASH WDL*ATM"
    if (/\b(?:ATM|NFS|CASH\s+WDL|CASH\s+DEP|CDM)\b/i.test(raw)) {
      paymentMethod = 'Cash';
      merchant = 'ATM Cash Transaction';
    }

    // 6. Interest / Bank Charges:
    if (/\b(?:INTEREST\s+CREDIT|INT\s+PD|SAVINGS\s+INT)\b/i.test(raw)) {
      merchant = 'Bank Interest';
      inferredType = 'income';
    } else if (/\b(?:SMS\s+CHARGES|ANNUAL\s+FEE|DEBIT\s+CARD\s+FEE|CONVENIENCE\s+FEE)\b/i.test(raw)) {
      merchant = 'Bank Service Charges';
      inferredType = 'expense';
    }

    // 7. Clean up merchant name tokens
    merchant = cleanMerchantTokens(merchant);

    // If clean merchant collapsed to empty or just codes, fallback to cleaned raw
    if (!merchant || merchant.length < 2) {
      merchant = cleanMerchantTokens(raw) || 'Bank Transaction';
    }

    // Capitalize first letters nicely
    merchant = toTitleCase(merchant);

    return {
      merchant,
      referenceNumber,
      paymentMethod,
      inferredType,
      isTransferSuspect,
      transferReason,
    };
  }
}

function cleanMerchantTokens(str: string): string {
  return str
    .replace(/\b(?:PVT\s+LTD|LTD|LIMITED|INC|CORP|LLP|INDIA|MUMBAI|DELHI|BANGALORE|HYDERABAD|CHENNAI|PUNE|NOIDA|GURGAON)\b/gi, '')
    .replace(/\b(?:UPI|POS|ECOM|NEFT|IMPS|RTGS|ACH|BILLDESK|PAYU|RAZORPAY|CCAVENUE|ATOM|CASHFREE)\b/gi, '')
    .replace(/\b(?:CR|DR|DEBIT|CREDIT|TRANSFER|TRF|TXN|REF|RRN|UTR)\b/gi, '')
    .replace(/[0-9]{6,}/g, '') // strip long numbers
    .replace(/[@#%*^_+=\\|<>~`]/g, ' ')
    .replace(/[-/]{2,}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function toTitleCase(str: string): string {
  return str
    .toLowerCase()
    .split(' ')
    .filter(Boolean)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}
