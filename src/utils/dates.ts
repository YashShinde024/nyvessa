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

/** Strict YYYY-MM-DD shape check (no parsing, no tz). */
export function isISODate(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}
