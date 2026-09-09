import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Camera,
  Image as ImageIcon,
  FileSpreadsheet,
  ClipboardPaste,
  ArrowRight,
  TrendingDown,
  TrendingUp,
  ArrowLeftRight,
  Loader2,
  AlertCircle,
  RotateCw,
  Crop,
  X,
  Check,
  UsersRound,
  ShieldCheck,
  ScanLine,
} from 'lucide-react';
import { SplitBillModal } from '../modals/SplitBillModal';
import { FadeThrough } from '../../styles/motionPrimitives';
import { motionDurations, motionEasings } from '../../styles/motion';
import { typeRoles } from '../../styles/typography';
import { CaptureArtHero } from '../ui/CaptureArtHero';
import { ErrorComposition } from '../ui/screens';
import { CameraViewfinder } from '../camera/CameraViewfinder';
import { useReviewStore } from '../../store/useReviewStore';
import { processSharedPayment } from '../../domain/parser/shareReceiver';
import { PARSER_FIXTURES } from '../../domain/parser/fixtures';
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

/**
 * NYVESSA Capture Center — Complete Round 3 Reimagination.
 * No card grids, no 3 cramped columns, no bordered clutter.
 * Focus:
 * 1. Signature Capture Hero with animated vector document scan
 * 2. Dominant Primary Action: "SCAN PAYMENT"
 * 3. Horizontal Secondary Actions Rail (Photos, Camera, Statement, Text)
 * 4. Refined Quick Split Bill & Manual log entry
 * 5. Full on-device privacy guarantee
 */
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
  const [isCameraViewfinderOpen, setIsCameraViewfinderOpen] = useState(false);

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
  const [qualityAdvice, setQualityAdvice] = useState<QualityAdvice | null>(null);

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
  const paymentSamples = import.meta.env.DEV ? PARSER_FIXTURES.slice(0, 3) : [];

  useEffect(() => {
    if (requestCounter > 0) {
      const pending = useStatementImportRequestStore.getState().consume();
      if (pending) {
        setPreParsedStatement(pending);
        setIsStatementImportOpen(true);
      }
    }
  }, [requestCounter]);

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
    await runDocumentScan(blob, 'captured_image');
  };

  const handleOcrFile = async (file: File) => {
    if (!file) return;

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (isPdf) {
      await runDocumentScan(file, file.name);
      return;
    }

    const MAX_OCR_IMAGE_BYTES = 15 * 1024 * 1024;
    if (file.size > MAX_OCR_IMAGE_BYTES) {
      setOcrError(t('ocrErrTooLarge') || 'Image exceeds 15MB limit.');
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
      void refreshQuality(file).catch(() => {});
    } catch {
      await runOcrOnBlob(file);
    } finally {
      setIsPreparingImage(false);
    }
  };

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
      setPreParsedStatement(result.parseResult);
      setIsScanningReceipt(false);
      setOcrProgress(null);
      setIsStatementImportOpen(true);
      triggerHaptic('success');
      return;
    }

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
      void refreshQuality(rotated).catch(() => {});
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
      void refreshQuality(trimmed).catch(() => {});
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
      <FadeThrough className="mx-auto w-full max-w-md px-4 pt-1 pb-24 space-y-6">
        {/* Hidden inputs for image & camera pickers */}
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

        {/* 1. Header Masthead — Editorial & Clear */}
        <div className="px-1 text-center space-y-1">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--color-accent-muted)] text-[var(--color-accent)] text-[11px] font-bold uppercase tracking-wider mb-0.5">
            <ScanLine className="w-3.5 h-3.5" />
            <span>Instant Extraction</span>
          </div>
          <h1 className={`${typeRoles.display} text-[var(--text-primary)] font-extrabold tracking-tight`}>
            Capture Payment
          </h1>
          <p className={`${typeRoles.bodySmall} text-[var(--text-secondary)] max-w-xs mx-auto leading-relaxed`}>
            Turn a payment receipt, bank statement, or screenshot into an organized transaction on-device.
          </p>
        </div>

        {/* 2. Signature Artwork Canvas & Primary Scan Action — Floating Glass Workstation (Item 18 & 19) */}
        <div className="relative overflow-hidden rounded-[36px] bg-[var(--bg-surface-elevated)]/85 border border-[var(--border-glass)] p-6 pt-4 text-center shadow-[0_20px_44px_-10px_rgba(0,0,0,0.12),inset_0_1px_0_0_rgba(255,255,255,0.15)] backdrop-blur-2xl">
          {/* Ambient Glow flare */}
          <div className="pointer-events-none absolute -right-8 -top-8 w-40 h-40 rounded-full bg-[var(--color-accent)] opacity-[0.12] blur-2xl" />
          <div className="pointer-events-none absolute -left-8 -bottom-8 w-40 h-40 rounded-full bg-[var(--color-income)] opacity-[0.08] blur-2xl" />

          <CaptureArtHero isScanning={isScanningReceipt} />

          {/* Primary Action Button: SCAN PAYMENT */}
          <div className="mt-4 relative z-10">
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              onClick={() => {
                triggerHaptic('medium');
                if (navigator?.mediaDevices?.getUserMedia) {
                  setIsCameraViewfinderOpen(true);
                } else {
                  fileInputRef.current?.click();
                }
              }}
              className="relative w-full py-4 px-6 rounded-[22px] btn-accent-gradient flex items-center justify-center gap-3 font-bold text-[16px] tracking-tight shadow-[0_12px_28px_-6px_rgba(0,143,122,0.42)] cursor-pointer touch-manipulation transition-all"
            >
              <Camera className="w-5 h-5 stroke-[2.4]" />
              <span>SCAN PAYMENT</span>
            </motion.button>
          </div>

          <div className="mt-3 flex items-center justify-center gap-2 text-[11.5px] text-[var(--text-tertiary)] font-medium relative z-10">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--color-accent)]" />
            <span>100% On-Device · Nothing leaves this phone</span>
          </div>
        </div>

        {/* 3. Horizontal Secondary Actions Rail — Spacious, clear icons, no cramped columns */}
        <div className="space-y-2">
          <div className="px-1 flex items-center justify-between text-[11.5px] font-bold text-[var(--text-tertiary)] uppercase tracking-wider">
            <span>Direct Channels</span>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {/* Photos */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                fileInputRef.current?.click();
              }}
              className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-[20px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] active:scale-95 active:bg-[var(--bg-surface-2)] transition-all min-h-[76px] cursor-pointer"
            >
              <span className="w-9 h-9 rounded-xl bg-[var(--bg-surface-2)] flex items-center justify-center text-[var(--color-accent)]">
                <ImageIcon className="w-4 h-4 stroke-[2.2]" />
              </span>
              <span className="text-[12px] font-bold text-[var(--text-primary)]">Photos</span>
            </button>

            {/* Camera Viewfinder */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                if (navigator?.mediaDevices?.getUserMedia) {
                  setIsCameraViewfinderOpen(true);
                } else {
                  cameraInputRef.current?.click();
                }
              }}
              className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-[20px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] active:scale-95 active:bg-[var(--bg-surface-2)] transition-all min-h-[76px] cursor-pointer"
            >
              <span className="w-9 h-9 rounded-xl bg-[var(--bg-surface-2)] flex items-center justify-center text-[var(--color-accent)]">
                <Camera className="w-4 h-4 stroke-[2.2]" />
              </span>
              <span className="text-[12px] font-bold text-[var(--text-primary)]">Camera</span>
            </button>

            {/* Statement */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setIsStatementImportOpen(true);
              }}
              className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-[20px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] active:scale-95 active:bg-[var(--bg-surface-2)] transition-all min-h-[76px] cursor-pointer"
            >
              <span className="w-9 h-9 rounded-xl bg-[var(--bg-surface-2)] flex items-center justify-center text-[var(--color-accent)]">
                <FileSpreadsheet className="w-4 h-4 stroke-[2.2]" />
              </span>
              <span className="text-[12px] font-bold text-[var(--text-primary)]">Statement</span>
            </button>

            {/* Paste / Share */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setActiveChannel(activeChannel === 'paste' ? 'hub' : 'paste');
              }}
              className={`flex flex-col items-center justify-center gap-1.5 p-3 rounded-[20px] border active:scale-95 transition-all min-h-[76px] cursor-pointer ${
                activeChannel === 'paste'
                  ? 'bg-[var(--color-accent-muted)] border-[var(--color-accent)] text-[var(--color-accent)]'
                  : 'bg-[var(--bg-surface-1)] border-[var(--border-subtle)] text-[var(--text-primary)] active:bg-[var(--bg-surface-2)]'
              }`}
            >
              <span className="w-9 h-9 rounded-xl bg-[var(--bg-surface-2)] flex items-center justify-center text-[var(--color-accent)]">
                <ClipboardPaste className="w-4 h-4 stroke-[2.2]" />
              </span>
              <span className="text-[12px] font-bold">Paste</span>
            </button>
          </div>
        </div>

        {/* 4. Text Paste Drawer (conditionally open) */}
        <AnimatePresence>
          {activeChannel === 'paste' && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="rounded-[24px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] p-4 space-y-3 overflow-hidden shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--text-primary)]">
                  Paste SMS or UPI Notice
                </span>
                <span className="text-[10px] text-[var(--text-tertiary)] font-mono">Auto Parser</span>
              </div>

              <textarea
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder="Paid Rs 420 to Swiggy on 08 Sep via UPI Ref 412389..."
                rows={3}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="done"
                aria-label="Paste payment text"
                className="w-full p-3 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--color-accent)] transition-all placeholder:text-[var(--text-tertiary)]"
              />

              {errorNotice && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-400 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorNotice}</span>
                </div>
              )}

              {import.meta.env.DEV && paymentSamples.length > 0 && (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="text-[11px] text-[var(--text-tertiary)] font-medium">Sample:</div>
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
                        className="px-2 py-1 rounded-md bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-[10px] font-semibold text-[var(--text-secondary)] min-h-[36px]"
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
                    <span>Extracting details...</span>
                  </>
                ) : (
                  <>
                    <span>Extract Transaction</span>
                    <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                  </>
                )}
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 5. Pre-Check / Thumbnail Inspector (Rotate / Trim / Quality Advice) */}
        <AnimatePresence>
          {pendingImage && !isScanningReceipt && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="rounded-[28px] bg-[var(--bg-surface-1)] border border-[var(--border-glass)] p-4 space-y-3 shadow-md"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--text-primary)]">Ready for Extraction</span>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setPendingImage(null);
                  }}
                  aria-label="Discard image"
                  className="p-1 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--text-tertiary)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-2xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] max-h-56 flex items-center justify-center">
                <img src={pendingImage.preview} alt="Receipt preview" className="max-h-56 w-auto object-contain" />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={isPreparingImage}
                  onClick={() => {
                    triggerHaptic('selection');
                    handleRotatePending();
                  }}
                  className="py-2.5 rounded-xl bg-[var(--bg-surface-2)] text-[11px] font-semibold text-[var(--text-secondary)] flex items-center justify-center gap-1.5 active:scale-95 transition-all"
                >
                  <RotateCw className="w-3.5 h-3.5" /> Rotate
                </button>
                <button
                  type="button"
                  disabled={isPreparingImage}
                  onClick={() => {
                    triggerHaptic('selection');
                    handleTrimPending();
                  }}
                  className="py-2.5 rounded-xl bg-[var(--bg-surface-2)] text-[11px] font-semibold text-[var(--text-secondary)] flex items-center justify-center gap-1.5 active:scale-95 transition-all"
                >
                  <Crop className="w-3.5 h-3.5" /> Trim
                </button>
                <button
                  type="button"
                  disabled={isPreparingImage}
                  onClick={() => {
                    triggerHaptic('selection');
                    fileInputRef.current?.click();
                  }}
                  className="py-2.5 rounded-xl bg-[var(--bg-surface-2)] text-[11px] font-semibold text-[var(--text-secondary)] flex items-center justify-center gap-1.5 active:scale-95 transition-all"
                >
                  <Camera className="w-3.5 h-3.5" /> Retake
                </button>
              </div>

              {qualityAdvice && qualityAdvice.severity === 'warn' && (
                <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 space-y-1">
                  <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400 text-[11px] font-bold">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>Image clarity recommendation</span>
                  </div>
                  <ul className="text-[11px] text-amber-700/90 dark:text-amber-400/90 space-y-0.5">
                    {qualityAdvice.issues.map((issue) => (
                      <li key={issue}>• {t(issue as never) || issue}</li>
                    ))}
                  </ul>
                </div>
              )}

              <button
                type="button"
                disabled={isPreparingImage}
                onClick={() => {
                  triggerHaptic('medium');
                  setQualityAdvice(null);
                  runOcrOnBlob(pendingImage.blob);
                }}
                className="w-full py-3.5 rounded-2xl btn-accent-gradient text-[13px] font-bold flex items-center justify-center gap-2 shadow-md cursor-pointer active:scale-[0.99] transition-all"
              >
                {isPreparingImage ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Preparing image...</span>
                  </>
                ) : (
                  <>
                    <ScanLine className="w-4 h-4" />
                    <span>{qualityAdvice?.severity === 'warn' ? 'Scan Anyway' : 'Run On-Device OCR'}</span>
                  </>
                )}
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 6. Active Intelligent Scanning Journey */}
        {isScanningReceipt && ocrProgress && (
          <ScanJourney progress={ocrProgress} onCancel={handleCancelScan} />
        )}

        {/* Error Composition */}
        {ocrError && (
          <ErrorComposition
            artwork="error"
            title="Could not extract payment"
            safeNote="Your original image is intact."
            body={ocrError}
            primaryLabel={canRetryOcr ? 'Retry scan' : undefined}
            onPrimary={canRetryOcr ? () => { triggerHaptic('selection'); handleRetryOcr(); } : undefined}
            secondaryLabel="Enter manually"
            onSecondary={() => {
              triggerHaptic('selection');
              setOcrError(null);
              setPendingImage(null);
              onOpenManualAdd('expense');
            }}
          />
        )}

        {/* 7. Quick Money Movement Entries (I Spent / I Received / I Moved) */}
        <div className="space-y-2 pt-2">
          <div className="px-1 text-[11.5px] font-bold text-[var(--text-tertiary)] uppercase tracking-wider">
            <span>Manual Entry & Split</span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                onOpenManualAdd('expense');
              }}
              className="p-3.5 rounded-[22px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] text-left active:scale-[0.98] transition-transform min-h-[84px] flex flex-col justify-between"
            >
              <TrendingDown className="w-5 h-5 text-rose-500" />
              <div>
                <span className="block text-[14px] font-bold text-[var(--text-primary)]">Spent</span>
                <span className="block text-[11px] text-[var(--text-secondary)]">Log expense</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                onOpenManualAdd('income');
              }}
              className="p-3.5 rounded-[22px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] text-left active:scale-[0.98] transition-transform min-h-[84px] flex flex-col justify-between"
            >
              <TrendingUp className="w-5 h-5 text-emerald-500" />
              <div>
                <span className="block text-[14px] font-bold text-[var(--text-primary)]">Received</span>
                <span className="block text-[11px] text-[var(--text-secondary)]">Log income</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                onOpenManualAdd('transfer');
              }}
              className="p-3.5 rounded-[22px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] text-left active:scale-[0.98] transition-transform min-h-[84px] flex flex-col justify-between"
            >
              <ArrowLeftRight className="w-5 h-5 text-indigo-400" />
              <div>
                <span className="block text-[14px] font-bold text-[var(--text-primary)]">Moved</span>
                <span className="block text-[11px] text-[var(--text-secondary)]">Transfer</span>
              </div>
            </button>
          </div>

          {/* Quick Split Bill Card */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('medium');
              setIsSplitBillOpen(true);
            }}
            className="w-full rounded-[22px] bg-[var(--bg-surface-1)] border border-[var(--border-subtle)] p-3.5 flex items-center gap-3 active:scale-[0.99] transition-transform text-left"
          >
            <span className="w-10 h-10 rounded-2xl bg-[var(--color-accent-muted)] text-[var(--color-accent)] flex items-center justify-center shrink-0">
              <UsersRound className="w-5 h-5" />
            </span>
            <div className="flex-1 min-w-0">
              <span className="block text-[14px] font-bold text-[var(--text-primary)]">Split a Bill</span>
              <span className="block text-[11.5px] text-[var(--text-secondary)] truncate">
                Calculate equal or custom group shares
              </span>
            </div>
            <ArrowRight className="w-4 h-4 text-[var(--text-tertiary)]" />
          </button>
        </div>
      </FadeThrough>

      {/* Statement Import Sheet (PDF / Excel tables preview) */}
      <StatementImportSheet
        isOpen={isStatementImportOpen}
        onClose={() => {
          setIsStatementImportOpen(false);
          setPreParsedStatement(null);
        }}
        preParsed={preParsedStatement}
      />

      {/* Fullscreen Camera Viewfinder Scanner */}
      <CameraViewfinder
        isOpen={isCameraViewfinderOpen}
        onClose={() => setIsCameraViewfinderOpen(false)}
        onCaptureFrame={(blob) => {
          setIsCameraViewfinderOpen(false);
          runOcrOnBlob(blob);
        }}
        onPickGallery={() => {
          setIsCameraViewfinderOpen(false);
          fileInputRef.current?.click();
        }}
      />

      {/* Split Bill Modal */}
      <SplitBillModal isOpen={isSplitBillOpen} onClose={() => setIsSplitBillOpen(false)} />
    </>
  );
};

/**
 * ScanJourney — Intelligent OCR Extraction Flow.
 * Visual scanning lines, progress checkpoints, and cancel control.
 */
const ScanJourney: React.FC<{ progress: OcrProcessingProgress; onCancel: () => void }> = ({
  progress,
  onCancel,
}) => {
  const done = progress.stage === 'complete';
  const stages = [
    { id: 'preprocessing', label: 'Analyzing layout & contrast polarity' },
    { id: 'recognizing', label: 'Extracting amount, merchant & dates' },
    { id: 'parsing', label: 'Verifying direction & confidence' },
  ];
  const order = ['preprocessing', 'recognizing', 'parsing', 'complete'];
  const stageIdx = Math.max(0, order.indexOf(progress.stage));

  return (
    <div
      className={`rounded-[28px] border border-[var(--border-glass)] bg-[var(--bg-surface-elevated)] p-5 space-y-4 shadow-xl ${
        done ? 'nyvessa-pop' : ''
      }`}
      role="status"
      aria-live="polite"
      aria-label="Reading your payment"
    >
      <div className="flex items-center gap-3">
        <span className="relative flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--color-accent-muted)] text-[var(--color-accent)]">
          <ScanLine className="w-5 h-5 animate-pulse" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-bold text-[var(--text-primary)]">
            {done ? 'Extraction Complete' : 'Analyzing Payment'}
          </h3>
          <p className="text-[12px] text-[var(--text-secondary)] truncate">
            {progress.message || 'Processing on-device...'}
          </p>
        </div>
      </div>

      <ul className="space-y-2.5 pt-1">
        {stages.map((s, i) => {
          const state = done || i < stageIdx ? 'done' : i === stageIdx ? 'active' : 'todo';
          return (
            <li key={s.id} className="flex items-center gap-3" aria-current={state === 'active' ? 'step' : undefined}>
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] ${
                  state === 'done'
                    ? 'bg-emerald-500 text-white'
                    : state === 'active'
                    ? 'bg-[var(--color-accent)] text-white animate-spin'
                    : 'bg-[var(--bg-surface-2)] text-[var(--text-tertiary)]'
                }`}
              >
                {state === 'done' ? (
                  <Check className="h-3 w-3 stroke-[3]" />
                ) : state === 'active' ? (
                  <Loader2 className="h-3 w-3" />
                ) : (
                  <span className="h-1.5 w-1.5 rounded-full bg-current" />
                )}
              </span>
              <span
                className={`text-[12.5px] ${
                  state === 'todo'
                    ? 'text-[var(--text-tertiary)]'
                    : state === 'active'
                    ? 'font-bold text-[var(--color-accent)]'
                    : 'font-medium text-[var(--text-primary)]'
                }`}
              >
                {s.label}
              </span>
            </li>
          );
        })}
      </ul>

      <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-surface-2)]">
        <div
          className="h-full rounded-full bg-[var(--color-accent)] transition-all duration-300"
          style={{ width: `${Math.round(Math.max(0.08, Math.min(1, progress.progress)) * 100)}%` }}
        />
      </div>

      {!done && (
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel scan"
          className="w-full min-h-[44px] rounded-2xl border border-[var(--border-subtle)] text-[12.5px] font-semibold text-[var(--text-secondary)] active:scale-[0.99] transition-transform"
        >
          Cancel
        </button>
      )}
    </div>
  );
};
