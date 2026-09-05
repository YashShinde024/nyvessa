import { PaymentMethod } from '../../types';

export interface PaymentAppExtractionResult {
  paymentApp?: string;
  bank?: string;
  accountNumberMask?: string;
  paymentMethod: PaymentMethod;
}

const PAYMENT_APPS: Array<{ name: string; patterns: RegExp[] }> = [
  { name: 'Google Pay', patterns: [/\bgoogle\s*pay\b/i, /\bgpay\b/i, /@ok(?:axis|sbi|icici|hdfcbank)/i] },
  { name: 'PhonePe', patterns: [/\bphonepe\b/i, /\bphone\s*pe\b/i, /@(ybl|ibl|axl)/i] },
  { name: 'Paytm', patterns: [/\bpaytm\b/i, /@paytm/i] },
  { name: 'CRED', patterns: [/\bcred\b/i, /@cred/i] },
  { name: 'BHIM', patterns: [/\bbhim\b/i, /@upi\b/i] },
  { name: 'Amazon Pay', patterns: [/\bamazon\s*pay\b/i, /@apl/i] },
  { name: 'WhatsApp Pay', patterns: [/\bwhatsapp\b/i, /@wa(?:axis|sbi|icici|hdfc)/i] },
  { name: 'Slice', patterns: [/\bslice\b/i] },
  { name: 'Jupiter', patterns: [/\bjupiter\b/i, /@jupiteraxis/i] },
  { name: 'Fi Money', patterns: [/\bfi\s*money\b/i, /@fifederal/i] },
  { name: 'Super.money', patterns: [/\bsuper\.?money\b/i] },
  { name: 'Navi', patterns: [/\bnavi\b/i, /@navi/i] },
];

const KNOWN_BANKS: Array<{ name: string; patterns: RegExp[] }> = [
  { name: 'HDFC Bank', patterns: [/\bhdfc\s*(?:bank)?\b/i] },
  { name: 'ICICI Bank', patterns: [/\bicici\s*(?:bank)?\b/i] },
  { name: 'State Bank of India', patterns: [/\bsbi\b/i, /\bstate\s*bank\s*of\s*india\b/i] },
  { name: 'Axis Bank', patterns: [/\baxis\s*(?:bank)?\b/i] },
  { name: 'Kotak Mahindra Bank', patterns: [/\bkotak\s*(?:bank|mahindra)?\b/i] },
  { name: 'Bank of Baroda', patterns: [/\b(?:bank\s*of\s*baroda|bob)\b/i] },
  { name: 'Punjab National Bank', patterns: [/\b(?:pnb|punjab\s*national\s*bank)\b/i] },
  { name: 'Canara Bank', patterns: [/\bcanara\s*(?:bank)?\b/i] },
  { name: 'Union Bank of India', patterns: [/\bunion\s*bank\b/i] },
  { name: 'IDFC FIRST Bank', patterns: [/\bidfc\s*(?:first)?\b/i] },
  { name: 'Federal Bank', patterns: [/\bfederal\s*bank\b/i] },
  { name: 'IndusInd Bank', patterns: [/\bindusind\s*bank\b/i] },
  { name: 'RBL Bank', patterns: [/\brbl\s*bank\b/i] },
];

export function extractPaymentAppAndBank(text: string): PaymentAppExtractionResult {
  if (!text) {
    return { paymentMethod: 'Other' };
  }

  let paymentApp: string | undefined;
  for (const app of PAYMENT_APPS) {
    if (app.patterns.some((pattern) => pattern.test(text))) {
      paymentApp = app.name;
      break;
    }
  }

  let bank: string | undefined;
  for (const b of KNOWN_BANKS) {
    if (b.patterns.some((pattern) => pattern.test(text))) {
      bank = b.name;
      break;
    }
  }

  // Account mask (e.g. "A/c **4829", "A/c XX4829", "Account ending in 4829", "A/c ...4829")
  let accountNumberMask: string | undefined;
  const maskRegex = /(?:a\/c|acct|account|card)\s*(?:no\.?|ending\s+in|ending)?\s*[:=-]?\s*([*xX.]{2,}[0-9]{3,4}|[0-9]{3,4})/i;
  const maskMatch = text.match(maskRegex);
  if (maskMatch && maskMatch[1]) {
    const rawMask = maskMatch[1].trim();
    const digits = rawMask.replace(/[^0-9]/g, '');
    if (digits.length >= 3) {
      accountNumberMask = `**${digits.slice(-4)}`;
    }
  }

  // Determine PaymentMethod. Unknown rail → 'Other': never silently label
  // unknown payment activity as UPI (Review shows an editable selector).
  let paymentMethod: PaymentMethod = 'Other';
  const lower = text.toLowerCase();
  if (lower.includes('credit card') || lower.includes('card ending')) {
    paymentMethod = 'Card';
  } else if (lower.includes('netbanking') || lower.includes('neft') || lower.includes('rtgs') || lower.includes('imps')) {
    paymentMethod = 'Bank';
  } else if (lower.includes('cash')) {
    paymentMethod = 'Cash';
  }

  return {
    paymentApp,
    bank,
    accountNumberMask,
    paymentMethod,
  };
}
