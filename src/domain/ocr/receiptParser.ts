/**
 * Receipt-specific parser layer.
 *
 * Pipeline (kept strictly separate from OCR and DB code):
 *   OCR raw text -> normalization -> source classification
 *   -> labeled candidate extraction -> candidate ranking -> confidence scoring
 *
 * Never assumes "largest number = total". Every field carries an internal
 * 0..1 confidence used downstream to auto-fill, suggest, or request review.
 */

import { normalizeOcrText } from './ocrNormalizer';
import { normalizeMerchantCandidate } from './merchantDictionary';
import { reasonDirection } from '../direction/directionReasoner';
import { extractReferenceNumber } from '../parser/referenceExtractor';
import { extractUpiId } from '../parser/upiIdExtractor';
import { alignSpatialsToNormalized } from './regions';
import type { LineSpatial, SpatialLine } from './regions';
import type { PaymentMethod } from '../../types';

export type ReceiptSourceType = 'receipt' | 'payment_screenshot' | 'document';

export type AmountLabel =
  | 'total'
  | 'subtotal'
  | 'tax'
  | 'discount'
  | 'tip'
  | 'change'
  | 'amount'
  | 'none';

export interface AmountCandidate {
  value: number;
  raw: string;
  lineIndex: number;
  charIndex: number;
  label: AmountLabel;
  labelWeight: number;
}

export interface FieldResult<T> {
  value?: T;
  confidence: number;
  candidates?: Array<{ value: T; confidence: number }>;
}

export interface ParsedReceipt {
  sourceType: ReceiptSourceType;
  merchant: FieldResult<string>;
  total: FieldResult<number>;
  subtotal: FieldResult<number>;
  tax: FieldResult<number>;
  discount: FieldResult<number>;
  date: FieldResult<string>;
  time: FieldResult<string>;
  paymentMethod: FieldResult<PaymentMethod>;
  paymentApp: FieldResult<string>;
  upiId: FieldResult<string>;
  referenceNumber: FieldResult<string>;
  gstin: FieldResult<string>;
  invoiceNumber: FieldResult<string>;
  overallConfidence: number;
  ocrConfidence: number;
  normalizedText: string;
  rawText: string;
  lines: string[];
}

// ---------------- Classification ----------------

const RECEIPT_HINTS = [
  'GSTIN', 'TAX INVOICE', 'INVOICE', 'BILL NO', 'CASHIER', 'SUB TOTAL', 'SUBTOTAL',
  'CGST', 'SGST', 'IGST', 'TABLE', 'MRP', 'QTY', 'ITEM', 'THANK YOU', 'VISIT AGAIN',
  'SALE', 'COUNTER', 'STORE', 'BRANCH', 'FSSAI',
];
const PAYMENT_SCREENSHOT_HINTS = [
  'PAID TO', 'PAYMENT SUCCESSFUL', 'TRANSACTION SUCCESSFUL', 'UPI TRANSACTION',
  'DEBITED FROM', 'CREDITED TO', 'MONEY RECEIVED', 'MONEY SENT', 'PAYMENT OF', 'SENT TO',
  'BANK REF', 'FROM:', 'TO:', 'SUCCESS',
  // Hindi/Hinglish payment UI (Devanagari unaffected by case folding).
  // Roman Hinglish included: Hinglish screenshots otherwise misroute to the
  // document ladder on-device. All multi-word: no collision with bank
  // statement DEBIT/CREDIT column vocabulary.
  'भुगतान', 'सफल', 'प्राप्त', 'भेजा', 'पैसे भेजे', 'पैसे मिले', 'यूपीआई',
  'PAISE BHEJE', 'PAISA BHEJA', 'PAISE MILE', 'PAISA MILA', 'CREDITED HUA',
  'DEBIT HUA', 'RECEIVE HUA',
];

export function classifyReceiptSource(lines: string[]): ReceiptSourceType {
  const upper = lines.map((l) => l.toUpperCase()).join('\n');
  let receiptScore = 0;
  let screenshotScore = 0;
  for (const h of RECEIPT_HINTS) {
    if (upper.includes(h)) receiptScore++;
  }
  for (const h of PAYMENT_SCREENSHOT_HINTS) {
    if (upper.includes(h)) screenshotScore += 2;
  }
  if (receiptScore >= 2 && receiptScore > screenshotScore) return 'receipt';
  if (screenshotScore > receiptScore) return 'payment_screenshot';
  return 'document';
}

// ---------------- Amount extraction ----------------

const LABEL_RULES: Array<{ label: AmountLabel; weight: number; patterns: RegExp[] }> = [
  {
    label: 'total',
    weight: 1.0,
    patterns: [
      /\b(?:GRAND|NET|BILL)\s+TOTAL\b/,
      /\bTOTAL\s+(?:PAYABLE|DUE|AMOUNT)\b/,
      /\b(?:AMOUNT|NET)\s+PAYABLE\b/,
      /\bAMOUNT\s+PAID\b/,
      /\bFINAL\s+AMOUNT\b/,
      /\bBALANCE\s+DUE\b/,
    ],
  },
  {
    label: 'subtotal',
    weight: 0.15,
    patterns: [/\bSUB\s?TOTAL\b/, /\bITEM\s+TOTAL\b/, /\bTAXABLE(?:\s+VALUE)?\b/, /\bSALE\s+VALUE\b/],
  },
  {
    label: 'tax',
    weight: 0.08,
    patterns: [/\bCGST\b/, /\bSGST\b/, /\bIGST\b/, /\bGST\b/, /\bTAX\b/, /\bVAT\b/],
  },
  { label: 'discount', weight: 0.05, patterns: [/\bDISCOUNT\b/, /\bSAVINGS\b/, /\bYOU\s+SAVED\b/, /\bSAVED\b/, /\bCOUPON\b/, /\b[0-9]+\s*%?\s*OFF\b/] },
  { label: 'tip', weight: 0.05, patterns: [/\bTIP\b/, /\bSERVICE\s+CHARGE\b/] },
  { label: 'change', weight: 0.02, patterns: [/\bCHANGE\b/, /\bCASH\s+BACK\b/, /\bRETURNED\b/] },
  { label: 'amount', weight: 0.7, patterns: [/\bAMOUNT\b/, /\bAMT\b/, /\bPAID\b/] },
  {
    label: 'total',
    weight: 1.0,
    patterns: [/\bTOTAL\b/, /\bTO\s+PAY\b/, /\bPAYABLE\b/],
  },
];

/**
 * OCR keyword repair for label detection only (amount tokens are untouched).
 * "T0TAL" -> "TOTAL", "ltem" -> "ITEM", "PAYAB1E" -> "PAYABLE".
 */
function repairLabelTokens(line: string): string {
  return line
    .toUpperCase()
    .replace(/0/g, 'O')
    .replace(/\bLTEMS?\b|\b1TEMS?\b|\bITCMS?\b/g, 'ITEM')
    .replace(/PAYAB1E/g, 'PAYABLE')
    .replace(/PA1D/g, 'PAID')
    .replace(/BA1ANCE/g, 'BALANCE')
    .replace(/\bAM0UNT\b/g, 'AMOUNT')
    .replace(/\bT0TAL\b/g, 'TOTAL');
}

function detectLabel(line: string): { label: AmountLabel; weight: number } {
  const L = repairLabelTokens(line);
  for (const rule of LABEL_RULES) {
    for (const p of rule.patterns) {
      if (p.test(L)) return { label: rule.label, weight: rule.weight };
    }
  }
  return { label: 'none', weight: 0 };
}

const CURRENCY_AMOUNT_RE =
  /(?:₹|\bINR\b|\bRs\.?|\bRs\b)\s*([0-9]{1,3}(?:,[0-9]{2,3})+(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)/gi;

// Labeled amounts without a currency symbol: "TOTAL    129", "CGST   225.00"
const LABELED_BARE_AMOUNT_RE =
  /(?:^|\s)(TOTAL(?:\s+(?:PAYABLE|DUE|AMOUNT))?|NET\s+TOTAL|GRAND\s+TOTAL|SUB\s?TOTAL|ITEM\s+TOTAL|TAXABLE(?:\s+VALUE)?|CGST|SGST|IGST|GST|TAX|VAT|DISCOUNT|SAVINGS|TIP|SERVICE\s+CHARGE|AMOUNT(?:\s+PAID)?|AMT|PAID|CHANGE)\b\s*[:.\-]?\s*₹?\s*([0-9]{1,3}(?:,[0-9]{2,3})+(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)\b/gi;

function parseAmountString(raw: string): number {
  const cleaned = raw.replace(/,/g, '');
  const val = parseFloat(cleaned);
  return Number.isFinite(val) ? val : 0;
}

export function extractAmountCandidates(lines: string[]): AmountCandidate[] {
  const candidates: AmountCandidate[] = [];
  // Same-number-same-line dedupe: CURRENCY + LABELED_BARE regexes both fire
  // on "TOTAL ₹1,299.00" — counting it twice inflates consensus (+0.08).
  const seen = new Set<string>();

  lines.forEach((line, lineIndex) => {
    // Strip percentage tokens so "CGST 9% 225.00" reads as amount 225
    const cleanLine = line.replace(/\d+(?:\.\d+)?\s*%/g, ' ');

    let m: RegExpExecArray | null;
    CURRENCY_AMOUNT_RE.lastIndex = 0;
    while ((m = CURRENCY_AMOUNT_RE.exec(cleanLine)) !== null) {
      const value = parseAmountString(m[1]);
      if (value <= 0 || value >= 100000000) continue;
      const { label, weight } = detectLabel(line);
      const key = `${lineIndex}:${value.toFixed(2)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push({ value, raw: m[0], lineIndex, charIndex: m.index, label, labelWeight: weight });
    }

    LABELED_BARE_AMOUNT_RE.lastIndex = 0;
    while ((m = LABELED_BARE_AMOUNT_RE.exec(cleanLine)) !== null) {
      const value = parseAmountString(m[2]);
      if (value <= 0 || value >= 100000000) continue;
      const { label, weight } = detectLabel(m[1]);
      const key = `${lineIndex}:${value.toFixed(2)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push({ value, raw: m[0], lineIndex, charIndex: m.index, label, labelWeight: weight });
    }
  });

  return candidates;
}

function rankTotalCandidate(
  candidates: AmountCandidate[],
  lines: string[],
  subtotalValue?: number,
  taxValue?: number,
  discountValue?: number,
  spatials?: Array<LineSpatial | null>,
): FieldResult<number> {
  const amountCandidates = candidates.filter((c) => c.value > 0);
  if (amountCandidates.length === 0) return { confidence: 0 };

  const maxAmount = Math.max(...amountCandidates.map((c) => c.value));
  const expectedSum =
    subtotalValue !== undefined && taxValue !== undefined
      ? subtotalValue + taxValue - (discountValue ?? 0)
      : undefined;

  // Consensus: values confirmed by 2+ independent candidates (₹1,299 vs
  // 1299 vs 1,299.00) are far more trustworthy than singletons.
  const valueCounts = new Map<string, number>();
  for (const c of amountCandidates) {
    const key = c.value.toFixed(2);
    valueCounts.set(key, (valueCounts.get(key) ?? 0) + 1);
  }

  const scored = amountCandidates.map((c) => {
    // Hard reject: phone numbers, UTR-length runs, masked accounts and bare
    // years must never win — unless a currency symbol or label vouches.
    const anchored = /₹|\bINR\b|\bRs\.?\b/i.test(c.raw);
    if (isNonAmountNumber(c.value, c.raw, c.label, anchored)) {
      return { value: c.value, confidence: 0, raw: c.raw };
    }
    let score = c.labelWeight;
    const total = lines.length || 1;
    if (c.lineIndex >= total * 0.5) score += 0.08;
    if (c.value === maxAmount && amountCandidates.length >= 3) score += 0.05;
    if (subtotalValue !== undefined && c.value === subtotalValue) score -= 0.35;
    if (taxValue !== undefined && c.value === taxValue) score -= 0.3;
    if (discountValue !== undefined && c.value === discountValue) score -= 0.4;
    if (expectedSum !== undefined && Math.abs(c.value - expectedSum) <= 1) score += 0.25;
    // Region-first layout evidence: hero amounts sit centered in the
    // upper-center band with prominent type.
    const sp = spatials?.[c.lineIndex];
    if (sp) {
      if (sp.zone === 'CENTER') score += 0.1;
      else if (sp.zone === 'UPPER') score += 0.06;
      if (sp.prominence >= 1.6) score += 0.08;
      if (sp.centered) score += 0.05;
      if (sp.zone === 'BOTTOM') score -= 0.06; // nav/footer numbers
    }
    if ((valueCounts.get(c.value.toFixed(2)) ?? 0) >= 2) score += 0.08;
    if (c.label === 'none' && amountCandidates.length === 1) score = Math.max(score, 0.45);
    score = Math.min(0.99, Math.max(0.02, score));
    return { value: c.value, confidence: score, raw: c.raw };
  });

  scored.sort((a, b) => b.confidence - a.confidence);
  const best = scored[0];
  return { value: best.value, confidence: best.confidence, candidates: scored.slice(0, 4) };
}

const MONTH_MAP: Record<string, number> = {
  JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6,
  JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12,
};

const GSTIN_RE = /\b[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]\b/i;

function isValidDate(day: number, month: number, year: number): boolean {
  if (month < 1 || month > 12) return false;
  if (year < 2000 || year > 2100) return false;
  if (day < 1 || day > 31) return false;
  const dt = new Date(year, month - 1, day);
  return dt.getFullYear() === year && dt.getMonth() === month - 1 && dt.getDate() === day;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Two-digit years resolve to 2000s, but never to an impossible future
 * ("18/08/99" → 2099 rejected; reinterpret as 1999 when within reason).
 */
function resolveTwoDigitYear(yy: number): number {
  const full = 2000 + yy;
  const thisYear = new Date().getFullYear();
  if (full > thisYear + 1 && full - 100 >= 2000) return full - 100;
  return full;
}

function extractReceiptDate(lines: string[]): FieldResult<string> {
  const candidates: Array<{ value: string; confidence: number }> = [];

  lines.forEach((line, idx) => {
    const upper = line.toUpperCase();
    const dateLabeled = /\b(?:DATE|DT|BILL DATE|INVOICE DATE|TXN DATE|TRANSACTION DATE)\b/i.test(line);
    // Guard: mask GSTIN substrings instead of skipping the whole line — a
    // co-located date ("Date:19/08/2026 GSTIN:29ABC…") must still parse.
    const masked = upper.replace(GSTIN_RE, ' ');
    if (GSTIN_RE.test(upper) && masked.trim().length === 0) return;
    const scan = masked;
    if (/\b(?:INVOICE|INV|BILL)\s*(?:NO|NUM|#)/i.test(scan) && !dateLabeled) return;

    // DD MMM YYYY / DD-MMM-YY variants
    const wordRe = /\b([0-3]?[0-9])\s*(?:ST|ND|RD|TH)?[\s\-.,]+([A-Z]{3,9})[\s\-.,]+([0-9]{2,4})\b/i;
    const wm = scan.match(wordRe);
    if (wm) {
      const month = MONTH_MAP[wm[2].slice(0, 3)];
      if (month) {
        let year = parseInt(wm[3], 10);
        if (year < 100) year = resolveTwoDigitYear(year);
        const day = parseInt(wm[1], 10);
        if (isValidDate(day, month, year)) {
          candidates.push({ value: `${year}-${pad2(month)}-${pad2(day)}`, confidence: dateLabeled ? 0.95 : 0.85 });
        }
      }
    }

    // DD/MM/YYYY, DD-MM-YY, DD.MM.YYYY, YYYY-MM-DD
    const numRe = /\b([0-3]?[0-9])([/.-])([0-1]?[0-9])\2([0-9]{2,4})\b|\b([2][0-9]{3})-([0-1]?[0-9])-([0-3]?[0-9])\b/g;
    let nm: RegExpExecArray | null;
    while ((nm = numRe.exec(scan)) !== null) {
      let day: number, month: number, year: number;
      if (nm[1] !== undefined) {
        day = parseInt(nm[1], 10);
        month = parseInt(nm[3], 10);
        year = parseInt(nm[4], 10);
        if (year < 100) year = resolveTwoDigitYear(year);
      } else {
        year = parseInt(nm[5], 10);
        month = parseInt(nm[6], 10);
        day = parseInt(nm[7], 10);
      }
      if (isValidDate(day, month, year)) {
        candidates.push({ value: `${year}-${pad2(month)}-${pad2(day)}`, confidence: dateLabeled ? 0.95 : 0.8 });
      }
    }
  });

  if (candidates.length === 0) return { confidence: 0 };
  candidates.sort((a, b) => b.confidence - a.confidence);
  return { value: candidates[0].value, confidence: candidates[0].confidence, candidates: candidates.slice(0, 3) };
}

function extractReceiptTime(lines: string[]): FieldResult<string> {
  const candidates: Array<{ value: string; confidence: number }> = [];

  lines.forEach((line) => {
    // HH:MM(:SS)? with optional AM/PM. Colon form never collides with amounts
    // like 1,299.00, but rejects tokens embedded in longer digit runs.
    const re = /(?:^|[^\d:])([0-1]?[0-9]|2[0-3]):([0-5][0-9])(?::([0-5][0-9]))?\s*(AM|PM|A\.M\.|P\.M\.)?(?![\d:])/i;
    const m = line.match(re);
    if (!m) return;
    let hours = parseInt(m[1], 10);
    const minutes = parseInt(m[2], 10);
    const meridian = (m[4] || '').toUpperCase().replace(/\./g, '');
    if (meridian === 'PM' && hours < 12) hours += 12;
    if (meridian === 'AM' && hours === 12) hours = 0;
    candidates.push({ value: `${pad2(hours)}:${pad2(minutes)}`, confidence: meridian ? 0.9 : 0.75 });
  });

  if (candidates.length === 0) return { confidence: 0 };
  candidates.sort((a, b) => b.confidence - a.confidence);
  return { value: candidates[0].value, confidence: candidates[0].confidence };
}

// ---------------- Merchant ----------------

const MERCHANT_DISQUALIFIER_WORDS =
  /\b(?:INVOICE|TAX|BILL|DATE|GSTIN|GST|TABLE|CASHIER|GUEST|ORDER|RECEIPT|SUB\s?TOTAL|TOTAL|AMOUNT|AMT|QTY|ITEM|ITEMS|THANK|VISIT|FSSAI|TERMINAL|SERVER|MANAGER|CUST|CUSTOMER|MRP|SALE|SOLD|PAID|UPI|REF|TXN|VISA|MASTERCARD|CHANGE|CASH|CARD|PHONE|MOB|TEL|ADDRESS|BRANCH|IFSC|MICR|PAYMENT|SUCCESSFUL|SUCCESS|TRANSACTION|DEBITED|CREDITED|DELIVERED|PVT|LTD|LIMITED|LLP)\b/gi;

/** Payment screenshots name the counterparty beside an explicit semantic
 * anchor, which is stronger evidence than a generic top-of-receipt line. */
function extractPaymentScreenshotMerchant(lines: string[]): FieldResult<string> {
  const candidates: Array<{ value: string; confidence: number }> = [];
  for (const line of lines) {
    const match = line.match(/\b(?:PAID\s+TO|SENT\s+TO|RECEIVED\s+FROM|FROM|TO)\s+(.{2,70})/i)
      // Handles compact UPI copy: "Paid ₹185 to Uber India".
      || line.match(/\bPAID\s+(?:₹|RS\.?|INR)?\s*[\d,.]+\s+TO\s+(.{2,70})/i);
    if (!match?.[1]) continue;
    const value = match[1]
      .replace(/\b(?:UPI|UTR|TXN|TRANSACTION|REF(?:ERENCE)?|ON|AT)\b.*$/i, '')
      .replace(/[|,:;–—-]+$/g, '')
      .trim();
    const normalized = normalizeMerchantCandidate(value);
    if (normalized.merchant && normalized.merchant.replace(/[^a-z]/gi, '').length >= 3) {
      candidates.push({ value: normalized.merchant, confidence: 0.94 });
    }
  }
  if (!candidates.length) return { confidence: 0 };
  return { value: candidates[0].value, confidence: candidates[0].confidence, candidates: candidates.slice(0, 3) };
}

function extractReceiptMerchant(lines: string[]): FieldResult<string> {
  const candidates: Array<{ value: string; confidence: number }> = [];
  const scanDepth = Math.min(lines.length, 6);

  for (let i = 0; i < scanDepth; i++) {
    const line = lines[i];
    if (!line || line.length < 3) continue;

    // Labeled "Sold by / Merchant / Bill to" anywhere in the top block
    const labeled = line.match(/(?:SOLD\s+BY|MERCHANT|BILL\s+TO|BILLED\s+TO)\s*[:.\-]?\s*(.{2,40})/i);
    if (labeled) {
      const norm = normalizeMerchantCandidate(labeled[1]);
      if (norm.merchant) candidates.push({ value: norm.merchant, confidence: 0.92 });
      continue;
    }

    if (/\d{3,}/.test(line.replace(/\s/g, '')) && /[0-9]/.test(line)) continue;
    if (/[₹@]/.test(line)) continue;

    const letters = (line.match(/[A-Za-z&']/g) || []).length;
    if (letters < 3) continue;
    const letterRatio = letters / line.replace(/\s/g, '').length;
    if (letterRatio < 0.55) continue;

    const words = line.trim().split(/\s+/);
    if (words.length > 6) continue;

    // Strip known noise words ("SWIGGY ORDER" -> "SWIGGY") instead of
    // discarding the whole line; require a real name to remain.
    const stripped = line.replace(MERCHANT_DISQUALIFIER_WORDS, ' ').replace(/\s+/g, ' ').trim();
    if (stripped.replace(/[^A-Za-z]/g, '').length < 3) continue;

    const norm = normalizeMerchantCandidate(stripped);
    if (!norm.merchant) continue;

    let conf = 0.8 - i * 0.08;
    if (norm.source === 'dictionary') conf += 0.12;
    if (norm.source === 'user_correction') conf += 0.15;
    if (stripped !== line.trim()) conf -= 0.1;
    if (words.length >= 1 && words.length <= 4) conf += 0.03;
    candidates.push({ value: norm.merchant, confidence: Math.min(0.97, Math.max(0.15, conf)) });
  }

  if (candidates.length === 0) return { confidence: 0 };
  candidates.sort((a, b) => b.confidence - a.confidence);
  return { value: candidates[0].value, confidence: candidates[0].confidence, candidates: candidates.slice(0, 3) };
}

// ---------------- Payment / GST / Invoice ----------------

const PAYMENT_METHOD_RULES: Array<{ method: PaymentMethod; weight: number; patterns: RegExp[] }> = [
  { method: 'UPI', weight: 0.85, patterns: [/\bUPI\b/i, /\bVPA\b/i, /@[a-z]{2,}(?:bank|upi|paytm|ybl|ibl|axl|apl|ok)/i] },
  { method: 'Card', weight: 0.85, patterns: [/\bCREDIT\s*CARD\b/i, /\bDEBIT\s*CARD\b/i, /\bCARD\b/i, /\bVISA\b/i, /\bMASTERCARD\b/i, /\bRUPAY\b/i, /\bAMEX\b/i, /\bPOS\b/i] },
  { method: 'Cash', weight: 0.85, patterns: [/\bCASH\b/i, /\bCASH\s+PAID\b/i, /\bTENDERED\b/i] },
  { method: 'Bank', weight: 0.8, patterns: [/\bNEFT\b/i, /\bIMPS\b/i, /\bRTGS\b/i, /\bNET\s*BANKING\b/i, /\bBANK\s+TRANSFER\b/i] },
];

const PAYMENT_APP_PATTERNS: Array<{ name: string; patterns: RegExp[] }> = [
  { name: 'Google Pay', patterns: [/\bGOOGLE\s*PAY\b/i, /\bGPAY\b/i, /@OK(?:AXIS|SBI|ICICI|HDFCBANK)/i] },
  { name: 'PhonePe', patterns: [/\bPHONEPE\b/i, /\bPHONE\s*PE\b/i, /@(?:YBL|IBL|AXL)/i] },
  { name: 'Paytm', patterns: [/\bPAYTM\b/i, /@PAYTM/i] },
  { name: 'CRED', patterns: [/\bCRED\b/i, /@CRED/i] },
  { name: 'BHIM', patterns: [/\bBHIM\b/i] },
  { name: 'Amazon Pay', patterns: [/\bAMAZON\s*PAY\b/i, /@APL/i] },
];

function extractPayment(lines: string[]): {
  method: FieldResult<PaymentMethod>;
  app: FieldResult<string>;
} {
  const text = lines.join('\n');

  let method: FieldResult<PaymentMethod> = { confidence: 0 };
  const methodCandidates: Array<{ value: PaymentMethod; confidence: number }> = [];
  for (const rule of PAYMENT_METHOD_RULES) {
    for (const p of rule.patterns) {
      if (p.test(text)) {
        methodCandidates.push({ value: rule.method, confidence: rule.weight });
        break;
      }
    }
  }
  if (methodCandidates.length > 0) {
    methodCandidates.sort((a, b) => b.confidence - a.confidence);
    method = { value: methodCandidates[0].value, confidence: methodCandidates[0].confidence, candidates: methodCandidates };
  } else if (extractUpiId(text).upiId || /\bUPI\b/i.test(text)) {
    method = { value: 'UPI', confidence: 0.85 };
  }

  let app: FieldResult<string> = { confidence: 0 };
  for (const candidate of PAYMENT_APP_PATTERNS) {
    if (candidate.patterns.some((p) => p.test(text))) {
      app = { value: candidate.name, confidence: 0.85 };
      break;
    }
  }

  return { method, app };
}

function extractGstin(lines: string[]): FieldResult<string> {
  const text = lines.join('\n');
  const m = text.match(GSTIN_RE);
  if (!m) return { confidence: 0 };
  return { value: m[0].toUpperCase(), confidence: 0.9 };
}

// ---------------- Payment direction ----------------
//
// Explicit transaction-direction semantics for payment screenshots.
// Ordered: strong income signals first, then strong expense signals,
// then weak standalone RECEIVED, defaulting to expense (store receipts
// are purchases). Exclusion guards stop "NO REFUND" policy footers
// from flipping a purchase into income.

const INCOME_DIRECTION_PATTERNS: RegExp[] = [
  /\bRECEIVED\s+FROM\b/i,
  /\bMONEY\s+RECEIVED\b/i,
  /\bAMOUNT\s+CREDITED\b/i,
  /\bCREDITED\b/i,
  /\bCASHBACK\b/i,
  /प्राप्त/,
  /पैसे\s+मिले/,
  /paise\s+mile/i,
  /paisa\s+mil[a-z]*/i,
  /paisa\s+aay[a-z]*/i,
  /receive\s+hua/i,
];

const EXPENSE_DIRECTION_PATTERNS: RegExp[] = [
  /\bPAID\s+TO\b/i,
  /\bSENT\s+TO\b/i,
  /\bMONEY\s+SENT\b/i,
  /\bAMOUNT\s+DEBITED\b/i,
  /\bHAS\s+BEEN\s+DEBITED\b/i,
  /\bDEBITED\b/i,
  // NOTE: bare "PAYMENT SUCCESSFUL" / "TRANSACTION SUCCESSFUL" / "PAID" /
  // "SENT" alone carry no actor evidence and MUST NOT decide direction.
  // They resolve to 'unknown' via detectPaymentDirection fallback.
  /\bPAID\s+(?:₹|RS\.?|INR)?\s*[\d,]+\s+TO\b/i,
  /\bPAYMENT\s+OF\b/i,
  /\bSPENT\b/i,
  // Bare "भुगतान सफल" alone is ambiguous (same as "Payment successful").
  // Expense only when actor evidence (भेजे/भेजा/PAID TO) is present.
  /पैसे\s*भेजे/,
  /भेजा/,
  /paisa\s+bhej[a-z]*/i,
  /paise\s+bhej[a-z]*/i,
];

const REFUND_EXCLUSION = /\bNO\s+REFUNDS?\b|\bNON[-\s]?REFUNDABLE\b|\bNO\s+RETURNS?\b/i;

/** Deterministic direction suggestion. Review UI remains the authority.
 * Generic "Payment/Transaction successful" alone returns 'unknown' — it
 * carries no actor evidence and must force Review confirmation. */
export function detectPaymentDirection(rawText: string): 'income' | 'expense' | 'unknown' {
  const text = rawText || '';
  if (INCOME_DIRECTION_PATTERNS.some((p) => p.test(text))) return 'income';
  if (/\bREFUND(?:ED)?\b/i.test(text) && !REFUND_EXCLUSION.test(text)) return 'income';
  if (EXPENSE_DIRECTION_PATTERNS.some((p) => p.test(text))) return 'expense';
  if (/\bRECEIVED\b/i.test(text)) return 'unknown';
  // No actor evidence: unknown, never a guessed expense/income.
  return 'unknown';
}

/** Full evidence-bearing direction reasoning (preferred by Review). */
export function detectPaymentDirectionDetailed(rawText: string): {
  direction: 'income' | 'expense' | 'transfer' | 'unknown';
  confidence: number;
  evidence: string[];
  needsConfirmation: boolean;
} {
  return reasonDirection(rawText);
}

const TRANSFER_SIGNAL_PATTERNS: RegExp[] = [
  /\bSELF[\s-]?TRANSFER\b/i,
  /\bTRANSFERRED\s+TO\s+(?:OWN|SELF)\b/i,
  /\bOWN\s+ACCOUNT\b/i,
  /\bBETWEEN\s+(?:MY|OWN)\s+ACCOUNTS\b/i,
  /\bMOVED\s+TO\s+(?:OWN|SELF)\b/i,
  /\bTRANSFER\s+TO\s+SELF\b/i,
];

/**
 * Self-transfer signal: money moved between the user's own accounts.
 * The finalizer keeps the safe income|expense suggestion but flags
 * receiptMeta.transferSuspected so Review can hint the user — a transfer
 * saved without both account legs would corrupt balances.
 */
export function detectTransferSignal(rawText: string): boolean {
  const text = rawText || '';
  return TRANSFER_SIGNAL_PATTERNS.some((p) => p.test(text));
}

/**
 * App / bank / rail names that are almost never the true counterparty.
 * Merchant candidates resolving to these get a confidence penalty during
 * cross-field validation (they usually mean the anchor caught chrome).
 */
export const APP_BANK_NAMES = new Set([
  'GOOGLE PAY', 'GPAY', 'PHONEPE', 'PAYTM', 'BHIM', 'AMAZON PAY', 'CRED',
  'HDFC', 'HDFC BANK', 'SBI', 'STATE BANK', 'ICICI', 'ICICI BANK', 'AXIS',
  'AXIS BANK', 'KOTAK', 'YES BANK', 'PNB', 'BOB', 'BANK OF BARODA',
  'UPI', 'RUPAY', 'VISA', 'MASTERCARD', 'NPCI',
]);

/**
 * Numbers that must never become the transaction amount: phone numbers,
 * UTR/RRN-length digit runs, masked account fragments, bare calendar years.
 * Unlabeled candidates are rejected even with a stray currency glyph
 * ("Rs 9876543210" is a phone number, not ₹9.8Cr). A real semantic label
 * (TOTAL/AMOUNT/PAID) still vouches for the number.
 */
export function isNonAmountNumber(value: number, raw: string, label: string, anchored: boolean): boolean {
  const digits = raw.replace(/\D/g, '');
  const phoneLike = /^[6-9]\d{9}$/.test(digits) || /^\d{12}$/.test(digits) || /^\d{10}$/.test(digits);
  if (label === 'none' && phoneLike) return true;
  if (anchored || label !== 'none') return false;
  if (/^[6-9]\d{9}$/.test(digits)) return true; // phone
  if (/^\d{12}$/.test(digits)) return true; // UTR/RRN/Aadhaar-length
  if (/^\d{10}$/.test(digits)) return true; // 10-digit ID
  if (/^(?:19|20)\d{2}$/.test(digits) && Number.isInteger(value)) return true; // bare year
  if (/[Xx*]{2,}\d{2,}/.test(raw)) return true; // masked account XXXX1234
  return false;
}

function extractInvoiceNumber(lines: string[]): FieldResult<string> {
  for (const line of lines) {
    if (GSTIN_RE.test(line.toUpperCase())) continue;
    const m = line.match(/(?:INVOICE|INV|BILL)\s*(?:NO\.?|NUM\.?|#)\s*[:.\-]?\s*([A-Z0-9][A-Z0-9/\-]{2,19})\b/i);
    if (m && m[1]) {
      const value = m[1].toUpperCase();
      if (/^[0-9]{2}[A-Z]{5}/.test(value)) continue;
      if (!/\d/.test(value) && value.length < 4) continue;
      return { value, confidence: 0.85 };
    }
  }
  return { confidence: 0 };
}

// ---------------- Main entry ----------------

export interface ParseReceiptOptions {
  ocrConfidence?: number;
  /** Page-fraction line boxes (document path only). Enables region-first
   * layout evidence; absent on the legacy text-only path. */
  docLines?: SpatialLine[];
}

/**
 * Cross-field validation: relationships that individual extractors cannot
 * see. Rejects impossible combinations so Review never receives a
 * confidently wrong transaction.
 */
function crossValidateFields(
  total: FieldResult<number>,
  merchant: FieldResult<string>,
  referenceNumber: FieldResult<string>,
  invoiceNumber: FieldResult<string>
): { total: FieldResult<number>; merchant: FieldResult<string>; referenceNumber: FieldResult<string> } {
  let outTotal = total;
  let outMerchant = merchant;
  let outRef = referenceNumber;

  // Amount identical to the reference/UTR digits → the "amount" IS the ID.
  // Compare in whole rupees (UTRs carry no paise) as well as paise.
  const totalInt = total.value !== undefined ? String(Math.round(total.value)) : '';
  const totalPaiseStr = total.value !== undefined ? String(Math.round(total.value * 100)) : '';
  const refDigits = (referenceNumber.value || '').replace(/\D/g, '');
  if (total.value !== undefined && refDigits.length >= 6 && (refDigits === totalInt || refDigits === totalPaiseStr)) {
    outTotal = { confidence: 0 };
  }
  // Amount shaped exactly like a phone number with no currency anchor.
  if (total.value !== undefined && /^[6-9]\d{9}$/.test(String(Math.round(total.value))) && total.value >= 1000000000) {
    outTotal = { confidence: 0 };
  }
  // Merchant resolving to an app/bank/rail name → anchor caught chrome.
  if (merchant.value && APP_BANK_NAMES.has(merchant.value.trim().toUpperCase())) {
    outMerchant = { ...merchant, confidence: merchant.confidence * 0.4 };
  }
  // Invoice numbers are not transaction references.
  if (
    outRef.value &&
    invoiceNumber.value &&
    outRef.value.trim().toUpperCase() === invoiceNumber.value.trim().toUpperCase()
  ) {
    outRef = { confidence: 0 };
  }
  return { total: outTotal, merchant: outMerchant, referenceNumber: outRef };
}

export function parseReceipt(rawText: string, opts: ParseReceiptOptions = {}): ParsedReceipt {
  const { normalizedText, lines } = normalizeOcrText(rawText);
  const ocrConfidence = Math.min(1, Math.max(0, opts.ocrConfidence ?? 0.85));

  // Region-first layout evidence (null per line when unavailable).
  const spatials = opts.docLines && opts.docLines.length > 0
    ? alignSpatialsToNormalized(rawText, lines, opts.docLines)
    : lines.map(() => null);

  const sourceType = classifyReceiptSource(lines);
  const candidates = extractAmountCandidates(lines);

  const subtotalCand = candidates.filter((c) => c.label === 'subtotal');
  const taxCand = candidates.filter((c) => c.label === 'tax');
  const discountCand = candidates.filter((c) => c.label === 'discount');

  const total = rankTotalCandidate(
    candidates,
    lines,
    subtotalCand[0]?.value,
    taxCand[0]?.value,
    discountCand[0]?.value,
    spatials,
  );

  // When several labeled subtotals exist (Item Total vs Sub Total vs Taxable
  // Value), prefer the one closest to the chosen total.
  const pickSubtotal = (): FieldResult<number> => {
    if (subtotalCand.length === 0) return { confidence: 0 };
    let pool = subtotalCand;
    if (total.value !== undefined && subtotalCand.length > 1) {
      pool = [...subtotalCand].sort(
        (a, b) => Math.abs(a.value - total.value) - Math.abs(b.value - total.value)
      );
    }
    return {
      value: pool[0].value,
      confidence: 0.7,
      candidates: pool.slice(0, 3).map((c) => ({ value: c.value, confidence: 0.7 })),
    };
  };
  const subtotal = pickSubtotal();
  const tax = taxCand.length
    ? { value: taxCand[0].value, confidence: 0.7, candidates: taxCand.slice(0, 3).map((c) => ({ value: c.value, confidence: 0.7 })) }
    : { confidence: 0 };
  const discount = discountCand.length
    ? { value: discountCand[0].value, confidence: 0.6 }
    : { confidence: 0 };

  const anchoredMerchant = sourceType === 'payment_screenshot' ? extractPaymentScreenshotMerchant(lines) : { confidence: 0 };
  const merchant = anchoredMerchant.value ? anchoredMerchant : extractReceiptMerchant(lines);
  const date = extractReceiptDate(lines);
  const time = extractReceiptTime(lines);
  const payment = extractPayment(lines);

  const upiVpa = extractUpiId(normalizedText);
  const upiId: FieldResult<string> = upiVpa.upiId
    ? { value: upiVpa.upiId, confidence: upiVpa.confidence === 'high' ? 0.9 : 0.6 }
    : { confidence: 0 };

  const refResult = extractReferenceNumber(normalizedText);
  const referenceConfidence =
    refResult.confidence === 'high' ? 0.9 : refResult.confidence === 'medium' ? 0.65 : refResult.confidence === 'low' ? 0.3 : 0;
  const referenceNumber: FieldResult<string> = refResult.referenceNumber
    ? { value: refResult.referenceNumber, confidence: referenceConfidence }
    : { confidence: 0 };

  const gstin = extractGstin(lines);
  const invoiceNumber = extractInvoiceNumber(lines);

  // Cross-field validation before confidence composition.
  const validated = crossValidateFields(total, merchant, referenceNumber, invoiceNumber);
  const validTotal = validated.total;
  const validMerchant = validated.merchant;
  const validReference = validated.referenceNumber;

  const merchantConf = validMerchant.confidence * (0.6 + 0.4 * ocrConfidence);
  const totalConf = validTotal.confidence * (0.6 + 0.4 * ocrConfidence);
  const dateConf = date.confidence * (0.7 + 0.3 * ocrConfidence);
  const paymentConf = payment.method.confidence;

  const overallConfidence =
    validTotal.value !== undefined
      ? 0.45 * totalConf + 0.25 * merchantConf + 0.2 * dateConf + 0.1 * paymentConf
      : 0.1 * merchantConf;

  return {
    sourceType,
    merchant: { ...validMerchant, confidence: merchantConf },
    total: { ...validTotal, confidence: totalConf },
    subtotal,
    tax,
    discount,
    date: { ...date, confidence: dateConf },
    time,
    paymentMethod: payment.method,
    paymentApp: payment.app,
    upiId,
    referenceNumber: validReference,
    gstin,
    invoiceNumber,
    overallConfidence,
    ocrConfidence,
    normalizedText,
    rawText,
    lines,
  };
}
