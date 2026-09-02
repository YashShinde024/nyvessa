import { TransactionType } from '../../types';
import { ConfidenceLevel } from './types';

export interface TypeDetectionResult {
  type: TransactionType;
  confidence: ConfidenceLevel;
}

/**
 * Detects whether a shared UPI text represents an expense, income/received amount, or self-transfer.
 */
export function detectTransactionType(text: string): TypeDetectionResult {
  if (!text) {
    return { type: 'expense', confidence: 'unknown' };
  }

  const lower = text.toLowerCase();

  // Self Transfer / Account Transfer
  if (
    lower.includes('self transfer') ||
    lower.includes('transferred to self') ||
    lower.includes('moved to own account') ||
    lower.includes('transfer to own a/c')
  ) {
    return { type: 'transfer', confidence: 'high' };
  }

  // Income / Received. The amount may sit between the verb and "from"
  // ("Received ₹85,000.00 from Acme Corp"), so the pattern must tolerate
  // digits, currency tokens, commas and decimal points in between.
  if (
    /\breceived\b[^.]{0,60}?\bfrom\b/i.test(text) ||
    /\breceived\b[^f]{0,80}?\bfrom\b/i.test(text) ||
    lower.includes('credited to') ||
    lower.includes('has been credited') ||
    lower.includes('money added') ||
    lower.includes('salary credited') ||
    lower.includes('refund received') ||
    lower.includes('cashback received')
  ) {
    return { type: 'income', confidence: 'high' };
  }

  // Expense / Paid / Debited (Default for most UPI transactions)
  if (
    lower.includes('paid to') ||
    lower.includes('payment to') ||
    lower.includes('sent to') ||
    lower.includes('debited from') ||
    lower.includes('has been debited') ||
    lower.includes('paid ₹') ||
    lower.includes('payment of') ||
    lower.includes('spent')
  ) {
    return { type: 'expense', confidence: 'high' };
  }

  // Fallback: Default to expense with medium confidence
  return { type: 'expense', confidence: 'medium' };
}
