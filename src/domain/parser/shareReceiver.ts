import { TransactionParser } from './transactionParser';
import { SharedPaymentInput, ParsedTransaction, ConfidenceLevel } from './types';
import { reasonDirection } from '../direction/directionReasoner';
import { TransactionRepository } from '../../database/repositories/TransactionRepository';
import { useReviewStore } from '../../store/useReviewStore';
import { useToastStore } from '../../store/useToastStore';
import { ExtractedTransaction } from '../../types';
import { OcrService } from '../ocr/ocrService';
import { getNativePlugin, isAndroidNativeReady } from '../../native/nativeBridge';
import { en } from '../../i18n/en';
import { useNavigationStore } from '../../navigation/navigationStore';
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

  // 3. Prepare normalized ExtractedTransaction for ReviewModal.
  // Direction comes from the SINGLE authoritative reasoner; unknown forces
  // the Review confirmation card via receiptMeta.directionEvidence.
  const directionEv = reasonDirection(parsed.rawText);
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
    receiptMeta: {
      sourceType: 'document',
      transferSuspected: directionEv.direction === 'transfer' || undefined,
      directionEvidence: {
        direction: directionEv.direction,
        confidence: directionEv.confidence,
        evidence: directionEv.evidence,
        needsConfirmation: directionEv.needsConfirmation,
      },
    },
  };

  // 4. Open review: capture root owns the flow, review sheet renders from the store.
  useNavigationStore.getState().goRoot('capture');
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
    useNavigationStore.getState().goRoot('capture');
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
    useNavigationStore.getState().goRoot('capture');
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
        void processSharedPayment({
          rawText: fullText,
          contentType: 'text/plain',
          receivedAt: Date.now(),
          sourceApplication: 'Android Share Target',
        }).then(
          (result) => {
            if (!result.success && result.error) {
              useToastStore.getState().showToast(result.error, { type: 'error', duration: 6000 });
            }
          },
          (e) => {
            if (import.meta.env.DEV) console.warn('URL share processing failed:', e);
            useToastStore.getState().showToast('Could not process that shared text.', { type: 'error', duration: 5000 });
          }
        );
      }
    } catch (e) {
      if (import.meta.env.DEV) console.warn('Error reading share URL params:', e);
      useToastStore.getState().showToast('Could not read the shared content. Please try sharing again.', { type: 'error', duration: 5000 });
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
    }).then(
      (result) => {
        if (!result.success && result.error) {
          // Parse failures must be visible to the user, never silent.
          useToastStore.getState().showToast(result.error, { type: 'error', duration: 6000 });
        }
      },
      (e) => {
        if (import.meta.env.DEV) console.warn('Bridge share processing failed:', e);
        useToastStore.getState().showToast('Could not process that shared text.', { type: 'error', duration: 5000 });
      }
    );
  };

  // Expose image-share bridge: native side forwards shared image content URIs
  (window as unknown as { __handleAndroidShareImage?: (uri: string) => void }).__handleAndroidShareImage = (
    uri: string
  ) => {
    void processSharedReceiptImage(uri).catch((e) => {
      if (import.meta.env.DEV) console.warn('Shared image processing failed:', e);
      useToastStore.getState().showToast('Could not process that image. Please try again or enter it manually.', { type: 'error', duration: 6000 });
    });
  };

  // Expose PDF-share bridge: native side forwards shared PDF content URIs
  // (bank statements, invoices) into the document pipeline.
  (window as unknown as { __handleAndroidSharePdf?: (uri: string) => void }).__handleAndroidSharePdf = (
    uri: string
  ) => {
    void processSharedPdf(uri).catch((e) => {
      if (import.meta.env.DEV) console.warn('Shared PDF processing failed:', e);
      useToastStore.getState().showToast('Could not process that PDF. Please try again or import it from Capture.', { type: 'error', duration: 6000 });
    });
  };

  // Native warm starts only signal that work is available. The queue is then
  // drained through Capacitor, exactly like cold starts, so an item cannot be
  // injected and consumed a second time during a WebView readiness race.
  (window as unknown as { __nyvessaPendingSharesAvailable?: () => void }).__nyvessaPendingSharesAvailable = () => {
    void consumeNativePendingIntents().catch((e) => {
      if (import.meta.env.DEV) console.warn('Share drain failed:', e);
    });
  };

  // Message event listener for Web Share Target from Service Worker or iframe
  // Origin-checked: only same-origin share payloads are accepted.
  const messageHandler = (event: MessageEvent) => {
    try {
      if (event.origin !== window.location.origin) return;
    } catch {
      return;
    }
    if (
      event &&
      event.data &&
      typeof event.data === 'object' &&
      event.data.type === 'SHARED_INTENT_PAYLOAD' &&
      event.data.text
    ) {
      void processSharedPayment({
        rawText: event.data.text,
        contentType: 'text/plain',
        receivedAt: Date.now(),
        sourceApplication: event.data.source || 'Web Share Target',
      }).then(
        (result) => {
          if (!result.success && result.error) {
            useToastStore.getState().showToast(result.error, { type: 'error', duration: 6000 });
          }
        },
        (e) => {
          if (import.meta.env.DEV) console.warn('Message share processing failed:', e);
          useToastStore.getState().showToast('Could not process that shared text.', { type: 'error', duration: 5000 });
        }
      );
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
/**
 * Drain mutex: warm-start push, cold-start pull, URL intents and bridge
 * calls can overlap (e.g. two rapid shares). The native queue itself is
 * atomic, but without a JS-side guard two concurrent drains interleave
 * toasts/review state and can open duplicate Review sheets.
 */
let drainInFlight: Promise<void> | null = null;

export async function consumeNativePendingIntents(): Promise<void> {
  if (drainInFlight) {
    // A drain is already running; chain onto it, then re-drain once in case
    // new shares arrived after its consumePendingShares() call.
    try {
      await drainInFlight;
    } catch {
      // The running drain reports its own errors.
    }
    // Re-drain exactly once to pick up anything queued during the first drain.
    // Loop in drainPendingIntents covers further arrivals.
    if (!drainInFlight) {
      await consumeNativePendingIntents();
    }
    return;
  }
  drainInFlight = drainLoop();
  try {
    await drainInFlight;
  } finally {
    drainInFlight = null;
  }
}

async function drainLoop(): Promise<void> {
  // Loop so rapid double-shares arriving mid-drain are not stranded in the
  // native queue with no further trigger until next share/restart.
  for (let i = 0; i < 4; i++) {
    const more = await drainPendingIntents();
    if (!more) break;
  }
}

async function drainPendingIntents(): Promise<boolean> {
  const native = getNativePlugin();
  if (!native || !isAndroidNativeReady()) return false;

  try {
    const queue = await native.consumePendingShares?.();
    const dropped = queue?.dropped ?? 0;
    if (dropped > 0) {
      useToastStore.getState().showToast(
        `Only part of that share could be queued (${dropped} item${dropped === 1 ? '' : 's'} dropped). Please share the rest separately.`,
        { type: 'warning', duration: 7000 }
      );
    }
    const pendingItems = queue?.shares;
    if (pendingItems?.length) {
      const total = pendingItems.length;
      let done = 0;
      // Image-with-caption SENDs arrive as text+stream pairs: collapse them
      // into a single media item so one user action cannot open 2 reviews.
      const collapsed: typeof pendingItems = [];
      for (const it of pendingItems) {
        const prev = collapsed[collapsed.length - 1];
        if (
          prev && it.kind === 'text' && it.text && it.text.trim().length < 300 &&
          (prev.kind === 'image' || prev.kind === 'pdf')
        ) {
          // Caption text adjacent to media: attach as context, skip separate review.
          (prev as unknown as { caption?: string }).caption = it.text;
          continue;
        }
        if (
          prev && prev.kind === 'text' && (it.kind === 'image' || it.kind === 'pdf') &&
          prev.text && prev.text.trim().length < 300 && collapsed.length >= 1
        ) {
          (it as unknown as { caption?: string }).caption = prev.text;
          collapsed[collapsed.length - 1] = it;
          continue;
        }
        collapsed.push(it);
      }
      const effTotal = collapsed.length;
      for (const item of collapsed) {
        // Per-item isolation: one bad item must never abort the rest of the batch.
        try {
          const counter = effTotal > 1 ? ` (${done + 1} of ${effTotal})` : '';
          if ((item.kind === 'pdf' || (item.kind === 'file' && item.uri && /\.pdf(\?|$)/i.test(item.uri))) && item.uri) {
            useShareImportStore.getState().begin('Shared PDF', `Reading the document on this device…${counter}`);
            await processSharedPdf(item.uri);
          } else if (item.kind === 'image' && item.uri) {
            useShareImportStore.getState().begin('Shared image', `Reading your payment screenshot on this device…${counter}`);
            await processSharedReceiptImage(item.uri);
          } else if (item.kind === 'text' && item.text) {
            useShareImportStore.getState().begin('Shared payment text', `Reading the payment details…${counter}`);
            const result = await processSharedPayment({ rawText: item.text, contentType: 'text/plain', receivedAt: Date.now(), sourceApplication: 'Android Native Share Sheet' });
            if (!result.success && result.error) {
              useShareImportStore.getState().fail(result.error);
              useToastStore.getState().showToast(result.error, { type: 'error', duration: 6000 });
            } else {
              const q = useReviewStore.getState().queuedCount;
              useShareImportStore.getState().succeed(
                q > 0 ? `Payment details are ready to review (${q + 1} queued).` : 'Payment details are ready to review.'
              );
            }
          } else if (item.kind === 'file' && item.uri) {
            // Unknown file: re-inspect MIME before rejecting (file managers
            // often send null intent types for PDFs).
            let routed = false;
            try {
              const insp = await native.inspectUri?.({ uri: item.uri });
              const mime = (insp?.mime || item.mime || '').toLowerCase();
              const name = (insp?.name || '').toLowerCase();
              if (mime.includes('pdf') || name.endsWith('.pdf')) {
                useShareImportStore.getState().begin('Shared PDF', `Reading the document on this device…${counter}`);
                await processSharedPdf(item.uri);
                routed = true;
              } else if (mime.startsWith('image/')) {
                useShareImportStore.getState().begin('Shared image', `Reading your payment screenshot on this device…${counter}`);
                await processSharedReceiptImage(item.uri);
                routed = true;
              }
            } catch { /* fall through to unsupported */ }
            if (!routed) {
              useShareImportStore.getState().fail('This shared file type is not supported. Share an image, PDF, or payment text instead.');
              useToastStore.getState().showToast('This shared file type is not supported. Share an image, PDF, or payment text instead.', { type: 'error', duration: 6000 });
            }
          } else if (item.uri) {
            useShareImportStore.getState().fail('This shared file type is not supported. Share an image, PDF, or payment text instead.');
            useToastStore.getState().showToast('This shared file type is not supported. Share an image, PDF, or payment text instead.', { type: 'error', duration: 6000 });
          } else {
            useShareImportStore.getState().fail('The shared content was empty. Please try sharing again.');
          }
        } catch (e) {
          if (import.meta.env.DEV) console.warn('Shared item processing failed:', e);
          useShareImportStore.getState().fail('One shared item could not be processed. The rest were handled.');
          useToastStore.getState().showToast('One shared item could not be processed. The rest were handled.', { type: 'error', duration: 5000 });
        } finally {
          done += 1;
        }
      }
      // Signal loop-drain: if collapsed batch was non-empty, check once more.
      try {
        const recheck = await native.consumePendingShares?.();
        if (recheck?.shares?.length) {
          // Push back is not available; process recursively (bounded by drainLoop).
          // Store for next loop iteration by returning true.
          // Simplest: process them now inline is complex — return true so
          // drainLoop runs again and consumes them.
          try {
            const oauth = await native.consumePendingOAuthRedirect();
            if (oauth?.uri) {
              const handler = (window as unknown as { __handleNyvessaOAuthRedirect?: (raw: string) => void })
                .__handleNyvessaOAuthRedirect;
              if (typeof handler === 'function') handler(oauth.uri);
            }
          } catch { /* best-effort */ }
          return true;
        }
      } catch { /* best-effort */ }
    } else {
      const pending = await native.consumePendingShare();
      if (pending?.pdfUri) {
        await processSharedPdf(pending.pdfUri).catch((e) => {
          if (import.meta.env.DEV) console.warn('Shared PDF processing failed:', e);
          useToastStore.getState().showToast('Could not process that PDF. Please try again.', { type: 'error', duration: 6000 });
        });
      } else if (pending?.imageUri) {
        await processSharedReceiptImage(pending.imageUri).catch((e) => {
          if (import.meta.env.DEV) console.warn('Shared image processing failed:', e);
          useToastStore.getState().showToast('Could not process that image. Please try again.', { type: 'error', duration: 6000 });
        });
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
      } else if (pending?.fileUri) {
        const msg = 'This shared file type is not supported. Share an image, PDF, or payment text instead.';
        useShareImportStore.getState().fail(msg);
        useToastStore.getState().showToast(msg, { type: 'error', duration: 6000 });
      } else if (pending?.empty) {
        useShareImportStore.getState().fail('The shared content was empty. Please try sharing again.');
      }
    }
  } catch (e) {
    // Drain failures must be visible — a share the user explicitly sent
    // must never vanish silently.
    if (import.meta.env.DEV) console.warn('Share queue drain failed:', e);
    useToastStore.getState().showToast('Could not read the shared content. Please try sharing again.', { type: 'error', duration: 5000 });
    return false;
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
  return false;
}
