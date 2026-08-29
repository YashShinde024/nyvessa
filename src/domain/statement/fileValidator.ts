import { FileValidationResult, StatementFileType } from './types';

const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB

export class FileValidator {
  /**
   * Validates file size, extension, and content structure.
   */
  public static async validateFile(file: File): Promise<FileValidationResult> {
    if (!file) {
      return {
        valid: false,
        fileType: 'unknown',
        fileName: '',
        fileSizeBytes: 0,
        error: 'No file provided. Please select a bank statement file.',
      };
    }

    if (!file) {
      return {
        valid: false,
        fileType: 'unknown',
        fileName: '',
        fileSizeBytes: 0,
        mimeType: '',
        error: 'No statement file was provided.',
      };
    }
    const fileName = file.name || 'unnamed_statement';
    const fileSizeBytes = file.size || 0;
    const mimeType = file.type || '';

    // 1. Check empty file
    if (fileSizeBytes === 0) {
      return {
        valid: false,
        fileType: 'unknown',
        fileName,
        fileSizeBytes,
        mimeType,
        error: 'The selected file is empty (0 bytes). Please choose a valid bank statement.',
      };
    }

    // 2. Check maximum size
    if (fileSizeBytes > MAX_FILE_SIZE_BYTES) {
      return {
        valid: false,
        fileType: 'unknown',
        fileName,
        fileSizeBytes,
        mimeType,
        error: `File size (${(fileSizeBytes / (1024 * 1024)).toFixed(1)} MB) exceeds the 50 MB safety limit.`,
      };
    }

    // 3. Detect format from extension and magic header bytes
    const detectedType = await this.detectFormat(file);

    if (detectedType === 'unknown') {
      return {
        valid: false,
        fileType: 'unknown',
        fileName,
        fileSizeBytes,
        mimeType,
        error: 'Unsupported statement format. Please select a PDF, CSV, or Excel (.xlsx / .xls) statement.',
      };
    }

    return {
      valid: true,
      fileType: detectedType,
      fileName,
      fileSizeBytes,
      mimeType,
    };
  }

  /**
   * Robust format detection inspecting magic bytes and file extension fallback.
   */
  public static async detectFormat(file: File): Promise<StatementFileType> {
    if (!file) return 'unknown';
    const ext = ((file.name || '').split('.').pop() || '').toLowerCase();
    const mime = (file.type || '').toLowerCase();

    // Read first 16 bytes for magic number identification
    let headerBytes: Uint8Array | null = null;
    try {
      const slice = file.slice(0, 16);
      const buffer = await slice.arrayBuffer();
      headerBytes = new Uint8Array(buffer);
    } catch {
      // Fallback purely to extension if slice fails
    }

    if (headerBytes && headerBytes.length >= 4) {
      // PDF: %PDF (0x25, 0x50, 0x44, 0x46)
      if (
        headerBytes[0] === 0x25 &&
        headerBytes[1] === 0x50 &&
        headerBytes[2] === 0x44 &&
        headerBytes[3] === 0x46
      ) {
        return 'pdf';
      }

      // XLSX / ZIP: PK\x03\x04 (0x50, 0x4B, 0x03, 0x04)
      if (
        headerBytes[0] === 0x50 &&
        headerBytes[1] === 0x4b &&
        headerBytes[2] === 0x03 &&
        headerBytes[3] === 0x04
      ) {
        return 'xlsx';
      }

      // Legacy XLS: OLE Compound File (0xD0, 0xCF, 0x11, 0xE0)
      if (
        headerBytes[0] === 0xd0 &&
        headerBytes[1] === 0xcf &&
        headerBytes[2] === 0x11 &&
        headerBytes[3] === 0xe0
      ) {
        return 'xls';
      }
    }

    // Check extension & MIME fallbacks
    if (ext === 'pdf' || mime.includes('pdf')) {
      return 'pdf';
    }

    if (ext === 'xlsx' || mime.includes('sheet') || mime.includes('openxmlformats')) {
      return 'xlsx';
    }

    if (ext === 'xls' || mime.includes('excel') || mime.includes('ms-excel')) {
      return 'xls';
    }

    if (ext === 'csv' || ext === 'txt' || mime.includes('csv') || mime.includes('text/plain')) {
      return 'csv';
    }

    return 'unknown';
  }
}
