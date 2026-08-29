import { normalizeSharedText } from './normalizer';
import { extractAmount } from './amountExtractor';
import { detectTransactionType } from './typeDetector';
import { extractMerchant } from './merchantExtractor';
import { extractUpiId } from './upiIdExtractor';
import { extractReferenceNumber } from './referenceExtractor';
import { extractDateTime } from './dateTimeExtractor';
import { extractPaymentAppAndBank } from './paymentAppExtractor';
import { suggestCategoryForMerchant } from './categorySuggester';
import { ParsedTransaction, SharedPaymentInput, ConfidenceMetadata } from './types';
import { toPaise } from '../../utils/money';

export class TransactionParser {
  /**
   * Main entrypoint for parsing raw shared text from Android Share sheet or payment app.
   */
  public static async parse(input: SharedPaymentInput | string): Promise<ParsedTransaction | null> {
    const rawText = typeof input === 'string' ? input : input.rawText;
    if (!rawText || !rawText.trim()) {
      return null;
    }

    // Stage 1: Normalize
    const normalizedText = normalizeSharedText(rawText);
    if (!normalizedText) {
      return null;
    }

    // Stage 2: Detect Type
    const typeResult = detectTransactionType(normalizedText);

    // Stage 3: Extract Amount
    const amountResult = extractAmount(normalizedText);

    // Stage 4: Extract Merchant
    const merchantResult = extractMerchant(normalizedText);

    // Stage 5: Extract UPI ID
    const upiResult = extractUpiId(normalizedText);

    // Stage 6: Extract Reference / UTR
    const refResult = extractReferenceNumber(normalizedText);

    // Stage 7: Extract Date & Time
    const dateTimeResult = extractDateTime(normalizedText);

    // Stage 8: Extract Payment App & Bank
    const paymentInfo = extractPaymentAppAndBank(normalizedText);

    // Stage 9: Suggest Category (Deterministic local rules + SQLite)
    const categoryResult = await suggestCategoryForMerchant(merchantResult.merchant);

    // Stage 10: Calculate Overall Confidence
    let overallScore = 0.5;
    if (amountResult.confidence === 'high') overallScore += 0.3;
    if (merchantResult.confidence === 'high') overallScore += 0.15;
    if (refResult.confidence === 'high') overallScore += 0.05;
    overallScore = Math.min(1.0, overallScore);

    const confidence: ConfidenceMetadata = {
      amount: amountResult.confidence,
      merchant: merchantResult.confidence,
      type: typeResult.confidence,
      date: dateTimeResult.confidenceDate,
      time: dateTimeResult.confidenceTime,
      reference: refResult.confidence,
      overall: overallScore,
    };

    return {
      amount: amountResult.amount,
      amountPaise: toPaise(amountResult.amount),
      merchant: merchantResult.merchant,
      type: typeResult.type,
      date: dateTimeResult.date,
      time: dateTimeResult.time,
      isDateDetected: dateTimeResult.isDateDetected,
      isTimeDetected: dateTimeResult.isTimeDetected,
      upiId: upiResult.upiId,
      referenceNumber: refResult.referenceNumber,
      paymentApp: paymentInfo.paymentApp,
      bank: paymentInfo.bank,
      accountNumberMask: paymentInfo.accountNumberMask,
      suggestedCategoryId: categoryResult.categoryId,
      suggestedSubcategoryId: categoryResult.subcategoryId,
      paymentMethod: paymentInfo.paymentMethod,
      confidence,
      source: 'upi_share',
      rawText,
    };
  }
}
