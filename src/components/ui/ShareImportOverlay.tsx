import React, { useEffect } from 'react';
import { AlertCircle, CheckCircle2, FileText, LoaderCircle } from 'lucide-react';
import { useShareImportStore } from '../../store/useShareImportStore';

/** A deliberately visible handoff state for shares; extraction never happens silently. */
export const ShareImportOverlay: React.FC = () => {
  const { status, source, message, dismiss } = useShareImportStore();

  useEffect(() => {
    if (status !== 'success') return;
    const timer = window.setTimeout(dismiss, 1000);
    return () => window.clearTimeout(timer);
  }, [status, dismiss]);

  if (status === 'idle') return null;
  const isError = status === 'error';
  const isWorking = status === 'processing';
  const Icon = isWorking ? LoaderCircle : isError ? AlertCircle : CheckCircle2;

  return (
    <div
      className="fixed inset-0 z-toast flex items-end sm:items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-live="assertive"
      aria-label="Share import status"
      // Bottom-anchored on phones: clear the gesture/nav bar (Phase 8).
      style={{ paddingBottom: 'max(16px, var(--safe-bottom))' }}
    >
      <div className="w-full max-w-md rounded-3xl glass-elevated border border-[var(--border-glass)] p-6 text-center shadow-2xl">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--color-accent)]/15 text-[var(--color-accent)]">
          {isWorking ? <LoaderCircle className="h-7 w-7 animate-spin" /> : <Icon className="h-7 w-7" />}
        </div>
        <p className="text-lg font-semibold text-[var(--text-primary)]">{isWorking ? 'Importing into NYVESSA' : isError ? 'Import needs attention' : 'Ready to review'}</p>
        <p className="mt-1 flex items-center justify-center gap-1.5 text-xs text-[var(--text-secondary)]"><FileText className="h-3.5 w-3.5" />{source || 'Shared item'}</p>
        <p className="mt-4 text-sm text-[var(--text-secondary)]">{message}</p>
        {isError && <button type="button" onClick={dismiss} className="mt-5 min-h-[44px] rounded-xl bg-[var(--text-primary)] px-5 text-sm font-semibold text-[var(--bg-canvas)]">Close</button>}
      </div>
    </div>
  );
};
