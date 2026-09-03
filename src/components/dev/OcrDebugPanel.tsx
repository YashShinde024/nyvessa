/**
 * Developer-only OCR diagnostics (OCR V3 debug mode).
 *
 * Rendered exclusively behind `import.meta.env.DEV` plus an explicit
 * console opt-in (`window.__NYVESSA_OCR_DEBUG = true`). Never part of
 * production UI, settings, or release builds — the entire module is
 * dead-code-eliminated from prod bundles via the DEV guard at call sites.
 */
import React from 'react';

interface OcrDebugPanelProps {
  docType?: string;
  overallConfidence?: number;
  fieldConfidences?: Record<string, number | undefined>;
  debug?: {
    topAmountCandidates?: unknown;
    merchantCandidates?: unknown;
    dateCandidates?: unknown;
    hadSpatialEvidence?: boolean;
  } | null;
  rawText?: string;
}

export function isOcrDebugEnabled(): boolean {
  try {
    return (
      import.meta.env.DEV &&
      typeof window !== 'undefined' &&
      (window as unknown as { __NYVESSA_OCR_DEBUG?: boolean }).__NYVESSA_OCR_DEBUG === true
    );
  } catch {
    return false;
  }
}

export const OcrDebugPanel: React.FC<OcrDebugPanelProps> = ({
  docType,
  overallConfidence,
  fieldConfidences,
  debug,
  rawText,
}) => {
  if (!isOcrDebugEnabled()) return null;
  return (
    <details className="rounded-2xl border border-dashed border-slate-400/50 p-3 text-[11px] font-mono text-slate-600 dark:text-neutral-400 space-y-2">
      <summary className="cursor-pointer font-bold">OCR DEBUG (dev only)</summary>
      <div>docType: {docType ?? '—'} · overall: {overallConfidence?.toFixed(2) ?? '—'}</div>
      <div>fields: {JSON.stringify(fieldConfidences ?? {})}</div>
      <div>spatial evidence: {debug?.hadSpatialEvidence ? 'yes' : 'no'}</div>
      <div>amount candidates: {JSON.stringify(debug?.topAmountCandidates ?? [])}</div>
      <div>merchant candidates: {JSON.stringify(debug?.merchantCandidates ?? null)}</div>
      <div>date candidates: {JSON.stringify(debug?.dateCandidates ?? null)}</div>
      <details>
        <summary className="cursor-pointer">raw OCR text</summary>
        <pre className="whitespace-pre-wrap break-words max-h-48 overflow-y-auto">{rawText ?? ''}</pre>
      </details>
    </details>
  );
};
