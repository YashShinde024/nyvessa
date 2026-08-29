/**
 * Synthetic bank statement fixtures representing real Indian bank statement formats:
 * - HDFC CSV with separate Debit/Credit columns and standard narrations
 * - SBI CSV with signed transaction amount and UPI references
 * - ICICI Excel workbook (.xlsx) with multi-sheet (Savings Account + Credit Card)
 * - Axis Bank CSV with Indian date format and noisy POS descriptions
 */

export const HDFC_SAMPLE_CSV = `HDFC BANK LIMITED - ACCOUNT STATEMENT
Account Number: 50100293849102
Currency: INR
Statement Period: 01/08/2026 to 15/08/2026

Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance
01/08/2026,UPI/423910284729/Swiggy Bangalore/swiggy@icici/UPI,423910284729,01/08/2026,450.00,,124550.00
02/08/2026,POS 4012398412 RELIANCE SMART MUMBAI IN,4012398412,02/08/2026,1240.50,,123309.50
03/08/2026,ACH-D-NETFLIX INDIA-10928374,10928374,03/08/2026,649.00,,122660.50
04/08/2026,NEFT-CR-HDFC0001234-ACME TECH CORP SALARY-AUG26,HDFC0001234,04/08/2026,,85000.00,207660.50
05/08/2026,UPI/429182910291/Uber Rides/uber@axis/Payment,429182910291,05/08/2026,320.00,,207340.50
07/08/2026,ATM-WDL-HDFC-KORAMANGALA-0129,000129,07/08/2026,5000.00,,202340.50
09/08/2026,UPI/429810293841/Zomato Online/zomato@hdfcbank,429810293841,09/08/2026,580.00,,201760.50
10/08/2026,SWEEP TRF TO FIXED DEPOSIT A/C 981273,FD981273,10/08/2026,50000.00,,151760.50
12/08/2026,UPI/430192837461/Airtel Broadband/airtel@billdesk,430192837461,12/08/2026,1178.82,,150581.68
14/08/2026,INTEREST CREDIT FOR Q2 FY26-27,INT2026Q2,14/08/2026,,1250.00,151831.68
`;

export const SBI_SAMPLE_CSV = `State Bank of India - Transaction History
Account Name: Ananya Sharma
Account No: 30981274910

Txn Date,Description,Ref No.,Debit,Credit,Balance
15-Aug-2026,UPI/CR/431092837192/Rent Payment/owner@sbi,431092837192,22000.00,,95400.00
14-Aug-2026,UPI/CR/430981726354/Zepto Grocery/zepto@icici,430981726354,849.00,,117400.00
12-Aug-2026,POS PURCHASE APOLLO PHARMACY BANGALORE,AP91823,650.00,,118249.00
11-Aug-2026,UPI-REFUND-AMAZON PAY-4301928471,4301928471,,1499.00,118899.00
08-Aug-2026,INDIAN OIL CORP PETROL PUMP KORMGLA,IOC8291,2000.00,,117400.00
05-Aug-2026,DIVIDEND CREDIT TATA MOTORS LTD,DIV9812,,3200.00,119400.00
03-Aug-2026,SWIGGY INSTAMART ORDER 918239,SWIG918,432.00,,116200.00
`;

export const AXIS_SAMPLE_CSV = `Transaction Date,Particulars,Type,Amount (INR),Reference Number,Running Balance
2026-08-14,UPI/432019283746/Blue Tokai Coffee/btokai@okaxis,DR,280.00,432019283746,45120.00
2026-08-13,POS ECOM AMAZON INDIA SHOPPING,DR,3499.00,AMZ8192837,45400.00
2026-08-11,SELF TRANSFER FROM SAVINGS TO SALARY A/C,CR,15000.00,TRF8192,48899.00
2026-08-09,UPI/431982736152/Cult Fit Membership/cultfit@hdfc,DR,1800.00,431982736152,33899.00
2026-08-07,ELECTRICITY BESCOM BANGALORE ONLINE,DR,1450.00,BESCOM918,35699.00
2026-08-04,FREELANCE DESIGN PROJECT INVOICE 104,CR,35000.00,INV104,37149.00
`;

/**
 * Creates a synthetic multi-sheet Excel (.xlsx) file in-memory.
 * xlsx is lazy-loaded so it stays out of the startup bundle.
 */
export async function generateSampleExcelWorkbook(): Promise<Uint8Array> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();

  // Sheet 1: Savings Account Statement
  const savingsData = [
    ['ICICI BANK STATEMENT OF TRANSACTIONS'],
    ['Account Number: 001201594839'],
    [''],
    ['Transaction Date', 'Transaction Remarks', 'Withdrawal (DR)', 'Deposit (CR)', 'Cheque / Ref No.', 'Balance'],
    ['01-Aug-2026', 'UPI/423910284729/Swiggy Bangalore/swiggy@icici/UPI', '450.00', '', '423910284729', '1,45,200.00'],
    ['03-Aug-2026', 'POS 4012398412 RELIANCE SMART MUMBAI IN', '1,240.50', '', '4012398412', '1,43,959.50'],
    ['05-Aug-2026', 'NEFT CR ACME CORP SALARY FOR AUG 2026', '', '92,000.00', 'ACME8912', '2,35,959.50'],
    ['07-Aug-2026', 'UPI/429182910291/Uber Rides/uber@axis/Payment', '380.00', '', '429182910291', '2,35,579.50'],
    ['10-Aug-2026', 'CREDIT CARD PAYMENT TO ICICI CC 4912', '18,500.00', '', 'CCPAY819', '2,17,079.50'],
    ['12-Aug-2026', 'UPI/430192837461/Airtel Broadband/airtel@billdesk', '1,178.00', '', '430192837461', '2,15,901.50'],
    ['14-Aug-2026', 'INTEREST CREDIT SAVINGS A/C', '', '890.00', 'INT891', '2,16,791.50'],
  ];

  const ws1 = XLSX.utils.aoa_to_sheet(savingsData);
  XLSX.utils.book_append_sheet(wb, ws1, 'Savings Account');

  // Sheet 2: Credit Card Statement
  const creditCardData = [
    ['ICICI CORAL CREDIT CARD STATEMENT'],
    ['Card Mask: XXXX-XXXX-XXXX-4912'],
    [''],
    ['Date', 'Transaction Description', 'Amount', 'Type', 'Reference No'],
    ['02-Aug-2026', 'AMAZON PAY INDIA MUMBAI', '2499.00', 'DR', 'AMZ910283'],
    ['04-Aug-2026', 'STARBUCKS COFFEE KORAMANGALA', '480.00', 'DR', 'SBX19283'],
    ['06-Aug-2026', 'MAKEMYTRIP FLIGHT TICKETS DEL-BLR', '6890.00', 'DR', 'MMT81928'],
    ['10-Aug-2026', 'PAYMENT RECEIVED - THANK YOU', '18500.00', 'CR', 'CCPAY819'],
    ['12-Aug-2026', 'NETFLIX PREMIUM SUBSCRIPTION', '649.00', 'DR', 'NFLX9182'],
  ];

  const ws2 = XLSX.utils.aoa_to_sheet(creditCardData);
  XLSX.utils.book_append_sheet(wb, ws2, 'Credit Card');

  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
}

/**
 * Creates sample File objects for testing & user demonstration.
 */
export async function createSampleStatementFile(format: 'hdfc_csv' | 'sbi_csv' | 'axis_csv' | 'icici_xlsx'): Promise<File> {
  if (format === 'hdfc_csv') {
    return new File([HDFC_SAMPLE_CSV], 'HDFC_Bank_Statement_Aug2026.csv', { type: 'text/csv' });
  }
  if (format === 'sbi_csv') {
    return new File([SBI_SAMPLE_CSV], 'SBI_Account_Transactions_Aug2026.csv', { type: 'text/csv' });
  }
  if (format === 'axis_csv') {
    return new File([AXIS_SAMPLE_CSV], 'Axis_Bank_Statement_Aug2026.csv', { type: 'text/csv' });
  }
  if (format === 'icici_xlsx') {
    const excelBuffer = await generateSampleExcelWorkbook();
    return new File([excelBuffer], 'ICICI_Statement_MultiSheet_Aug2026.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
  }
  return new File([HDFC_SAMPLE_CSV], 'statement.csv', { type: 'text/csv' });
}
