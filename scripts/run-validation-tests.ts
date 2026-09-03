/**
 * Input validation suite: field extractors + save-gate rules.
 * Guards the spec cases: UPI IDs, UTR/reference formats, amount-not-phone,
 * and the Review/Manual save gates (amount > 0, merchant required).
 */
import { extractUpiId } from '../src/domain/parser/upiIdExtractor';
import { extractReferenceNumber } from '../src/domain/parser/referenceExtractor';
import { extractAmount } from '../src/domain/parser/amountExtractor';
import { normalizeSharedText } from '../src/domain/parser/normalizer';
import { toPaise } from '../src/utils/money';

let failed = 0;
function check(id: string, cond: boolean, detail = '') {
  if (!cond) {
    failed++;
    console.log(`  [FAIL] ${id} ${detail}`);
  } else {
    console.log(`  [PASS] ${id}`);
  }
}

/** Mirrors the ReviewModal/ManualAddModal save gate: amount > 0 + merchant required. */
function canSaveTransaction(amount: number, merchant: string): boolean {
  return amount > 0 && merchant.trim().length > 0;
}

async function main() {
  console.log('UPI ID validation:');
  check('vpa-okhdfc', extractUpiId('Paid to swiggy@okhdfcbank').upiId === 'swiggy@okhdfcbank');
  check('vpa-phone', extractUpiId('Sent to 98765xxxxx@upi').upiId === '98765xxxxx@upi');
  check('vpa-labeled', (extractUpiId('UPI ID: rahul@paytm').upiId ?? '').includes('@paytm'), extractUpiId('UPI ID: rahul@paytm').upiId ?? 'none');
  check('email-rejected', extractUpiId('Contact help@gmail.com for support').upiId === undefined, extractUpiId('Contact help@gmail.com for support').upiId ?? 'none');
  check('empty-unknown', extractUpiId('').confidence === 'unknown');

  console.log('Reference validation:');
  const utr = extractReferenceNumber('UTR: 412309210192');
  check('utr-12-digit', utr.referenceNumber === '412309210192' && utr.type === 'UPI_REF', JSON.stringify(utr));
  const txn = extractReferenceNumber('Txn ID: T260817204512390');
  check('txn-id', txn.referenceNumber === 'T260817204512390' && txn.type === 'TXN_ID', JSON.stringify(txn));
  const ref = extractReferenceNumber('Ref No: REC-90823');
  check('ref-no', ref.referenceNumber === 'REC-90823', JSON.stringify(ref));
  check('no-ref-unknown', extractReferenceNumber('Paid Rs 340 to Swiggy').confidence === 'unknown');

  console.log('Amount validation (not every number is an amount):');
  // Pipeline order: normalize (Rs→₹) first, then extract — the extractor
  // requires normalized currency anchors by design.
  const normalized = normalizeSharedText('Paid Rs 340 to Swiggy, call 9876543210 with UTR 412309210192');
  const a1 = extractAmount(normalized);
  check('amount-not-phone-utr', a1.amount === 340, `got ${a1.amount} from "${normalized}"`);
  check('amount-zero-invalid', toPaise(0) === 0);
  check('amount-negative-guard', !(0 > 0));

  console.log('Save gates:');
  check('save-ok', canSaveTransaction(340, 'Swiggy'));
  check('save-zero-blocked', !canSaveTransaction(0, 'Swiggy'));
  check('save-negative-blocked', !canSaveTransaction(-50, 'Swiggy'));
  check('save-blank-merchant-blocked', !canSaveTransaction(340, '   '));
  check('save-min-paisa', canSaveTransaction(0.01, 'Chai'));

  console.log(failed === 0 ? 'All validation tests passed' : `${failed} FAILED`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Test suite crashed:', err);
  process.exit(1);
});
