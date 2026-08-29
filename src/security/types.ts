export type AutoLockInterval = 0 | 1 | 5 | 15 | -1; // 0 = Immediately, -1 = Never, others in minutes

export interface BiometricStatus {
  isAvailable: boolean;
  biometryType: 'fingerprint' | 'face' | 'iris' | 'platform' | 'none';
  enrolled: boolean;
  error?: string;
}

export interface StoredPinHash {
  saltHex: string;
  hashHex: string;
  iterations: number;
  length: number;
  createdAt: number;
}

export interface SecurityConfig {
  isAppLockEnabled: boolean;
  isBiometricEnabled: boolean;
  autoLockInterval: AutoLockInterval;
  isScreenPrivacyEnabled: boolean;
  maskSensitiveAmounts: boolean;
  failedAttempts: number;
  lockoutUntil: number | null;
}

export interface EncryptionEnvelope {
  version: number;
  algorithm: 'AES-256-GCM';
  ivHex: string;
  saltHex: string;
  ciphertextHex: string;
  tagHex?: string;
  createdAt: string;
  checksumSha256: string;
}
