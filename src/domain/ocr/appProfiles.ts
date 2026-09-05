/**
 * App-aware payment evidence profiles (Phase 4).
 *
 * App identity is NEVER a financial signal: it must not decide amount,
 * merchant, or direction. It only tunes *where to look*:
 *   - label vocabulary (which anchor spellings each app's UI uses),
 *   - merchant anchor forms (where the counterparty name sits),
 *   - reference label forms (where the UTR/txn id sits).
 * Every candidate produced through a profile still needs the same semantic
 * evidence as a generic one; profiles only add recall, never certainty.
 */

export type PaymentAppId =
  | 'gpay'
  | 'phonepe'
  | 'paytm'
  | 'bhim'
  | 'cred'
  | 'amazonpay'
  | 'bank'
  | 'generic';

export interface AppProfile {
  id: PaymentAppId;
  label: string;
  detect: RegExp[];
  /** Extra merchant-anchor patterns (capture group 1 = counterparty). */
  merchantAnchors: RegExp[];
  /** Extra reference-label patterns (capture group 1 = reference token). */
  referenceLabels: RegExp[];
}

const PROFILES: AppProfile[] = [
  {
    id: 'gpay',
    label: 'Google Pay',
    detect: [/\bgoogle\s*pay\b/i, /\bgpay\b/i, /@ok(?:axis|sbi|icici|hdfcbank)/i],
    merchantAnchors: [
      /\bpaid\s+(?:₹|rs\.?|inr)?\s*[\d,.]+\s+to\s+(.{2,40})/i,
      /\bsent\s+(?:₹|rs\.?|inr)?\s*[\d,.]+\s+to\s+(.{2,40})/i,
    ],
    referenceLabels: [/\bupi\s+transaction\s+id\b/i],
  },
  {
    id: 'phonepe',
    label: 'PhonePe',
    detect: [/\bphonepe\b/i, /\bphone\s*pe\b/i, /@(?:ybl|ibl|axl)/i],
    merchantAnchors: [
      /\bmoney\s+sent\s+to\s+(.{2,40})/i,
      // "Paid Swiggy on 12 Aug": merchant directly after Paid. Letter-led
      // capture so amounts ("Paid ₹500…") can never match here.
      /\bpaid\s+(?!to\b)([A-Za-z][A-Za-z .&'\-]{1,39}?)(?:\s+on\s+|\s+via\s+upi|\s*$)/i,
    ],
    referenceLabels: [/\butr\b/i],
  },
  {
    id: 'paytm',
    label: 'Paytm',
    detect: [/\bpaytm\b/i, /@paytm/i],
    merchantAnchors: [
      /\bmoney\s+sent\s+to\s+(.{2,40})/i,
      /\bpayment\s+of\s+(?:₹|rs\.?|inr)?\s*[\d,.]+\s+to\s+(.{2,40})/i,
    ],
    referenceLabels: [/\border\s+id\b/i],
  },
  {
    id: 'bhim',
    label: 'BHIM',
    detect: [/\bbhim\b/i],
    merchantAnchors: [/\bcollected\s+from\s+(.{2,40})/i],
    referenceLabels: [/\brrn\b/i],
  },
  {
    id: 'cred',
    label: 'CRED',
    detect: [/\bcred\b/i, /@cred/i],
    merchantAnchors: [/\bbill\s+paid(?:\s+to)?\s+(.{2,40})/i],
    referenceLabels: [],
  },
  {
    id: 'amazonpay',
    label: 'Amazon Pay',
    detect: [/\bamazon\s*pay\b/i, /@apl/i],
    merchantAnchors: [/\bpaid\s+to\s+(.{2,40})/i],
    referenceLabels: [],
  },
  {
    id: 'bank',
    label: 'Bank app / SMS',
    detect: [
      /\bhdfc\b/i, /\bsbi\b/i, /\bicici\b/i, /\baxis\b/i, /\bkotak\b/i,
      /\bneft\b/i, /\bimps\b/i, /\brtgs\b/i, /\ba\/c\b/i,
    ],
    merchantAnchors: [/\bto\s+([A-Z][A-Za-z .]{2,40})/],
    referenceLabels: [/\butr\s+no\b/i, /\bref\s+no\b/i],
  },
  {
    id: 'generic',
    label: 'Generic',
    detect: [],
    merchantAnchors: [],
    referenceLabels: [],
  },
];

/** Detect the probable payment app. Evidence-only; never a value signal. */
export function detectPaymentApp(text: string): AppProfile {
  const t = text || '';
  for (const p of PROFILES) {
    if (p.id === 'generic') continue;
    if (p.detect.some((re) => re.test(t))) return p;
  }
  return PROFILES[PROFILES.length - 1]!;
}

/** Hindi/Hinglish merchant anchors shared across apps (counterparty = group 1). */
export const INDIC_MERCHANT_ANCHORS: RegExp[] = [
  /(.{2,40}?)\s+ko\s+(?:bhej|payment|pay)[a-z]*/i,
  /(.{2,40}?)\s+se\s+(?:received|mila|aaya)/i,
  /(.{2,40}?)\s+ko\s+₹?\s*[\d,]+/i,
];
