import { BackupService } from './backupService';
import { BackupValidationResult } from './types';

export class LocalBackupService {
  /**
   * Generates and downloads an AES-256-GCM encrypted backup file locally.
   */
  public static async exportEncryptedFile(passphrase: string): Promise<{ fileName: string; sizeBytes: number }> {
    const { fileName, encryptedString } = await BackupService.createEncryptedBackup(passphrase);

    const blob = new Blob([encryptedString], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    return {
      fileName,
      sizeBytes: blob.size,
    };
  }

  /**
   * Reads raw string content from an uploaded File with a size guard so a
   * crafted .enc cannot OOM the WebView (3x expansion: text + JSON + object).
   */
  public static async readFileContent(file: File): Promise<string> {
    const MAX_BACKUP_BYTES = 50 * 1024 * 1024;
    if (file.size > MAX_BACKUP_BYTES) {
      throw new Error('This backup file is too large to restore safely (over 50 MB).');
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const text = event.target?.result;
        if (typeof text === 'string') {
          resolve(text);
        } else {
          reject(new Error('Failed to read file as text.'));
        }
      };
      reader.onerror = () => {
        reject(new Error('File reading error.'));
      };
      reader.readAsText(file);
    });
  }

  /**
   * Inspects and validates a local encrypted file with password.
   */
  public static async previewLocalFile(
    file: File,
    passphrase: string
  ): Promise<BackupValidationResult> {
    const content = await this.readFileContent(file);
    return await BackupService.validateAndPreview(content, passphrase);
  }
}
