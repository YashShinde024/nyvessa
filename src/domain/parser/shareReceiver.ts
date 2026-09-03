import { TransactionParser } from './transactionParser';
import { SharedPaymentInput, ParsedTransaction, ConfidenceLevel } from './types';
import { TransactionRepository } from '../../database/repositories/TransactionRepository';
import { useReviewStore } from '../../store/useReviewStore';
import { useToastStore } from '../../store/useToastStore';
import { ExtractedTransaction } from '../../types';
import { OcrService } from '../ocr/ocrService';
import { getNativePlugin, isAndroidNativeReady } from '../../native/nativeBridge';
import { en } from '../../i18n/en';
import { useAppStore } from '../../store/useAppStore';
import { useShareImportStore } from '../../store/useShareImportStore';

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
      error: en.shareNothingReceived,
    };
  }

  // 1. Parse using modular pipeline
  const parsed = await TransactionParser.parse(input);

  if (!parsed || parsed.amount <= 0) {
    return {
      success: false,
      parsedTransaction: parsed,
      isDuplicate: false,
      error: en.shareParseFailed,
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
  useAppStore.getState().setActiveTab('capture');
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
 * Handles an image shared from another Android app (e.g. a UPI payment
 * screenshot from Google Pay / PhonePe / Paytm). Routes the content URI
 * through the native URI-transport document pipeline: classification decides
 * receipt-review vs statement preview; on-device only.
 */
async function processSharedReceiptImage(uri: string): Promise<void> {
  const importState = useShareImportStore.getState();
  importState.begin('Shared image', 'Reading your payment screenshot on this device…');
  if (!uri || !uri.startsWith('content://')) {
    importState.fail(uri ? en.shareImageUnreadable : en.shareNothingReceived);
    useToastStore.getState().showToast(
      uri ? en.shareImageUnreadable : en.shareNothingReceived,
      { type: 'error', duration: 5000 }
    );
    return;
  }
  const { showToast } = useToastStore.getState();
  showToast(en.scanningSharedImage, { type: 'info', duration: 2500 });

  const { DocumentScannerService } = await import('../document/documentScanner');
  const result = await DocumentScannerService.scan(uri, { sourceName: 'Shared image' });

  if (result.kind === 'receipt_like') {
    importState.succeed('Transaction details were extracted. Review them before saving.');
    showToast(en.receiptExtracted, { type: 'success' });
  } else if (result.kind === 'statement') {
    useAppStore.getState().setActiveTab('capture');
    importState.succeed(`${result.summary.totalFound} transactions found. Opening the import review.`);
    showToast(`Found ${result.summary.totalFound} transactions — open Capture to review the import`, { type: 'success', duration: 6000 });
    const { useStatementImportRequestStore } = await import('../../store/useStatementImportRequestStore');
    useStatementImportRequestStore.getState().request(result.parseResult);
  } else {
    importState.fail(result.error.message || "Couldn't read the shared image. Check that NYVESSA can access the shared file and try again.");
    showToast(result.error.message || "Couldn't read the shared image", { type: 'error', duration: 6000 });
  }
}

/**
 * Handles a PDF shared from another Android app (bank statement / invoice).
 * Runs the document pipeline: text-first extraction, page-by-page OCR for
 * scanned pages, statement preview via the import-request store.
 */
async function processSharedPdf(uri: string): Promise<void> {
  const importState = useShareImportStore.getState();
  importState.begin('Shared PDF', 'Reading the document on this device…');
  if (!uri || !uri.startsWith('content://')) {
    importState.fail(en.shareImageUnreadable);
    useToastStore.getState().showToast(en.shareImageUnreadable, { type: 'error', duration: 5000 });
    return;
  }
  const { showToast } = useToastStore.getState();
  showToast('Reading shared PDF on-device...', { type: 'info', duration: 2500 });

  const { DocumentScannerService } = await import('../document/documentScanner');
  const result = await DocumentScannerService.scan(uri, { sourceName: 'Shared PDF' });

  if (result.kind === 'statement') {
    useAppStore.getState().setActiveTab('capture');
    importState.succeed(`${result.summary.totalFound} transactions found. Opening the import review.`);
    showToast(`Found ${result.summary.totalFound} transactions — open Capture to review the import`, { type: 'success', duration: 6000 });
    const { useStatementImportRequestStore } = await import('../../store/useStatementImportRequestStore');
    useStatementImportRequestStore.getState().request(result.parseResult);
  } else if (result.kind === 'receipt_like') {
    importState.succeed('Transaction details were extracted. Review them before saving.');
    showToast(en.receiptExtracted, { type: 'success' });
  } else {
    importState.fail(result.error.message || "Couldn't read the shared PDF. Try another PDF or export it again.");
    showToast(result.error.message || "Couldn't read the shared PDF", { type: 'error', duration: 6000 });
  }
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
    void processSharedPayment({
      rawText,
      contentType: 'text/plain',
      receivedAt: Date.now(),
      sourceApplication: sourceApp || 'Android Native Share Sheet',
    }).then((result) => {
      if (!result.success && result.error) {
        // Parse failures must be visible to the user, never silent.
        useToastStore.getState().showToast(result.error, { type: 'error', duration: 6000 });
      }
    });
  };

  // Expose image-share bridge: native side forwards shared image content URIs
  (window as unknown as { __handleAndroidShareImage?: (uri: string) => void }).__handleAndroidShareImage = (
    uri: string
  ) => {
    void processSharedReceiptImage(uri);
  };

  // Expose PDF-share bridge: native side forwards shared PDF content URIs
  // (bank statements, invoices) into the document pipeline.
  (window as unknown as { __handleAndroidSharePdf?: (uri: string) => void }).__handleAndroidSharePdf = (
    uri: string
  ) => {
    void processSharedPdf(uri);
  };

  // Native warm starts only signal that work is available. The queue is then
  // drained through Capacitor, exactly like cold starts, so an item cannot be
  // injected and consumed a second time during a WebView readiness race.
  (window as unknown as { __nyvessaPendingSharesAvailable?: () => void }).__nyvessaPendingSharesAvailable = () => {
    void consumeNativePendingIntents();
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

/**
 * Cold-start intent handoff: MainActivity queues ACTION_SEND payloads and
 * OAuth deep links natively (no timing dependency on page load). Called once
 * AFTER the bridge handlers and the OAuth handler are installed so anything
 * queued while the WebView was loading is processed exactly once.
 */
export async function consumeNativePendingIntents(): Promise<void> {
  const native = getNativePlugin();
  if (!native || !isAndroidNativeReady()) return;

  try {
    const queue = await native.consumePendingShares?.();
    const pendingItems = queue?.shares;
    if (pendingItems?.length) {
      for (const item of pendingItems) {
        if (item.kind === 'pdf' && item.uri) await processSharedPdf(item.uri);
        else if (item.kind === 'image' && item.uri) await processSharedReceiptImage(item.uri);
        else if (item.kind === 'text' && item.text) {
          useShareImportStore.getState().begin('Shared payment text', 'Reading the payment details…');
          const result = await processSharedPayment({ rawText: item.text, contentType: 'text/plain', receivedAt: Date.now(), sourceApplication: 'Android Native Share Sheet' });
          if (!result.success && result.error) {
            useShareImportStore.getState().fail(result.error);
            useToastStore.getState().showToast(result.error, { type: 'error', duration: 6000 });
          } else useShareImportStore.getState().succeed('Payment details are ready to review.');
        } else if (item.uri) {
          useShareImportStore.getState().fail('This shared file type is not supported. Share an image, PDF, or payment text instead.');
        }
      }
    } else {
      const pending = await native.consumePendingShare();
      if (pending?.pdfUri) {
        await processSharedPdf(pending.pdfUri);
      } else if (pending?.imageUri) {
        await processSharedReceiptImage(pending.imageUri);
      } else if (pending?.text) {
      useShareImportStore.getState().begin('Shared payment text', 'Reading the payment details…');
      const result = await processSharedPayment({
        rawText: pending.text,
        contentType: 'text/plain',
        receivedAt: Date.now(),
        sourceApplication: 'Android Native Share Sheet',
      });
      if (!result.success && result.error) {
        useShareImportStore.getState().fail(result.error);
        useToastStore.getState().showToast(result.error, { type: 'error', duration: 6000 });
      } else if (result.success) useShareImportStore.getState().succeed('Payment details are ready to review.');
      }
    }
  } catch {
    // Pull is best-effort; the warm-start push path still exists.
  }

  try {
    const oauth = await native.consumePendingOAuthRedirect();
    if (oauth?.uri) {
      const handler = (window as unknown as { __handleNyvessaOAuthRedirect?: (raw: string) => void })
        .__handleNyvessaOAuthRedirect;
      if (typeof handler === 'function') {
        handler(oauth.uri);
      }
    }
  } catch {
    // Pull is best-effort.
  }
}
