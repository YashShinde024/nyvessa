export interface OcrFixture {
  id: string;
  name: string;
  appSource: string;
  rawOcrText: string;
  expected: {
    amount: number;
    merchant: string;
    type?: 'expense' | 'income' | 'transfer';
    categoryId?: string;
    referenceNumber?: string;
    upiId?: string;
    paymentApp?: string;
    bank?: string;
  };
}

export const OCR_FIXTURES: OcrFixture[] = [
  {
    id: 'ocr_gpay_swiggy',
    name: 'Google Pay Screenshot (Swiggy)',
    appSource: 'Google Pay',
    rawOcrText: `Paid to
Swiggy
₹349.00
Completed · 17 Aug, 8:42 PM
UPI transaction ID: 423910284729
To: swiggy@icici
From: HDFC Bank (**4829)`,
    expected: {
      amount: 349,
      merchant: 'Swiggy',
      type: 'expense',
      categoryId: 'cat_food',
      referenceNumber: '423910284729',
      upiId: 'swiggy@icici',
      paymentApp: 'Google Pay',
      bank: 'HDFC Bank',
    },
  },
  {
    id: 'ocr_phonepe_uber',
    name: 'PhonePe Screenshot (Uber India)',
    appSource: 'PhonePe',
    rawOcrText: `Transaction Successful
Paid to
Uber India Systems
₹ 185
17 Aug 2026, 09:15 PM
Txn ID: T260817204512390
Debited from: State Bank of India **9102`,
    expected: {
      amount: 185,
      merchant: 'Uber India',
      type: 'expense',
      categoryId: 'cat_transport',
      referenceNumber: 'T260817204512390',
      paymentApp: 'PhonePe',
      bank: 'State Bank of India',
    },
  },
  {
    id: 'ocr_paytm_starbucks',
    name: 'Paytm Screenshot (Starbucks Coffee)',
    appSource: 'Paytm',
    rawOcrText: `Payment Successful
₹420
Paid to Tata Starbucks Private Limited
Merchant UPI ID: starbucks@icici
Ref No: 423987123456
15 Aug 2026, 04:30 PM`,
    expected: {
      amount: 420,
      merchant: 'Tata Starbucks',
      type: 'expense',
      categoryId: 'cat_food',
      referenceNumber: '423987123456',
      upiId: 'starbucks@icici',
      paymentApp: 'Paytm',
    },
  },
  {
    id: 'ocr_cred_airtel',
    name: 'CRED Screenshot (Airtel Fibernet)',
    appSource: 'CRED',
    rawOcrText: `Payment of ₹ 1,179 to Airtel Fibernet on CRED is complete
UPI Ref: 981245712039
Time: 17 Aug, 04:10 PM`,
    expected: {
      amount: 1179,
      merchant: 'Airtel Fibernet',
      type: 'expense',
      categoryId: 'cat_bills',
      referenceNumber: '981245712039',
      paymentApp: 'CRED',
    },
  },
  {
    id: 'ocr_broken_bluetokai',
    name: 'Low Contrast OCR (Blue Tokai Coffee)',
    appSource: 'Receipt',
    rawOcrText: `Paid to Blue Tokai Coffee
Amount : ₹ 850.00
Date: 18-08-2026 14:30
UPI Ref: REC-90823`,
    expected: {
      amount: 850,
      merchant: 'Blue Tokai Coffee',
      type: 'expense',
      categoryId: 'cat_food',
      referenceNumber: 'REC-90823',
    },
  },
  {
    id: 'ocr_salary_income',
    name: 'Income Credit Screenshot (Acme Corp)',
    appSource: 'Bank App',
    rawOcrText: `Money Received
₹85,000.00
Received from Acme Corp Technologies
UTR: CMS-SAL-98412
10 Aug 2026, 10:00 AM
Credited to HDFC Bank A/c **4829`,
    expected: {
      amount: 85000,
      merchant: 'Acme Corp Technologies',
      type: 'income',
      categoryId: 'cat_salary',
      referenceNumber: 'CMS-SAL-98412',
      bank: 'HDFC Bank',
    },
  },
  {
    id: 'ocr_noisy_dominos',
    name: 'Noisy Screenshot with UI Chrome (Dominos)',
    appSource: 'Google Pay',
    rawOcrText: `Battery 95%   12:30 PM
Back   Share
Dominos Pizza
Paid to Dominos Pizza
₹649.00
UPI Ref: 4209182374
Help`,
    expected: {
      amount: 649,
      merchant: 'Dominos Pizza',
      type: 'expense',
      categoryId: 'cat_food',
      referenceNumber: '4209182374',
    },
  },
];
