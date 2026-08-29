import { parseReceipt, extractAmountCandidates } from '../src/domain/ocr/receiptParser';
import { normalizeOcrText } from '../src/domain/ocr/ocrNormalizer';

const raw = process.argv[2] ? undefined : undefined;
const fixtures: Record<string, string> = {
  rupee: `BIG BAZAAR
AMOUNT INR 1,00,000.00
SUB TOTAL Rs. 98,000.00
TAX Rs 2,000.00
NET TOTAL ₹ 1,00,000.00
CASH`,
  long: `MORE RETAIL SUPERMARKET
GSTIN: 29AABCM5678K1Z9
Invoice No: MR/26/448812
Date: 15-08-2026
--------------------------------
ATTA 5KG          249.00
MILK 2x           116.00
EGGS 12x           89.00
SHAMPOO           199.00
BISCUITS           45.00
Item Total        698.00
You Saved         71.00
CGST               12.50
SGST               12.50
Sub Total         723.00
TOTAL PAYABLE     723.00
VISA Card ****8821
Thank You, Visit Again!`,
  upi: `Payment Successful
Paid to
Uber India Systems
₹ 185
17 Aug 2026, 09:15 PM
UPI transaction ID: T260817204512390
Debited from: HDFC Bank (**4829)`,
  clean: `SHARMA SWEETS & SNACKS
123 MG Road, Bengaluru
GSTIN: 29ABCDE1234F1Z5
Bill No: INV-2026-0817
Date: 17/08/2026  Time: 18:42
Item Total          ₹ 440.00
CGST 2.5%           ₹ 11.00
SGST 2.5%           ₹ 11.00
Sub Total           ₹ 462.00
Round Off           ₹ -0.20
GRAND TOTAL         ₹ 461.80
Paid via UPI
Txn ID: 423910284729`,
};

const key = process.argv[2] || 'rupee';
const text = fixtures[key];
const { lines, normalizedText } = normalizeOcrText(text);
console.log('=== LINES ===');
lines.forEach((l, i) => console.log(`${i}: "${l}"`));
console.log('=== CANDIDATES ===');
console.log(extractAmountCandidates(lines));
const parsed = parseReceipt(text, { ocrConfidence: 0.85 });
console.log('=== RESULT ===');
console.log(JSON.stringify({
  total: parsed.total,
  subtotal: parsed.subtotal.value,
  tax: parsed.tax.value,
  merchant: parsed.merchant,
  reference: parsed.referenceNumber,
  invoice: parsed.invoiceNumber.value,
}, null, 1));
