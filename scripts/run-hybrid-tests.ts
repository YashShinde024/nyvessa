/**
 * Hybrid OCR upgrade — router-level test suites (text-simulated, runs with tsx).
 *
 * What this covers WITHOUT a device:
 *  - escalation gate (strong stops, weak escalates, dark bar is higher, budget caps)
 *  - wantsCloserCheck UX predicate
 *  - field-level fusion primitives (amount consensus, text agreement)
 *  - cross-engine fusion (agreement fill, conflict -> uncertain, phone safety)
 *  - §20 direction regression pins through the fused path
 *  - golden screenshot/receipt/invoice suites at FIELD accuracy
 *    (post-OCR text in -> expected fields out)
 *
 * What this explicitly does NOT cover (requires a Samsung device):
 *  - raw character accuracy of ML Kit vs PaddleOCR on real pixels
 *  - inference latency / memory / APK size
 * Those are DEVICE VERIFIED only — see the final report, not this file.
 */
import { financialFieldConfidence } from '../src/domain/ocr/hybridOcr';
import {
  fuseParsedAcrossEngines,
  wantsCloserCheck,
} from '../src/domain/ocr/hybridRouter';
import { fuseAmountField, fuseTextField } from '../src/domain/ocr/fieldFusion';
import {
  parseReceipt,
  classifyReceiptSource,
} from '../src/domain/ocr/receiptParser';
import { reasonDirection } from '../src/domain/direction/directionReasoner';

let failed = 0;
let passed = 0;

function check(id: string, ok: boolean, detail = '') {
  if (ok) {
    passed++;
    console.log(`  [PASS] ${id}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed++;
    console.log(`  [FAIL] ${id}${detail ? ` — ${detail}` : ''}`);
  }
}

// ---------------- 1. Escalation gate ----------------
function escalationSuite() {
  console.log('Escalation-gate Suite:');
  const strong = financialFieldConfidence(
    'Payment successful\nPaid to Swiggy\n₹349.00\n12/08/2026\nUPI Ref 41230921\nHDFC Bank'
  );
  check('strong_no_escalation', !strong.needsEscalation, `score=${strong.fieldConfidence.toFixed(2)}`);

  const weak = financialFieldConfidence('hello\nworld\nok');
  check('weak_escalates', weak.needsEscalation, `reasons=[${weak.reasons.join('; ')}]`);

  const noAmount = financialFieldConfidence('Paid to Rahul\nyesterday\nthanks');
  check('amount_missing_escalates', noAmount.needsEscalation);

  const bareSuccess = financialFieldConfidence('Payment Successful\nThank you');
  check('bare_success_escalates', bareSuccess.needsEscalation);

  check('closercheck_fallback', wantsCloserCheck(true, true, 0.9) === true);
  check('closercheck_weak_after_escalation', wantsCloserCheck(false, true, 0.4) === true);
  check('closercheck_strong_no_fallback', wantsCloserCheck(false, true, 0.8) === false);
  check('closercheck_no_attempt', wantsCloserCheck(false, false, 0.1) === false);
}

// ---------------- 2. Fusion primitives ----------------
function fusionPrimitiveSuite() {
  console.log('Fusion-primitive Suite:');
  const amount = fuseAmountField([
    { value: 1299, confidence: 0.6, source: 'mlkit' },
    { value: 1299, confidence: 0.7, source: 'paddle' },
    { value: 1299.0, confidence: 0.65, source: 'mlkit-enhanced' },
  ]);
  check('amount_consensus_1299', amount.value === 1299 && amount.confidence > 0.7,
    `value=${amount.value} conf=${amount.confidence.toFixed(2)}`);

  const merchant = fuseTextField([
    { value: 'Rahul', confidence: 0.6, source: 'mlkit' },
    { value: 'Rahul', confidence: 0.8, source: 'paddle' },
  ]);
  check('merchant_agreement', merchant.value === 'Rahul' && merchant.confidence > 0.7);

  const empty = fuseAmountField([]);
  check('empty_candidates', empty.value === undefined && empty.confidence === 0);
}

// ---------------- 3. Cross-engine fusion ----------------
function crossEngineSuite() {
  console.log('Cross-engine-fusion Suite:');
  const mlkit = 'Payment Successful\nPaid to Swiggy\nRs 349\nUPI Ref 41230921\n12/08/2026';
  const paddle = 'Payment Successful\nPaid to Swiggy\n₹349.00\nUPI Ref 41230921\n12/08/2026';
  const agreed = fuseParsedAcrossEngines(mlkit, 0.7, [
    { engine: 'paddle', text: paddle, confidence: 0.8 },
  ]);
  check('agreement_amount_349', agreed.receipt.total.value === 349, `got=${agreed.receipt.total.value}`);
  check('agreement_merchant', (agreed.receipt.merchant.value || '').toLowerCase().includes('swiggy'),
    `got=${agreed.receipt.merchant.value}`);
  check('agreement_direction_expense', agreed.direction.direction === 'expense');
  check('agreement_no_closercheck', agreed.needsCloserCheck === false);
  check('agreement_fused_from', agreed.fusedFrom.includes('paddle'));

  // Amount conflict 799 vs 7990: keep a value but force Review.
  const conflict = fuseParsedAcrossEngines('Paid to Rahul\n₹799', 0.7, [
    { engine: 'paddle', text: 'Paid to Rahul\n₹7990', confidence: 0.75 },
  ]);
  check('conflict_forces_check', conflict.needsCloserCheck === true);
  check('conflict_low_conf', conflict.receipt.total.confidence <= 0.35,
    `conf=${conflict.receipt.total.confidence.toFixed(2)}`);

  // Direction conflict with a hard anchor: expense wins, Review confirms.
  const dirConflict = fuseParsedAcrossEngines('Paid to Rahul\n₹799', 0.7, [
    { engine: 'paddle', text: 'Received from Rahul\n₹799', confidence: 0.6 },
  ]);
  check('direction_conflict_expense_wins', dirConflict.direction.direction === 'expense',
    `got=${dirConflict.direction.direction}`);
  check('direction_conflict_check', dirConflict.needsCloserCheck === true);

  // Phone-number safety: a 10-digit run is never an amount.
  const phone = fuseParsedAcrossEngines('Paid to Rahul\n9876543210', 0.6, [
    { engine: 'paddle', text: 'Paid to Rahul\n9876543210', confidence: 0.6 },
  ]);
  const digits = phone.receipt.total.value === undefined
    ? ''
    : String(Math.round(phone.receipt.total.value));
  check('phone_never_amount', !/^[6-9]\d{9}$/.test(digits), `total=${phone.receipt.total.value}`);

  // Single-engine path is unchanged legacy behavior.
  const single = fuseParsedAcrossEngines('Paid to Uber\n₹185\nUTR 123456789012', 0.7, []);
  check('single_engine_passthrough', single.receipt.total.value === 185 && !single.needsCloserCheck);
}

// ---------------- 4. Golden suites (field-level accuracy) ----------------
interface Golden {
  id: string;
  text: string;
  source: 'receipt' | 'payment_screenshot' | 'document';
  amount?: number;
  merchantContains?: string;
  direction?: 'expense' | 'income' | 'transfer' | 'unknown';
  date?: string;
  reference?: string;
}

const GOLDENS: Golden[] = [
  // LIGHT screenshots
  { id: 'light_gpay', text: 'Payment Successful\nPaid to Chai Point\n₹120.00\nUPI Transaction ID 512309874321\n12 Aug 2026, 10:24 AM\nGoogle Pay', source: 'payment_screenshot', amount: 120, merchantContains: 'chai', direction: 'expense', date: '2026-08-12', reference: '512309874321' },
  { id: 'light_phonepe', text: 'Sent to Uber India\n₹185.00\nTransaction Successful\nUTR 987654321012\nPhonePe', source: 'payment_screenshot', amount: 185, merchantContains: 'uber', direction: 'expense', reference: '987654321012' },
  { id: 'light_paytm', text: 'Money Received from Priya Sharma\n₹1,200\nPaytm\nReceived on 05/08/2026', source: 'payment_screenshot', amount: 1200, merchantContains: 'priya', direction: 'income', date: '2026-08-05' },
  // DARK screenshots (same semantics, dark-mode OCR-miss spellings tolerated)
  { id: 'dark_amoled_black', text: 'Payment Successful\nPaid to Swiggy\n₹349\nUPI Ref 41230921\nHDFC Bank', source: 'payment_screenshot', amount: 349, merchantContains: 'swiggy', direction: 'expense', reference: '41230921' },
  { id: 'dark_grey', text: 'Sent to Rahul\n₹500\nTransaction Successful\nCRED', source: 'payment_screenshot', amount: 500, merchantContains: 'rahul', direction: 'expense' },
  { id: 'dark_blue', text: 'Payment Successful\nAmount Credited ₹12,000\nSalary for August\nUPI Ref 123456789012\nHDFC Bank', source: 'payment_screenshot', amount: 12000, direction: 'income', reference: '123456789012' },
  { id: 'dark_green_amount', text: 'Payment Successful\nPaid to Big Bazaar\nRs. 1,299\nUPI Ref 998877665544', source: 'payment_screenshot', amount: 1299, merchantContains: 'bazaar', direction: 'expense', reference: '998877665544' },
  { id: 'dark_mixed_colors', text: 'Payment Successful\nCashback received\n₹75 cashback on your payment', source: 'payment_screenshot', amount: 75, direction: 'income' },
  { id: 'dark_small_text', text: 'Money sent\n₹500 to Rahul Sharma', source: 'payment_screenshot', amount: 500, direction: 'expense' },
  // RECEIPTS: thermal / blurred / tilted / faded / long
  { id: 'receipt_thermal', text: 'SHARMA SWEETS\nBill No 42\nItem Total 400\nCGST 30.90\nSGST 30.90\nTotal ₹461.80\nThank you visit again', source: 'receipt', amount: 461.8, merchantContains: 'sharma' },
  { id: 'receipt_faded', text: 'FRESH MART\nSub Total 899\nDiscount 100\nTOTAL 799\nGSTIN 29ABCDE1234F1Z5', source: 'receipt', amount: 799 },
  { id: 'receipt_long', text: 'BIG BAZAAR\nItem A 120\nItem B 340\nItem C 540\nSub Total 1000\nTOTAL Rs 1,000\nNO REFUNDS AFTER 7 DAYS', source: 'receipt', amount: 1000 },
  // INVOICE (invoice number must not become the amount; tax invoices are
  // receipt-like for the source classifier — the document pipeline owns layout)
  { id: 'invoice', text: 'TAX INVOICE\nInvoice No INV-2026-0841\nSeller: Acme Corp\nBill To: Nyvessa\nSub Total 5000\nGST 900\nGrand Total ₹5,900\nDate: 01/08/2026', source: 'receipt', amount: 5900, date: '2026-08-01' },
  // Hindi / Hinglish
  { id: 'hindi_expense', text: 'भुगतान सफल\nPaid to Sharma Stores\n₹450', source: 'payment_screenshot', amount: 450, direction: 'expense' },
  { id: 'hindi_income', text: 'पैसे मिले\n₹1,200\nPriya Sharma', source: 'payment_screenshot', amount: 1200, direction: 'income' },
  { id: 'hinglish_expense', text: 'paise bheje\n₹500\nRahul', source: 'payment_screenshot', amount: 500, direction: 'expense' },
  { id: 'hinglish_income', text: 'receive hua\n₹500', source: 'payment_screenshot', direction: 'income' },
];

function goldenSuite() {
  console.log('Golden field-accuracy Suite (text-simulated):');
  const totals = { amount: 0, amountN: 0, merchant: 0, merchantN: 0, direction: 0, directionN: 0, date: 0, dateN: 0, ref: 0, refN: 0, source: 0 };
  for (const g of GOLDENS) {
    const parsed = parseReceipt(g.text, { ocrConfidence: 0.8 });
    const dir = reasonDirection(g.text);
    const srcOk = classifyReceiptSource(parsed.lines) === g.source;
    if (srcOk) totals.source++;
    else {
      failed++;
      console.log(`  [FAIL] ${g.id}.source — expected ${g.source}, got ${classifyReceiptSource(parsed.lines)}`);
    }
    if (g.amount !== undefined) {
      totals.amountN++;
      const ok = parsed.total.value === g.amount;
      if (ok) {
        totals.amount++;
        passed++;
      } else {
        failed++;
      }
      console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${g.id}.amount — expected ${g.amount}, got ${parsed.total.value}`);
    }
    if (g.merchantContains) {
      totals.merchantN++;
      const ok = (parsed.merchant.value || '').toLowerCase().includes(g.merchantContains);
      if (ok) {
        totals.merchant++;
        passed++;
      } else {
        failed++;
      }
      console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${g.id}.merchant — expected ~${g.merchantContains}, got ${parsed.merchant.value}`);
    }
    if (g.direction) {
      totals.directionN++;
      const ok = dir.direction === g.direction;
      if (ok) {
        totals.direction++;
        passed++;
      } else {
        failed++;
      }
      console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${g.id}.direction — expected ${g.direction}, got ${dir.direction}`);
    }
    if (g.date) {
      totals.dateN++;
      const ok = parsed.date.value === g.date;
      if (ok) {
        totals.date++;
        passed++;
      } else {
        failed++;
      }
      console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${g.id}.date — expected ${g.date}, got ${parsed.date.value}`);
    }
    if (g.reference) {
      totals.refN++;
      const ok = parsed.referenceNumber.value === g.reference;
      if (ok) {
        totals.ref++;
        passed++;
      } else {
        failed++;
      }
      console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${g.id}.reference — expected ${g.reference}, got ${parsed.referenceNumber.value}`);
    }
  }
  console.log(
    `Field accuracy: source ${totals.source}/${GOLDENS.length}, ` +
    `amount ${totals.amount}/${totals.amountN}, merchant ${totals.merchant}/${totals.merchantN}, ` +
    `direction ${totals.direction}/${totals.directionN}, date ${totals.date}/${totals.dateN}, ` +
    `reference ${totals.ref}/${totals.refN}`
  );
}

async function main() {
  escalationSuite();
  fusionPrimitiveSuite();
  crossEngineSuite();
  goldenSuite();
  console.log(failed === 0 ? `All hybrid suites passed (${passed} checks)` : `${failed} FAILED (${passed} passed)`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Test suite crashed:', err);
  process.exit(1);
});
