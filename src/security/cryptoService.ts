import { EncryptionEnvelope, StoredPinHash } from './types';

/**
 * Standard Cryptographic Service for Nyvessa.
 * Uses Web Crypto API (SubtleCrypto) with PBKDF2-SHA256 & AES-256-GCM.
 * Never stores or leaks plaintext secrets.
 */
export class CryptoService {
  private static readonly PBKDF2_ITERATIONS = 100_000;
  private static readonly SALT_LENGTH_BYTES = 16;
  private static readonly KEY_LENGTH_BITS = 256;

  /**
   * Helper: ArrayBuffer to Hex String
   */
  public static bufferToHex(buffer: ArrayBuffer | Uint8Array): string {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  /**
   * Helper: Hex String to Uint8Array
   */
  public static hexToBuffer(hex: string): Uint8Array {
    const cleanHex = hex.trim();
    if (cleanHex.length % 2 !== 0) {
      throw new Error('Invalid hex string length');
    }
    const bytes = new Uint8Array(cleanHex.length / 2);
    for (let i = 0; i < cleanHex.length; i += 2) {
      bytes[i / 2] = parseInt(cleanHex.substring(i, i + 2), 16);
    }
    return bytes;
  }

  /**
   * Hashes a raw PIN using PBKDF2-SHA256 with a cryptographically secure random salt.
   */
  public static async hashPin(rawPin: string): Promise<StoredPinHash> {
    if (!rawPin || rawPin.length < 4 || rawPin.length > 6) {
      throw new Error('PIN must be between 4 and 6 digits');
    }

    const salt = window.crypto.getRandomValues(new Uint8Array(this.SALT_LENGTH_BYTES));
    const encoder = new TextEncoder();
    const pinBytes = encoder.encode(rawPin);

    const baseKey = await window.crypto.subtle.importKey(
      'raw',
      pinBytes,
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );

    const derivedBits = await window.crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt,
        iterations: this.PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      baseKey,
      this.KEY_LENGTH_BITS
    );

    return {
      saltHex: this.bufferToHex(salt),
      hashHex: this.bufferToHex(derivedBits),
      iterations: this.PBKDF2_ITERATIONS,
      length: rawPin.length,
      createdAt: Date.now(),
    };
  }

  /**
   * Verifies an entered PIN against a stored PBKDF2 hash.
   * Performs constant-time comparison to prevent timing side-channel attacks.
   */
  public static async verifyPin(enteredPin: string, stored: StoredPinHash): Promise<boolean> {
    if (!enteredPin || !stored || !stored.saltHex || !stored.hashHex) {
      return false;
    }

    try {
      const salt = this.hexToBuffer(stored.saltHex);
      const encoder = new TextEncoder();
      const pinBytes = encoder.encode(enteredPin);

      const baseKey = await window.crypto.subtle.importKey(
        'raw',
        pinBytes,
        { name: 'PBKDF2' },
        false,
        ['deriveBits']
      );

      const derivedBits = await window.crypto.subtle.deriveBits(
        {
          name: 'PBKDF2',
          salt,
          iterations: stored.iterations || this.PBKDF2_ITERATIONS,
          hash: 'SHA-256',
        },
        baseKey,
        this.KEY_LENGTH_BITS
      );

      const computedHex = this.bufferToHex(derivedBits);
      return this.constantTimeCompare(computedHex, stored.hashHex);
    } catch {
      return false;
    }
  }

  /**
   * Constant-time comparison between two hex strings to avoid timing leakage.
   */
  private static constantTimeCompare(a: string, b: string): boolean {
    if (a.length !== b.length) return false;
    let result = 0;
    for (let i = 0; i < a.length; i++) {
      result |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return result === 0;
  }

  /**
   * Computes SHA-256 checksum of a string or buffer for integrity verification.
   */
  public static async computeSha256(data: string | Uint8Array): Promise<string> {
    const buffer = typeof data === 'string' ? new TextEncoder().encode(data) : data;
    const hashBuffer = await window.crypto.subtle.digest('SHA-256', buffer);
    return this.bufferToHex(hashBuffer);
  }

  /**
   * Encrypts a plaintext string using AES-256-GCM and a user-provided passphrase/PIN.
   * Generates a fully self-contained EncryptionEnvelope ready for backup exports.
   */
  public static async encryptPayload(plaintext: string, passphrase: string): Promise<EncryptionEnvelope> {
    const salt = window.crypto.getRandomValues(new Uint8Array(this.SALT_LENGTH_BYTES));
    const iv = window.crypto.getRandomValues(new Uint8Array(12)); // 96-bit standard GCM IV

    const encoder = new TextEncoder();
    const passBytes = encoder.encode(passphrase);
    const dataBytes = encoder.encode(plaintext);

    const baseKey = await window.crypto.subtle.importKey(
      'raw',
      passBytes,
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );

    const aesKey = await window.crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt,
        iterations: this.PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt']
    );

    const encryptedBuffer = await window.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      dataBytes
    );

    const checksum = await this.computeSha256(plaintext);

    return {
      version: 1,
      algorithm: 'AES-256-GCM',
      ivHex: this.bufferToHex(iv),
      saltHex: this.bufferToHex(salt),
      ciphertextHex: this.bufferToHex(encryptedBuffer),
      createdAt: new Date().toISOString(),
      checksumSha256: checksum,
    };
  }

  /**
   * Decrypts an EncryptionEnvelope using the corresponding passphrase/PIN.
   * Honors envelope.iterations when present (older files use 100k); falls
   * back to the current default so future KDF bumps stay readable.
   */
  public static async decryptPayload(
    envelope: EncryptionEnvelope & { iterations?: number },
    passphrase: string
  ): Promise<string> {
    if (envelope.algorithm !== 'AES-256-GCM') {
      throw new Error(`Unsupported encryption algorithm: ${envelope.algorithm}`);
    }

    const salt = this.hexToBuffer(envelope.saltHex);
    const iv = this.hexToBuffer(envelope.ivHex);
    const ciphertext = this.hexToBuffer(envelope.ciphertextHex);

    const encoder = new TextEncoder();
    const passBytes = encoder.encode(passphrase);

    const baseKey = await window.crypto.subtle.importKey(
      'raw',
      passBytes,
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );

    const aesKey = await window.crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt,
        iterations:
          typeof (envelope as { iterations?: number }).iterations === 'number' &&
          (envelope as { iterations?: number }).iterations! >= 10000
            ? (envelope as { iterations?: number }).iterations!
            : this.PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );

    const decryptedBuffer = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      ciphertext
    );

    const decryptedText = new TextDecoder().decode(decryptedBuffer);

    // Verify integrity
    if (envelope.checksumSha256) {
      const computedChecksum = await this.computeSha256(decryptedText);
      if (computedChecksum !== envelope.checksumSha256) {
        throw new Error('Integrity verification failed: Decrypted data checksum does not match');
      }
    }

    return decryptedText;
  }
}
