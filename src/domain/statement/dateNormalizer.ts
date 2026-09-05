import { localDateISO } from '../../utils/dates';

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
  january: '01',
  february: '02',
  march: '03',
  april: '04',
  june: '06',
  july: '07',
  august: '08',
  september: '09',
  october: '10',
  november: '11',
  december: '12',
};

export interface NormalizedDateResult {
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  timestamp: number;
  isAmbiguous: boolean;
  isValid: boolean;
}

const INVALID_RESULT = (): NormalizedDateResult => ({
  date: '1970-01-01',
  time: '12:00',
  timestamp: 0,
  isAmbiguous: false,
  isValid: false,
});

/** Strict calendar validation: rejects 2026-13-32, 31/02/2026, etc. */
function validatedDate(yStr: string, mStr: string, dStr: string, time: string): NormalizedDateResult | null {
  const y = parseInt(yStr, 10);
  const m = parseInt(mStr, 10);
  const d = parseInt(dStr, 10);
  if (!isFinite(y) || !isFinite(m) || !isFinite(d)) return null;
  if (y < 1900 || y > 2200) return null;
  if (m < 1 || m > 12) return null;
  const daysInMonth = new Date(y, m, 0).getDate();
  if (d < 1 || d > daysInMonth) return null;
  const formatted = `${yStr.padStart(4, '0')}-${mStr.padStart(2, '0')}-${dStr.padStart(2, '0')}`;
  const ts = new Date(`${formatted}T${time}:00`).getTime();
  return {
    date: formatted,
    time,
    timestamp: isNaN(ts) ? fallbackTimestampSafe() : ts,
    isAmbiguous: false,
    isValid: true,
  };
}

function fallbackTimestampSafe(): number {
  return Date.now();
}

export class DateNormalizer {
  /**
   * Normalizes any statement date string or Excel serial number to YYYY-MM-DD format.
   */
  public static normalizeDate(rawVal: string | number | Date | null | undefined): NormalizedDateResult {
    const today = new Date();
    const fallbackDate = localDateISO(today);
    const fallbackTime = '12:00';
    const fallbackTimestamp = today.getTime();

    if (rawVal === null || rawVal === undefined) {
      return {
        date: fallbackDate,
        time: fallbackTime,
        timestamp: fallbackTimestamp,
        isAmbiguous: true,
        isValid: false,
      };
    }

    // 1. If native JavaScript Date object
    if (rawVal instanceof Date) {
      if (!isNaN(rawVal.getTime())) {
        const y = rawVal.getFullYear();
        const m = String(rawVal.getMonth() + 1).padStart(2, '0');
        const d = String(rawVal.getDate()).padStart(2, '0');
        const hh = String(rawVal.getHours()).padStart(2, '0');
        const mm = String(rawVal.getMinutes()).padStart(2, '0');
        return {
          date: `${y}-${m}-${d}`,
          time: `${hh}:${mm}`,
          timestamp: rawVal.getTime(),
          isAmbiguous: false,
          isValid: true,
        };
      }
    }

    // 2. If Excel serial number (e.g. 45123)
    if (typeof rawVal === 'number') {
      if (rawVal > 20000 && rawVal < 70000) {
        // Excel serial date epoch: Dec 30 1899. Serial day numbers are whole
        // LOCAL calendar days — decoded with plain local Date arithmetic so
        // UTC offsets (e.g. IST) can never shift a statement row across
        // midnight (Phase 7 fix).
        const msPerDay = 86400 * 1000;
        const days = Math.floor(rawVal);
        const frac = rawVal - days;
        const targetDate = new Date(1899, 11, 30 + days, 12, 0, 0);
        if (!isNaN(targetDate.getTime())) {
          const y = targetDate.getFullYear();
          const m = String(targetDate.getMonth() + 1).padStart(2, '0');
          const d = String(targetDate.getDate()).padStart(2, '0');
          return {
            date: `${y}-${m}-${d}`,
            time: '12:00',
            // Exact local noon of the decoded day keeps the timestamp inside
            // the intended calendar date under any timezone offset.
            timestamp: targetDate.getTime() + frac * msPerDay,
            isAmbiguous: false,
            isValid: true,
          };
        }
      }
    }

    let str = String(rawVal).trim();
    if (!str) {
      return {
        date: fallbackDate,
        time: fallbackTime,
        timestamp: fallbackTimestamp,
        isAmbiguous: true,
        isValid: false,
      };
    }

    // 3. Extract time if present (e.g., "12/08/2026 14:32:00" or "2026-08-12T14:32:00")
    let extractedTime = '12:00';
    const timeMatch = str.match(/(?:T|\s+)(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(?:AM|PM))?/i);
    if (timeMatch) {
      let hours = parseInt(timeMatch[1], 10);
      const minutes = timeMatch[2];
      if (/PM/i.test(str) && hours < 12) hours += 12;
      if (/AM/i.test(str) && hours === 12) hours = 0;
      extractedTime = `${String(hours).padStart(2, '0')}:${minutes}`;
      str = str.replace(timeMatch[0], '').trim();
    }

    // 4. Pattern: YYYY-MM-DD or YYYY/MM/DD
    const isoMatch = str.match(/^(\d{4})[-/. ](\d{1,2})[-/. ](\d{1,2})/);
    if (isoMatch) {
      const validated = validatedDate(isoMatch[1], isoMatch[2].padStart(2, '0'), isoMatch[3].padStart(2, '0'), extractedTime);
      if (validated) return validated;
      return INVALID_RESULT();
    }

    // 5. Pattern: DD MMM YYYY or DD-MMM-YYYY or DD-MMM-YY (e.g. 15-AUG-2026, 04 Jan 26)
    const textMonthMatch = str.match(/^(\d{1,2})[-/ ]([A-Za-z]{3,9})[-/ ,]+(\d{2,4})/);
    if (textMonthMatch) {
      const d = textMonthMatch[1].padStart(2, '0');
      const monthStr = textMonthMatch[2].toLowerCase();
      let yearStr = textMonthMatch[3];
      if (yearStr.length === 2) {
        const yrNum = parseInt(yearStr, 10);
        yearStr = yrNum > 70 ? `19${yearStr}` : `20${yearStr}`;
      }

      const m = MONTH_MAP[monthStr];
      if (m) {
        const validated = validatedDate(yearStr, m, d, extractedTime);
        if (validated) return validated;
        return INVALID_RESULT();
      }
    }

    // 6. Pattern: DD/MM/YYYY or DD-MM-YYYY or MM/DD/YYYY (Indian statements default to DD/MM/YYYY)
    const dmyMatch = str.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2,4})/);
    if (dmyMatch) {
      const firstNum = parseInt(dmyMatch[1], 10);
      const secondNum = parseInt(dmyMatch[2], 10);
      let yearStr = dmyMatch[3];
      if (yearStr.length === 2) {
        const yrNum = parseInt(yearStr, 10);
        yearStr = yrNum > 70 ? `19${yearStr}` : `20${yearStr}`;
      }

      let d: string;
      let m: string;
      let isAmbiguous = false;

      if (firstNum > 12) {
        // First is definitely day
        d = String(firstNum).padStart(2, '0');
        m = String(secondNum).padStart(2, '0');
      } else if (secondNum > 12) {
        // Second is definitely day (MM/DD/YYYY)
        m = String(firstNum).padStart(2, '0');
        d = String(secondNum).padStart(2, '0');
      } else {
        // Both <= 12, standard Indian bank convention is DD/MM/YYYY
        d = String(firstNum).padStart(2, '0');
        m = String(secondNum).padStart(2, '0');
        isAmbiguous = true;
      }

      const validated = validatedDate(yearStr, m, d, extractedTime);
      if (validated) {
        return { ...validated, isAmbiguous };
      }
      // Impossible date (e.g. 32/13/2026) must never validate
      return INVALID_RESULT();
    }

    // 7. Fallback parsing using JavaScript Date parser
    const fallbackParsed = new Date(str);
    if (!isNaN(fallbackParsed.getTime())) {
      const y = fallbackParsed.getFullYear();
      const m = String(fallbackParsed.getMonth() + 1).padStart(2, '0');
      const d = String(fallbackParsed.getDate()).padStart(2, '0');
      return {
        date: `${y}-${m}-${d}`,
        time: extractedTime,
        timestamp: fallbackParsed.getTime(),
        isAmbiguous: true,
        isValid: true,
      };
    }

    return {
      date: fallbackDate,
      time: fallbackTime,
      timestamp: fallbackTimestamp,
      isAmbiguous: true,
      isValid: false,
    };
  }
}
