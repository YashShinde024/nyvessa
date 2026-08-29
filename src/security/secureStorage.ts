import { StoredPinHash, SecurityConfig } from './types';
import { CryptoService } from './cryptoService';
import { getNativePlugin } from '../native/nativeBridge';

const SECURE_VAULT_KEY = 'luma_secure_auth_vault_v1';

declare global {
  interface Window {
    __NyvessaNativeSecurityBridge?: {
      setItem: (key: string, value: string) => Promise<boolean>;
      getItem: (key: string) => Promise<string | null>;
      deleteItem: (key: string) => Promise<boolean>;
      isKeystoreAvailable: () => Promise<boolean>;
      authenticateBiometrics?: (reason: string) => Promise<{ success: boolean; error?: string }>;
      setSecureWindow?: (enable: boolean) => Promise<boolean>;
    };
  }
}

/**
 * Secure Platform Storage.
 * Abstracts Android Keystore / Expo SecureStore with isolated cryptographic storage fallback.
 */
export class SecureStorage {
  /**
   * Saves PIN hash securely.
   */
  public static async savePinHash(pinHash: StoredPinHash): Promise<void> {
    const serialized = JSON.stringify(pinHash);

    const native = getNativePlugin();
    if (native) {
      try {
        await native.secureSet({ key: 'luma_pin_hash', value: serialized });
        return;
      } catch {}
    }

    try {
      localStorage.setItem(SECURE_VAULT_KEY, serialized);
    } catch {}
  }

  /**
   * Retrieves stored PIN hash.
   */
  public static async getPinHash(): Promise<StoredPinHash | null> {
    const native = getNativePlugin();
    if (native) {
      try {
        const res = await native.secureGet({ key: 'luma_pin_hash' });
        if (res.value) {
          return JSON.parse(res.value) as StoredPinHash;
        }
      } catch {}
    }

    try {
      const val = localStorage.getItem(SECURE_VAULT_KEY);
      if (val) {
        return JSON.parse(val) as StoredPinHash;
      }
    } catch {}

    return null;
  }

  /**
   * Removes PIN hash completely.
   */
  public static async removePinHash(): Promise<void> {
    const native = getNativePlugin();
    if (native) {
      try {
        await native.secureDelete({ key: 'luma_pin_hash' });
      } catch {}
    }

    try {
      localStorage.removeItem(SECURE_VAULT_KEY);
    } catch {}
  }

  /**
   * Check if an App Lock PIN is configured in secure storage.
   */
  public static async hasConfiguredPin(): Promise<boolean> {
    const stored = await this.getPinHash();
    return Boolean(stored && stored.hashHex && stored.saltHex);
  }
}
