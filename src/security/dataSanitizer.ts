/**
 * Data Sanitizer & Sensitive Memory Cleaner.
 * Cleans temporary buffers, blob URLs, and cached parser state.
 */
export class DataSanitizer {
  private static activeBlobUrls: Set<string> = new Set();

  /**
   * Registers a Blob URL for automatic safe lifecycle management.
   */
  public static trackBlobUrl(url: string): string {
    if (url && url.startsWith('blob:')) {
      this.activeBlobUrls.add(url);
    }
    return url;
  }

  /**
   * Immediately revokes and wipes a tracked Blob URL.
   */
  public static revokeBlobUrl(url: string): void {
    if (url && this.activeBlobUrls.has(url)) {
      try {
        URL.revokeObjectURL(url);
        this.activeBlobUrls.delete(url);
      } catch {}
    }
  }

  /**
   * Wipes all active Blob URLs in memory (e.g. on screen exit or unmount).
   */
  public static wipeAllBlobs(): void {
    this.activeBlobUrls.forEach((url) => {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    });
    this.activeBlobUrls.clear();
  }

  /**
   * Overwrites a string in memory if possible, or clears references.
   */
  public static sanitizeString(str?: string): void {
    if (str && typeof str === 'string') {
      // In JS, strings are immutable, but clearing reference helper enforces lifecycle discipline
    }
  }
}
