import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Camera,
  FileText,
  ArrowRight,
  TrendingDown,
  TrendingUp,
  ArrowLeftRight,
  QrCode,
  Loader2,
  AlertCircle,
  RotateCw,
  ScanLine,
  Crop,
  X,
  UsersRound,
} from 'lucide-react';
import { SplitBillModal } from '../modals/SplitBillModal';
import { NyvessaSection } from '../ui/primitives';
import { useReviewStore } from '../../store/useReviewStore';
import { processSharedPayment } from '../../domain/parser/shareReceiver';
import { PARSER_FIXTURES } from '../../domain/parser/fixtures';
import { OcrService } from '../../domain/ocr/ocrService';
import { OcrProcessingProgress } from '../../domain/ocr/types';
import { rotateImageBlob, autoTrimBorders, createThumbnail, preprocessImageForOcr } from '../../domain/ocr/preprocessor';
import { analyzeImageQuality, qualityToAdvice, QualityAdvice } from '../../domain/document/qualityGate';
import { TransactionType } from '../../types';
import { StatementImportSheet } from '../modals/StatementImportSheet';
import { DocumentScannerService } from '../../domain/document/documentScanner';
import { ScanProgress, StatementScanOutcome } from '../../domain/document/types';
import { useStatementImportRequestStore } from '../../store/useStatementImportRequestStore';
import { triggerHaptic } from '../../utils/haptics';
import { useTranslation } from '../../i18n/useTranslation';

interface CaptureScreenProps {
  onClose: () => void;
  onOpenManualAdd: (type?: TransactionType) => void;
}

export const CaptureScreen: React.FC<CaptureScreenProps> = ({ onClose, onOpenManualAdd }) => {
  const { t } = useTranslation();
  const { setPendingTransaction } = useReviewStore();
  const requestCounter = useStatementImportRequestStore((s) => s.requestCounter);
  const [activeChannel, setActiveChannel] = useState<'hub' | 'paste'>('hub');
  const [pastedText, setPastedText] = useState('');
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isStatementImportOpen, setIsStatementImportOpen] = useState(false);
  const [isSplitBillOpen, setIsSplitBillOpen] = useState(false);

  // OCR state
  const [isScanningReceipt, setIsScanningReceipt] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<OcrProcessingProgress | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [canRetryOcr, setCanRetryOcr] = useState(false);

  // Universal document scanner state (PDFs + statement-like images)
  const [preParsedStatement, setPreParsedStatement] = useState<StatementScanOutcome['parseResult'] | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Pre-check state: pending receipt image before running OCR
  const [pendingImage, setPendingImage] = useState<{ blob: Blob; preview: string } | null>(null);
  const [isPreparingImage, setIsPreparingImage] = useState(false);
  // Pre-OCR quality gate: measured native facts -> advisory guidance card.
  const [qualityAdvice, setQualityAdvice] = useState<QualityAdvice | null>(null);

  /** Analyzes the current pending image natively (advisory only, never blocks). */
  const refreshQuality = async (blob: Blob) => {
    setQualityAdvice(null);
    try {
      const q = await analyzeImageQuality({ base64: await preprocessImageForOcr(blob) });
      if (!mountedRef.current) return;
      setQualityAdvice(qualityToAdvice(q));
    } catch {
      // advisory only
    }
  };

  // Async continuations (quality analysis, OCR) must not setState after
  // the Capture tab unmounts.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const lastOcrBlobRef = useRef<Blob | null>(null);
  // Sample snippets are developer aids only — they must never render in a
  // production build (zero fake financial content in release, mission §44).
  const paymentSamples = import.meta.env.DEV ? PARSER_FIXTURES.slice(0, 3) : [];

  // Statement scans produced outside this screen (e.g. a shared PDF handled
  // by the document scanner) open the import preview here when the Capture
  // hub is the surface the user returns to.
  useEffect(() => {
    if (requestCounter > 0) {
      const pending = useStatementImportRequestStore.getState().consume();
      if (pending) {
        setPreParsedStatement(pending);
        setIsStatementImportOpen(true);
      }
    }
  }, [requestCounter]);

  // Translate OCR error codes at display time; unknown codes fall back to
  // the generic localized failure message.
  const ocrErrText = (code: string | undefined, fallback: string) =>
    ({
      unavailable: t('ocrErrUnavailable'),
      invalid_image: t('ocrErrInvalidImage'),
      timeout: t('ocrErrTimeout'),
      no_text: t('ocrErrNoText'),
      too_large: t('ocrErrTooLarge'),
    } as Record<string, string>)[code ?? ''] ?? t('ocrErrFailed');

  const handleExtractUPI = async (textToParse: string) => {
    if (!textToParse.trim()) return;

    setIsProcessing(true);
    setErrorNotice(null);
    triggerHaptic('medium');

    const result = await processSharedPayment({
      rawText: textToParse,
      contentType: 'text/plain',
      receivedAt: Date.now(),
      sourceApplication: 'Capture Hub',
    });

    if (!result.success || !result.parsedTransaction || result.parsedTransaction.amount <= 0) {
      setErrorNotice(
        result.error ||
          "Couldn't read this payment notice. Try another snippet or enter the details manually."
      );
      setIsProcessing(false);
      triggerHaptic('error');
      return;
    }

    triggerHaptic('success');
    setIsProcessing(false);
    onClose();
  };

  const runOcrOnBlob = async (blob: Blob) => {
    // Routed through the universal document pipeline: images classified as
    // receipts/screenshots land in the review flow; statement-like images go
    // to the statement preview. OcrService remains for share-intent callers.
    await runDocumentScan(blob, 'captured_image');
  };

  const handleOcrFile = async (file: File) => {
    if (!file) return;

    // PDFs go through the universal document pipeline (page-by-page,
    // text-first with native OCR fallback for scanned pages).
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (isPdf) {
      await runDocumentScan(file, file.name);
      return;
    }

    // Guard against oversized images that could freeze or OOM low-memory devices
    const MAX_OCR_IMAGE_BYTES = 15 * 1024 * 1024;
    if (file.size > MAX_OCR_IMAGE_BYTES) {
      setOcrError(t('ocrErrTooLarge'));
      setCanRetryOcr(false);
      triggerHaptic('error');
      return;
    }

    setIsPreparingImage(true);
    setOcrError(null);
    try {
      const preview = await createThumbnail(file, 720, 0.8);
      if (!mountedRef.current) return;
      setPendingImage({ blob: file, preview });
      void refreshQuality(file).catch(() => {
        // advisory only — refreshQuality already guards internally
      });
    } catch {
      // Preview generation failed; run OCR directly on the original file
      await runOcrOnBlob(file);
    } finally {
      setIsPreparingImage(false);
    }
  };

  /**
   * Universal document scan: PDF or image -> on-device classify -> receipt
   * review OR statement preview. Real stage/page progress, cancellable.
   */
  const runDocumentScan = async (input: File | Blob, sourceName: string) => {
    lastOcrBlobRef.current = input instanceof Blob ? input : null;
    setIsScanningReceipt(true);
    setOcrError(null);
    setOcrProgress({ stage: 'preprocessing', progress: 0.05, message: 'Preparing document...' });
    triggerHaptic('medium');

    const abort = new AbortController();
    abortRef.current = abort;

    const result = await DocumentScannerService.scan(input, {
      sourceName,
      signal: abort.signal,
      onProgress: (p: ScanProgress) => {
        setOcrProgress({
          stage: (p.stage === 'complete' ? 'complete' : 'parsing') as OcrProcessingProgress['stage'],
          progress: p.progress < 0 ? 0.1 : Math.round(p.progress * 100) / 100,
          message: p.message,
        });
      },
    });

    abortRef.current = null;

    if (result.kind === 'error') {
      if (result.error.code === 'CANCELLED') {
        setIsScanningReceipt(false);
        setOcrProgress(null);
        return;
      }
      setOcrError(result.error.message);
      setCanRetryOcr(result.error.canRetry);
      setIsScanningReceipt(false);
      triggerHaptic('error');
      return;
    }

    if (result.kind === 'statement') {
      // Statement preview: table with row selection + duplicate flags.
      setPreParsedStatement(result.parseResult);
      setIsScanningReceipt(false);
      setOcrProgress(null);
      setIsStatementImportOpen(true);
      triggerHaptic('success');
      return;
    }

    // Receipt-like outcome: the shared finalizer already pushed the
    // transaction into the review store.
    setIsScanningReceipt(false);
    setOcrProgress(null);
    triggerHaptic('success');
    onClose();
  };

  const handleCancelScan = () => {
    DocumentScannerService.cancelActiveScan();
    abortRef.current?.abort();
    abortRef.current = null;
    setIsScanningReceipt(false);
    setOcrProgress(null);
    triggerHaptic('selection');
  };

  const handleRotatePending = async () => {
    if (!pendingImage) return;
    setIsPreparingImage(true);
    try {
      const rotated = await rotateImageBlob(pendingImage.blob, 90);
      const preview = await createThumbnail(rotated, 720, 0.8);
      if (!mountedRef.current) return;
      setPendingImage({ blob: rotated, preview });
      void refreshQuality(rotated).catch(() => {
        // advisory only
      });
    } finally {
      setIsPreparingImage(false);
    }
  };

  const handleTrimPending = async () => {
    if (!pendingImage) return;
    setIsPreparingImage(true);
    try {
      const trimmed = await autoTrimBorders(pendingImage.blob);
      const preview = await createThumbnail(trimmed, 720, 0.8);
      if (!mountedRef.current) return;
      setPendingImage({ blob: trimmed, preview });
      void refreshQuality(trimmed).catch(() => {
        // advisory only
      });
    } finally {
      setIsPreparingImage(false);
    }
  };

  const handleRetryOcr = async () => {
    const blob = lastOcrBlobRef.current;
    if (!blob) return;
    await runOcrOnBlob(blob);
  };

  return (
    <>
      <div className="max-w-md mx-auto px-5 pt-3 pb-28 space-y-6">
        {/* Top Header */}
        <div className="space-y-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-neutral-400">
            Spatial Capture
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-neutral-100">
            {t('whatHappened')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-neutral-400">
            {t('captureSubtitle')}
          </p>
        </div>

        <button type="button" onClick={() => { triggerHaptic('medium'); setIsSplitBillOpen(true); }} className="glass-card w-full rounded-3xl p-4 min-h-[88px] flex items-center gap-3 text-left active:scale-[0.98] transition-transform">
          <span className="w-11 h-11 rounded-2xl bg-[var(--color-accent-muted)] text-[var(--color-accent)] flex items-center justify-center"><UsersRound className="w-5 h-5" /></span>
          <span className="flex-1"><span className="block text-sm font-bold text-[var(--text-primary)]">{t('quickSplitBill')}</span><span className="block text-xs text-[var(--text-secondary)] mt-0.5">{t('settleShare')}</span></span>
          <ArrowRight className="w-4 h-4 text-[var(--text-secondary)]" />
        </button>

        {/* 1. MONEY MOVEMENT SECTION (Primary Spatial Actions) */}
        <NyvessaSection title={t('moneyMovement')}>
          <div className="grid grid-cols-1 gap-2.5">
            {/* I SPENT (Hero Primary Action) */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                onOpenManualAdd('expense');
              }}
              className="w-full nyx-hero-card rounded-3xl min-h-[88px] p-4.5 text-left transition-transform cursor-pointer active:scale-[0.98] border-emerald-500/20 shadow-md flex items-center justify-between"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-rose-500/10 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center border border-rose-500/20 shadow-xs shrink-0">
                  <TrendingDown className="w-5 h-5 stroke-[2.5]" />
                </div>
                <div>
                  <div className="text-[16px] font-bold text-slate-900 dark:text-neutral-100">
                    I spent
                  </div>
                  <div className="text-[12.5px] text-slate-500 dark:text-neutral-400 mt-0.5">
                    Record an expense with smart category matching
                  </div>
                </div>
              </div>

              <div className="w-8 h-8 rounded-full bg-[var(--text-primary)] text-[var(--bg-canvas)] flex items-center justify-center shrink-0">
                <ArrowRight className="w-4 h-4 stroke-[2.5]" />
              </div>
            </button>

            {/* SECONDARY ROW: I RECEIVED & I MOVED MONEY */}
            <div className="grid grid-cols-2 gap-2.5">
              {/* I RECEIVED */}
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('medium');
                  onOpenManualAdd('income');
                }}
                className="glass-card rounded-3xl min-h-[88px] p-4 text-left transition-transform cursor-pointer active:scale-[0.98]"
              >
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center border border-emerald-500/20 mb-2.5">
                  <TrendingUp className="w-5 h-5 stroke-[2.5]" />
                </div>
                <div className="text-[16px] font-bold text-slate-900 dark:text-neutral-100">
                  I received
                </div>
                <div className="text-[12.5px] text-slate-500 dark:text-neutral-400 mt-0.5">
                  Log income or payout
                </div>
              </button>

              {/* I MOVED MONEY (TRANSFER) */}
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('medium');
                  onOpenManualAdd('transfer');
                }}
                className="glass-card rounded-3xl min-h-[88px] p-4 text-left transition-transform cursor-pointer active:scale-[0.98]"
              >
                <div className="w-10 h-10 rounded-2xl bg-indigo-500/10 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center border border-indigo-500/20 mb-2.5">
                  <ArrowLeftRight className="w-5 h-5 stroke-[2.5]" />
                </div>
                <div className="text-[16px] font-bold text-slate-900 dark:text-neutral-100">
                  I moved money
                </div>
                <div className="text-[12.5px] text-slate-500 dark:text-neutral-400 mt-0.5">
                  Transfer between accounts
                </div>
              </button>
            </div>
          </div>
        </NyvessaSection>

        {/* 2. AUTOMATED CAPTURE CHANNELS */}
        <NyvessaSection title={t('captureAutomatically')}>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {/* Share / Paste Payment */}
            <div
              onClick={() => {
                triggerHaptic('selection');
                setActiveChannel(activeChannel === 'paste' ? 'hub' : 'paste');
              }}
              className={`glass-card rounded-3xl min-h-[88px] p-4 cursor-pointer transition-transform active:scale-[0.98] ${
                activeChannel === 'paste' ? 'ring-2 ring-[var(--color-accent)]/40 bg-[var(--color-accent)]/[0.02]' : ''
              }`}
            >
              <div className="w-9 h-9 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-2.5">
                <QrCode className="w-4 h-4" />
              </div>
              <div className="text-[16px] font-bold text-slate-900 dark:text-neutral-100">
                {t('sharePayment')}
              </div>
              <div className="text-[12.5px] text-slate-500 dark:text-neutral-400 mt-0.5">
                {t('pasteUpiDesc')}
              </div>
            </div>

            {/* Scan Receipt: direct camera + gallery picker */}
            <div
              className="glass-card rounded-3xl min-h-[88px] p-4 cursor-pointer transition-transform active:scale-[0.98]"
            >
              <div
                onClick={() => {
                  triggerHaptic('selection');
                  fileInputRef.current?.click();
                }}
              >
                <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-2.5">
                  <Camera className="w-4 h-4" />
                </div>
                <div className="text-[16px] font-bold text-slate-900 dark:text-neutral-100">
                  {t('scanReceipt')}
                </div>
                <div className="text-[12.5px] text-slate-500 dark:text-neutral-400 mt-0.5">
                  {t('ocrDesc')}
                </div>
                <div className="text-[10px] text-slate-400 dark:text-neutral-500 mt-0.5">
                  Receipts · statements · invoices · PDFs
                </div>
              </div>
              <div className="flex gap-1.5 mt-2.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerHaptic('selection');
                    cameraInputRef.current?.click();
                  }}
                  className="flex-1 py-1.5 min-h-[44px] rounded-lg glass-panel-subtle text-[10px] font-semibold text-slate-700 dark:text-neutral-300 cursor-pointer active:scale-[0.98] transition-transform"
                >
                  Take photo
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerHaptic('selection');
                    fileInputRef.current?.click();
                  }}
                  className="flex-1 py-1.5 min-h-[44px] rounded-lg glass-panel-subtle text-[10px] font-semibold text-slate-700 dark:text-neutral-300 cursor-pointer active:scale-[0.98] transition-transform"
                >
                  Gallery
                </button>
              </div>
            </div>

            {/* Import Statement */}
            <div
              onClick={() => {
                triggerHaptic('selection');
                setIsStatementImportOpen(true);
              }}
              className="glass-card rounded-3xl min-h-[88px] p-4 cursor-pointer transition-transform active:scale-[0.98]"
            >
              <div className="w-9 h-9 rounded-xl bg-teal-500/10 text-teal-600 dark:text-teal-400 flex items-center justify-center mb-2.5">
                <FileText className="w-4 h-4" />
              </div>
              <div className="text-[16px] font-bold text-slate-900 dark:text-neutral-100">
                {t('importStatement')}
              </div>
              <div className="text-[12.5px] text-slate-500 dark:text-neutral-400 mt-0.5">
                {t('statementDesc')}
              </div>
            </div>
          </div>
        </NyvessaSection>

        {/* Hidden inputs for scanning.
            Two paths with real Android behaviour:
            - cameraInputRef: capture="environment" launches the SYSTEM CAMERA
              app via an intent — no CAMERA runtime permission needed and the
              user gets Google's camera UI with flash/HDR.
            - fileInputRef: accept="image/*,application/pdf" opens the system
              photo picker / document picker (no storage permission needed on
              modern Android). PDFs route into the document pipeline. */}
        <input
          type="file"
          ref={fileInputRef}
          accept="image/*,application/pdf,.pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleOcrFile(f);
            e.target.value = '';
          }}
        />
        <input
          type="file"
          ref={cameraInputRef}
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleOcrFile(f);
            e.target.value = '';
          }}
        />

        {/* Dynamic Paste Area if chosen */}
        <AnimatePresence>
          {activeChannel === 'paste' && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="glass-card rounded-3xl p-5 space-y-3 overflow-hidden"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900 dark:text-neutral-100">
                  Paste payment receipt or text
                </span>
                <span className="text-[10px] text-slate-400 font-mono">On-device parser</span>
              </div>

              <textarea
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder="Paid Rs 340 to Swiggy on 18 Aug via UPI Ref 4123..."
                rows={3}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="done"
                aria-label="Paste payment text"
                className="w-full p-3 rounded-2xl bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] text-xs font-mono text-slate-900 dark:text-neutral-100 focus:outline-none focus:border-slate-400 dark:focus:border-white/20 transition-all placeholder:text-slate-400 dark:placeholder:text-neutral-500"
              />

              {errorNotice && (
                <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-400 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorNotice}</span>
                </div>
              )}

              {import.meta.env.DEV && paymentSamples.length > 0 && (
              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="text-[11px] text-slate-400 font-medium">
                  Try sample snippet:
                </div>
                <div className="flex flex-wrap gap-1">
                  {paymentSamples.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setPastedText(s.rawText);
                        handleExtractUPI(s.rawText);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-200/70 dark:bg-white/[0.06] text-[10px] font-semibold text-slate-700 dark:text-neutral-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                    >
                      {s.app}
                    </button>
                  ))}
                </div>
              </div>
              )}

              <button
                type="button"
                disabled={!pastedText.trim() || isProcessing}
                onClick={() => handleExtractUPI(pastedText)}
                className="w-full py-3 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer shadow-sm active:scale-[0.99] transition-all"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{t('extracting')}</span>
                  </>
                ) : (
                  <>
                    <span>Extract & Review</span>
                    <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                  </>
                )}
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Receipt Pre-Check: rotate / trim / retake, never forced */}
        <AnimatePresence>
          {pendingImage && !isScanningReceipt && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="glass-card rounded-3xl p-4 space-y-3 overflow-hidden"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900 dark:text-neutral-100">
                  Ready to scan
                </span>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setPendingImage(null);
                  }}
                  className="p-1 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-400 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-2xl overflow-hidden border border-slate-200/80 dark:border-white/[0.08] bg-slate-950/10 max-h-56 flex items-center justify-center">
                <img src={pendingImage.preview} alt="Receipt preview" className="max-h-56 w-auto object-contain" />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={isPreparingImage}
                  onClick={() => { triggerHaptic('selection'); handleRotatePending(); }}
                  className="py-2 rounded-xl glass-panel-subtle text-[11px] font-semibold text-slate-700 dark:text-neutral-300 flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer active:scale-[0.98] transition-transform"
                >
                  <RotateCw className="w-3.5 h-3.5" /> {t('rotateImage')}
                </button>
                <button
                  type="button"
                  disabled={isPreparingImage}
                  onClick={() => { triggerHaptic('selection'); handleTrimPending(); }}
                  className="py-2 rounded-xl glass-panel-subtle text-[11px] font-semibold text-slate-700 dark:text-neutral-300 flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer active:scale-[0.98] transition-transform"
                >
                  <Crop className="w-3.5 h-3.5" /> {t('trimImage')}
                </button>
                <button
                  type="button"
                  disabled={isPreparingImage}
                  onClick={() => { triggerHaptic('selection'); fileInputRef.current?.click(); }}
                  className="py-2 rounded-xl glass-panel-subtle text-[11px] font-semibold text-slate-700 dark:text-neutral-300 flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer active:scale-[0.98] transition-transform"
                >
                  <Camera className="w-3.5 h-3.5" /> {t('retakePhoto')}
                </button>
              </div>

              {/* Pre-OCR quality guidance — measured, advisory, never blocking */}
              {qualityAdvice && qualityAdvice.severity === 'warn' && (
                <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 space-y-2">
                  <div className="flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
                      {t('qualityCheckTitle')}
                    </span>
                  </div>
                  <ul className="space-y-0.5 pl-1">
                    {qualityAdvice.issues.map((issue) => (
                      <li key={issue} className="text-[11px] text-amber-700/90 dark:text-amber-400/90 leading-snug">
                        • {t(issue as never)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <button
                type="button"
                disabled={isPreparingImage}
                onClick={() => { triggerHaptic('medium'); setQualityAdvice(null); runOcrOnBlob(pendingImage.blob); }}
                className="w-full py-3 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer shadow-sm active:scale-[0.99] transition-all"
              >
                {isPreparingImage ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{t('preparingImage')}</span>
                  </>
                ) : (
                  <>
                    <ScanLine className="w-4 h-4" />
                    <span>
                      {qualityAdvice?.severity === 'warn' ? t('qualityScanAnyway') : t('scanReceipt')}
                    </span>
                  </>
                )}
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* OCR In-Progress Feedback — real pipeline progress only, cancellable */}
        {isScanningReceipt && ocrProgress && (
          <div className={`glass-card rounded-3xl p-5 space-y-3 ${ocrProgress.stage === 'complete' ? 'nyvessa-pop' : ''}`}>
            <div className="flex items-center gap-3">
              {ocrProgress.stage === 'complete' ? (
                <span className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[11px] font-bold nyvessa-pop">✓</span>
              ) : (
                <Loader2 className="w-5 h-5 text-emerald-500 animate-spin" />
              )}
              <div className="flex-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-neutral-400">
                  {ocrProgress.stage === 'complete' ? 'Complete' : `Phase · ${ocrProgress.stage}`}
                </div>
                <div className="text-xs font-bold text-slate-900 dark:text-neutral-100 mt-0.5">
                  Scanning document on-device
                </div>
                <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                  {ocrProgress.message || (ocrProgress.stage === 'preprocessing' ? t('preparingImage') : t('extracting'))}
                </div>
              </div>
              <button
                type="button"
                onClick={handleCancelScan}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl glass-panel-subtle text-xs font-bold text-slate-600 dark:text-neutral-300 cursor-pointer active:scale-[0.98]"
                aria-label="Cancel scan"
              >
                Cancel
              </button>
            </div>

            <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-white/[0.08] overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${Math.round(Math.max(0, Math.min(1, ocrProgress.progress)) * 100)}%` }}
              />
            </div>
          </div>
        )}

        {ocrError && (
          <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-400 text-xs space-y-2.5">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{ocrError}</span>
            </div>
                <div className="grid grid-cols-2 gap-2">
              {canRetryOcr && (
                <button
                  type="button"
                  onClick={() => { triggerHaptic('selection'); handleRetryOcr(); }}
                  className="py-2 min-h-[44px] rounded-xl bg-rose-500/10 border border-rose-500/25 text-[11px] font-bold text-rose-700 dark:text-rose-300 cursor-pointer active:scale-[0.98] transition-transform"
                >
                  Retry
                </button>
              )}
              <button
                type="button"
                onClick={() => { triggerHaptic('selection'); setOcrError(null); setPendingImage(null); onOpenManualAdd('expense'); }}
                className={`py-2 min-h-[44px] rounded-xl bg-slate-500/10 border border-slate-400/25 text-[11px] font-bold text-slate-700 dark:text-neutral-300 cursor-pointer active:scale-[0.98] transition-transform ${canRetryOcr ? '' : 'col-span-2'}`}
              >
                Enter manually
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Statement Import Sheet (file import + scanned statement preview) */}
      <StatementImportSheet
        isOpen={isStatementImportOpen}
        onClose={() => {
          setIsStatementImportOpen(false);
          setPreParsedStatement(null);
        }}
        preParsed={preParsedStatement}
      />
      <SplitBillModal isOpen={isSplitBillOpen} onClose={() => setIsSplitBillOpen(false)} />
    </>
  );
};
