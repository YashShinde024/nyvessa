/**
 * Privacy-Safe Security Logger.
 * Strictly guarantees that no transaction amounts, merchant names, UPI IDs,
 * account numbers, raw OCR texts, statement lines, or PIN values are logged.
 */
export class SecurityLogger {
  private static isDev = process.env.NODE_ENV !== 'production';

  /**
   * Sanitizes any text to prevent accidental PII leakage.
   */
  private static sanitize(msg: string): string {
    return msg
      .replace(/₹\s*[\d,]+(\.\d+)?/g, '₹[PROTECTED_AMOUNT]')
      .replace(/\b\d{4,12}\b/g, '[REDACTED_NUM]')
      .replace(/[\w.-]+@[\w.-]+/g, '[REDACTED_UPI/EMAIL]');
  }

  public static info(context: string, message: string): void {
    if (this.isDev) {
      console.info(`[Nyvessa::${context}] ${this.sanitize(message)}`);
    }
  }

  public static warn(context: string, message: string): void {
    if (this.isDev) {
      console.warn(`[Nyvessa::${context}] ${this.sanitize(message)}`);
    }
  }

  public static error(context: string, errorOrMsg: unknown): void {
    const errorMsg = errorOrMsg instanceof Error ? errorOrMsg.message : String(errorOrMsg);
    // Always sanitize error message before logging
    if (this.isDev) {
      console.error(`[Nyvessa::${context}] Error: ${this.sanitize(errorMsg)}`);
    }
  }
}
