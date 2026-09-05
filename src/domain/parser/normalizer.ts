/**
 * Normalizes raw shared text from Android Share sheet / notifications / SMS.
 */
export function normalizeSharedText(rawText: string): string {
  if (!rawText) return '';

  let text = rawText;

  // 1. Normalize unicode spaces & zero-width characters
  text = text
    .replace(/[\u200B-\u200D\uFEFF]/g, '') // Zero-width spaces
    .replace(/[\u00A0\u1680\u180E\u2000-\u200A\u202F\u205F\u3000]/g, ' ') // Non-breaking & special spaces
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  // 2. Normalize currency symbols to a standard token
  // Handle ₹, Rs., Rs, INR, Re., Re. The token stays glued to the number
  // (no trailing space) so amount regexes anchored to "₹" see "₹ 2,450"
  // and "₹2,450" identically, and "Rs. 2,450" cannot degrade into a bare
  // "450" match. Note: the optional trailing dot sits AFTER \b — a \b after
  // "\." would fail between "." and the following space and force a
  // backtrack that leaves a stray dot behind ("₹ . 2,450").
  text = text
    .replace(/₹/g, ' ₹')
    // Glued forms (INR850, Rs850) have no word boundary between letters and
    // digits, so handle them first, then the spaced forms.
    .replace(/\b(INR|Rs|Re)\.?(\d)/gi, ' ₹$2')
    .replace(/\b(?:INR|Rs|Re)\b\.?/gi, ' ₹');

  // 3. Remove excessive whitespace
  text = text
    .split('\n')
    .map((line) => line.trim().replace(/[ \t]+/g, ' '))
    .filter((line) => line.length > 0)
    .join('\n');

  return text.trim();
}
