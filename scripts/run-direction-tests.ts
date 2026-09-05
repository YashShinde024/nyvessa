import { detectPaymentDirection, detectTransferSignal } from '../src/domain/ocr/receiptParser';
import { reasonDirection } from '../src/domain/direction/directionReasoner';
import { detectTransactionType } from '../src/domain/parser/typeDetector';
import { normalizeOcrText } from '../src/domain/ocr/ocrNormalizer';

interface Case {
  id: string;
  text: string;
  direction: 'income' | 'expense' | 'unknown';
}

const DIRECTION_CASES: Case[] = [
  { id: 'gpay_paid', text: 'Payment successful\nPaid to Swiggy\n₹349.00\nUPI Ref 41230921', direction: 'expense' },
  { id: 'phonepe_sent', text: 'Sent to Uber\n₹185\nTransaction successful\nUTR 123456789012', direction: 'expense' },
  { id: 'paytm_paid', text: 'Paid\nRs. 1,299 to Big Bazaar\nPayment completed', direction: 'expense' },
  { id: 'money_sent', text: 'Money sent\n₹500 to Rahul Sharma', direction: 'expense' },
  { id: 'debited', text: 'Amount debited: INR 2,000\nTo XYZ Store', direction: 'expense' },
  { id: 'received_from', text: 'Money received from Priya\n₹1,200\nReceived from priya@okhdfc', direction: 'income' },
  { id: 'credited', text: 'Amount credited: ₹12,000\nSalary for August', direction: 'income' },
  { id: 'cashback', text: 'Cashback received\n₹75 cashback on your payment', direction: 'income' },
  { id: 'refund', text: 'Refund initiated\nRefund of ₹649 for order #123', direction: 'income' },
  { id: 'bare_received', text: 'Payment details\nReceived\n₹900', direction: 'unknown' },
  { id: 'bare_payment_success', text: 'Payment Successful\n₹1,299', direction: 'unknown' },
  { id: 'bare_txn_success', text: 'Transaction Successful\n₹500', direction: 'unknown' },
  { id: 'store_receipt', text: 'SHARMA SWEETS\nBill No 42\nTotal ₹461.80\nThank you visit again', direction: 'unknown' },
  { id: 'no_refund_footer', text: 'BIG BAZAAR\nTotal Rs 1,000\nNO REFUNDS AFTER 7 DAYS', direction: 'unknown' },
  { id: 'income_salary', text: 'Salary credited\nINR 55,000 credited to your account', direction: 'income' },
  { id: 'upi_collect_paid', text: 'UPI Transaction\nPaid to chai point\n₹120.00\nStatus: Success', direction: 'expense' },
  { id: 'hindi_paid', text: 'भुगतान सफल\nPaid to Sharma Stores\n₹450', direction: 'expense' },
  { id: 'hindi_bare_success', text: 'भुगतान सफल\n₹450', direction: 'unknown' },
  { id: 'hindi_received', text: 'पैसे मिले\n₹1,200\nPriya Sharma', direction: 'income' },
  { id: 'hindi_sent', text: 'पैसे भेजे\n₹500\nRahul', direction: 'expense' },
  // §20 explicit regression pins (hybrid OCR upgrade spec)
  { id: 'reg_paid_to_rahul', text: 'Paid to Rahul\n₹799', direction: 'expense' },
  { id: 'reg_sent_to_rahul', text: 'Sent to Rahul\n₹799', direction: 'expense' },
  { id: 'reg_received_from_rahul', text: 'Received from Rahul\n₹799', direction: 'income' },
  { id: 'reg_money_received', text: 'Money received\n₹799', direction: 'income' },
  { id: 'reg_hing_bheje', text: 'paise bheje\n₹500\nRahul', direction: 'expense' },
  { id: 'reg_hing_mile', text: 'paise mile\n₹500\nPriya', direction: 'income' },
  { id: 'reg_hing_receive_hua', text: 'receive hua\n₹500', direction: 'income' },
  // v0.3 spec example matrix (Phase 1 unification)
  { id: 'spec_sent_amt_to', text: 'Sent ₹500 to Rahul', direction: 'expense' },
  { id: 'spec_amt_debited', text: 'Amount debited', direction: 'expense' },
  { id: 'spec_credited_amt', text: '₹500 credited', direction: 'income' },
  { id: 'spec_refund_received', text: 'Refund received', direction: 'income' },
  { id: 'spec_upi_success', text: 'UPI payment successful', direction: 'unknown' },
  { id: 'spec_bare_paid', text: 'Paid', direction: 'unknown' },
  { id: 'spec_bare_sent', text: 'Sent', direction: 'unknown' },
  { id: 'spec_bhugtan_safal', text: 'भुगतान सफल', direction: 'unknown' },
  { id: 'spec_decimal_received', text: 'Received ₹85,000.00 from Acme Corp', direction: 'income' },
  { id: 'spec_contradictory', text: 'Paid to Rahul\nCredited to your account', direction: 'unknown' },
  { id: 'spec_collected_from', text: 'Collected from Rahul\n₹1,000', direction: 'income' },
  { id: 'spec_ko_bheje', text: 'Rahul ko 500 bheje', direction: 'expense' },
];

const TRANSFER_CASES: Array<{ id: string; text: string; transfer: boolean }> = [
  { id: 'self_transfer', text: 'Payment successful\nSelf transfer to own account\n₹5,000', transfer: true },
  { id: 'own_account', text: 'Transferred to own account\n₹2,000\nHDFC XXXX4829', transfer: true },
  { id: 'between_own', text: 'Money moved between my accounts\n₹10,000', transfer: true },
  { id: 'normal_paid', text: 'Paid to Swiggy\n₹349', transfer: false },
  { id: 'neft_vendor', text: 'NEFT to vendor ABC Traders\n₹25,000', transfer: false },
];

const DATE_CASES: Array<{ id: string; raw: string; expect: string }> = [
  { id: 'ocr_O_year', raw: 'Date: 18/08/2O25', expect: '18/08/2025' },
  { id: 'ocr_l_day', raw: 'Dated l8-08-2025', expect: '18-08-2025' },
  { id: 'clean_date', raw: 'Date: 18/08/2025', expect: '18/08/2025' },
  { id: 'merchant_safe', raw: 'SHARMA SWEETS\nTotal 100', expect: 'SHARMA SWEETS' },
];

async function main() {
  let failed = 0;
  console.log('Direction Suite:');
  for (const c of DIRECTION_CASES) {
    const got = detectPaymentDirection(c.text);
    const ok = got === c.direction;
    if (!ok) failed++;
    console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${c.id} — expected ${c.direction}, got ${got}`);
  }
  // Evidence suite: unknown must carry evidence + needsConfirmation.
  console.log('Direction-evidence Suite:');
  const evCases: Array<{ id: string; text: string; needsConfirm: boolean }> = [
    { id: 'ev_bare_success', text: 'Payment Successful\n₹1,299', needsConfirm: true },
    { id: 'ev_paid_to', text: 'Paid to Rahul\n₹500', needsConfirm: false },
    { id: 'ev_received_from', text: 'Received from Priya\n₹1,200', needsConfirm: false },
  ];
  for (const c of evCases) {
    const ev = reasonDirection(c.text);
    const ok = ev.needsConfirmation === c.needsConfirm && ev.evidence.length > 0;
    if (!ok) failed++;
    console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${c.id} — needsConfirm=${ev.needsConfirmation}, evidence=[${ev.evidence.join('; ')}]`);
  }
  console.log('Date-repair Suite:');
  for (const c of DATE_CASES) {
    const { normalizedText } = normalizeOcrText(c.raw);
    const ok = normalizedText.includes(c.expect);
    if (!ok) failed++;
    console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${c.id} — expected "${c.expect}" in "${normalizedText}"`);
  }
  console.log('Transfer-signal Suite:');
  for (const c of TRANSFER_CASES) {
    const got = detectTransferSignal(c.text);
    const ok = got === c.transfer;
    if (!ok) failed++;
    console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${c.id} — expected ${c.transfer}, got ${got}`);
  }
  // Unification suite: legacy adapter must agree with the single authority
  // on every direction case (unknown maps to expense-preselect + unknown
  // confidence, never to silent income).
  console.log('Unification Suite (typeDetector ≡ reasonDirection):');
  for (const c of DIRECTION_CASES) {
    const ev = reasonDirection(c.text);
    const adapted = detectTransactionType(c.text);
    const expectedType = ev.direction === 'unknown' ? 'expense' : ev.direction;
    const expectedConf = ev.direction === 'unknown' ? 'unknown' : 'high';
    const ok = adapted.type === expectedType && adapted.confidence === expectedConf;
    if (!ok) failed++;
    console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${c.id} — authority=${ev.direction}, adapter=${adapted.type}/${adapted.confidence}`);
  }
  // Unknown must NEVER surface as income through the legacy shape.
  const unknownAsIncome = DIRECTION_CASES.filter((c) => {
    const a = detectTransactionType(c.text);
    return reasonDirection(c.text).direction === 'unknown' && a.type === 'income';
  });
  if (unknownAsIncome.length > 0) failed++;
  console.log(`  [${unknownAsIncome.length === 0 ? 'PASS' : 'FAIL'}] unknown-never-income (${unknownAsIncome.length} violations)`);
  console.log(failed === 0 ? `All ${DIRECTION_CASES.length + DATE_CASES.length + TRANSFER_CASES.length} passed` : `${failed} FAILED`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Test suite crashed:', err);
  process.exit(1);
});
