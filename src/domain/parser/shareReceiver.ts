import { TransactionParser } from './transactionParser';
import { SharedPaymentInput, ParsedTransaction, ConfidenceLevel } from './types';
import { TransactionRepository } from '../../database/repositories/TransactionRepository';
import { useReviewStore } from '../../store/useReviewStore';
import { ExtractedTransaction } from '../../types';

function confidenceLevelToNumber(level: ConfidenceLevel): number {
  switch (level) {
    case 'high':
      return 0.9;
    case 'medium':
      return 0.65;
    case 'low':
      return 0.35;
    default:
      return 0;
  }
}

export interface ProcessShareResult {
  success: boolean;
  parsedTransaction: ParsedTransaction | null;
  extractedTransaction?: ExtractedTransaction | null;
  isDuplicate: boolean;
  duplicateMessage?: string;
  error?: string;
}

/**
 * Core Share Receiver handler: receives raw shared content, validates,
 * parses with TransactionParser, checks for duplicate records in SQLite,
 * and passes the candidate transaction to the Review modal.
 */
export async function processSharedPayment(
  input: SharedPaymentInput | string
): Promise<ProcessShareResult> {
  const rawText = typeof input === 'string' ? input : input.rawText;

  if (!rawText || !rawText.trim()) {
    return {
      success: false,
      parsedTransaction: null,
      isDuplicate: false,
      error: 'No shared payment text received',
    };
  }

  // 1. Parse using modular pipeline
  const parsed = await TransactionParser.parse(input);

  if (!parsed || parsed.amount <= 0) {
    return {
      success: false,
      parsedTransaction: parsed,
      isDuplicate: false,
      error: 'Could not detect a valid transaction amount from the shared content.',
    };
  }

  // 2. Check for duplicate against SQLite
  const existing = await TransactionRepository.findPossibleDuplicate({
    referenceNumber: parsed.referenceNumber,
    amountPaise: parsed.amountPaise,
    merchant: parsed.merchant,
    date: parsed.date,
  });

  const isDuplicate = !!existing;
  let duplicateMessage: string | undefined;

  if (existing) {
    if (parsed.referenceNumber && existing.referenceNumber === parsed.referenceNumber) {
      duplicateMessage = `A transaction with Reference ${parsed.referenceNumber} already exists (${existing.merchant}, ₹${existing.amount}).`;
    } else {
      duplicateMessage = `A transaction of ₹${existing.amount} at ${existing.merchant} on ${existing.date} already exists.`;
    }
  }

  // 3. Prepare normalized ExtractedTransaction for ReviewModal
  const extractedTx: ExtractedTransaction = {
    amount: parsed.amount,
    amountPaise: parsed.amountPaise,
    merchant: parsed.merchant,
    type: parsed.type,
    suggestedCategoryId: parsed.suggestedCategoryId,
    suggestedSubcategoryId: parsed.suggestedSubcategoryId,
    paymentMethod: parsed.paymentMethod,
    date: parsed.date,
    time: parsed.time,
    isDateDetected: parsed.isDateDetected,
    isTimeDetected: parsed.isTimeDetected,
    referenceNumber: parsed.referenceNumber,
    upiId: parsed.upiId,
    paymentApp: parsed.paymentApp,
    bank: parsed.bank,
    accountNumberMask: parsed.accountNumberMask,
    appSource: parsed.paymentApp || 'UPI Share',
    confidence: parsed.confidence.overall,
    confidenceDetails: {
      amount: confidenceLevelToNumber(parsed.confidence.amount),
      merchant: confidenceLevelToNumber(parsed.confidence.merchant),
      date: confidenceLevelToNumber(parsed.confidence.date),
      time: confidenceLevelToNumber(parsed.confidence.time),
      payment: 0.7,
      reference: confidenceLevelToNumber(parsed.confidence.reference),
    },
    rawText: parsed.rawText,
    isDuplicate,
    duplicateOfId: existing?.id,
  };

  // 4. Open Review Modal
  useReviewStore.getState().setPendingTransaction(extractedTx);

  return {
    success: true,
    parsedTransaction: parsed,
    extractedTransaction: extractedTx,
    isDuplicate,
    duplicateMessage,
  };
}

/**
 * Initializes listeners for Web Share Target, URL intent query parameters,
 * and Android webview bridge calls.
 */
export function initShareIntentListener(): () => void {
  if (typeof window === 'undefined') return () => {};

  // Check URL parameters for shared intent payload (?share_text=..., ?text=..., ?title=...)
  const handleUrlShareIntent = () => {
    try {
      const url = new URL(window.location.href);
      const shareText =
        url.searchParams.get('share_text') ||
        url.searchParams.get('text') ||
        url.searchParams.get('body');

      const title = url.searchParams.get('title') || url.searchParams.get('subject');

      if (shareText || title) {
        const fullText = [title, shareText].filter(Boolean).join('\n');
        // Clean URL to prevent re-triggering on page refresh
        window.history.replaceState({}, document.title, window.location.pathname);
        processSharedPayment({
          rawText: fullText,
          contentType: 'text/plain',
          receivedAt: Date.now(),
          sourceApplication: 'Android Share Target',
        });
      }
    } catch (e) {
      console.warn('Error reading share URL params:', e);
    }
  };

  // Run on initial load
  handleUrlShareIntent();

  // Expose bridge function for native Android wrapper / WebView injection
  (window as unknown as { __handleAndroidShareIntent?: (rawText: string, sourceApp?: string) => void }).__handleAndroidShareIntent = (
    rawText: string,
    sourceApp?: string
  ) => {
    processSharedPayment({
      rawText,
      contentType: 'text/plain',
      receivedAt: Date.now(),
      sourceApplication: sourceApp || 'Android Native Share Sheet',
    });
  };

  // Message event listener for Web Share Target from Service Worker or iframe
  const messageHandler = (event: MessageEvent) => {
    if (
      event &&
      event.data &&
      typeof event.data === 'object' &&
      event.data.type === 'SHARED_INTENT_PAYLOAD' &&
      event.data.text
    ) {
      processSharedPayment({
        rawText: event.data.text,
        contentType: 'text/plain',
        receivedAt: Date.now(),
        sourceApplication: event.data.source || 'Web Share Target',
      });
    }
  };

  window.addEventListener('message', messageHandler);

  return () => {
    window.removeEventListener('message', messageHandler);
  };
}
