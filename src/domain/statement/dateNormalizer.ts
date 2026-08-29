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

export class DateNormalizer {
  /**
   * Normalizes any statement date string or Excel serial number to YYYY-MM-DD format.
   */
  public static normalizeDate(rawVal: string | number | Date | null | undefined): NormalizedDateResult {
    const today = new Date();
    const fallbackDate = today.toISOString().split('T')[0];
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
        // Excel serial date epoch: Dec 30 1899
        const excelEpoch = new Date(Date.UTC(1899, 11, 30));
        const msPerDay = 86400 * 1000;
        const targetDate = new Date(excelEpoch.getTime() + rawVal * msPerDay);
        if (!isNaN(targetDate.getTime())) {
          const y = targetDate.getUTCFullYear();
          const m = String(targetDate.getUTCMonth() + 1).padStart(2, '0');
          const d = String(targetDate.getUTCDate()).padStart(2, '0');
          return {
            date: `${y}-${m}-${d}`,
            time: '12:00',
            timestamp: targetDate.getTime(),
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
      const y = isoMatch[1];
      const m = isoMatch[2].padStart(2, '0');
      const d = isoMatch[3].padStart(2, '0');
      const formatted = `${y}-${m}-${d}`;
      const ts = new Date(`${formatted}T${extractedTime}:00`).getTime();
      return {
        date: formatted,
        time: extractedTime,
        timestamp: isNaN(ts) ? fallbackTimestamp : ts,
        isAmbiguous: false,
        isValid: true,
      };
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
        const formatted = `${yearStr}-${m}-${d}`;
        const ts = new Date(`${formatted}T${extractedTime}:00`).getTime();
        return {
          date: formatted,
          time: extractedTime,
          timestamp: isNaN(ts) ? fallbackTimestamp : ts,
          isAmbiguous: false,
          isValid: true,
        };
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

      const formatted = `${yearStr}-${m}-${d}`;
      const ts = new Date(`${formatted}T${extractedTime}:00`).getTime();
      return {
        date: formatted,
        time: extractedTime,
        timestamp: isNaN(ts) ? fallbackTimestamp : ts,
        isAmbiguous,
        isValid: true,
      };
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
