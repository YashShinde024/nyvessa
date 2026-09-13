/**
 * Shared receipt finalization: parse -> categorize -> duplicate check ->
 * Review store. Used by the legacy OcrService AND the new document pipeline
 * so behaviour cannot diverge (single source of truth for the review handoff).
 */

import { detectTransferSignal } from '../ocr/receiptParser';
import { ledgerFallback } from '../direction/directionReasoner';
import { fuseParsedAcrossEngines } from '../ocr/hybridRouter';
import {
  detectRegions,
  locateFieldRegion,
  reasonDirectionWithRegions,
  type FinancialRegion,
} from '../ocr/regionPipeline';
import type { SpatialLine } from '../ocr/regions';
import { suggestCategoryForMerchant } from '../parser/categorySuggester';
import { localDateISO, localTimeHM } from '../../utils/dates';
import { parseRupeesToPaise } from '../../utils/money';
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

    // Region-first provenance: where did each winning value live on screen?
    // Spatial evidence only — values and confidences stay exactly as parsed.
    const regionPlan =
      input.docLines && input.docLines.length > 0 ? detectRegions(input.docLines) : null;
    const fieldRegions: Partial<Record<'amount' | 'merchant' | 'date' | 'reference' | 'payment', FinancialRegion>> = {};
    const fieldBoundingBoxes: Partial<Record<'amount' | 'merchant' | 'date' | 'reference' | 'payment', { x0: number; y0: number; x1: number; y1: number }>> = {};
    if (regionPlan) {
      const locate = (v: unknown) => {
        if (typeof v !== 'string' && typeof v !== 'number') return undefined;
        return locateFieldRegion(regionPlan, String(v), input.docLines);
      };
      const rAmount = receipt.total.value !== undefined ? locate(receipt.total.value.toFixed(2)) ?? locate(String(receipt.total.value)) : undefined;
      if (rAmount) {
        fieldRegions.amount = rAmount.region;
        if (rAmount.box) fieldBoundingBoxes.amount = rAmount.box;
      }
      const rMerchant = receipt.merchant.value ? locate(receipt.merchant.value) : undefined;
      if (rMerchant) {
        fieldRegions.merchant = rMerchant.region;
        if (rMerchant.box) fieldBoundingBoxes.merchant = rMerchant.box;
      }
      const rDate = receipt.date.value ? locate(receipt.date.value) : undefined;
      if (rDate) {
        fieldRegions.date = rDate.region;
        if (rDate.box) fieldBoundingBoxes.date = rDate.box;
      }
      const rRef = receipt.referenceNumber.value ? locate(receipt.referenceNumber.value) : undefined;
      if (rRef) {
        fieldRegions.reference = rRef.region;
        if (rRef.box) fieldBoundingBoxes.reference = rRef.box;
      }
      const rPay = receipt.paymentMethod.value ? locate(receipt.paymentMethod.value) : undefined;
      if (rPay) {
        fieldRegions.payment = rPay.region;
        if (rPay.box) fieldBoundingBoxes.payment = rPay.box;
      }
    }

    // Region-weighted direction over the FULL fused evidence set: actor
    // evidence in counterparty/status regions decides; generic words
    // elsewhere can never flip it. Same canonical reasoner, better order.
    let directionEv = fused.direction;
    if (regionPlan) {
      const combined = [input.rawText, ...(input.altTexts || []).map((a) => a.text)]
        .filter((t) => t && t.trim().length > 0)
        .join('\n');
      const regional = reasonDirectionWithRegions(combined, regionPlan);
      // Adopt the regional verdict when it is decisive or MORE uncertain —
      // uncertainty must never be downgraded by evidence order alone.
      if (
        (!regional.needsConfirmation && regional.direction !== 'unknown') ||
        (regional.needsConfirmation && !directionEv.needsConfirmation)
      ) {
        directionEv = regional;
        if (regional.needsConfirmation) fused.needsCloserCheck = true;
      }
    }

    // Paise-first boundary: strict decimal parse, never float `value * 100`.
    const totalPaise =
      receipt.total.value === undefined ? null : parseRupeesToPaise(receipt.total.value);
    if (receipt.total.value === undefined || receipt.total.value <= 0 || totalPaise === null || totalPaise <= 0) {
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
    const ledgerType = directionEv.direction === 'unknown' ? ledgerFallback(directionEv) : directionEv.direction === 'transfer' ? 'transfer' : directionEv.direction;

    const now = new Date();
    const extractedTx: ExtractedTransaction = {      amount: receipt.total.value,
      amountPaise: totalPaise,
      merchant: receipt.merchant.value || '',
      // Payment screenshot semantics use explicit actor evidence. Generic
      // success alone → unknown → Review must confirm before any ledger write.
      type: ledgerType,
      suggestedCategoryId: category.categoryId,
      suggestedSubcategoryId: category.subcategoryId,
      paymentMethod: receipt.paymentMethod.value || 'Other',
      date: receipt.date.value || localDateISO(now),
      time:
        receipt.time.value ||
        localTimeHM(now),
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
        // Region provenance for review ("Spotted in the amount area").
        // Spatial hints only — never engine names, never raw boxes.
        fieldRegions: Object.keys(fieldRegions).length > 0 ? fieldRegions : undefined,
        fieldBoundingBoxes: Object.keys(fieldBoundingBoxes).length > 0 ? fieldBoundingBoxes : undefined,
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
