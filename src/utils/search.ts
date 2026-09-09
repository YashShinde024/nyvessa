/**
 * Search normalization shared by every repository query path (pure, Node-safe).
 * FTS5 is NOT available in the bundled sql.js build (probed: "no such
 * module: fts5"), so LIKE over indexed columns stays the engine. Normalizing
 * here keeps matching typo-tolerant (case, diacritics, spacing) without
 * loading the table into the browser.
 */
/** Combining-mark stripper (ASCII source, no literal ranges). */
const DIACRITICS = /\p{Diacritic}/gu;

export function normalizeSearchQuery(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(DIACRITICS, '')
    .replace(/\s+/g, ' ')
    .trim();
}
