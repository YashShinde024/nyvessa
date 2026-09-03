/**
 * Deterministic, explainable document-type classification.
 *
 * Every decision is backed by counted keyword/structural signals — no ML, no
 * cloud, no guessing. A screenshot is never promoted to a bank statement just
 * because it contains numbers; statements require repeated date-rows and/or
 * ledger column headers.
 */

import { ClassificationSignal, DocLine, DocumentClassification, DocumentKind } from './types';

interface SignalDef {
  name: string;
  weight: number;
  patterns: RegExp[];
}

const DATE_LEAD_RE = /^\s*(\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}[-\s][A-Za-z]{3,9}[-\s,.]?\d{2,4}|\d{4}[-/.]\d{1,2}[-/.]\d{1,2})\b/;
const AMOUNT_TOKEN_RE = /(?:^|[\s(])(?:₹|rs\.?|inr)?\s?\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?\s*(?:cr|dr)?(?:[\s).,]|$)/i;

const SIGNALS: Record<DocumentKind, SignalDef[]> = {
  PAYMENT_SCREENSHOT: [
    { name: 'payment_success_language', weight: 4, patterns: [/payment\s+successful/i, /transaction\s+successful/i, /money\s+(?:sent|received)/i, /payment\s+done/i, /successfully\s+paid/i, /भुगतान\s+सफल/, /लेन[-\s]?देन\s+सफल/] },
    { name: 'paid_to_language', weight: 3, patterns: [/\bpaid\s+to\b/i, /\bdebited\s+from\b/i, /\bcredited\s+to\b/i, /\bsent\s+to\b/i, /\breceived\s+from\b/i, /पैसे\s+भेजे/, /पैसे\s+मिले/] },
    { name: 'upi_markers', weight: 2.5, patterns: [/\bupi\s+(?:transaction|id|ref|reference)\b/i, /\btxn\s+id\b/i, /\btransaction\s+id\b/i, /\bupi\b/i, /\brrn\b/i, /\butr\b/i, /\bbank\s+ref\b/i, /यूपीआई/] },
    { name: 'payment_app_brand', weight: 2, patterns: [/\bgpay\b/i, /\bgoogle\s*pay\b/i, /\bphonepe\b/i, /\bpaytm\b/i, /\bbhim\b/i, /\bamazon\s*pay\b/i, /\bcred\b/i, /\bmi\s*pay\b/i] },
  ],
  RECEIPT: [
    { name: 'total_block', weight: 2, patterns: [/\b(?:grand\s+)?total\b/i, /\btotal\s+(?:payable|amount|due)\b/i, /\bamount\s+payable\b/i, /\bnet\s+(?:amount|payable)\b/i, /\bbill\s+amount\b/i, /कुल\s+राशि/] },
    { name: 'subtotal_block', weight: 1.5, patterns: [/\bsub\s*total\b/i, /\bitem\s+total\b/i, /\bline\s+total\b/i] },
    { name: 'cashier_or_store', weight: 1.5, patterns: [/\bcashier\b/i, /\bcounter\b/i, /\btable\s*\d+/i, /\bthank\s+you\b/i, /\bvisit\s+again\b/i, /\bfssai\b/i, /\bmrp\b/i, /\bqty\b/i, /\bstore\b/i] },
    { name: 'tax_breakdown', weight: 1, patterns: [/\b(?:c|s|i)gst\b/i, /\bvat\b/i, /\btax\s*\d+(\.\d+)?\s*%/i] },
  ],
  INVOICE: [
    { name: 'invoice_title', weight: 3, patterns: [/\btax\s+invoice\b/i, /\bproforma\s+invoice\b/i, /\bcommercial\s+invoice\b/i, /\binvoice\s*#?\s*(?:no|number)/i] },
    { name: 'invoice_number_block', weight: 2, patterns: [/\b(?:invoice|bill)\s+(?:no\.?|number|#)\s*[:#]?\s*\S+/i, /\bpo\s*(?:no|number)?\s*[:#]/i] },
    { name: 'gstin', weight: 2.5, patterns: [/\bgstin\s*[:#]?\s*[0-9A-Z]{15}\b/i, /\bgst\s+(?:no|number|registration)/i] },
    { name: 'gst_breakdown', weight: 1.5, patterns: [/\bcgst\b/i, /\bsgst\b/i, /\bigst\b/i, /\bhsn\b/i, /\bsac\b/i] },
  ],
  BANK_STATEMENT: [
    { name: 'ledger_headers', weight: 4, patterns: [/\b(?:txn|transaction|value)\s+date\b/i, /\bwithdrawal\b/i, /\bdeposit\b/i, /\bnarration\b/i, /\bparticulars\b/i, /\bchq\b|\bcheque\s+no\b/i, /\bref\s*(?:no|number)?\b/i] },
    { name: 'balance_headers', weight: 3, patterns: [/\bclosing\s+balance\b/i, /\bopening\s+balance\b/i, /\bavailable\s+balance\b/i, /\bbalance\b/i] },
    { name: 'debit_credit_headers', weight: 3.5, patterns: [/\bdebit\b/i, /\bcredit\b/i, /\bdr\b|\bcr\b/i] },
    { name: 'account_identifiers', weight: 2.5, patterns: [/\baccount\s+(?:no|number|statement)\b/i, /\ba\/c\s*(?:no)?\b/i, /\bifsc\b/i, /\bstatement\s+period\b/i, /\bstatement\s+of\s+account\b/i] },
    { name: 'page_markers', weight: 1.5, patterns: [/page\s+\d+\s*(?:of|\/)\s*\d+/i] },
  ],
  CREDIT_CARD_STATEMENT: [
    { name: 'card_statement_headers', weight: 4.5, patterns: [/\bcredit\s+card\s+statement\b/i, /\btotal\s+(?:amount\s+)?due\b/i, /\bminimum\s+(?:amount\s+)?due\b/i, /\bpayment\s+due\s+date\b/i, /\bcredit\s+limit\b/i, /\bavailable\s+credit\b/i, /\bcard\s+(?:number|no)\b/i, /\bstatement\s+date\b/i] },
  ],
  GENERIC_FINANCIAL_DOCUMENT: [],
};

const DATE_ROW_THRESHOLD = 3;

export function isDateLead(text: string): boolean {
  return DATE_LEAD_RE.test(text);
}

export function countAmountTokens(lines: DocLine[]): number {
  let n = 0;
  for (const l of lines) {
    const m = l.text.match(AMOUNT_TOKEN_RE);
    if (m) n += 1;
  }
  return n;
}

function collectSignals(kind: DocumentKind, corpus: string): ClassificationSignal[] {
  const out: ClassificationSignal[] = [];
  for (const def of SIGNALS[kind]) {
    let matchCount = 0;
    for (const p of def.patterns) {
      const m = corpus.match(new RegExp(p.source, 'gi'));
      if (m) matchCount += m.length;
    }
    if (matchCount > 0) {
      out.push({ name: def.name, weight: def.weight, matchCount });
    }
  }
  return out;
}

function scoreSignals(signals: ClassificationSignal[]): number {
  let score = 0;
  for (const s of signals) {
    // Diminishing returns per repeated match (1 full, each next +60%)
    score += s.weight * (1 + 0.6 * (Math.min(s.matchCount, 6) - 1));
  }
  return score;
}

/**
 * Classifies a scanned document into its financial document type.
 *
 * Priority order (first strong match wins):
 *   1. PAYMENT_SCREENSHOT — short doc + success language
 *   2. CREDIT_CARD_STATEMENT — card-specific headers
 *   3. BANK_STATEMENT — ledger structure (date rows AND/OR ledger headers)
 *   4. INVOICE / RECEIPT — field blocks
 *   5. GENERIC_FINANCIAL_DOCUMENT
 */
export function classifyDocument(pages: DocLine[][]): DocumentClassification {
  const allLines: DocLine[] = pages.flat();
  const corpus = allLines.map((l) => l.text).join('\n');
  const lineCount = allLines.length;

  let dateRowCount = 0;
  for (const l of allLines) {
    if (isDateLead(l.text)) dateRowCount += 1;
  }
  const amountTokenCount = countAmountTokens(allLines);

  const kinds: DocumentKind[] = [
    'PAYMENT_SCREENSHOT',
    'CREDIT_CARD_STATEMENT',
    'BANK_STATEMENT',
    'INVOICE',
    'RECEIPT',
  ];

  const scores = new Map<DocumentKind, { score: number; signals: ClassificationSignal[] }>();
  for (const kind of kinds) {
    const signals = collectSignals(kind, corpus);
    scores.set(kind, { score: scoreSignals(signals), signals });
  }

  // Structural boosts — deterministic, explainable.
  const payment = scores.get('PAYMENT_SCREENSHOT')!;
  if (lineCount <= 14 && payment.score >= 5) {
    payment.score *= 1.5; // screenshots are short
  }

  const statement = scores.get('BANK_STATEMENT')!;
  if (dateRowCount >= DATE_ROW_THRESHOLD) {
    statement.score += 4 + dateRowCount; // repeated date-led rows are the core ledger signature
  }
  if (dateRowCount >= DATE_ROW_THRESHOLD && amountTokenCount >= DATE_ROW_THRESHOLD) {
    statement.score += 3;
  }
  if (lineCount > 40) {
    statement.score += 2; // long multi-line documents skew to statements
  }

  const receipt = scores.get('RECEIPT')!;
  if (dateRowCount >= DATE_ROW_THRESHOLD) {
    receipt.score *= 0.4; // a document with many date-rows is not a receipt
  }

  const invoice = scores.get('INVOICE')!;
  if (dateRowCount >= DATE_ROW_THRESHOLD && invoice.score < statement.score) {
    invoice.score *= 0.5;
  }

  let best: DocumentKind = 'GENERIC_FINANCIAL_DOCUMENT';
  let bestScore = 0;
  let bestSignals: ClassificationSignal[] = [];
  for (const kind of kinds) {
    const { score, signals } = scores.get(kind)!;
    if (score > bestScore) {
      best = kind;
      bestScore = score;
      bestSignals = signals;
    }
  }

  // Confidence: relative margin against runner-up, capped, floored for weak evidence.
  let runnerUp = 0;
  for (const kind of kinds) {
    if (kind === best) continue;
    runnerUp = Math.max(runnerUp, scores.get(kind)!.score);
  }
  let confidence: number;
  if (bestScore <= 0) {
    confidence = 0.2;
  } else {
    const margin = bestScore / Math.max(1, bestScore + runnerUp);
    confidence = Math.min(0.97, 0.45 + 0.5 * (margin - 0.5) + Math.min(bestScore / 40, 0.15));
  }

  return {
    kind: best,
    confidence: Math.round(confidence * 100) / 100,
    signals: bestSignals,
    lineCount,
    dateRowCount,
    amountTokenCount,
  };
}
