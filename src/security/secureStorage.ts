import { StoredPinHash } from './types';
import { getNativePlugin } from '../native/nativeBridge';

const PIN_KEY = 'nyvessa_pin_hash';
const LEGACY_PIN_KEY = 'luma_pin_hash';
const VAULT_KEY = 'nyvessa_secure_auth_vault_v1';
const LEGACY_VAULT_KEY = 'luma_secure_auth_vault_v1';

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
 * Android: Keystore-backed EncryptedSharedPreferences via the NyvessaNative
 * plugin. Web preview only: localStorage fallback (never used on Android).
 * Legacy `luma_*` keys are migrated to the `nyvessa_*` namespace on first
 * read so existing installs keep their PIN.
 */
export class SecureStorage {
  /**
   * Saves PIN hash securely. Throws when NO backend persisted the value —
   * callers treat success as "vault locked", so a silent failure here
   * would leave the user believing a PIN protects the app when it doesn't.
   */
  public static async savePinHash(pinHash: StoredPinHash): Promise<void> {
    const serialized = JSON.stringify(pinHash);

    const native = getNativePlugin();
    if (native) {
      try {
        await native.secureSet({ key: PIN_KEY, value: serialized });
        return;
      } catch (e) {
        if (import.meta.env.DEV) console.warn('Keystore PIN save failed, trying local fallback:', e);
      }
    }

    try {
      localStorage.setItem(VAULT_KEY, serialized);
      return;
    } catch (e) {
      if (import.meta.env.DEV) console.warn('Local PIN save failed:', e);
    }
    throw new Error('Could not persist the PIN in any storage backend.');
  }

  /**
   * Retrieves stored PIN hash, migrating legacy keys transparently.
   */
  public static async getPinHash(): Promise<StoredPinHash | null> {
    const native = getNativePlugin();
    if (native) {
      try {
        const res = await native.secureGet({ key: PIN_KEY });
        if (res.value) {
          return JSON.parse(res.value) as StoredPinHash;
        }
        // One-time migration from the legacy key
        const legacy = await native.secureGet({ key: LEGACY_PIN_KEY });
        if (legacy.value) {
          try {
            await native.secureSet({ key: PIN_KEY, value: legacy.value });
            await native.secureDelete({ key: LEGACY_PIN_KEY });
          } catch {}
          return JSON.parse(legacy.value) as StoredPinHash;
        }
      } catch {}
    }

    try {
      const val = localStorage.getItem(VAULT_KEY) || localStorage.getItem(LEGACY_VAULT_KEY);
      if (val) {
        try {
          localStorage.setItem(VAULT_KEY, val);
          localStorage.removeItem(LEGACY_VAULT_KEY);
        } catch {}
        return JSON.parse(val) as StoredPinHash;
      }
    } catch {}

    return null;
  }

  /**
   * Removes PIN hash completely (current + legacy keys).
   */
  public static async removePinHash(): Promise<void> {
    const native = getNativePlugin();
    if (native) {
      try {
        await native.secureDelete({ key: PIN_KEY });
      } catch {}
      try {
        await native.secureDelete({ key: LEGACY_PIN_KEY });
      } catch {}
    }

    try {
      localStorage.removeItem(VAULT_KEY);
      localStorage.removeItem(LEGACY_VAULT_KEY);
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
