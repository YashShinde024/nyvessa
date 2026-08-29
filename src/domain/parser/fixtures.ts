export interface ParserFixture {
  id: string;
  name: string;
  app: string;
  rawText: string;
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

export const PARSER_FIXTURES: ParserFixture[] = [
  {
    id: 'gpay_swiggy',
    name: 'Google Pay · Swiggy',
    app: 'Google Pay',
    rawText: 'Paid ₹349.00 to Swiggy using Google Pay. UPI Ref: 423910284729. 17 Aug, 8:42 PM. Debited from HDFC Bank A/c **4829.',
    expected: {
      amount: 349,
      merchant: 'Swiggy',
      type: 'expense',
      categoryId: 'cat_food',
      referenceNumber: '423910284729',
      paymentApp: 'Google Pay',
      bank: 'HDFC Bank',
    },
  },
  {
    id: 'phonepe_uber',
    name: 'PhonePe · Uber India',
    app: 'PhonePe',
    rawText: 'Transaction Successful! Paid ₹185 to Uber India Systems. Txn ID: T260817204512390. 17 Aug 2026, 09:15 PM.',
    expected: {
      amount: 185,
      merchant: 'Uber India',
      type: 'expense',
      categoryId: 'cat_transport',
      referenceNumber: 'T260817204512390',
      paymentApp: 'PhonePe',
    },
  },
  {
    id: 'paytm_starbucks',
    name: 'Paytm · Starbucks Coffee',
    app: 'Paytm',
    rawText: 'Paid ₹420 to Tata Starbucks Private Limited via Paytm UPI. Ref No: 423987123456. Merchant UPI ID: starbucks@icici.',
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
    id: 'cred_airtel',
    name: 'CRED · Airtel Fibernet',
    app: 'CRED',
    rawText: 'Payment of ₹1,179 to Airtel Fibernet on CRED is complete. UPI Ref: 981245712039. Time: 17 Aug, 04:10 PM.',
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
    id: 'bhim_bescom',
    name: 'BHIM · BESCOM Electricity',
    app: 'BHIM',
    rawText: 'Rs. 2,450.00 debited from SBI A/c **9102 to BESCOM Electricity on 15 Aug 2026. UTR: 421098471203 via BHIM.',
    expected: {
      amount: 2450,
      merchant: 'BESCOM Electricity',
      type: 'expense',
      categoryId: 'cat_bills',
      referenceNumber: '421098471203',
      paymentApp: 'BHIM',
      bank: 'State Bank of India',
    },
  },
  {
    id: 'hdfc_sms_bluetokai',
    name: 'HDFC Bank SMS · Blue Tokai',
    app: 'Bank SMS',
    rawText: 'Alert: INR 850.00 debited from HDFC Bank A/c ending 4829 on 18-08-2026 at Blue Tokai Coffee. UPI Ref 429108472910.',
    expected: {
      amount: 850,
      merchant: 'Blue Tokai Coffee',
      type: 'expense',
      categoryId: 'cat_food',
      referenceNumber: '429108472910',
      bank: 'HDFC Bank',
    },
  },
  {
    id: 'icici_sms_netflix',
    name: 'ICICI Bank SMS · Netflix',
    app: 'Bank SMS',
    rawText: 'Dear Customer, your Acct XX8901 is debited for Rs 649.00 on 12-Aug-26 towards Netflix Entertainment. Ref No 4209182374.',
    expected: {
      amount: 649,
      merchant: 'Netflix Entertainment',
      type: 'expense',
      categoryId: 'cat_entertainment',
      referenceNumber: '4209182374',
      bank: 'ICICI Bank',
    },
  },
  {
    id: 'large_amount_smartbazaar',
    name: 'UPI · Large Amount (₹1,24,500)',
    app: 'Google Pay',
    rawText: 'Payment of ₹1,24,500 to Reliance Smart Bazaar completed via UPI Ref 891240981203.',
    expected: {
      amount: 124500,
      merchant: 'Reliance Smart Bazaar',
      type: 'expense',
      categoryId: 'cat_food',
      referenceNumber: '891240981203',
    },
  },
  {
    id: 'income_salary',
    name: 'Income · Acme Corp Salary',
    app: 'Bank SMS',
    rawText: 'Received ₹85,000.00 from Acme Corp Technologies into HDFC Bank A/c **4829 on 10 Aug. UTR: CMS-SAL-98412.',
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
    id: 'whatsapp_freshfruits',
    name: 'WhatsApp Pay · Fresh Fruits Mart',
    app: 'WhatsApp Pay',
    rawText: 'You sent ₹250 to Fresh Fruits Mart using WhatsApp UPI. Txn ID: WA908123490.',
    expected: {
      amount: 250,
      merchant: 'Fresh Fruits Mart',
      type: 'expense',
      referenceNumber: 'WA908123490',
      paymentApp: 'WhatsApp Pay',
    },
  },
  {
    id: 'noisy_sms_chaipoint',
    name: 'Noisy SMS · Chai Point (With Phone Number)',
    app: 'Bank SMS',
    rawText: 'Dear user, paid INR 99.00 to Chai Point at 16:30. For queries call +91 9876543210 or visit www.chaipoint.com. UPI Ref: 423910001122.',
    expected: {
      amount: 99,
      merchant: 'Chai Point',
      type: 'expense',
      categoryId: 'cat_food',
      referenceNumber: '423910001122',
    },
  },
];
