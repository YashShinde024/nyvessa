import { TransactionType } from '../../types';
import { ConfidenceLevel } from './types';

export interface TypeDetectionResult {
  type: TransactionType;
  confidence: ConfidenceLevel;
}

/**
 * Detects whether a shared UPI text represents an expense, income/received amount, or self-transfer.
 * Covers English + Hindi (Devanagari) + Hinglish. Never uses bare
 * "payment successful" alone to decide direction.
 */
export function detectTransactionType(text: string): TypeDetectionResult {
  if (!text) {
    return { type: 'expense', confidence: 'unknown' };
  }

  const lower = text.toLowerCase();
  // Hyphen/space-insensitive copy for transfer matching (self-transfer etc.)
  const lowerFlat = lower.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ');

  // Self Transfer / Account Transfer (EN + HI + Hinglish)
  if (
    lowerFlat.includes('self transfer') ||
    lowerFlat.includes('transferred to self') ||
    lowerFlat.includes('moved to own account') ||
    lowerFlat.includes('transfer to own a/c') ||
    lowerFlat.includes('transfer to own account') ||
    lowerFlat.includes('between own accounts') ||
    lowerFlat.includes('moved between accounts') ||
    lowerFlat.includes('own account me transfer') ||
    lowerFlat.includes('apne khate') ||
    lowerFlat.includes('apne account') ||
    text.includes('अपने खाते') ||
    text.includes('स्वयं') ||
    text.includes('खुद के खाते')
  ) {
    return { type: 'transfer', confidence: 'high' };
  }

  // Income / Received (EN + HI + Hinglish). The amount may sit between the
  // verb and "from" ("Received ₹85,000.00 from Acme Corp").
  if (
    /\breceived\b[^.]{0,60}?\bfrom\b/i.test(text) ||
    /\breceived\b[^f]{0,80}?\bfrom\b/i.test(text) ||
    lower.includes('credited to') ||
    lower.includes('has been credited') ||
    lower.includes('credited hua') ||
    lower.includes('credit hua') ||
    lower.includes('money added') ||
    lower.includes('salary credited') ||
    lower.includes('refund received') ||
    lower.includes('cashback received') ||
    lower.includes('cashback') ||
    lower.includes('refund') ||
    lower.includes('paise mile') ||
    lower.includes('paisa mila') ||
    lower.includes('paisa aaya') ||
    lower.includes('receive hua') ||
    lower.includes('credited') ||
    text.includes('प्राप्त') ||
    text.includes('पैसे मिले') ||
    text.includes('प्राप्त हुआ') ||
    text.includes('क्रेडिट')
  ) {
    return { type: 'income', confidence: 'high' };
  }

  // Expense / Paid / Debited (EN + HI + Hinglish). Requires actor evidence.
  // Bare "paid"/"sent"/"payment successful" alone is ambiguous → unknown.
  if (
    lower.includes('paid to') ||
    lower.includes('payment to') ||
    lower.includes('sent to') ||
    lower.includes('money sent') ||
    lower.includes('debited from') ||
    lower.includes('has been debited') ||
    lower.includes('amount debited') ||
    lower.includes('debit hua') ||
    lower.includes('paid ₹') ||
    lower.includes('payment of') ||
    lower.includes('spent') ||
    lower.includes('paisa bheje') ||
    lower.includes('paise bheje') ||
    lower.includes('paise bheja') ||
    lower.includes('paisa bheja') ||
    text.includes('भुगतान') && (lower.includes('paid to') || lower.includes('sent to') || text.includes('भेजा')) ||
    text.includes('भेजा') ||
    text.includes('पैसे भेजे')
  ) {
    return { type: 'expense', confidence: 'high' };
  }

  // Ambiguous: generic success with no actor evidence → unknown, force Review.
  // Never guess income from "payment successful" alone.
  return { type: 'expense', confidence: 'unknown' };
}
