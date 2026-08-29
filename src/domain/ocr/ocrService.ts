import { Worker } from 'tesseract.js';
import { preprocessImage } from './preprocessor';
import { normalizeOcrText } from './ocrNormalizer';
import { OcrInput, OcrResult, OcrProgressCallback, OcrTransactionResult } from './types';
import { TransactionParser } from '../parser/transactionParser';
import { TransactionRepository } from '../../database/repositories/TransactionRepository';
import { useReviewStore } from '../../store/useReviewStore';
import { getNativePlugin } from '../../native/nativeBridge';
import { ExtractedTransaction } from '../../types';

type TesseractWorkerModule = typeof import('tesseract.js');

let tesseractModule: Promise<TesseractWorkerModule> | null = null;
function loadTesseract(): Promise<TesseractWorkerModule> {
  if (!tesseractModule) {
    tesseractModule = import('tesseract.js');
  }
  return tesseractModule;
}

class OcrServiceSingleton {
  private worker: Worker | null = null;
  private initPromise: Promise<Worker> | null = null;

  private async getWorker(): Promise<Worker> {
    if (this.worker) return this.worker;
    if (!this.initPromise) {
      this.initPromise = loadTesseract()
        .then((tesseract) => tesseract.createWorker('eng'))
        .then((worker) => {
          this.worker = worker;
          return worker;
        })
        .catch((err) => {
          this.initPromise = null;
          throw err;
        });
    }
    return this.initPromise;
  }

  /**
   * Performs on-device OCR on a provided screenshot or receipt photo.
   */
  public async recognizeText(
    input: OcrInput,
    onProgress?: OcrProgressCallback
  ): Promise<OcrResult> {
    const startTime = performance.now();

    // 1. Stage: Preprocessing (Resize, enhance contrast, orientation)
    onProgress?.({
      stage: 'preprocessing',
      progress: 0.15,
      message: 'Enhancing image for text recognition...',
    });

    const preprocessed = await preprocessImage(input);

    // 2. On-device native OCR via ML Kit (Android)
    let rawText = '';
    let confidence = 85;

    const native = getNativePlugin();
    if (native) {
      try {
        onProgress?.({
          stage: 'recognizing',
          progress: 0.5,
          message: 'Reading text via native ML Kit...',
        });
        const res = await native.ocrText({ base64: preprocessed.dataUrl });
        rawText = (res.text || '').trim();
        confidence = 92;
      } catch {
        // Native OCR unavailable or failed; fall back to local worker below
      }
    }

    // 3. Stage: On-device client OCR via Worker (web fallback)
    if (!rawText) {
      try {
        onProgress?.({
          stage: 'recognizing',
          progress: 0.4,
          message: 'Scanning receipt text...',
        });

        const worker = await this.getWorker();

        const { data } = await worker.recognize(preprocessed.canvas);
        rawText = data.text || '';
        confidence = Math.round(data.confidence || 80);
      } catch {
        // Tesseract failed (e.g. offline without cached model); rawText stays empty
      }
    }

    // 4. Stage: Normalize OCR Text
    onProgress?.({
      stage: 'parsing',
      progress: 0.85,
      message: 'Extracting financial details...',
    });

    const { normalizedText, lines } = normalizeOcrText(rawText);
    const processingTimeMs = Math.round(performance.now() - startTime);

    onProgress?.({
      stage: 'complete',
      progress: 1.0,
      message: 'Extraction complete',
    });

    return {
      rawText,
      normalizedText,
      lines,
      confidence,
      processingTimeMs,
      imagePreviewUri: preprocessed.dataUrl,
      imageDimensions: {
        width: preprocessed.width,
        height: preprocessed.height,
      },
    };
  }

  /**
   * High-level workflow: Image -> OCR -> Parser -> SQLite Duplicate Check -> Review Store
   */
  public async processScreenshot(
    input: OcrInput,
    onProgress?: OcrProgressCallback
  ): Promise<OcrTransactionResult> {
    try {
      const ocrResult = await this.recognizeText(input, onProgress);

      if (!ocrResult.normalizedText || ocrResult.normalizedText.trim().length === 0) {
        return {
          success: false,
          ocrResult,
          parsedTransaction: null,
          extractedTransaction: null,
          isDuplicate: false,
          error: "Couldn't read this receipt. Try a clearer image or enter the details manually.",
        };
      }

      // Parse with TransactionParser
      const parsed = await TransactionParser.parse(ocrResult.normalizedText);

      if (!parsed || parsed.amount <= 0) {
        return {
          success: false,
          ocrResult,
          parsedTransaction: parsed,
          extractedTransaction: null,
          isDuplicate: false,
          error: "Couldn't detect a clear payment amount. Try a clearer image or enter manually.",
        };
      }

      // Check SQLite for possible duplicate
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

      // Prepare ExtractedTransaction for ReviewModal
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
        appSource: 'Screenshot',
        confidence: parsed.confidence.overall,
        confidenceDetails: {
          amount: parsed.confidence.amount,
          merchant: parsed.confidence.merchant,
          date: parsed.confidence.date,
        },
        rawText: ocrResult.rawText,
        imagePreviewUri: ocrResult.imagePreviewUri,
        isDuplicate,
        duplicateOfId: existing?.id,
      };

      // Populate review store
      useReviewStore.getState().setPendingTransaction(extractedTx);

      return {
        success: true,
        ocrResult,
        parsedTransaction: parsed,
        extractedTransaction: extractedTx,
        isDuplicate,
        duplicateMessage,
      };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : 'Unknown OCR error';
      if (import.meta.env.DEV) {
        // eslint-disable-next-line no-console
        console.warn('OCR processing failed:', errorMsg);
      }
      return {
        success: false,
        ocrResult: null,
        parsedTransaction: null,
        extractedTransaction: null,
        isDuplicate: false,
        error: "Couldn't read this receipt. Try a clearer image or enter the details manually.",
      };
    }
  }

  /**
   * Release worker resources if needed
   */
  public async terminate(): Promise<void> {
    if (this.worker) {
      await this.worker.terminate();
      this.worker = null;
    }
  }
}

export const OcrService = new OcrServiceSingleton();
