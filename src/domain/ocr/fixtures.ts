/**
 * OCR test fixtures. Each fixture simulates the RAW TEXT that the native ML
 * Kit pipeline would return for a realistic image scenario (blur, darkness,
 * tilt, thermal paper, mixed scripts, etc.). They exercise the parser layer
 * end-to-end without requiring binary image assets in the repo.
 */

export type ExpectedValue<T> = T | undefined;

export interface OcrFixture {
  id: string;
  name: string;
  scenario: string;
  rawOcrText: string;
  expected: {
    amount?: number;
    merchant?: string;
    date?: string;
    time?: string;
    paymentMethod?: 'UPI' | 'Card' | 'Cash' | 'Bank' | 'Other';
    paymentApp?: string;
    referenceNumber?: string;
    upiId?: string;
    gstin?: string;
    invoiceNumber?: string;
    subtotal?: number;
    tax?: number;
    discount?: number;
    unknownTotal?: boolean;
    /** Golden-field assertions (OCR V3): direction, doc type, transfer flag.
     * 'unknown' is a valid expectation: bare success banners carry no actor
     * evidence and must force Review confirmation. */
    direction?: 'income' | 'expense' | 'unknown';
    docType?: 'receipt' | 'payment_screenshot' | 'document';
    transferSuspected?: boolean;
    /** Assert merchant confidence was penalized below this ceiling. */
    merchantConfidenceBelow?: number;
  };
}

export const OCR_FIXTURES: OcrFixture[] = [
  {
    id: 'clean_receipt',
    name: 'Clean restaurant receipt',
    scenario: 'clean',
    rawOcrText: `SHARMA SWEETS & SNACKS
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
    expected: {
      amount: 461.8,
      merchant: 'Sharma Sweets & Snacks',
      date: '2026-08-17',
      time: '18:42',
      paymentMethod: 'UPI',
      referenceNumber: '423910284729',
      gstin: '29ABCDE1234F1Z5',
      invoiceNumber: 'INV-2026-0817',
      subtotal: 462,
      tax: 11,
    },
  },
  {
    id: 'blurry_receipt',
    name: 'Blurry photo (OCR damaged glyphs)',
    scenario: 'blurry',
    rawOcrText: `5W1GGY ORDER
Delivered
ltems Total      Rs 329.00
Delivery Fee     Rs 19.00
Taxes            Rs 16.00
T0TAL            Rs 364.00
PAID via UPI`,
    expected: {
      amount: 364,
      merchant: 'Swiggy',
      paymentMethod: 'UPI',
      subtotal: 329,
    },
  },
  {
    id: 'dark_thermal_receipt',
    name: 'Dark thermal receipt',
    scenario: 'dark',
    rawOcrText: `LOCAL KIRANA STORE
MILK 1L         58
BREAD           42
TOTAL           100
CASH PAID       100
GSTIN 27AAACL1234A1Z2`,
    expected: {
      amount: 100,
      merchant: 'Local Kirana Store',
      gstin: '27AAACL1234A1Z2',
      paymentMethod: 'Cash',
    },
  },
  {
    id: 'bright_washed_receipt',
    name: 'Overexposed receipt',
    scenario: 'bright',
    rawOcrText: `CAF E COFFEE DAY
DATE 02/09/2026
CAPPUCCINO        245.00
TOTAL AMOUNT      245.00
CARD **** 4412`,
    expected: {
      amount: 245,
      merchant: 'Cafe Coffee Day',
      date: '2026-09-02',
      paymentMethod: 'Card',
    },
  },
  {
    id: 'tilted_receipt',
    name: 'Tilted receipt photo',
    scenario: 'tilted',
    rawOcrText: `ZEPTO
Blr-Koramangala
ltem Total        Rs 1,299.00
Handlino Fee      Rs 9.00
Small Cart Fee    Rs 15.00
Delivery Fee      Rs 35.00
Total Tip         Rs 0.00
TIP               Rs 0.00
Grand Total       Rs 1,358.00
Payment UPI zepto@icici
18/08/26 07:15 PM`,
    expected: {
      amount: 1358,
      merchant: 'Zepto',
      date: '2026-08-18',
      time: '19:15',
      paymentMethod: 'UPI',
      upiId: 'zepto@icici',
      subtotal: 1299,
    },
  },
  {
    id: 'long_grocery_receipt',
    name: 'Long grocery receipt with many amounts',
    scenario: 'long',
    rawOcrText: `MORE RETAIL SUPERMARKET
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
    expected: {
      amount: 723,
      merchant: 'More Retail',
      date: '2026-08-15',
      paymentMethod: 'Card',
      invoiceNumber: 'MR/26/448812',
      gstin: '29AABCM5678K1Z9',
      subtotal: 723,
      tax: 12.5,
      discount: 71,
    },
  },
  {
    id: 'thermal_upi_receipt',
    name: 'Thermal UPI settlement receipt',
    scenario: 'thermal',
    rawOcrText: `CHAI POINT KORAMANGALA
01 CHAI LATTE        129
TOTAL                129
UPI PAID
UPI REF NO: 981245712039
GSTIN 07AABCC1234H1ZP`,
    expected: {
      amount: 129,
      merchant: 'Chai Point',
      paymentMethod: 'UPI',
      referenceNumber: '981245712039',
      gstin: '07AABCC1234H1ZP',
    },
  },
  {
    id: 'rupee_variants',
    name: 'Rupee symbol variants (Rs./INR/₹)',
    scenario: 'currency',
    rawOcrText: `BIG BAZAAR
AMOUNT INR 1,00,000.00
SUB TOTAL Rs. 98,000.00
TAX Rs 2,000.00
NET TOTAL ₹ 1,00,000.00
CASH`,
    expected: {
      amount: 100000,
      merchant: 'Big Bazaar',
      paymentMethod: 'Cash',
      subtotal: 98000,
      tax: 2000,
    },
  },
  {
    id: 'gst_breakdown',
    name: 'GST receipt with CGST/SGST breakdown',
    scenario: 'gst',
    rawOcrText: `TATA CLIQ
TAX INVOICE
Inv No: TC-99881
Date: 10.08.2026
Taxable Value      2,500.00
CGST 9%              225.00
SGST 9%              225.00
Grand Total        2,950.00
Paid by UPI rita@oksbi`,
    expected: {
      amount: 2950,
      merchant: 'Tata Cliq',
      date: '2026-08-10',
      invoiceNumber: 'TC-99881',
      tax: 225,
      subtotal: 2500,
      upiId: 'rita@oksbi',
      paymentMethod: 'UPI',
    },
  },
  {
    id: 'upi_screenshot',
    name: 'UPI payment screenshot',
    scenario: 'screenshot',
    rawOcrText: `Payment Successful
Paid to
Uber India Systems
₹ 185
17 Aug 2026, 09:15 PM
UPI transaction ID: T260817204512390
Debited from: HDFC Bank (**4829)`,
    expected: {
      amount: 185,
      merchant: 'Uber',
      date: '2026-08-17',
      time: '21:15',
      referenceNumber: 'T260817204512390',
      paymentMethod: 'UPI',
    },
  },
  {
    id: 'hindi_english_mixed',
    name: 'Hindi + English mixed receipt',
    scenario: 'multilingual-hi',
    rawOcrText: `शर्मा स्टोर्स
SHARMA STORES
दिल्ली
कुल राशि / TOTAL AMOUNT: ₹ 450.00
नकद / CASH
दिनांक: 20/08/2026`,
    expected: {
      amount: 450,
      merchant: 'Sharma Stores',
      date: '2026-08-20',
      paymentMethod: 'Cash',
    },
  },
  {
    id: 'marathi_english_mixed',
    name: 'Marathi + English mixed receipt',
    scenario: 'multilingual-mr',
    rawOcrText: `पाटील किराणा दुकान
PATIL KIRANA
एकूण रक्कम / TOTAL: ₹ 275.50
UPI पेमेंट
17-08-26
मुंबई`,
    expected: {
      amount: 275.5,
      merchant: 'Patil Kirana',
      date: '2026-08-17',
      paymentMethod: 'UPI',
    },
  },
  {
    id: 'small_font_receipt',
    name: 'Small font with joined characters',
    scenario: 'smallfont',
    rawOcrText: `THECOFFEEBEAN
Latte             180.00
Croissant          95.00
TOTAL             275.00
DebitCard`,
    expected: {
      amount: 275,
      paymentMethod: 'Card',
    },
  },
  {
    id: 'multiple_amounts_no_total_label',
    name: 'Multiple amounts, no total label (must stay uncertain)',
    scenario: 'uncertain-total',
    rawOcrText: `SOME STORE
299
450
1250
18/08/2026`,
    expected: {
      unknownTotal: true,
      date: '2026-08-18',
    },
  },
  {
    id: 'discount_tax_total',
    name: 'Discount + tax + total arithmetic',
    scenario: 'arithmetic',
    rawOcrText: `DECATHLON SPORTS
GSTIN 29AAACD0522E1ZR
BILL NO: DEC/77123
MRP            3,999.00
Discount      -1,200.00
Taxable        2,799.00
CGST 9%          251.91
SGST 9%          251.91
TOTAL          3,302.82
Card Payment`,
    expected: {
      amount: 3302.82,
      merchant: 'Decathlon',
      invoiceNumber: 'DEC/77123',
      gstin: '29AAACD0522E1ZR',
      tax: 251.91,
      paymentMethod: 'Card',
    },
  },
  {
    id: 'duplicate_receipt_a',
    name: 'Duplicate receipt (first scan)',
    scenario: 'duplicate',
    rawOcrText: `DOMINO'S PIZZA
Order ID: 8817
Total            649.00
UPI Ref: 4209182374
18/08/2026 20:11`,
    expected: {
      amount: 649,
      merchant: "Domino's Pizza",
      referenceNumber: '4209182374',
      date: '2026-08-18',
      time: '20:11',
      paymentMethod: 'UPI',
    },
  },
  {
    id: 'duplicate_receipt_b',
    name: 'Duplicate receipt (second scan, same reference)',
    scenario: 'duplicate',
    rawOcrText: `DOMINO'S PIZZA
Order ID: 8817
Total            649.00
UPI Ref: 4209182374
18/08/2026 20:11`,
    expected: {
      amount: 649,
      merchant: "Domino's Pizza",
      referenceNumber: '4209182374',
      date: '2026-08-18',
      time: '20:11',
      paymentMethod: 'UPI',
    },
  },
  // ---------------- OCR V3 golden + confusion fixtures ----------------
  {
    id: 'v3_dark_amoled_gpay',
    name: 'Golden: dark AMOLED GPay screenshot',
    scenario: 'golden-dark',
    rawOcrText: `Payment successful
₹1,299.00
Paid to XYZ Electronics
xyz@okhdfcbank
18 Aug 2026, 14:32
UPI Ref No 512884739201`,
    expected: {
      amount: 1299,
      merchant: 'XYZ Electronics',
      date: '2026-08-18',
      time: '14:32',
      paymentMethod: 'UPI',
      referenceNumber: '512884739201',
      upiId: 'xyz@okhdfcbank',
      direction: 'expense',
      docType: 'payment_screenshot',
    },
  },
  {
    id: 'v3_dark_green_phonepe',
    name: 'Golden: dark PhonePe green-amount screenshot',
    scenario: 'golden-dark',
    rawOcrText: `PhonePe
Payment successful
Rs. 185.00
Sent to Uber
uber@ibl
UPI Transaction ID: T987654321098
12/08/2026`,
    expected: {
      amount: 185,
      merchant: 'Uber',
      date: '2026-08-12',
      paymentMethod: 'UPI',
      paymentApp: 'PhonePe',
      referenceNumber: 'T987654321098',
      direction: 'expense',
      docType: 'payment_screenshot',
    },
  },
  {
    id: 'v3_dark_hindi_screenshot',
    name: 'Golden: Hindi dark payment screenshot',
    scenario: 'golden-dark',
    rawOcrText: `भुगतान सफल
₹450
Sharma Stores
UPI Ref 882233445566
18/08/2026`,
    expected: {
      amount: 450,
      merchant: 'Sharma Stores',
      date: '2026-08-18',
      paymentMethod: 'UPI',
      referenceNumber: '882233445566',
      direction: 'unknown',
      docType: 'payment_screenshot',
    },
  },
  {
    id: 'v3_confusion_B8_S5',
    name: 'OCR confusion B/8 and S/5 in amount',
    scenario: 'confusion',
    rawOcrText: `CROMA
TOTAL Rs 1B,299.00
Paid via Card`,
    expected: {
      amount: 18299,
      merchant: 'Croma',
      paymentMethod: 'Card',
    },
  },
  {
    id: 'v3_consensus_variants',
    name: 'Consensus across amount renderings',
    scenario: 'consensus',
    rawOcrText: `BIG BAZAAR
TOTAL ₹1,299.00
Amount Paid 1299.00
18/08/2026`,
    expected: {
      amount: 1299,
      merchant: 'Big Bazaar',
      date: '2026-08-18',
    },
  },
  {
    id: 'v3_invoice_golden',
    name: 'Golden: GST invoice totals',
    scenario: 'golden-invoice',
    rawOcrText: `TAX INVOICE
Seller: ABC Traders GSTIN: 29ABCDE1234F1Z5
Invoice No: INV-2026-0991 Date: 19/08/2026
Sub Total 5000.00
CGST 450.00
Grand Total 5450.00`,
    expected: {
      amount: 5450,
      date: '2026-08-19',
      invoiceNumber: 'INV-2026-0991',
      gstin: '29ABCDE1234F1Z5',
      docType: 'receipt',
    },
  },
  {
    id: 'v3_transfer_signal',
    name: 'Self-transfer language flagged, not mis-saved',
    scenario: 'transfer',
    rawOcrText: `Payment successful
Self transfer to own account
₹5,000.00
HDFC Bank XXXX4829
UTR 998877665544
20/08/2026`,
    expected: {
      amount: 5000,
      date: '2026-08-20',
      referenceNumber: '998877665544',
      direction: 'unknown',
      docType: 'payment_screenshot',
      transferSuspected: true,
    },
  },
  {
    id: 'v3_merchant_bank_penalty',
    name: 'Bank name as merchant gets penalized confidence',
    scenario: 'crossfield',
    rawOcrText: `Payment successful
Paid to HDFC Bank
₹2,000.00
UTR 112233445566
21/08/2026`,
    expected: {
      amount: 2000,
      merchant: 'HDFC Bank',
      date: '2026-08-21',
      referenceNumber: '112233445566',
      direction: 'expense',
      merchantConfidenceBelow: 0.6,
    },
  },
  {
    id: 'v3_amount_is_reference',
    name: 'Amount identical to reference is rejected',
    scenario: 'crossfield',
    rawOcrText: `Paid to Test Store
Amount: 420001
Ref: 420001`,
    expected: {
      unknownTotal: true,
      referenceNumber: '420001',
    },
  },
  {
    id: 'v3_phone_not_reference',
    name: 'Phone number under Ref label is not a confident UTR',
    scenario: 'crossfield',
    rawOcrText: `Paid to Sharma Stores
₹450.00
Ref: 9876543210
18/08/2026`,
    expected: {
      amount: 450,
      merchant: 'Sharma Stores',
      date: '2026-08-18',
    },
  },
  {
    id: 'v3_phonepe_paid_merchant',
    name: 'App-specific merchant form: Paid <name> on <date>',
    scenario: 'screenshot-app',
    rawOcrText: `Payment Successful
Paid Swiggy
on 18 Aug 2026, 08:15 PM
₹349.00
PhonePe
UTR 412309874120`,
    expected: {
      amount: 349,
      merchant: 'Swiggy',
      date: '2026-08-18',
      time: '20:15',
      referenceNumber: '412309874120',
      docType: 'payment_screenshot',
    },
  },
  {
    id: 'v3_hinglish_ko_bheje',
    name: 'Hinglish dative merchant + expense direction',
    scenario: 'screenshot-hinglish',
    rawOcrText: `Payment Successful
Rahul ko ₹500 bheje
UPI Ref 998877665500
19/08/2026`,
    expected: {
      amount: 500,
      merchant: 'Rahul',
      date: '2026-08-19',
      referenceNumber: '998877665500',
      direction: 'expense',
      docType: 'payment_screenshot',
    },
  },
  {
    id: 'v3_collected_from_income',
    name: 'UPI collect completion names sender, resolves income',
    scenario: 'screenshot-app',
    rawOcrText: `Payment Successful
Collected from Priya Sharma
₹1,200.00
BHIM UPI
Ref 778899001122
20/08/2026`,
    expected: {
      amount: 1200,
      merchant: 'Priya Sharma',
      date: '2026-08-20',
      referenceNumber: '778899001122',
      direction: 'income',
      docType: 'payment_screenshot',
    },
  },
];
