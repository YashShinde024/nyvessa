/**
 * Backup Center status layer (Phase 4). Records lightweight metadata about
 * the last successful backup (localStorage, guarded) and derives a health
 * verdict. No financial payload is stored here — only counts, sizes, dates.
 */

export type BackupHealth = 'healthy' | 'needs-attention';
export type BackupStorageKind = 'drive' | 'local';

export interface LastBackupInfo {
  at: number; // epoch ms
  sizeBytes: number;
  txCount: number;
  accountCount: number;
  storage: BackupStorageKind;
}

const KEY = 'nyvessa_last_backup_v1';
const HEALTHY_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export function recordLastBackup(info: LastBackupInfo): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(info));
  } catch {
    // Storage full/blocked — status degrades gracefully to unknown.
  }
}

export function readLastBackup(): LastBackupInfo | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<LastBackupInfo>;
    if (typeof p.at !== 'number' || !Number.isFinite(p.at)) return null;
    return {
      at: p.at,
      sizeBytes: typeof p.sizeBytes === 'number' ? p.sizeBytes : 0,
      txCount: typeof p.txCount === 'number' ? p.txCount : 0,
      accountCount: typeof p.accountCount === 'number' ? p.accountCount : 0,
      storage: p.storage === 'local' ? 'local' : 'drive',
    };
  } catch {
    return null;
  }
}

/** Healthy = backed up within the last 7 days. Otherwise needs attention. */
export function backupHealth(last: LastBackupInfo | null, now = Date.now()): BackupHealth {
  if (!last) return 'needs-attention';
  return now - last.at <= HEALTHY_WINDOW_MS ? 'healthy' : 'needs-attention';
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatBackupDate(at: number): string {
  try {
    return new Date(at).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}
