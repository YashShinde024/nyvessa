import { ConfidenceLevel } from './types';

export interface ReferenceExtractionResult {
  referenceNumber?: string;
  confidence: ConfidenceLevel;
  type?: 'UTR' | 'TXN_ID' | 'UPI_REF' | 'REF_NO';
}

/**
 * Extracts Indian banking UTR, Txn ID, and UPI Reference Numbers.
 *
 * Phone-number guard: a bare 10-digit number starting 6-9 caught by a
 * generic label ("No.", "Ref") is overwhelmingly a mobile number, not a
 * reference. Such matches are skipped so the number can never surface as
 * a UTR — and downstream, never as an amount or merchant either.
 */
function isPhoneLike(value: string): boolean {
  return /^[6-9]\d{9}$/.test(value.trim());
}
export function extractReferenceNumber(text: string): ReferenceExtractionResult {
  if (!text) {
    return { confidence: 'unknown' };
  }

  // 1. Explicit UPI Reference / UTR pattern (e.g., "UPI Ref: 423910284729", "UTR: CMS-SAL-98412", "UPI Ref No: ...")
  const upiRefRegex = /(?:UPI\s+Ref(?:\s+No|\s+ID)?|UTR|UPI\s+Transaction\s+ID|UPI\s+Txn\s+ID)\s*[:=-]?\s*([A-Za-z0-9\-]{6,25})/i;
  const matchUpiRef = text.match(upiRefRegex);
  if (matchUpiRef && matchUpiRef[1]) {
    return {
      referenceNumber: matchUpiRef[1].trim(),
      confidence: 'high',
      type: 'UPI_REF',
    };
  }

  // 2. Transaction ID (e.g., "Txn ID: T260817204512390", "Transaction ID: 423987123456")
  const txnIdRegex = /(?:Txn\s+ID|Transaction\s+ID|Order\s+ID|Payment\s+ID)\s*[:=-]?\s*([A-Za-z0-9\-]{6,30})/i;
  const matchTxnId = text.match(txnIdRegex);
  if (matchTxnId && matchTxnId[1]) {
    return {
      referenceNumber: matchTxnId[1].trim(),
      confidence: 'high',
      type: 'TXN_ID',
    };
  }

  // 3. General Reference Number (e.g., "Ref No: 423987123456", "UPI Ref: REC-90823")
  const refNoRegex = /\b(?:Ref\s+No|Reference(?:\s+No|\s+Number)?|Ref)\s*[:=-]?\s*([A-Za-z0-9\-]{6,25})/i;
  const matchRefNo = text.match(refNoRegex);
  if (matchRefNo && matchRefNo[1] && !isPhoneLike(matchRefNo[1])) {
    return {
      referenceNumber: matchRefNo[1].trim(),
      confidence: 'high',
      type: 'REF_NO',
    };
  }

  // 4. Standalone 12-digit Indian UPI RRN (Retrieval Reference Number) if labeled with "RRN" or "No."
  const rrnRegex = /\b(?:RRN|No\.?)\s*[:=-]?\s*([0-9]{12})\b/i;
  const matchRrn = text.match(rrnRegex);
  if (matchRrn && matchRrn[1]) {
    return {
      referenceNumber: matchRrn[1].trim(),
      confidence: 'high',
      type: 'UTR',
    };
  }

  // 5. A phone-like number under a reference label is explicitly NOT a
  // reference — surface it as low-confidence unknown rather than a
  // confidently wrong UTR.
  const phoneRefRegex = /\b(?:Ref\s+No|Reference(?:\s+No|\s+Number)?|Ref|RRN|No\.?|UTR)\s*[:=-]?\s*([6-9]\d{9})\b/i;
  const matchPhoneRef = text.match(phoneRefRegex);
  if (matchPhoneRef && matchPhoneRef[1]) {
    return {
      referenceNumber: matchPhoneRef[1].trim(),
      confidence: 'low',
      type: 'REF_NO',
    };
  }

  return { confidence: 'unknown' };
}
