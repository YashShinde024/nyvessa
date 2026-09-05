/**
 * Shared receipt finalization: parse -> categorize -> duplicate check ->
 * Review store. Used by the legacy OcrService AND the new document pipeline
 * so behaviour cannot diverge (single source of truth for the review handoff).
 */

import { detectTransferSignal } from '../ocr/receiptParser';
import { ledgerFallback } from '../direction/directionReasoner';
import { fuseParsedAcrossEngines } from '../ocr/hybridRouter';
import type { SpatialLine } from '../ocr/regions';
import { suggestCategoryForMerchant } from '../parser/categorySuggester';
import { TransactionRepository } from '../../database/repositories/TransactionRepository';
import { useReviewStore } from '../../store/useReviewStore';
import { ExtractedTransaction } from '../../types';

export interface FinalizeReceiptInput {
  rawText: string;
  ocrConfidence: number; // 0..1
  usedDevanagari?: boolean;
  processingMs?: number;
  sourceType: 'receipt' | 'payment_screenshot' | 'document';
  appSource: string;
  documentKind?: string;
  classificationConfidence?: number;
  thumbnailSource?: string | Blob | File | null;
  /** Page-fraction line boxes enabling region-first layout evidence. */
  docLines?: SpatialLine[];
  /**
   * Cross-engine texts for field-level fusion (Paddle entries; the ML Kit
   * winner is `rawText`). Absent on the legacy single-engine path.
   */
  altTexts?: Array<{ engine: string; text: string; confidence: number }>;
  /** Router already flagged weak/agreeing engines: Review highlights fields. */
  needsCloserCheck?: boolean;
  /** On-device fallback engine contributed (UX flag only, never surfaced raw). */
  fallbackUsed?: boolean;
}

export interface FinalizeReceiptOutput {
  success: boolean;
  extracted?: ExtractedTransaction;
  errorCode?: 'no_text' | 'low_confidence' | 'parser_failure';
  error?: string;
  canRetry?: boolean;
}

export async function finalizeReceiptForReview(
  input: FinalizeReceiptInput
): Promise<FinalizeReceiptOutput> {
  try {
    // Single canonical parse: the ML Kit winner plus any cross-engine texts
    // are parsed by the SAME parser and fused field-by-field (amount
    // consensus, merchant agreement, direction evidence priority). No second
    // financial parser exists anywhere in this pipeline.
    const fused = fuseParsedAcrossEngines(
      input.rawText,
      input.ocrConfidence,
      (input.altTexts || [])
        .filter((a) => a && a.text && a.text.trim().length > 0)
        .map((a) => ({ engine: a.engine, text: a.text, confidence: a.confidence ?? 0.5 })),
      input.docLines
    );
    const receipt = fused.receipt;
    const transferSuspected = detectTransferSignal(input.rawText);

    if (receipt.total.value === undefined || receipt.total.value <= 0) {
      return {
        success: false,
        errorCode: receipt.merchant.value || receipt.lines.length > 0 ? 'low_confidence' : 'no_text',
        error:
          receipt.merchant.value || receipt.lines.length > 0
            ? "Couldn't confidently identify the total. Enter the amount manually or retry with a clearer image."
            : "Couldn't read this document. Try a clearer image or enter the details manually.",
        canRetry: true,
      };
    }

    const category = await suggestCategoryForMerchant(receipt.merchant.value || '');

    // Explicit actor/direction reasoning over the fused evidence set.
    // Unknown never auto-saves as a confident direction — Review must
    // confirm (needsConfirmation).
    const directionEv = fused.direction;
    const ledgerType = directionEv.direction === 'unknown' ? ledgerFallback(directionEv) : directionEv.direction === 'transfer' ? 'transfer' : directionEv.direction;

    const now = new Date();
    const extractedTx: ExtractedTransaction = {
      amount: receipt.total.value,
      amountPaise: Math.round(receipt.total.value * 100),
      merchant: receipt.merchant.value || '',
      // Payment screenshot semantics use explicit actor evidence. Generic
      // success alone → unknown → Review must confirm before any ledger write.
      type: ledgerType,
      suggestedCategoryId: category.categoryId,
      suggestedSubcategoryId: category.subcategoryId,
      paymentMethod: receipt.paymentMethod.value || 'Other',
      date: receipt.date.value || now.toISOString().split('T')[0],
      time:
        receipt.time.value ||
        `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
      isDateDetected: receipt.date.value !== undefined,
      isTimeDetected: receipt.time.value !== undefined,
      referenceNumber: receipt.referenceNumber.value,
      upiId: receipt.upiId.value,
      paymentApp: receipt.paymentApp.value,
      appSource: input.appSource,
      confidence: receipt.overallConfidence,
      confidenceDetails: {
        amount: receipt.total.confidence,
        merchant: receipt.merchant.confidence,
        date: receipt.date.confidence,
        time: receipt.time.confidence,
        payment: receipt.paymentMethod.confidence,
        reference: receipt.referenceNumber.confidence,
      },
      rawText: input.rawText,
      imagePreviewUri: undefined,
      receiptMeta: {
        sourceType: input.sourceType,
        subtotal: receipt.subtotal.value,
        tax: receipt.tax.value,
        discount: receipt.discount.value,
        gstin: receipt.gstin.value,
        invoiceNumber: receipt.invoiceNumber.value,
        ocrConfidence: input.ocrConfidence,
        usedDevanagari: input.usedDevanagari,
        processingMs: input.processingMs,
        transferSuspected: transferSuspected || directionEv.direction === 'transfer' || undefined,
        fusedFrom: fused.fusedFrom.length > 1 ? fused.fusedFrom : undefined,
        needsCloserCheck:
          input.needsCloserCheck === true ||
          fused.needsCloserCheck ||
          (input.fallbackUsed === true && receipt.overallConfidence < 0.6) ||
          undefined,
        directionEvidence: {
          direction: directionEv.direction,
          confidence: directionEv.confidence,
          evidence: directionEv.evidence,
          needsConfirmation: directionEv.needsConfirmation,
        },
        // DEV-only diagnostics (never rendered in production UI).
        ...(import.meta.env.DEV
          ? {
              debug: {
                topAmountCandidates: (receipt.total.candidates ?? []).slice(0, 4),
                merchantCandidates: (receipt.merchant as { candidates?: unknown }).candidates ?? null,
                dateCandidates: (receipt.date as { candidates?: unknown }).candidates ?? null,
                hadSpatialEvidence: !!input.docLines && input.docLines.length > 0,
              },
            }
          : {}),
      },
    };

    // Small thumbnail only; the full-res image is never retained in state
    if (input.thumbnailSource) {
      try {
        const { createThumbnail } = await import('../ocr/preprocessor');
        extractedTx.imagePreviewUri = await createThumbnail(input.thumbnailSource, 512, 0.7);
      } catch {
        // Thumbnail is cosmetic; the extraction result stands without it
      }
    }

    const existing = await TransactionRepository.findPossibleDuplicate({
      referenceNumber: receipt.referenceNumber.value,
      amountPaise: extractedTx.amountPaise,
      amount: extractedTx.amount,
      merchant: extractedTx.merchant,
      date: extractedTx.date,
    });

    const isDuplicate = !!existing;
    let duplicateMessage: string | undefined;
    if (existing) {
      if (receipt.referenceNumber.value && existing.referenceNumber === receipt.referenceNumber.value) {
        duplicateMessage = `A transaction with reference ${receipt.referenceNumber.value} already exists (${existing.merchant}, ₹${existing.amount}).`;
      } else if (
        existing.merchant &&
        extractedTx.merchant &&
        existing.merchant.toLowerCase() === extractedTx.merchant.toLowerCase()
      ) {
        duplicateMessage = `₹${existing.amount} at ${existing.merchant} on ${existing.date} is already saved.`;
      } else {
        duplicateMessage = `₹${existing.amount} on ${existing.date} is already saved as "${existing.merchant}".`;
      }
    }
    extractedTx.isDuplicate = isDuplicate;
    extractedTx.duplicateOfId = existing?.id;
    extractedTx.duplicateMessage = duplicateMessage;

    useReviewStore.getState().setPendingTransaction(extractedTx);

    return { success: true, extracted: extractedTx };
  } catch (err) {
    if (import.meta.env.DEV) {
      // eslint-disable-next-line no-console
      console.warn('Receipt finalization failed:', err instanceof Error ? err.message : err);
    }
    return {
      success: false,
      errorCode: 'parser_failure',
      error: "Couldn't process this document. Try again or enter the details manually.",
      canRetry: true,
    };
  }
}
