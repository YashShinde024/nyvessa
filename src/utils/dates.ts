/**
 * Local-calendar date utilities (Phase 7 timezone correctness).
 *
 * Financial dates are LOCAL calendar dates (YYYY-MM-DD). Never derive them
 * from toISOString()/toUTCString()/getUTC* — in IST (UTC+5:30) the UTC date
 * is yesterday for the first 5.5 hours of every local day, which silently
 * misattributes transactions around midnight and month/year boundaries.
 * Parsing "YYYY-MM-DD" with new Date(y, m - 1, d) is already local-safe.
 */

/** Local YYYY-MM-DD for the given instant (default now). */
export function localDateISO(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Local YYYY-MM-DD n days from base (negative = past). DST-safe. */
export function localDatePlusDays(base: Date, n: number): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + n);
  return localDateISO(d);
}

/** Local HH:mm for the given instant (default now). */
export function localTimeHM(d: Date = new Date()): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Parse a local YYYY-MM-DD calendar date WITHOUT UTC shift.
 * BAN: new Date("YYYY-MM-DD") — parses as UTC midnight, shifts in IST.
 * Always construct via new Date(y, m - 1, d).
 */
export function parseLocalDate(iso: string): Date | null {
  if (!isISODate(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt;
}

/** True when iso matches the user's local today. */
export function isTodayLocal(iso: string): boolean {
  return iso === localDateISO();
}

/** True when iso matches the user's local yesterday. */
export function isYesterdayLocal(iso: string): boolean {
  const y = new Date();
  y.setDate(y.getDate() - 1);
  return iso === localDateISO(y);
}

/** Whole calendar days between two local YYYY-MM-DD dates (b - a). DST-safe. */
export function daysBetweenLocalDates(a: string, b: string): number | null {
  const da = parseLocalDate(a);
  const db = parseLocalDate(b);
  if (!da || !db) return null;
  const ma = new Date(da.getFullYear(), da.getMonth(), da.getDate()).getTime();
  const mb = new Date(db.getFullYear(), db.getMonth(), db.getDate()).getTime();
  return Math.round((mb - ma) / 86400000);
}

/** Strict YYYY-MM-DD shape check (no parsing, no tz). */
export function isISODate(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

/** Validate local HH:mm or HH:mm:ss. Returns normalized HH:mm or null. */
export function parseLocalTime(t: unknown): string | null {
  if (typeof t !== 'string') return null;
  const m = t.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/);
  if (!m) return null;
  const hh = m[1].padStart(2, '0');
  return m[3] !== undefined ? `${hh}:${m[2]}:${m[3]}` : `${hh}:${m[2]}`;
}

export function isValidLocalDate(iso: unknown): boolean {
  return parseLocalDate(iso as string) !== null;
}

export function formatLocalDate(iso: string): string {
  return parseLocalDate(iso)?.toLocaleDateString() ?? iso;
}

/** [start, end] of the local month containing iso or now. */
export function monthRangeLocal(iso?: string): { start: string; end: string } {
  const base = (iso && parseLocalDate(iso)) || new Date();
  const y = base.getFullYear();
  const m = base.getMonth();
  const start = `${y}-${String(m + 1).padStart(2, '0')}-01`;
  const last = new Date(y, m + 1, 0).getDate();
  return { start, end: `${y}-${String(m + 1).padStart(2, '0')}-${String(last).padStart(2, '0')}` };
}

export function yearMonthLocal(d: Date = new Date()): string {
  return localDateISO(d).substring(0, 7);
}
