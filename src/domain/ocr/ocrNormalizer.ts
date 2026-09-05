/**
 * OCR-specific text normalizer with error-tolerant cleaning for Indian UPI screenshots.
 */

// Common mobile UI chrome patterns to filter out. NOTE: bare clock times
// ("18:42") are NOT chrome — receipts print time on its own line. Only
// status-bar tokens and named buttons are filtered.
const UI_CHROME_PATTERNS = [
  /^(?:5g|4g|lte|volte|wifi|bluetooth)$/i,
  /^(?:battery|\d{1,3}%|charging)$/i,
  /^(?:back|share|done|close|help|support|view details|repeat payment|split with friends|check balance|need help|contact us)$/i,
  /^(?:scan qr|pay again|send money again|share receipt|download receipt)$/i,
];

/**
 * Conservative OCR numeric repairs on currency tokens.
 * Only applies when inside a string clearly representing an amount.
 */
function fixOcrNumericConfusions(token: string): string {
  // Check if token looks like a malformed amount: e.g. "34O.OO", "1,l79", "8S,000", "1B,299"
  if (/[0-9]/.test(token) && (token.includes('.') || token.includes(',') || token.length >= 2)) {
    return token
      .replace(/([0-9,])O([0-9,.])/g, '$10$2')
      .replace(/([0-9,])o([0-9,.])/g, '$10$2')
      .replace(/([0-9,])[lI]([0-9,.])/g, '$11$2')
      .replace(/([0-9,])S([0-9,.])/g, '$15$2')
      .replace(/([0-9,])s([0-9,.])/g, '$15$2')
      .replace(/([0-9,])B([0-9,.])/g, '$18$2');
  }
  return token;
}

/**
 * Date-token OCR repair: "18/08/2O25", "l8-08-2025".
 * Only fires when the repaired token matches a strict date shape, so
 * merchant names and IDs are never corrupted.
 */
function fixOcrDateConfusions(token: string): string {
  if (!/[/\-.]/.test(token) || /[a-zA-Z]{3,}/.test(token)) return token;
  const repaired = token
    .replace(/(?:^|(?<=[0-9/\-.]))O(?=[0-9/\-.])/g, '0')
    .replace(/(?:^|(?<=[0-9/\-.]))o(?=[0-9/\-.])/g, '0')
    .replace(/(?:^|(?<=[0-9/\-.]))[lI](?=[0-9/\-.])/g, '1');
  if (repaired !== token && /^\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}$/.test(repaired)) {
    return repaired;
  }
  return token;
}

export function normalizeOcrText(rawOcrText: string): { normalizedText: string; lines: string[] } {
  if (!rawOcrText) {
    return { normalizedText: '', lines: [] };
  }

  // 1. Split into lines and trim
  const rawLines = rawOcrText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const cleanLines: string[] = [];

  for (let line of rawLines) {
    // 2. Remove pure UI chrome lines (like battery, "Back", "Share Receipt")
    const isChrome = UI_CHROME_PATTERNS.some((pattern) => pattern.test(line));
    if (isChrome && line.length < 25) {
      continue;
    }

    // 3. Normalize broken currency representations:
    // "Rs . 349", "Rs.349", "Rs349", "INR 349", "₹ 349".
    // Lookahead guards stop "RETAIL" -> "₹ TAIL" style corruption.
    line = line
      .replace(
        /\b(?:INR(?=[\s.,:;)\]]|$)|Rs\.?(?=[\s.,:;)\]]|$|[0-9])|Re\.(?=[\s0-9]|$)|Re(?=[\s.,:;)\]]|$))/gi,
        ' ₹ '
      )
      .replace(/₹\s*/g, ' ₹ ')
      // Repair common OCR misread of ₹ symbol preceding numbers: "t 349", "z 349", "f 349".
      // Skipped on lines carrying ID/reference labels, where a leading T/Z/F is part
      // of the identifier (e.g. "Txn ID: T260817204512390"), not a misread rupee sign.
      .replace(
        /(?:^|(?<=\s))[tzf§*]\s*([0-9]{2,9}(?:,[0-9]{2,3})*(?:\.[0-9]{2})?)(?=\s|$)/gi,
        (match, digits: string, offset: number, full: string) => {
          const before = full.slice(Math.max(0, offset - 30), offset);
          if (/\b(?:txn|transaction|ref(?:\s*no)?|utr|rrn|id|invoice|inv|order)\b/i.test(before)) {
            return match;
          }
          return ` ₹ ${digits}`;
        }
      );

    // 4. Token-level numeric + date fixes
    const tokens = line.split(/\s+/).map((tok) => fixOcrDateConfusions(fixOcrNumericConfusions(tok)));
    line = tokens.join(' ');

    // 5. Deduplicate multiple spaces
    line = line.replace(/[ \t]+/g, ' ').trim();

    if (line.length > 0) {
      cleanLines.push(line);
    }
  }

  // 6. Multi-line stitching for structured screenshots:
  // e.g.
  // Line 1: "Paid to"
  // Line 2: "Swiggy"
  // Line 3: "₹349.00"
  // Produce unified text that preserves label-value pairing for the parser
  const stitchedParagraphs: string[] = [];
  let currentGroup: string[] = [];

  for (let i = 0; i < cleanLines.length; i++) {
    const line = cleanLines[i];
    const isLabel = /^(?:paid to|payment to|sent to|received from|amount|total|merchant|upi ref|txn id|ref no|utr|date|time)$/i.test(
      line
    );

    if (isLabel && i + 1 < cleanLines.length) {
      // Connect label with next line
      currentGroup.push(`${line} ${cleanLines[i + 1]}`);
      i++; // skip next line as it is consumed
    } else {
      currentGroup.push(line);
    }
  }

  const normalizedText = currentGroup.join('\n');

  return {
    normalizedText,
    lines: currentGroup,
  };
}
