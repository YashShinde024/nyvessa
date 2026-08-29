import { PaymentMethod, TransactionType } from '../../types';

export interface SharedPaymentInput {
  rawText: string;
  contentType?: 'text/plain' | 'text/uri-list' | 'application/json' | string;
  receivedAt?: number;
  sourceApplication?: string;
  sharedUri?: string;
}

export type ConfidenceLevel = 'high' | 'medium' | 'low' | 'unknown';

export interface ConfidenceMetadata {
  amount: ConfidenceLevel;
  merchant: ConfidenceLevel;
  type: ConfidenceLevel;
  date: ConfidenceLevel;
  time: ConfidenceLevel;
  reference: ConfidenceLevel;
  overall: number; // 0.0 to 1.0
}

export interface ParsedTransaction {
  amount: number; // In Rupees
  amountPaise: number; // In integer Paise
  merchant: string;
  type: TransactionType;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm (24hr)
  isDateDetected: boolean;
  isTimeDetected: boolean;
  upiId?: string;
  referenceNumber?: string;
  paymentApp?: string;
  bank?: string;
  accountNumberMask?: string;
  suggestedCategoryId: string;
  suggestedSubcategoryId?: string;
  paymentMethod: PaymentMethod;
  confidence: ConfidenceMetadata;
  source: 'upi_share';
  rawText: string;
}

export interface DuplicateCheckResult {
  isDuplicate: boolean;
  matchedBy: 'reference_number' | 'similar_details' | 'none';
  existingTransactionId?: string;
  existingTransactionSummary?: string;
}
