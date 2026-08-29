import { BiometricStatus } from './types';
import { getNativePlugin } from '../native/nativeBridge';

/**
 * Biometric Authentication Service.
 * Uses native Android BiometricPrompt via the NyvessaNative Capacitor plugin.
 * Falls back to the WebAuthn Platform Authenticator on web only.
 */
export class BiometricService {
  /**
   * Checks if Biometrics are supported & enrolled on the current device.
   */
  public static async checkAvailability(): Promise<BiometricStatus> {
    // 1. Native Android BiometricPrompt
    const native = getNativePlugin();
    if (native) {
      try {
        const res = await native.isBiometricAvailable();
        const status = res.status || 'unknown';
        return {
          isAvailable: status === 'available',
          biometryType: status === 'noHardware' ? 'none' : 'fingerprint',
          enrolled: status === 'available',
        };
      } catch {
        // fall through to WebAuthn
      }
    }

    // 2. WebAuthn Platform Authenticator (web preview only)
    try {
      if (
        typeof window !== 'undefined' &&
        window.PublicKeyCredential &&
        typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
      ) {
        const available = await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
        if (available) {
          return {
            isAvailable: true,
            biometryType: 'platform',
            enrolled: true,
          };
        }
      }
    } catch {
      // Fallback below
    }

    return {
      isAvailable: false,
      biometryType: 'none',
      enrolled: false,
    };
  }

  /**
   * Prompts user for Biometric authentication.
   */
  public static async authenticate(reason = 'Unlock Nyvessa'): Promise<{ success: boolean; error?: string }> {
    // 1. Native Android BiometricPrompt
    const native = getNativePlugin();
    if (native) {
      try {
        const result = await native.authenticateBiometrics({ reason });
        if (result.success) {
          return { success: true };
        }
        return { success: false, error: result.error || (result.canceled ? 'Authentication canceled' : 'Authentication failed') };
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Native biometric error';
        return { success: false, error: message };
      }
    }

    // 2. WebAuthn Platform Authenticator (web preview only)
    try {
      if (
        typeof window !== 'undefined' &&
        window.PublicKeyCredential &&
        typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
      ) {
        const available = await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
        if (!available) {
          return { success: false, error: 'Biometric hardware unavailable' };
        }

        const challenge = window.crypto.getRandomValues(new Uint8Array(32));
        const userId = new Uint8Array([1, 2, 3, 4]);

        const credential = await navigator.credentials.get({
          publicKey: {
            challenge,
            rpId: window.location.hostname || 'localhost',
            userVerification: 'required',
            timeout: 60000,
          },
        }).catch(async () => {
          return await navigator.credentials.create({
            publicKey: {
              challenge,
              rp: { name: 'Nyvessa Security Vault', id: window.location.hostname || 'localhost' },
              user: {
                id: userId,
                name: 'local_user',
                displayName: 'Nyvessa User',
              },
              pubKeyCredParams: [{ alg: -7, type: 'public-key' }, { alg: -257, type: 'public-key' }],
              authenticatorSelection: {
                authenticatorAttachment: 'platform',
                userVerification: 'required',
              },
              timeout: 60000,
            },
          });
        });

        if (credential) {
          return { success: true };
        }
      }
    } catch (err: unknown) {
      const errName = err instanceof Error ? err.name : 'UnknownError';
      if (errName === 'NotAllowedError' || errName === 'AbortError') {
        return { success: false, error: 'Authentication canceled' };
      }
      return { success: false, error: 'Biometric check failed' };
    }

    return { success: false, error: 'Biometrics unavailable' };
  }
}
