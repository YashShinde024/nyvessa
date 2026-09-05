/**
 * Extensible merchant normalization for OCR output.
 *
 * Layers (first match wins):
 *   1. User corrections learned on-device (localStorage, never uploaded)
 *   2. Common OCR distortion repairs (digit-in-word, split-letter groups)
 *   3. Small curated dictionary of well-known Indian merchants
 *   4. Deterministic title-casing fallback
 */

export interface MerchantCorrection {
  merchant: string;
  categoryId?: string;
  paymentMethod?: string;
  count: number;
}

const CORRECTIONS_KEY = 'nyvessa_ocr_merchant_corrections';

// Known-name dictionary: normalized uppercase key -> display name.
// Deliberately small; user corrections extend this at runtime.
const KNOWN_MERCHANTS: Record<string, string> = {
  SWIGGY: 'Swiggy',
  ZOMATO: 'Zomato',
  AMAZON: 'Amazon',
  FLIPKART: 'Flipkart',
  MYNTRA: 'Myntra',
  AJIO: 'Ajio',
  NYKAA: 'Nykaa',
  MEESHO: 'Meesho',
  DOMINOS: 'Domino\'s Pizza',
  DOMINOSPIZZA: 'Domino\'s Pizza',
  PIZZAHUT: 'Pizza Hut',
  MCDONALDS: 'McDonald\'s',
  MCDONALD: 'McDonald\'s',
  KFC: 'KFC',
  BURGERKING: 'Burger King',
  SUBWAY: 'Subway',
  STARBUCKS: 'Starbucks',
  TATASTARBUCKS: 'Starbucks',
  CHAIPOINT: 'Chai Point',
  CHAAYOS: 'Chaayos',
  BLUETOKAI: 'Blue Tokai',
  BLUETOKAICOFFEE: 'Blue Tokai',
  THIRDWAVE: 'Third Wave Coffee',
  ZEPTO: 'Zepto',
  BLINKIT: 'Blinkit',
  INSTAMART: 'Swiggy Instamart',
  BIGBASKET: 'BigBasket',
  DMART: 'DMart',
  AVENUE: 'DMart',
  RELIANCE: 'Reliance Retail',
  SMARTBAZAAR: 'Smart Bazaar',
  UBER: 'Uber',
  UBERINDIA: 'Uber',
  OLA: 'Ola',
  RAPIDO: 'Rapido',
  IRCTC: 'IRCTC',
  REDBUS: 'RedBus',
  INDIANGO: 'IndiGo',
  AIRTEL: 'Airtel',
  JIO: 'Jio',
  VI: 'Vi',
  BSNL: 'BSNL',
  ACTFIBERNET: 'ACT Fibernet',
  HATHWAY: 'Hathway',
  NETFLIX: 'Netflix',
  SPOTIFY: 'Spotify',
  HOTSTAR: 'JioHotstar',
  PRIMEVIDEO: 'Prime Video',
  BOOKMYSHOW: 'BookMyShow',
  PVR: 'PVR',
  INOX: 'INOX',
  APOLLO: 'Apollo Pharmacy',
  PHARMEASY: 'PharmEasy',
  TATA1MG: 'Tata 1mg',
  MEDPLUS: 'MedPlus',
  CULTFIT: 'Cult.fit',
  DECATHLON: 'Decathlon',
  IKEA: 'IKEA',
  CROMA: 'Croma',
  RELIANCEDIGITAL: 'Reliance Digital',
  ZERODHA: 'Zerodha',
  GROWW: 'Groww',
  HALDIRAM: 'Haldiram\'s',
  BIKANERVALA: 'Bikanervala',
  MORE: 'More Retail',
  SPENCERS: 'Spencer\'s',
  NATUREBASKET: 'Nature\'s Basket',
};

// OCR digit/letter confusions that occur inside alphabetic words.
const DIGIT_TO_LETTER: Record<string, string> = {
  '0': 'O',
  '1': 'I',
  '5': 'S',
  '8': 'B',
  '6': 'G',
};

function loadCorrections(): Record<string, MerchantCorrection> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(CORRECTIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

/** Records a user correction so future scans with the same raw merchant normalize identically. */
export function saveMerchantCorrection(rawMerchant: string, correction: {
  merchant?: string;
  categoryId?: string;
  paymentMethod?: string;
}): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const key = rawMerchant.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!key) return;
    const all = loadCorrections();
    const existing = all[key];
    all[key] = {
      merchant: correction.merchant ?? existing?.merchant ?? rawMerchant.trim(),
      categoryId: correction.categoryId ?? existing?.categoryId,
      paymentMethod: correction.paymentMethod ?? existing?.paymentMethod,
      count: (existing?.count ?? 0) + 1,
    };
    localStorage.setItem(CORRECTIONS_KEY, JSON.stringify(all));
  } catch {
    // localStorage unavailable (private mode); corrections are best-effort
  }
}

export function getMerchantCorrection(rawMerchant: string): MerchantCorrection | null {
  const key = rawMerchant.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!key) return null;
  return loadCorrections()[key] ?? null;
}

/**
 * Repairs common OCR damage in a merchant-name candidate:
 * "SWIGG Y" -> "SWIGGY", "AMAZ0N" -> "AMAZON", "D0MIN0S" -> "DOMINOS".
 */
export function repairMerchantSpelling(raw: string): string {
  let s = raw.trim();

  // Rejoin letter groups split by OCR: "SWIGG Y" / "STAR BUCKS"
  s = s.replace(/\b([A-Z]{2,})\s+([A-Z]{1,3})\b(?![a-z])/g, '$1$2');

  // Repair digits inside alphabetic tokens: "AMAZ0N" -> "AMAZON"
  s = s.replace(/\b[A-Za-z]*[0-8][A-Za-z0-9]*\b/g, (token) => {
    const hasLetters = /[A-Za-z]/.test(token);
    if (!hasLetters) return token;
    return token.replace(/[0-8]/g, (d) => DIGIT_TO_LETTER[d] ?? d);
  });

  return s.trim();
}

/** Applies the curated dictionary to a cleaned uppercase key. Word-boundary
 * matching only — "AVENUE" must not fire inside "SUNSET AVENUE APARTMENTS". */
function dictionaryLookup(cleanedUpper: string): string | null {
  if (KNOWN_MERCHANTS[cleanedUpper]) return KNOWN_MERCHANTS[cleanedUpper];
  // Substring containment for suffix variants: "TATA STARBUCKS PVT LTD".
  // Require token boundaries on both sides so generic words cannot hijack
  // unrelated names.
  const padded = ` ${cleanedUpper} `;
  for (const [key, name] of Object.entries(KNOWN_MERCHANTS)) {
    if (key.length >= 5 && padded.includes(` ${key} `)) return name;
  }
  return null;
}

function titleCase(s: string): string {
  return s
    .split(/\s+/)
    .map((word) => {
      // Preserve acronyms (HDFC, SBI) and mixed-case brands; only title-case
      // plain lowercase words.
      if (/^[A-Z0-9&'.-]{2,}$/.test(word) && word === word.toUpperCase()) return word;
      if (word.length <= 3 && /^[A-Z]+$/.test(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

export interface MerchantNormalization {
  merchant: string;
  matched: boolean;
  source: 'user_correction' | 'dictionary' | 'heuristic';
}

/**
 * Normalizes a raw merchant candidate from OCR into a display-ready name.
 */
export function normalizeMerchantCandidate(raw: string): MerchantNormalization {
  const cleaned = raw
    .replace(/[.,;:|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return { merchant: '', matched: false, source: 'heuristic' };

  const corrected = repairMerchantSpelling(cleaned);
  const key = corrected.toUpperCase().replace(/[^A-Z0-9&'\s]/g, '').replace(/\s+/g, ' ').trim();
  const compactKey = key.replace(/[^A-Z0-9]/g, '');

  const userFix = loadCorrections()[compactKey];
  if (userFix) {
    return { merchant: userFix.merchant, matched: true, source: 'user_correction' };
  }

  const dict = dictionaryLookup(compactKey);
  if (dict) return { merchant: dict, matched: true, source: 'dictionary' };

  const heuristic = titleCase(key);
  return { merchant: heuristic, matched: false, source: 'heuristic' };
}
