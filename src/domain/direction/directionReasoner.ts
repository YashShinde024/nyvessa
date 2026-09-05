/**
 * Direction reasoner — explicit actor/direction semantics for payment text.
 *
 * A "Payment Successful" banner does NOT imply income. Direction is decided
 * only by actor evidence:
 *   YOU -> counterparty  = expense  ("Paid to Rahul", "Sent to Rahul", "Debited")
 *   counterparty -> YOU  = income   ("Received from Rahul", "Credited", "Money received")
 *   generic success      = unknown  ("Payment successful", "Transaction successful")
 *
 * Covers English + Hindi (Devanagari) + Hinglish. Never uses app name,
 * success banner, logo, green text or amount size as direction evidence.
 */

export type DirectionValue = 'expense' | 'income' | 'transfer' | 'unknown';

export interface DirectionEvidence {
  direction: DirectionValue;
  /** 0..1 calibrated confidence. Unknown is always <= 0.35. */
  confidence: number;
  /** Human-readable evidence strings shown in Review when confidence is not high. */
  evidence: string[];
  /** True when Review must force explicit confirmation before save. */
  needsConfirmation: boolean;
}

interface PatternRule {
  re: RegExp;
  evidence: string;
}

const TRANSFER_RULES: PatternRule[] = [
  { re: /self[\s-]?transfer/i, evidence: 'SELF TRANSFER' },
  { re: /transferred\s+to\s+(?:own|self)\b/i, evidence: 'TRANSFERRED TO OWN/SELF' },
  { re: /\bown\s+account\b/i, evidence: 'OWN ACCOUNT' },
  { re: /between\s+(?:my|own)\s+accounts/i, evidence: 'BETWEEN OWN ACCOUNTS' },
  { re: /moved\s+to\s+(?:own|self)\b/i, evidence: 'MOVED TO OWN' },
  { re: /transfer\s+to\s+self/i, evidence: 'TRANSFER TO SELF' },
  { re: /apne\s+(?:khate|account)/i, evidence: 'APNE KHATE (Hinglish self)' },
  { re: /अपने\s*खाते/, evidence: 'अपने खाते' },
  { re: /खुद\s*के\s*खाते/, evidence: 'खुद के खाते' },
  { re: /स्वयं/, evidence: 'स्वयं' },
];

const INCOME_RULES: PatternRule[] = [
  { re: /\breceived\b[^.\n]{0,70}?\bfrom\b/i, evidence: 'RECEIVED ... FROM' },
  { re: /\bmoney\s+received\b/i, evidence: 'MONEY RECEIVED' },
  { re: /\bamount\s+credited\b/i, evidence: 'AMOUNT CREDITED' },
  { re: /\bhas\s+been\s+credited\b/i, evidence: 'HAS BEEN CREDITED' },
  { re: /\bcredited\b/i, evidence: 'CREDITED' },
  { re: /\bcashback\b/i, evidence: 'CASHBACK' },
  { re: /\brefund(?:ed)?\b/i, evidence: 'REFUND' },
  { re: /\bmoney\s+added\b/i, evidence: 'MONEY ADDED' },
  { re: /\bsalary\s+credited\b/i, evidence: 'SALARY CREDITED' },
  { re: /credited\s*hua/i, evidence: 'CREDITED HUA' },
  { re: /credit\s*hua/i, evidence: 'CREDIT HUA' },
  { re: /paise\s+mile/i, evidence: 'PAISE MILE' },
  { re: /paisa\s+mil[a-z]*/i, evidence: 'PAISA MILA' },
  { re: /paisa\s+aay[a-z]*/i, evidence: 'PAISA AAYA' },
  { re: /receive\s*hua/i, evidence: 'RECEIVE HUA' },
  { re: /प्राप्त/, evidence: 'प्राप्त' },
  { re: /पैसे\s*मिले/, evidence: 'पैसे मिले' },
  { re: /प्राप्त\s*हुआ/, evidence: 'प्राप्त हुआ' },
  { re: /क्रेडिट/, evidence: 'क्रेडिट' },
];

const EXPENSE_RULES: PatternRule[] = [
  { re: /\bpaid\s+to\b/i, evidence: 'PAID TO' },
  { re: /\bpayment\s+to\b/i, evidence: 'PAYMENT TO' },
  { re: /\bsent\s+to\b/i, evidence: 'SENT TO' },
  { re: /\bmoney\s+sent\b/i, evidence: 'MONEY SENT' },
  { re: /\bamount\s+debited\b/i, evidence: 'AMOUNT DEBITED' },
  { re: /\bhas\s+been\s+debited\b/i, evidence: 'HAS BEEN DEBITED' },
  { re: /\bdebited\b/i, evidence: 'DEBITED' },
  { re: /\bpaid\s+(?:₹|rs\.?|inr)?\s*[\d,]+\s+to\b/i, evidence: 'PAID <AMOUNT> TO' },
  { re: /\bpayment\s+of\b/i, evidence: 'PAYMENT OF' },
  { re: /\bspent\b/i, evidence: 'SPENT' },
  { re: /paisa\s+bhej[a-z]*/i, evidence: 'PAISA BHEJA' },
  { re: /paise\s+bhej[a-z]*/i, evidence: 'PAISE BHEJE' },
  { re: /debit\s*hua/i, evidence: 'DEBIT HUA' },
  // Bare "भुगतान सफल" alone is ambiguous — never direction evidence.
  // Expense requires पैसे भेजे / भेजा / PAID TO alongside.
  { re: /पैसे\s*भेजे/, evidence: 'पैसे भेजे' },
  { re: /भेजा/, evidence: 'भेजा' },
];

/** Generic success banners that carry NO direction on their own. */
const AMBIGUOUS_SUCCESS = /\b(?:payment|transaction|upi\s+payment)\s+(?:successful|success|completed)\b/i;

/** Policy footers that must never flip direction ("NO REFUND" != refund income). */
const REFUND_EXCLUSION = /\bno\s+refunds?\b|\bnon[-\s]?refundable\b|\bno\s+returns?\b/i;

function matchFirst(text: string, rules: PatternRule[]): string | null {
  for (const r of rules) {
    if (r.re.test(text)) return r.evidence;
  }
  return null;
}

export function reasonDirection(rawText: string): DirectionEvidence {
  const text = rawText || '';
  if (!text.trim()) {
    return { direction: 'unknown', confidence: 0.1, evidence: ['EMPTY TEXT'], needsConfirmation: true };
  }

  const transferHit = matchFirst(text, TRANSFER_RULES);
  if (transferHit) {
    return {
      direction: 'transfer',
      confidence: 0.9,
      evidence: [transferHit, 'self-account movement'],
      needsConfirmation: false,
    };
  }

  const incomeHit = matchFirst(text, INCOME_RULES);
  // Guard: "NO REFUND" policy footer is not a refund.
  const isExcludedRefund =
    REFUND_EXCLUSION.test(text) && incomeHit === 'REFUND';
  if (incomeHit && !isExcludedRefund) {
    const counterparty = extractCounterparty(text, 'income');
    return {
      direction: 'income',
      confidence: 0.9,
      evidence: counterparty ? [incomeHit, counterparty] : [incomeHit],
      needsConfirmation: false,
    };
  }

  const expenseHit = matchFirst(text, EXPENSE_RULES);
  if (expenseHit) {
    const counterparty = extractCounterparty(text, 'expense');
    return {
      direction: 'expense',
      confidence: 0.9,
      evidence: counterparty ? [expenseHit, counterparty] : [expenseHit],
      needsConfirmation: false,
    };
  }

  // Weak standalone RECEIVED without FROM: low-confidence income hint.
  if (/\breceived\b/i.test(text)) {
    return {
      direction: 'unknown',
      confidence: 0.35,
      evidence: ['RECEIVED (no counterparty — weak)'],
      needsConfirmation: true,
    };
  }

  // Generic success with zero actor evidence: explicitly unknown.
  if (AMBIGUOUS_SUCCESS.test(text)) {
    return {
      direction: 'unknown',
      confidence: 0.2,
      evidence: ['SUCCESS BANNER ALONE — no actor evidence'],
      needsConfirmation: true,
    };
  }

  return {
    direction: 'unknown',
    confidence: 0.15,
    evidence: ['NO DIRECTION EVIDENCE'],
    needsConfirmation: true,
  };
}

/**
 * Best-effort counterparty phrase for evidence display.
 * Returns e.g. "merchant identified as counterparty: Rahul" or null.
 */
function extractCounterparty(text: string, dir: 'income' | 'expense'): string | null {
  const m =
    text.match(/\b(?:PAID\s+TO|SENT\s+TO|RECEIVED\s+FROM|FROM|TO)\s+([A-Za-z0-9 .@_\-]{2,40})/i) ||
    text.match(/\bPAID\s+(?:₹|RS\.?|INR)?\s*[\d,.]+\s+TO\s+([A-Za-z0-9 .@_\-]{2,40})/i);
  if (!m?.[1]) return null;
  const name = m[1]
    .replace(/\b(?:UPI|UTR|TXN|TRANSACTION|REF(?:ERENCE)?|ON|AT)\b.*$/i, '')
    .replace(/[|,:;–—-]+$/g, '')
    .trim();
  if (name.replace(/[^a-z]/gi, '').length < 3) return null;
  if (/^(?:GOOGLE PAY|GPAY|PHONEPE|PAYTM|BHIM|AMAZON PAY|CRED|HDFC|SBI|ICICI|AXIS|KOTAK|UPI)$/i.test(name.trim())) {
    return null;
  }
  return dir === 'expense'
    ? `merchant identified as counterparty: ${name}`
    : `sender identified as counterparty: ${name}`;
}

/** Safe ledger fallback: unknown never auto-saves as income. */
export function ledgerFallback(ev: DirectionEvidence): 'expense' | 'income' | 'transfer' {
  if (ev.direction === 'income' || ev.direction === 'transfer') return ev.direction;
  if (ev.direction === 'expense') return 'expense';
  // Unknown: Review must confirm; pre-select expense ONLY as an editable
  // suggestion (store receipts are purchases) — never persist without confirm.
  return 'expense';
}
