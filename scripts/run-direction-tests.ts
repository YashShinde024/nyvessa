import { detectPaymentDirection, detectTransferSignal } from '../src/domain/ocr/receiptParser';
import { normalizeOcrText } from '../src/domain/ocr/ocrNormalizer';

interface Case {
  id: string;
  text: string;
  direction: 'income' | 'expense';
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
  { id: 'bare_received', text: 'Payment details\nReceived\n₹900', direction: 'income' },
  { id: 'store_receipt', text: 'SHARMA SWEETS\nBill No 42\nTotal ₹461.80\nThank you visit again', direction: 'expense' },
  { id: 'no_refund_footer', text: 'BIG BAZAAR\nTotal Rs 1,000\nNO REFUNDS AFTER 7 DAYS', direction: 'expense' },
  { id: 'income_salary', text: 'Salary credited\nINR 55,000 credited to your account', direction: 'income' },
  { id: 'upi_collect_paid', text: 'UPI Transaction\nPaid to chai point\n₹120.00\nStatus: Success', direction: 'expense' },
  { id: 'hindi_paid', text: 'भुगतान सफल\n₹450\nSharma Stores', direction: 'expense' },
  { id: 'hindi_received', text: 'पैसे मिले\n₹1,200\nPriya Sharma', direction: 'income' },
  { id: 'hindi_sent', text: 'पैसे भेजे\n₹500\nRahul', direction: 'expense' },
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
  console.log(failed === 0 ? `All ${DIRECTION_CASES.length + DATE_CASES.length + TRANSFER_CASES.length} passed` : `${failed} FAILED`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Test suite crashed:', err);
  process.exit(1);
});
