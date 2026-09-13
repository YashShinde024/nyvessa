/**
 * NYVESSA 0.6 — canonical domain errors.
 * UI maps these to localized, user-safe messages. Never leak internals.
 */
export type DomainErrorKind =
  | 'ValidationError'
  | 'DatabaseError'
  | 'OcrError'
  | 'ImportError'
  | 'BackupError'
  | 'SecurityError'
  | 'NotificationError'
  | 'NavigationError';

export class DomainError extends Error {
  readonly kind: DomainErrorKind;
  readonly retryable: boolean;
  constructor(kind: DomainErrorKind, message: string, opts?: { retryable?: boolean; cause?: unknown }) {
    super(message);
    this.name = kind;
    this.kind = kind;
    this.retryable = opts?.retryable ?? false;
    if (opts?.cause !== undefined) (this as { cause?: unknown }).cause = opts.cause;
  }
}

export const Errors = {
  validation: (m: string) => new DomainError('ValidationError', m),
  database: (m: string, o?: { retryable?: boolean; cause?: unknown }) => new DomainError('DatabaseError', m, o),
  ocr: (m: string, o?: { retryable?: boolean; cause?: unknown }) => new DomainError('OcrError', m, o),
  import: (m: string, o?: { retryable?: boolean; cause?: unknown }) => new DomainError('ImportError', m, o),
  backup: (m: string, o?: { retryable?: boolean; cause?: unknown }) => new DomainError('BackupError', m, o),
  security: (m: string) => new DomainError('SecurityError', m),
  notification: (m: string) => new DomainError('NotificationError', m),
};

/** Map a domain error to a user-safe string (i18n key owners replace text). */
export function toUserMessage(e: unknown): string {
  if (e instanceof DomainError) return e.message;
  if (e instanceof Error) return e.message;
  return 'Something went wrong. Please try again.';
}
