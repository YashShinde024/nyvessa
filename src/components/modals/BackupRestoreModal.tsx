import React, { useState, useEffect, useRef } from 'react';
import {
  Cloud,
  HardDrive,
  Lock,
  ShieldCheck,
  RefreshCw,
  Upload,
  Download,
  Trash2,
  Check,
  AlertCircle,
  Clock,
  Wifi,
  ChevronRight,
  X,
  FileCheck,
  LogOut,
  Repeat,
  Sparkles,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useToastStore } from '../../store/useToastStore';
import { useTransactionStore } from '../../store/useTransactionStore';
import { triggerHaptic } from '../../utils/haptics';
import { GoogleDriveService } from '../../domain/backup/googleDriveService';
import { BackupService } from '../../domain/backup/backupService';
import { LocalBackupService } from '../../domain/backup/localBackupService';
import { recordLastBackup, readLastBackup, backupHealth, formatBytes, formatBackupDate, type LastBackupInfo } from '../../domain/backup/backupStatus';
import {
  DriveBackupFile,
  BackupProgressState,
  BackupPackage,
  RestorePreviewInfo,
} from '../../domain/backup/types';
import { BackupPasswordModal } from './BackupPasswordModal';
import { RestoreConfirmModal } from './RestoreConfirmModal';
import { PremiumArtwork } from '../ui/PremiumArtwork';
import { Switch } from '../ui/Switch';

interface BackupRestoreModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const BackupRestoreModal: React.FC<BackupRestoreModalProps> = ({ isOpen, onClose }) => {
  const { settings, updateSettings } = useAppStore();
  const { showToast } = useToastStore();
  const liveTxCount = useTransactionStore((s) => s.transactions.length);
  const liveAccountCount = useTransactionStore((s) => s.accounts.length);
  const liveCategoryCount = useTransactionStore((s) => s.categories.length);
  const liveBudgetCount = useTransactionStore((s) => s.budgets.length);
  const [lastBackup, setLastBackup] = useState<LastBackupInfo | null>(null);
  const [quarantinedDb, setQuarantinedDb] = useState(false);

  const [activeTab, setActiveTab] = useState<'drive' | 'local'>('drive');
  const [googleUser, setGoogleUser] = useState(GoogleDriveService.getCurrentUser());
  const [isConnectingGoogle, setIsConnectingGoogle] = useState(false);
  const [driveBackups, setDriveBackups] = useState<DriveBackupFile[]>([]);
  const [isLoadingBackups, setIsLoadingBackups] = useState(false);
  const [backupProgress, setBackupProgress] = useState<BackupProgressState>('idle');
  const [progressMessage, setProgressMessage] = useState<string>('');

  // Password & Restore Modals
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [passwordModalAction, setPasswordModalAction] = useState<
    'drive-backup' | 'local-export' | 'drive-restore' | 'local-restore'
  >('drive-backup');
  const [pendingRestorePayload, setPendingRestorePayload] = useState<string | null>(null);
  const [pendingDriveFileId, setPendingDriveFileId] = useState<string | null>(null);

  // Restore Confirmation State
  const [restorePreview, setRestorePreview] = useState<RestorePreviewInfo | null>(null);
  const [restorePackage, setRestorePackage] = useState<BackupPackage | null>(null);
  const [restoreWarnings, setRestoreWarnings] = useState<string[]>([]);
  const [isRestoring, setIsRestoring] = useState(false);

  // Delete Confirmation State
  const [fileToDelete, setFileToDelete] = useState<DriveBackupFile | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [safetySnapshotFound, setSafetySnapshotFound] = useState(false);

  const localFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const unsubscribe = GoogleDriveService.subscribe((user) => {
      setGoogleUser(user);
      if (user && isOpen) {
        loadDriveBackups();
      }
    });
    return unsubscribe;
  }, [isOpen]);

  // Surface an orphaned pre-restore safety snapshot (previous restore crashed
  // mid-flight). Offer one-tap recovery instead of leaving it write-only.
  // Also surface a quarantined corrupt DB copy and last-backup status.
  useEffect(() => {
    if (!isOpen) return;
    setLastBackup(readLastBackup());
    let cancelled = false;
    (async () => {
      try {
        const { hasRestoreSafetySnapshot, hasQuarantineBinary } = await import('../../database/indexedDbStorage');
        const [found, quar] = await Promise.all([hasRestoreSafetySnapshot(), hasQuarantineBinary()]);
        if (!cancelled) {
          setSafetySnapshotFound(found);
          setQuarantinedDb(quar);
        }
      } catch {
        if (!cancelled) {
          setSafetySnapshotFound(false);
          setQuarantinedDb(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && googleUser) {
      loadDriveBackups();
    }
  }, [isOpen, googleUser]);

  const loadDriveBackups = async () => {
    setIsLoadingBackups(true);
    try {
      const files = await GoogleDriveService.listBackups();
      setDriveBackups(files);
    } catch (err: any) {
      console.warn('Could not list drive backups:', err?.message);
    } finally {
      setIsLoadingBackups(false);
    }
  };

  if (!isOpen) return null;

  // Handle Google Drive Connect
  const handleConnectGoogle = async () => {
    if (isConnectingGoogle) return;
    triggerHaptic('light');
    setIsConnectingGoogle(true);
    try {
      const res = await GoogleDriveService.connect();
      if (res?.user) {
        setGoogleUser(res.user);
        showToast(`Connected as ${res.user.email}`);
        await loadDriveBackups();
      }
    } catch (err: any) {
      triggerHaptic('error');
      showToast(err?.message || 'Google Drive connection failed');
    } finally {
      setIsConnectingGoogle(false);
    }
  };

  // Handle Google Drive Disconnect
  const handleDisconnectGoogle = async () => {
    triggerHaptic('medium');
    await GoogleDriveService.disconnect();
    setGoogleUser(null);
    setDriveBackups([]);
    showToast('Google Drive disconnected. Local data preserved.');
  };

  // Trigger Backup Creation Flow
  const handleStartDriveBackup = () => {
    triggerHaptic('light');
    if (!googleUser) {
      handleConnectGoogle();
      return;
    }
    setPasswordModalAction('drive-backup');
    setIsPasswordModalOpen(true);
  };

  const handleStartLocalExport = () => {
    triggerHaptic('light');
    setPasswordModalAction('local-export');
    setIsPasswordModalOpen(true);
  };

  // Execute Password Modal Submission
  const handlePasswordSubmit = async (password: string) => {
    setIsPasswordModalOpen(false);

    if (passwordModalAction === 'drive-backup') {
      try {
        setBackupProgress('preparing');
        setProgressMessage('Preparing local dataset...');
        triggerHaptic('light');

        // Small delay for UI smoothness
        await new Promise((r) => setTimeout(r, 150));
        setBackupProgress('encrypting');
        setProgressMessage('Encrypting locally (AES-256-GCM)...');

        const { fileName, encryptedString, rawPackage } = await BackupService.createEncryptedBackup(password);

        setBackupProgress('uploading');
        setProgressMessage('Uploading to Google Drive...');

        const uploaded = await GoogleDriveService.uploadBackup(fileName, encryptedString);
        recordLastBackup({
          at: Date.now(),
          sizeBytes: encryptedString.length,
          txCount: rawPackage.data.transactions.length,
          accountCount: rawPackage.data.accounts.length,
          storage: 'drive',
        });
        setLastBackup(readLastBackup());
        setBackupProgress('complete');
        setProgressMessage('Encrypted backup uploaded successfully!');
        triggerHaptic('success');
        showToast('Backup saved to Google Drive');

        // Refresh backups list
        await loadDriveBackups();

        setTimeout(() => {
          setBackupProgress('idle');
          setProgressMessage('');
        }, 2000);
      } catch (err: any) {
        setBackupProgress('failed');
        setProgressMessage(err?.message || 'Backup failed');
        triggerHaptic('error');
        showToast(err?.message || 'Backup upload failed');
        setTimeout(() => {
          setBackupProgress('idle');
          setProgressMessage('');
        }, 3000);
      }
    } else if (passwordModalAction === 'local-export') {
      try {
        triggerHaptic('light');
        const res = await LocalBackupService.exportEncryptedFile(password);
        recordLastBackup({
          at: Date.now(),
          sizeBytes: res.sizeBytes,
          txCount: useTransactionStore.getState().transactions.length,
          accountCount: useTransactionStore.getState().accounts.length,
          storage: 'local',
        });
        setLastBackup(readLastBackup());
        triggerHaptic('success');
        showToast(`Saved ${res.fileName}`);
      } catch (err: any) {
        triggerHaptic('error');
        showToast(err?.message || 'Failed to export backup file');
      }
    } else if (passwordModalAction === 'drive-restore') {
      if (!pendingDriveFileId) return;
      try {
        setIsRestoring(true);
        triggerHaptic('light');
        const encryptedContent = await GoogleDriveService.downloadBackup(pendingDriveFileId);
        const validation = await BackupService.validateAndPreview(encryptedContent, password);

        if (!validation.isValid) {
          triggerHaptic('error');
          const extra = validation.errors.length > 1 ? ` (+${validation.errors.length - 1} more)` : '';
          showToast(`${validation.errors[0] || 'Decryption failed or invalid backup'}${extra}`);
          return;
        }

        if (validation.preview && validation.parsedPackage) {
          setRestorePreview(validation.preview);
          setRestorePackage(validation.parsedPackage);
          setRestoreWarnings(validation.warnings || []);
        }
      } catch (err: any) {
        triggerHaptic('error');
        showToast(err?.message || 'Failed to download or decrypt backup');
      } finally {
        setIsRestoring(false);
      }
    } else if (passwordModalAction === 'local-restore') {
      if (!pendingRestorePayload) return;
      try {
        setIsRestoring(true);
        const validation = await BackupService.validateAndPreview(pendingRestorePayload, password);

        if (!validation.isValid) {
          triggerHaptic('error');
          const extra = validation.errors.length > 1 ? ` (+${validation.errors.length - 1} more)` : '';
          showToast(`${validation.errors[0] || 'Decryption failed or invalid backup'}${extra}`);
          return;
        }

        if (validation.preview && validation.parsedPackage) {
          setRestorePreview(validation.preview);
          setRestorePackage(validation.parsedPackage);
          setRestoreWarnings(validation.warnings || []);
        }
      } catch (err: any) {
        triggerHaptic('error');
        showToast(err?.message || 'Decryption failed');
      } finally {
        setIsRestoring(false);
      }
    }
  };

  // Perform Final Confirmed Restore
  const handleExecuteRestore = async () => {
    if (!restorePackage) return;
    setIsRestoring(true);
    try {
      await BackupService.restoreValidatedBackup(restorePackage);
      triggerHaptic('success');
      showToast('Database restored successfully');
      setRestorePreview(null);
      setRestorePackage(null);
      setRestoreWarnings([]);
      setPendingRestorePayload(null);
      setPendingDriveFileId(null);
      setSafetySnapshotFound(false);
      onClose();
    } catch (err: any) {
      triggerHaptic('error');
      showToast(err?.message || 'Restore failed. Previous data restored.');
    } finally {
      setIsRestoring(false);
    }
  };

  // Handle Drive File Restore Click
  const handleDriveRestoreClick = (file: DriveBackupFile) => {
    triggerHaptic('light');
    setPendingDriveFileId(file.id);
    setPasswordModalAction('drive-restore');
    setIsPasswordModalOpen(true);
  };

  // Handle Drive File Delete Click
  const handleConfirmDelete = async () => {
    if (!fileToDelete) return;
    setIsDeleting(true);
    try {
      triggerHaptic('medium');
      await GoogleDriveService.deleteBackup(fileToDelete.id);
      showToast('Backup removed from Google Drive');
      setFileToDelete(null);
      await loadDriveBackups();
    } catch (err: any) {
      triggerHaptic('error');
      showToast(err?.message || 'Failed to delete backup from Drive');
    } finally {
      setIsDeleting(false);
    }
  };

  // Handle Local File Selection
  const handleLocalFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const content = await LocalBackupService.readFileContent(file);
      setPendingRestorePayload(content);
      setPasswordModalAction('local-restore');
      setIsPasswordModalOpen(true);
    } catch {
      showToast('Failed to read selected file');
    }
    // reset input
    if (localFileInputRef.current) {
      localFileInputRef.current.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto" style={{ paddingTop: 'max(12px, var(--safe-top))', paddingBottom: 'max(12px, var(--safe-bottom))' }}>
      {/* Backdrop — v0.4: use canonical glass-elevated (no ad-hoc blur). */}
      <div className="fixed inset-0 bg-black/70 glass-elevated transition-opacity" onClick={onClose} />

      {/* Modal Container */}
      <div className="relative w-full max-w-md glass-card bg-white/95 dark:bg-[#0C0E14]/95 rounded-3xl p-5 shadow-2xl border border-slate-200/80 dark:border-white/[0.08] z-10 space-y-4 my-auto animate-in fade-in zoom-in-95 duration-200">
        {/* Backup artwork — security/data motif */}
        <div className="flex justify-center pt-1" aria-hidden>
          <PremiumArtwork variant="backup" animated={false} className="h-20 w-auto opacity-90" />
        </div>
        {/* Header */}
        <div className="flex items-center justify-between pb-1 border-b border-slate-100 dark:border-white/[0.04]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-500 flex items-center justify-center shrink-0">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-neutral-100">
                Backup & Restore
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-neutral-400">
                Encrypted on-device snapshot storage
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close backup and restore"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center text-slate-400 hover:text-slate-600 dark:text-neutral-500 dark:hover:text-neutral-300 rounded-xl transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Source Navigation Tabs */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-white/[0.04] rounded-2xl">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setActiveTab('drive');
            }}
            className={`py-2 px-3 rounded-xl text-xs font-medium flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeTab === 'drive'
                ? 'bg-white text-slate-900 dark:bg-white/[0.12] dark:text-white shadow-xs font-semibold'
                : 'text-slate-500 dark:text-neutral-400 hover:text-slate-800 dark:hover:text-neutral-200'
            }`}
          >
            <Cloud className="w-3.5 h-3.5" />
            <span>Google Drive</span>
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setActiveTab('local');
            }}
            className={`py-2 px-3 rounded-xl text-xs font-medium flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeTab === 'local'
                ? 'bg-white text-slate-900 dark:bg-white/[0.12] dark:text-white shadow-xs font-semibold'
                : 'text-slate-500 dark:text-neutral-400 hover:text-slate-800 dark:hover:text-neutral-200'
            }`}
          >
            <HardDrive className="w-3.5 h-3.5" />
            <span>Local Backup</span>
          </button>
        </div>

        {/* BACKUP CENTER STATUS DASHBOARD */}
        {(() => {
          const health = backupHealth(lastBackup);
          const healthy = health === 'healthy';
          return (
            <div className="p-4 rounded-2xl border space-y-3 bg-slate-50 dark:bg-white/[0.02] border-slate-200/60 dark:border-white/[0.04]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck className={`w-4 h-4 ${healthy ? 'text-emerald-500' : 'text-amber-500'}`} />
                  <span className="text-xs font-bold text-slate-900 dark:text-neutral-100">Backup Status</span>
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                    healthy
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                      : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25'
                  }`}
                >
                  {healthy ? 'Healthy' : 'Needs Attention'}
                </span>
              </div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
                <div>
                  <dt className="text-slate-500 dark:text-neutral-500">Last backup</dt>
                  <dd className="font-semibold text-slate-800 dark:text-neutral-200 font-mono">
                    {lastBackup ? formatBackupDate(lastBackup.at) : 'Never'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-neutral-500">Backup size</dt>
                  <dd className="font-semibold text-slate-800 dark:text-neutral-200 font-mono">
                    {lastBackup ? formatBytes(lastBackup.sizeBytes) : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-neutral-500">Database records</dt>
                  <dd className="font-semibold text-slate-800 dark:text-neutral-200 font-mono">
                    {liveTxCount} tx · {liveAccountCount} ac · {liveCategoryCount} cat · {liveBudgetCount} bud
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-neutral-500">Storage</dt>
                  <dd className="font-semibold text-slate-800 dark:text-neutral-200">
                    Local{googleUser ? ' · Google Drive' : ''}{lastBackup ? ` · last via ${lastBackup.storage === 'drive' ? 'Drive' : 'file'}` : ''}
                  </dd>
                </div>
              </dl>
              <div className="flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-neutral-500 font-mono">
                <Lock className="w-3 h-3" />
                AES-256-GCM · PBKDF2-SHA256 100k · encrypted on this device
              </div>
            </div>
          );
        })()}

        {quarantinedDb && (
          <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-[11px] text-rose-800 dark:text-rose-300 space-y-1.5">
            <div className="font-bold flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5" />
              A corrupt database copy is quarantined on this device.
            </div>
            <p className="leading-relaxed">
              Your current data was rebuilt cleanly. The quarantined copy is kept only for inspection —
              it was rejected safely and will never overwrite good data.
            </p>
            <button
              type="button"
              onClick={async () => {
                try {
                  const { clearQuarantineBinary } = await import('../../database/indexedDbStorage');
                  await clearQuarantineBinary();
                  setQuarantinedDb(false);
                  showToast('Quarantined copy discarded');
                } catch {
                  showToast('Could not discard the quarantined copy');
                }
              }}
              className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-[11px] font-semibold"
            >
              Discard quarantined copy
            </button>
          </div>
        )}

        {safetySnapshotFound && (
          <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
            <span>A previous restore was interrupted. A safety snapshot of your prior data exists on this device.</span>
            <button
              type="button"
              onClick={async () => {
                try {
                  const { loadRestoreSafetySnapshot, clearRestoreSafetySnapshot } = await import('../../database/indexedDbStorage');
                  const snap = await loadRestoreSafetySnapshot();
                  if (!snap) {
                    showToast('No safety snapshot available');
                    return;
                  }
                  const { SQLiteEngine } = await import('../../database/sqlite');
                  await SQLiteEngine.restoreDatabase(snap);
                  await useTransactionStore.getState().loadAllData();
                  await clearRestoreSafetySnapshot();
                  setSafetySnapshotFound(false);
                  showToast('Recovered data from safety snapshot');
                } catch (e: unknown) {
                  showToast(e instanceof Error ? e.message : 'Recovery failed');
                }
              }}
              className="px-2.5 py-1.5 rounded-lg bg-amber-600 text-white text-[11px] font-semibold shrink-0"
            >
              Recover
            </button>
          </div>
        )}

        {/* TAB 1: GOOGLE DRIVE BACKUP */}
        {activeTab === 'drive' && (
          <div className="space-y-4">
            {/* Connection Status Card */}
            {!googleUser ? (
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200/60 dark:border-white/[0.04] space-y-3">
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-slate-900 dark:text-neutral-100">
                    Connect Google Account
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-neutral-400 leading-relaxed">
                    Store encrypted backups on your personal Google Drive. Your financial data is encrypted on this device before upload and never processed as plaintext.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isConnectingGoogle}
                  onClick={handleConnectGoogle}
                  className="w-full py-2.5 px-3 rounded-xl bg-white dark:bg-neutral-800 border border-slate-200 dark:border-neutral-700 hover:bg-slate-50 dark:hover:bg-neutral-750 text-slate-800 dark:text-neutral-100 text-xs font-semibold shadow-xs flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-60"
                >
                  {isConnectingGoogle ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-slate-400 border-t-indigo-600 rounded-full animate-spin" />
                      <span>Connecting to Google...</span>
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4" viewBox="0 0 48 48">
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                      </svg>
                      <span>Connect Google Drive</span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <div className="p-3.5 rounded-2xl bg-emerald-500/[0.06] border border-emerald-500/20 flex items-center justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-500 flex items-center justify-center shrink-0">
                    <Check className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-slate-900 dark:text-neutral-100">
                        Google Drive Connected
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-neutral-400 truncate">
                      {googleUser.email}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {/* Switch to a different Google account via the account picker */}
                  <button
                    type="button"
                    disabled={isConnectingGoogle}
                    onClick={handleConnectGoogle}
                    aria-label="Change Google account"
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center text-slate-400 hover:text-indigo-500 dark:text-neutral-500 dark:hover:text-indigo-400 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                    title="Change account"
                  >
                    <Repeat className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleDisconnectGoogle}
                    aria-label="Disconnect Google Drive"
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center text-slate-400 hover:text-rose-500 dark:text-neutral-500 dark:hover:text-rose-400 rounded-lg transition-colors cursor-pointer"
                    title="Disconnect Google Drive"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Backup Now Action Bar */}
            <div className="space-y-2">
              <button
                type="button"
                disabled={backupProgress !== 'idle' && backupProgress !== 'complete' && backupProgress !== 'failed'}
                onClick={handleStartDriveBackup}
                className="w-full py-3 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {backupProgress !== 'idle' && backupProgress !== 'complete' && backupProgress !== 'failed' ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>{progressMessage}</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4" />
                    <span>Backup to Google Drive Now</span>
                  </>
                )}
              </button>

              {backupProgress === 'complete' && (
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[11px] flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>{progressMessage}</span>
                </div>
              )}
            </div>

            {/* Automatic Backup Config */}
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200/60 dark:border-white/[0.04] space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-medium text-slate-900 dark:text-neutral-200">
                    Automatic Backup
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-neutral-500">
                    Periodically sync encrypted snapshots to Drive
                  </div>
                </div>
                <Switch
                  checked={settings.autoBackupEnabled ?? false}
                  onChange={(checked) => {
                    triggerHaptic('light');
                    updateSettings({ autoBackupEnabled: checked });
                    showToast(checked ? 'Automatic backup enabled' : 'Automatic backup disabled');
                  }}
                />
              </div>

              {settings.autoBackupEnabled && (
                <div className="pt-2 border-t border-slate-200/60 dark:border-white/[0.04] space-y-2.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-500 dark:text-neutral-400">Frequency</span>
                    <div className="flex gap-1 p-0.5 glass-panel-subtle rounded-lg">
                      {(['daily', 'weekly', 'monthly'] as const).map((freq) => (
                        <button
                          key={freq}
                          type="button"
                          onClick={() => {
                            triggerHaptic('selection');
                            updateSettings({ backupFrequency: freq });
                          }}
                          className={`py-1 px-2 rounded-md capitalize text-[10px] font-medium transition-all ${
                            settings.backupFrequency === freq
                              ? 'bg-slate-900 text-white dark:bg-white/[0.14] dark:text-white font-semibold'
                              : 'text-slate-500 dark:text-neutral-400'
                          }`}
                        >
                          {freq}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-500 dark:text-neutral-400 flex items-center gap-1">
                      <Wifi className="w-3 h-3" />
                      Wi-Fi Only
                    </span>
                    <Switch
                      checked={settings.backupWifiOnly ?? true}
                      onChange={(checked) => {
                        triggerHaptic('light');
                        updateSettings({ backupWifiOnly: checked });
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Backups in Google Drive */}
            {googleUser && (
              <div className="space-y-2">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-neutral-400 uppercase tracking-wider">
                    Drive Snapshots ({driveBackups.length})
                  </span>
                  <button
                    type="button"
                    onClick={loadDriveBackups}
                    className="text-[11px] text-indigo-500 hover:text-indigo-600 flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${isLoadingBackups ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>

                {isLoadingBackups && driveBackups.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-400 dark:text-neutral-500">
                    Loading backups from Google Drive...
                  </div>
                ) : driveBackups.length === 0 ? (
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/[0.02] border border-dashed border-slate-200 dark:border-neutral-800 text-center text-xs text-slate-500 dark:text-neutral-400">
                    No encrypted backups in your Google Drive yet. Tap "Backup to Google Drive Now" to create your first snapshot.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                    {driveBackups.map((file) => (
                      <div
                        key={file.id}
                        className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200/60 dark:border-white/[0.04] flex items-center justify-between text-xs"
                      >
                        <div className="min-w-0 flex-1 pr-2">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-slate-800 dark:text-neutral-200 truncate">
                              {file.formattedDate}
                            </span>
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 font-mono">
                              AES-256
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 dark:text-neutral-500 font-mono mt-0.5">
                            {file.formattedSize}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleDriveRestoreClick(file)}
                            className="py-1 px-2 rounded-lg bg-indigo-50 dark:bg-indigo-500/10 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 text-[11px] font-medium transition-colors cursor-pointer"
                          >
                            Restore
                          </button>
                          <button
                            type="button"
                            onClick={() => setFileToDelete(file)}
                            className="p-1 text-slate-400 hover:text-rose-500 dark:text-neutral-500 dark:hover:text-rose-400 rounded-lg transition-colors cursor-pointer"
                            title="Delete backup"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: LOCAL ENCRYPTED BACKUP */}
        {activeTab === 'local' && (
          <div className="space-y-3">
            {/* Export Card */}
            <div
              onClick={handleStartLocalExport}
              className="p-4 rounded-2xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200/60 dark:border-white/[0.04] hover:bg-slate-100/70 dark:hover:bg-white/[0.04] transition-all cursor-pointer space-y-2"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center shrink-0">
                    <Download className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-neutral-100">
                      Export Encrypted Backup (.enc)
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                      Save a password-protected file to your device
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 dark:text-neutral-600" />
              </div>
            </div>

            {/* Import Card */}
            <div
              onClick={() => {
                triggerHaptic('light');
                localFileInputRef.current?.click();
              }}
              className="p-4 rounded-2xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200/60 dark:border-white/[0.04] hover:bg-slate-100/70 dark:hover:bg-white/[0.04] transition-all cursor-pointer space-y-2"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
                    <Upload className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-neutral-100">
                      Restore from Local Backup File
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                      Select or drop a previous .enc backup file
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 dark:text-neutral-600" />
              </div>
              <input
                ref={localFileInputRef}
                type="file"
                accept=".enc,.json"
                onChange={handleLocalFileChange}
                className="hidden"
              />
            </div>

            {/* Local Security Disclaimer */}
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200/50 dark:border-white/[0.03] space-y-1 text-[11px]">
              <div className="font-semibold text-slate-800 dark:text-neutral-200 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                Cross-Device Compatible
              </div>
              <p className="text-[10px] text-slate-500 dark:text-neutral-400 leading-relaxed">
                Exported files contain your complete transaction history and preferences, protected by 100,000 PBKDF2 iterations and AES-256-GCM.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Password Entry / Creation Modal */}
      <BackupPasswordModal
        isOpen={isPasswordModalOpen}
        onClose={() => setIsPasswordModalOpen(false)}
        onSubmit={handlePasswordSubmit}
        title={
          passwordModalAction.includes('backup') || passwordModalAction.includes('export')
            ? 'Set Backup Password'
            : 'Enter Backup Password'
        }
        subtitle={
          passwordModalAction.includes('backup') || passwordModalAction.includes('export')
            ? 'This password encrypts your file using AES-256-GCM.'
            : 'Provide the password used when creating this backup.'
        }
        isConfirmRequired={
          passwordModalAction.includes('backup') || passwordModalAction.includes('export')
        }
        actionButtonLabel={
          passwordModalAction.includes('backup') || passwordModalAction.includes('export')
            ? 'Encrypt & Save'
            : 'Decrypt & Preview'
        }
      />

      {/* Restore Inspection & Safety Confirmation Modal */}
      {restorePreview && restorePackage && (
        <RestoreConfirmModal
          isOpen={true}
          onClose={() => {
            setRestorePreview(null);
            setRestorePackage(null);
            setRestoreWarnings([]);
            // Clear stale pending payloads so a cancelled restore cannot be
            // re-triggered accidentally.
            setPendingRestorePayload(null);
            setPendingDriveFileId(null);
          }}
          preview={restorePreview}
          backupPackage={restorePackage}
          warnings={restoreWarnings}
          onConfirmRestore={handleExecuteRestore}
          isRestoring={isRestoring}
        />
      )}

      {/* Delete Drive File Confirmation Dialog */}
      {fileToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ paddingTop: 'max(16px, var(--safe-top))', paddingBottom: 'max(16px, var(--safe-bottom))' }}>
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-md"
            onClick={() => !isDeleting && setFileToDelete(null)}
          />
          <div className="relative w-full max-w-xs glass-card bg-white/95 dark:bg-[#0E1015]/95 rounded-2xl p-5 shadow-2xl border border-slate-200/80 dark:border-white/[0.08] z-10 space-y-3.5 animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center shrink-0">
                <Trash2 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-semibold text-slate-900 dark:text-neutral-100">
                  Delete Backup?
                </h3>
                <p className="text-[10px] text-slate-500 dark:text-neutral-400">
                  Remove from Google Drive
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-neutral-300 leading-relaxed">
              This encrypted snapshot ({fileToDelete.formattedDate}) will be permanently deleted from your Google Drive.
            </p>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setFileToDelete(null)}
                className="flex-1 py-2 px-3 rounded-xl text-xs font-medium text-slate-600 dark:text-neutral-400 hover:bg-slate-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="flex-1 py-2 px-3 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isDeleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
