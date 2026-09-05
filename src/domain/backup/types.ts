import { Transaction, Account, Category, Budget, AppSettings } from '../../types';

export const CURRENT_BACKUP_FORMAT_VERSION = 1;
export const CURRENT_SCHEMA_VERSION = 1;
export const APP_VERSION = '2.1.0';

export interface BackupMerchantRule {
  id: string;
  merchantPattern: string;
  categoryId: string;
  subcategoryId?: string;
  confidence: number;
}

export interface BackupAccount extends Account {
  /** Raw opening balance — preserved separately from ledger-derived balance. */
  initialBalancePaise?: number;
}

export interface BackupFinancialData {
  transactions: Transaction[];
  accounts: BackupAccount[];
  categories: Category[];
  budgets: Budget[];
  merchantRules: BackupMerchantRule[];
}

export interface BackupUserPreferences {
  currency: string;
  currencySymbol: string;
  monthlyIncome: number;
  monthlyBudget: number;
  theme: string;
  smartCategoryLearning: boolean;
  maskSensitiveData: boolean;
  hapticsEnabled: boolean;
}

export interface BackupMetadata {
  transactionCount: number;
  accountCount: number;
  categoryCount: number;
  budgetCount: number;
  dateRange: {
    earliest: string | null;
    latest: string | null;
  };
  totalExpensePaise: number;
  totalIncomePaise: number;
  clientIdentifier: string;
}

export interface BackupPackage {
  formatVersion: number;
  schemaVersion: number;
  appVersion: string;
  createdAt: number;
  createdAtIso: string;
  currency: string;
  data: BackupFinancialData;
  userPreferences: BackupUserPreferences;
  metadata: BackupMetadata;
}

export interface EncryptedBackupEnvelope {
  nyvessaEnvelope: boolean;
  /**
   * Legacy format flag kept for backward compatibility with backups created
   * before the Nyvessa rename. New backups write both flags; validation
   * accepts either so old encrypted files still restore.
   */
  lumaEnvelope?: boolean;
  formatVersion: number;
  appVersion: string;
  createdAt: number;
  createdAtIso: string;
  encryption: {
    algorithm: 'AES-256-GCM';
    kdf: 'PBKDF2-SHA256';
    iterations: number;
    saltHex: string;
    ivHex: string;
  };
  checksumSha256: string;
  ciphertextHex: string;
}

export interface RestorePreviewInfo {
  formatVersion: number;
  schemaVersion: number;
  appVersion: string;
  createdAt: number;
  createdAtIso: string;
  currency: string;
  transactionCount: number;
  accountCount: number;
  categoryCount: number;
  budgetCount: number;
  merchantRuleCount: number;
  dateRange: {
    earliest: string | null;
    latest: string | null;
  };
  totalExpensePaise: number;
  totalIncomePaise: number;
}

export interface BackupValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  preview?: RestorePreviewInfo;
  parsedPackage?: BackupPackage;
}

export interface DriveBackupFile {
  id: string;
  name: string;
  sizeBytes: number;
  createdTime: string;
  modifiedTime: string;
  formattedDate: string;
  formattedSize: string;
}

export type BackupProgressState =
  | 'idle'
  | 'preparing'
  | 'encrypting'
  | 'uploading'
  | 'complete'
  | 'failed';

export type RestoreProgressState =
  | 'idle'
  | 'downloading'
  | 'validating'
  | 'decrypting'
  | 'restoring'
  | 'complete'
  | 'failed';

export interface GoogleDriveUser {
  email: string;
  displayName?: string;
  photoUrl?: string;
}
