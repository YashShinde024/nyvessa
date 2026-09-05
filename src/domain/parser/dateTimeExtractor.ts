import { ConfidenceLevel } from './types';

export interface DateTimeExtractionResult {
  date: string; // YYYY-MM-DD
  time: string; // HH:mm (24hr)
  isDateDetected: boolean;
  isTimeDetected: boolean;
  confidenceDate: ConfidenceLevel;
  confidenceTime: ConfidenceLevel;
}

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

export function extractDateTime(text: string): DateTimeExtractionResult {
  const now = new Date();
  const defaultDateStr = now.toISOString().split('T')[0];
  const defaultTimeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  if (!text) {
    return {
      date: defaultDateStr,
      time: defaultTimeStr,
      isDateDetected: false,
      isTimeDetected: false,
      confidenceDate: 'unknown',
      confidenceTime: 'unknown',
    };
  }

  let extractedDate = defaultDateStr;
  let isDateDetected = false;
  let confidenceDate: ConfidenceLevel = 'unknown';

  let extractedTime = defaultTimeStr;
  let isTimeDetected = false;
  let confidenceTime: ConfidenceLevel = 'unknown';

  // 1. TIME EXTRACTION
  // Patterns: 8:42 PM, 08:42 PM, 8:42pm, 20:42, 14:30:15
  const timeRegex = /\b([0-1]?[0-9]|2[0-3]):([0-5][0-9])(?::([0-5][0-9]))?\s*(am|pm|a\.m\.|p\.m\.)?\b/i;
  const timeMatch = text.match(timeRegex);
  if (timeMatch) {
    let hours = parseInt(timeMatch[1], 10);
    const minutes = timeMatch[2];
    const meridian = (timeMatch[4] || '').toLowerCase().replace(/\./g, '');

    if (meridian === 'pm' && hours < 12) {
      hours += 12;
    } else if (meridian === 'am' && hours === 12) {
      hours = 0;
    }

    extractedTime = `${String(hours).padStart(2, '0')}:${minutes}`;
    isTimeDetected = true;
    confidenceTime = 'high';
  }

  // 2. DATE EXTRACTION
  // Pattern A: "17 Aug 2026", "17 Aug, 2026", "17-Aug-2026", "17 Aug"
  const wordDateRegex = /\b([0-3]?[0-9])\s*(?:st|nd|rd|th)?[\s\-_,]+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|January|February|March|April|June|July|August|September|October|November|December)(?:[\s\-_,]+([2][0][2-3][0-9]))?\b/i;
  const wordMatch = text.match(wordDateRegex);
  if (wordMatch) {
    const day = String(parseInt(wordMatch[1], 10)).padStart(2, '0');
    const month = MONTH_MAP[wordMatch[2].toLowerCase()] || '01';
    const year = wordMatch[3] || String(now.getFullYear());

    extractedDate = `${year}-${month}-${day}`;
    isDateDetected = true;
    confidenceDate = 'high';
  }

  // Pattern B: Numeric dates like "17/08/2026", "17-08-2026", "17.08.2026",
  // "17/08/26" (2-digit year), and ISO "2026-08-17"
  if (!isDateDetected) {
    const gstinLike = /\b[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]\b/i;
    const scanText = text.replace(new RegExp(gstinLike.source, 'gi'), ' ');

    const numericDateRegex = /\b([0-3]?[0-9])[\/\-.]([0-1]?[0-9])[\/\-.]([0-9]{2,4})\b/;
    const numMatch = scanText.match(numericDateRegex);
    if (numMatch) {
      const day = parseInt(numMatch[1], 10);
      const month = parseInt(numMatch[2], 10);
      let year = parseInt(numMatch[3], 10);
      if (year < 100) {
        year += 2000;
        const thisYear = new Date().getFullYear();
        if (year > thisYear + 1) year -= 100;
      }

      const valid = month >= 1 && month <= 12 && day >= 1 && day <= 31 &&
        year >= 2000 && year <= 2100 &&
        new Date(year, month - 1, day).getDate() === day;
      if (valid) {
        extractedDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        isDateDetected = true;
        confidenceDate = numMatch[3].length === 2 ? 'medium' : 'high';
      }
    }
  }

  // Pattern B2: ISO format YYYY-MM-DD
  if (!isDateDetected) {
    const isoRegex = /\b(20[0-9]{2})-([0-1]?[0-9])-([0-3]?[0-9])\b/;
    const isoMatch = text.match(isoRegex);
    if (isoMatch) {
      const year = parseInt(isoMatch[1], 10);
      const month = parseInt(isoMatch[2], 10);
      const day = parseInt(isoMatch[3], 10);
      const valid = month >= 1 && month <= 12 && day >= 1 && day <= 31 &&
        new Date(year, month - 1, day).getDate() === day;
      if (valid) {
        extractedDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        isDateDetected = true;
        confidenceDate = 'high';
      }
    }
  }

  // Pattern C: Relative keywords "Today", "Yesterday"
  if (!isDateDetected) {
    const lower = text.toLowerCase();
    if (lower.includes('yesterday')) {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      extractedDate = y.toISOString().split('T')[0];
      isDateDetected = true;
      confidenceDate = 'medium';
    } else if (lower.includes('today')) {
      extractedDate = defaultDateStr;
      isDateDetected = true;
      confidenceDate = 'medium';
    }
  }

  return {
    date: extractedDate,
    time: extractedTime,
    isDateDetected,
    isTimeDetected,
    confidenceDate,
    confidenceTime,
  };
}
