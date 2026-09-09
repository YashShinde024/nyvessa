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
  Check,
  UsersRound,
} from 'lucide-react';
import { SplitBillModal } from '../modals/SplitBillModal';
import { FadeThrough } from '../../styles/motionPrimitives';
import { motionDurations, motionEasings } from '../../styles/motion';
import { typeRoles } from '../../styles/typography';
import { PremiumArtwork, ArtworkVariant } from '../ui/PremiumArtwork';
import { ErrorComposition } from '../ui/screens';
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
  /** Expanding method: selected module dominates, the rest recede. */
  const [expandedMethod, setExpandedMethod] = useState<'screenshot' | 'camera' | 'statement' | 'paste' | null>(null);
  const selectMethod = (m: 'screenshot' | 'camera' | 'statement' | 'paste') => {
    triggerHaptic('selection');
    setExpandedMethod((prev) => (prev === m ? null : m));
    setActiveChannel(m === 'paste' && expandedMethod !== 'paste' ? 'paste' : 'hub');
  };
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
      <FadeThrough className="mx-auto w-full max-w-md px-5 pt-2 pb-28">
        {/* Masthead — what do you have? */}
        <div className="space-y-1 px-1">
          <p className={`${typeRoles.sectionHeading} text-[var(--text-tertiary)]`}>Capture</p>
          <h1 className={`${typeRoles.headline} text-[var(--text-primary)]`}>
            {t('whatHappened')}
          </h1>
          <p className={`${typeRoles.bodySmall} text-[var(--text-secondary)]`}>
            {t('captureSubtitle')}
          </p>
        </div>

        <button type="button" onClick={() => { triggerHaptic('medium'); setIsSplitBillOpen(true); }} className="glass-card w-full rounded-3xl p-4 min-h-[88px] flex items-center gap-3 text-left active:scale-[0.98] transition-transform">
          <span className="w-11 h-11 rounded-2xl bg-[var(--color-accent-muted)] text-[var(--color-accent)] flex items-center justify-center"><UsersRound className="w-5 h-5" /></span>
          <span className="flex-1"><span className="block text-sm font-bold text-[var(--text-primary)]">{t('quickSplitBill')}</span><span className="block text-xs text-[var(--text-secondary)] mt-0.5">{t('settleShare')}</span></span>
          <ArrowRight className="w-4 h-4 text-[var(--text-secondary)]" />
        </button>

        {/* MANUAL — open composition, Expense leads */}
        <section aria-label={t('moneyMovement')} className="space-y-2">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('medium');
              onOpenManualAdd('expense');
            }}
            className="group flex w-full items-center justify-between px-1 py-3 text-left active:scale-[0.99] transition-transform min-h-[64px]"
          >
            <span>
              <span className={`block ${typeRoles.subheadline} text-[var(--text-primary)] group-active:text-[var(--color-accent)] transition-colors`}>
                I spent
              </span>
              <span className={`block ${typeRoles.bodySmall} text-[var(--text-secondary)]`}>
                Record an expense with smart category matching
              </span>
            </span>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--color-accent)] text-[var(--color-accent-contrast)]" aria-hidden>
              <ArrowRight className="h-4 w-4 stroke-[2.5]" />
            </span>
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                onOpenManualAdd('income');
              }}
              className="rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-4 text-left active:scale-[0.98] transition-transform min-h-[88px]"
            >
              <TrendingUp className="h-5 w-5 text-emerald-500" aria-hidden />
              <span className="mt-2 block text-[15px] font-bold text-[var(--text-primary)]">I received</span>
              <span className="mt-0.5 block text-[12px] text-[var(--text-secondary)]">Log income or payout</span>
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                onOpenManualAdd('transfer');
              }}
              className="rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-4 text-left active:scale-[0.98] transition-transform min-h-[88px]"
            >
              <ArrowLeftRight className="h-5 w-5 text-indigo-400" aria-hidden />
              <span className="mt-2 block text-[15px] font-bold text-[var(--text-primary)]">I moved money</span>
              <span className="mt-0.5 block text-[12px] text-[var(--text-secondary)]">Transfer between accounts</span>
            </button>
          </div>
        </section>

        {/* AUTOMATED — expanding method modules (selected expands, rest recede) */}
        <section aria-label={t('captureAutomatically')} className="space-y-2">
          <h2 className={`px-1 ${typeRoles.sectionHeading} text-[var(--text-secondary)]`}>{t('captureAutomatically')}</h2>
          <div className="space-y-2">
            <MethodModule
              expanded={expandedMethod === null || expandedMethod === 'screenshot'}
              dimmed={expandedMethod !== null && expandedMethod !== 'screenshot'}
              artwork="screenshot"
              title="Screenshot"
              body="Payment screenshots read fully on-device"
              accent
              onSelect={() => selectMethod('screenshot')}
              actionLabel="Choose image"
              onAction={() => fileInputRef.current?.click()}
            />
            <div className="grid grid-cols-3 gap-2">
              <MethodModule
                compact
                expanded={expandedMethod === null || expandedMethod === 'camera'}
                dimmed={expandedMethod !== null && expandedMethod !== 'camera'}
                artwork="camera"
                title="Camera"
                body="Snap a bill"
                onSelect={() => selectMethod('camera')}
                actionLabel="Take photo"
                onAction={() => cameraInputRef.current?.click()}
              />
              <MethodModule
                compact
                expanded={expandedMethod === null || expandedMethod === 'statement'}
                dimmed={expandedMethod !== null && expandedMethod !== 'statement'}
                artwork="empty"
                title={t('importStatement')}
                body={t('statementDesc')}
                onSelect={() => selectMethod('statement')}
                actionLabel="Import"
                onAction={() => setIsStatementImportOpen(true)}
              />
              <MethodModule
                compact
                expanded={expandedMethod === null || expandedMethod === 'paste'}
                dimmed={expandedMethod !== null && expandedMethod !== 'paste'}
                artwork="review"
                title={t('sharePayment')}
                body={t('pasteUpiDesc')}
                onSelect={() => selectMethod('paste')}
              />
            </div>
          </div>
        </section>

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

        {/* OCR JOURNEY — intelligent scan experience, human copy only */}
        {isScanningReceipt && ocrProgress && (
          <ScanJourney progress={ocrProgress} onCancel={handleCancelScan} />
        )}

        {ocrError && (
          <ErrorComposition
            artwork="error"
            title="We couldn't read this payment"
            safeNote="Your image is still safe."
            body={ocrError}
            primaryLabel={canRetryOcr ? 'Try again' : undefined}
            onPrimary={canRetryOcr ? () => { triggerHaptic('selection'); handleRetryOcr(); } : undefined}
            secondaryLabel="Enter manually"
            onSecondary={() => { triggerHaptic('selection'); setOcrError(null); setPendingImage(null); onOpenManualAdd('expense'); }}
          />
        )}
      </FadeThrough>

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

/**
 * MethodModule — one capture method. Selected module expands and dominates;
 * the rest recede (dimmed, compact). Compact variant for the secondary row.
 */
const MethodModule: React.FC<{
  artwork: ArtworkVariant;
  title: string;
  body: string;
  expanded: boolean;
  dimmed: boolean;
  compact?: boolean;
  accent?: boolean;
  actionLabel?: string;
  onSelect: () => void;
  onAction?: () => void;
}> = ({ artwork, title, body, expanded, dimmed, compact = false, accent = false, actionLabel, onSelect, onAction }) => (
  <motion.div
    animate={{ opacity: dimmed ? 0.45 : 1, scale: dimmed ? 0.98 : 1 }}
    transition={{ duration: motionDurations.fast, ease: motionEasings.out }}
    className={`overflow-hidden rounded-[20px] border transition-colors ${
      expanded && !dimmed
        ? 'border-[var(--color-accent)]/40 bg-[var(--bg-surface-1)]'
        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-1)]'
    }`}
  >
    <button
      type="button"
      onClick={onSelect}
      aria-expanded={expanded && !dimmed}
      className={`flex w-full items-center gap-3 text-left active:scale-[0.99] transition-transform ${compact ? 'p-3 min-h-[76px]' : 'p-4 min-h-[96px]'}`}
    >
      <PremiumArtwork variant={artwork} animated={false} className={`${compact ? 'h-10' : 'h-14'} w-auto shrink-0 text-[var(--color-accent)]`} />
      <span className="min-w-0 flex-1">
        <span className={`block ${compact ? 'text-[14px]' : 'text-[16px]'} font-bold text-[var(--text-primary)]`}>{title}</span>
        {!dimmed && <span className={`mt-0.5 block ${compact ? 'text-[11px]' : 'text-[12.5px]'} text-[var(--text-secondary)]`}>{body}</span>}
      </span>
      {accent && <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--color-accent)]" aria-hidden />}
    </button>
    <AnimatePresence initial={false}>
      {expanded && !dimmed && actionLabel && onAction && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: motionDurations.standard, ease: motionEasings.out }}
          className="overflow-hidden"
        >
          <div className="px-4 pb-4">
            <button
              type="button"
              onClick={onAction}
              className="w-full rounded-2xl bg-[var(--color-accent)] py-3 min-h-[48px] text-[13px] font-bold text-[var(--color-accent-contrast)] active:scale-[0.99] transition-transform"
            >
              {actionLabel}
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  </motion.div>
);

/**
 * ScanJourney — the OCR journey as an intelligent experience:
 * scan artwork with moving path → staged checklist → progress → cancel.
 * Human copy only; never engine names.
 */
const ScanJourney: React.FC<{ progress: OcrProcessingProgress; onCancel: () => void }> = ({ progress, onCancel }) => {
  const done = progress.stage === 'complete';
  const stages = [
    { id: 'preprocessing', label: 'Finding payment screen' },
    { id: 'recognizing', label: 'Finding merchant · amount · details' },
    { id: 'parsing', label: 'Checking details' },
  ];
  const order = ['preprocessing', 'recognizing', 'parsing', 'complete'];
  const stageIdx = Math.max(0, order.indexOf(progress.stage));
  return (
    <div className={`rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-5 space-y-4 ${done ? 'nyvessa-pop' : ''}`} role="status" aria-live="polite" aria-label="Reading your payment">
      <div className="flex justify-center" aria-hidden>
        <PremiumArtwork variant="scan" className="h-24 w-auto text-[var(--color-accent)]" />
      </div>
      <p className={`text-center ${typeRoles.subheadline} text-[var(--text-primary)]`}>
        {done ? 'Checking details' : 'Reading your payment'}
      </p>
      <ul className="space-y-2">
        {stages.map((s, i) => {
          const state = done || i < stageIdx ? 'done' : i === stageIdx ? 'active' : 'todo';
          return (
            <li key={s.id} className="flex items-center gap-2.5" aria-current={state === 'active' ? 'step' : undefined}>
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full ${
                  state === 'done' ? 'bg-emerald-500 text-white' : state === 'active' ? 'bg-[var(--color-accent-muted)] text-[var(--color-accent)]' : 'bg-[var(--bg-surface-3)] text-[var(--text-tertiary)]'
                }`}
                aria-hidden
              >
                {state === 'done' ? (
                  <Check className="h-3 w-3" />
                ) : state === 'active' ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <span className="h-1.5 w-1.5 rounded-full bg-current" />
                )}
              </span>
              <span className={`text-[13px] ${state === 'todo' ? 'text-[var(--text-tertiary)]' : 'font-semibold text-[var(--text-primary)]'}`}>
                {s.label}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-surface-3)]" aria-hidden>
        <div
          className="h-full rounded-full bg-[var(--color-accent)] transition-[width] duration-300"
          style={{ width: `${Math.round(Math.max(0, Math.min(1, progress.progress)) * 100)}%` }}
        />
      </div>
      {!done && (
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel scan"
          className="w-full min-h-[48px] rounded-2xl border border-[var(--border-subtle)] text-[13px] font-semibold text-[var(--text-secondary)] active:scale-[0.99] transition-transform"
        >
          Cancel
        </button>
      )}
    </div>
  );
};
