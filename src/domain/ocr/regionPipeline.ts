/**
 * Region-first screenshot pipeline (Round 2).
 *
 * OCR must NOT treat a payment screenshot as one flat image. Layout carries
 * meaning: the amount lives near the visual center, the counterparty beside
 * paid/sent anchors, status near the top, dates/references lower down,
 * navigation chrome at the bottom.
 *
 * IMAGE → region detection → polarity-driven preprocessing plan →
 * per-region candidates → spatial fusion → normalized document →
 * canonical direction (ONE reasoner) → review.
 *
 * This module is pure TypeScript over spatial boxes. It never duplicates the
 * financial parser (parseReceipt) or the direction reasoner (reasonDirection);
 * it only adds WHERE evidence (region tags + spatial scores) that fusion and
 * review consume. Engine names never surface here.
 */

import { buildLineSpatials, zoneForY, type RegionZone, type SpatialLine } from './regions';
import { reasonDirection, type DirectionEvidence } from '../direction/directionReasoner';

export type FinancialRegion =
  | 'amount'
  | 'status'
  | 'counterparty'
  | 'datetime'
  | 'reference'
  | 'payment'
  | 'account'
  | 'breakdown'
  | 'header'
  | 'footer'
  | 'body';

export interface RegionAssignment {
  region: FinancialRegion;
  /** 0..1 — how strongly the line belongs to this region. */
  confidence: number;
  zone: RegionZone;
  /** Index into the source boxes array. */
  lineIndex: number;
  text: string;
}

export interface RegionPlan {
  assignments: RegionAssignment[];
  /** Distinct regions present, in document order. */
  regionsPresent: FinancialRegion[];
  /** True when layout looks like a payment screenshot (not a paper receipt). */
  looksLikePaymentScreen: boolean;
}

// Anchor vocabulary: labels that bind a line to a financial region.
// Actor anchors (paid to / received from) are the ONLY direction evidence;
// generic success words are deliberately absent — they imply nothing.
const ANCHORS: Array<{ region: FinancialRegion; re: RegExp; weight: number }> = [
  // NOTE: amount's `total` uses a subtotal-blocking lookbehind — "Subtotal
  // 110.00" must land in breakdown, never amount.
  { region: 'amount', re: /(₹|rs\.?|inr|\bgrand\s*total\b|(?<!sub)total\b|amount|payable|to\s*pay|paid\s*(amount)?)/i, weight: 0.9 },
  { region: 'status', re: /(successful|success|completed|confirmed|payment\s*(done|complete|success))/i, weight: 0.7 },
  { region: 'counterparty', re: /(paid\s*to|sent\s*to|transferred\s*to|received\s*from|collected\s*from|^to\b|\bfrom\b|beneficiary|payee|receiver|sender)/i, weight: 0.95 },
  { region: 'datetime', re: /(\bdate\b|\btime\b|on\s*\d|at\s*\d|\d{1,2}[:/.-]\d{1,2}[:/.-]\d{2,4}|\d{1,2}:\d{2})/i, weight: 0.8 },
  { region: 'reference', re: /(utr|upi\s*(ref|id|txn)|txn\s*(id|no)|ref(erence)?(\s*(id|no|number))?|rrn|transaction\s*(id|no|number)|order\s*(id|no)|ack(\.|nowledgement)?(\s*no)?)/i, weight: 0.9 },
  { region: 'payment', re: /(\bupi\b|vpa\b|payment\s*(method|mode|via|through)|via\s+\w+|debit\s*card|credit\s*card|\bcard\b|net\s*banking|wallet)/i, weight: 0.8 },
  { region: 'account', re: /(a\/c\b|account(\s*(no|number))?|ending\s*(in|with|\d)|xxxx|bank(\s*name)?|debited\s*from|credited\s*(to|in)|savings|current)/i, weight: 0.85 },
  { region: 'breakdown', re: /(sub\s*total|subtotal|\btax\b|gst|sgst|cgst|igst|\bfee\b|charges?|discount|delivery(\s*(fee|charge))?|tip)/i, weight: 0.85 },
];

function norm(s: string): string {
  return (s || '').replace(/\s+/g, ' ').trim();
}

/**
 * Tag every OCR line with its financial region. Zone priors combine with
 * anchor labels: CENTER prominence boosts amount, TOP boosts status/header,
 * BOTTOM boosts reference/footer. Order-preserving; never drops lines.
 */
export function detectRegions(boxes: SpatialLine[]): RegionPlan {
  const spatials = buildLineSpatials(boxes);
  const assignments: RegionAssignment[] = boxes.map((b, i) => {
    const text = norm(b.text);
    const sp = spatials[i];
    let best: FinancialRegion = 'body';
    let bestScore = 0;
    for (const a of ANCHORS) {
      if (!a.re.test(text)) continue;
      let score = a.weight;
      // Zone priors: layout agreement raises confidence.
      if (a.region === 'amount' && (sp.zone === 'CENTER' || sp.zone === 'UPPER')) score += 0.08;
      if (a.region === 'status' && (sp.zone === 'TOP' || sp.zone === 'UPPER')) score += 0.08;
      if (a.region === 'counterparty' && (sp.zone === 'UPPER' || sp.zone === 'CENTER')) score += 0.08;
      if (a.region === 'datetime' && (sp.zone === 'LOWER' || sp.zone === 'CENTER')) score += 0.05;
      if (a.region === 'reference' && (sp.zone === 'LOWER' || sp.zone === 'BOTTOM')) score += 0.08;
      if (a.region === 'breakdown' && sp.zone === 'LOWER') score += 0.05;
      if (a.region === 'account' && (sp.zone === 'LOWER' || sp.zone === 'BOTTOM')) score += 0.05;
      if (score > bestScore) {
        bestScore = score;
        best = a.region;
      }
    }
    // Chrome fallback: tiny TOP lines are header, tiny BOTTOM lines footer.
    if (best === 'body') {
      if (sp.zone === 'TOP' && sp.prominence < 0.9) {
        best = 'header';
        bestScore = 0.4;
      } else if (sp.zone === 'BOTTOM' && sp.prominence < 0.9) {
        best = 'footer';
        bestScore = 0.4;
      } else {
        bestScore = 0.3;
      }
    }
    return {
      region: best,
      confidence: Math.min(1, Math.max(0.2, bestScore)),
      zone: sp.zone,
      lineIndex: i,
      text,
    };
  });

  const order: FinancialRegion[] = [
    'header', 'status', 'amount', 'counterparty', 'breakdown',
    'payment', 'account', 'datetime', 'reference', 'body', 'footer',
  ];
  const present = new Set(assignments.map((a) => a.region));
  const regionsPresent = order.filter((r) => present.has(r));
  const looksLikePaymentScreen =
    present.has('amount') &&
    (present.has('counterparty') || present.has('status') || present.has('reference'));

  return { assignments, regionsPresent, looksLikePaymentScreen };
}

/** Region text joined in document order (for region-scoped reasoning). */
export function regionText(plan: RegionPlan, region: FinancialRegion): string {
  return plan.assignments
    .filter((a) => a.region === region)
    .map((a) => a.text)
    .join('\n');
}

// ---------------- Polarity-driven preprocessing plans ----------------

export type PreprocessVariant =
  | 'original'
  | 'grayscale'
  | 'contrast-normalized'
  | 'luminance-normalized'
  | 'local-contrast'
  | 'adaptive-threshold'
  | 'inverted-grayscale'
  | 'inverted-threshold'
  | 'gamma-adjusted'
  | 'sharpened'
  | 'denoised'
  | 'upscaled'
  | 'luminance-isolated';

export interface PolaritySignals {
  /** 0..255 mean luminance of the region crop. */
  meanLuminance: number;
  /** 0..1 fraction of dark pixels. */
  darkPixelRatio: number;
  /** 0..1 fraction of bright pixels. */
  brightPixelRatio: number;
  /** 0..1 contrast. */
  contrast: number;
  /** True when the region holds colored (chroma-rich) financial text. */
  coloredText?: boolean;
}

export interface RegionPreprocessPlan {
  region: FinancialRegion;
  polarity: 'dark-bg-light-text' | 'light-bg-dark-text' | 'low-contrast' | 'unknown';
  /** Bounded: at most 3 variants, original always first. Evidence-driven. */
  variants: PreprocessVariant[];
}

/**
 * Evidence-driven variant selector. NEVER runs dozens of variants: at most 3
 * per region, chosen from measured polarity. The native engine executes these
 * hints in order with early exit on confident reads.
 */
export function selectPreprocessing(
  region: FinancialRegion,
  s: PolaritySignals
): RegionPreprocessPlan {
  const darkBg = s.meanLuminance < 110 && s.darkPixelRatio > 0.45;
  const lightText = s.brightPixelRatio > 0.02;
  if (darkBg && lightText) {
    if (s.coloredText) {
      return {
        region,
        polarity: 'dark-bg-light-text',
        variants: ['original', 'luminance-isolated', 'contrast-normalized'],
      };
    }
    return {
      region,
      polarity: 'dark-bg-light-text',
      variants: s.contrast < 0.25
        ? ['original', 'contrast-normalized', 'upscaled']
        : ['original', 'contrast-normalized'],
    };
  }
  if (!darkBg && s.contrast >= 0.25) {
    return { region, polarity: 'light-bg-dark-text', variants: ['original', 'contrast-normalized'] };
  }
  if (s.contrast < 0.25) {
    return {
      region,
      polarity: 'low-contrast',
      variants: ['original', 'local-contrast', 'sharpened'],
    };
  }
  return { region, polarity: 'unknown', variants: ['original', 'contrast-normalized'] };
}

/** Default plan for every detected region (bounded: ≤3 variants each). */
export function planPreprocessing(
  plan: RegionPlan,
  signalsFor?: (region: FinancialRegion) => PolaritySignals | null
): RegionPreprocessPlan[] {
  return plan.regionsPresent
    .filter((r) => r !== 'header' && r !== 'footer')
    .map((region) => {
      const s = signalsFor?.(region);
      if (!s) return { region, polarity: 'unknown' as const, variants: ['original', 'contrast-normalized'] as PreprocessVariant[] };
      return selectPreprocessing(region, s);
    });
}

// ---------------- Normalized financial document ----------------

export interface FieldProvenance {
  region: FinancialRegion | null;
  zone: RegionZone | null;
  /** Why this region won: label, layout, agreement. */
  basis: string[];
}

export interface DocumentField<T> {
  value?: T;
  confidence: number;
  provenance: FieldProvenance;
  candidates: number;
}

export interface FinancialDocument {
  amount: DocumentField<number>;
  merchant: DocumentField<string>;
  sender: DocumentField<string>;
  recipient: DocumentField<string>;
  date: DocumentField<string>;
  time: DocumentField<string>;
  paymentMethod: DocumentField<string>;
  account: DocumentField<string>;
  reference: DocumentField<string>;
  status: DocumentField<string>;
  subtotal: DocumentField<number>;
  tax: DocumentField<number>;
  fee: DocumentField<number>;
  discount: DocumentField<number>;
  direction: DirectionEvidence;
  regionsPresent: FinancialRegion[];
  looksLikePaymentScreen: boolean;
  /** Cross-field arithmetic check (total ≈ subtotal + tax + fee − discount). */
  arithmeticOk: boolean | null;
}

function emptyField<T>(): DocumentField<T> {
  return {
    value: undefined,
    confidence: 0,
    provenance: { region: null, zone: null, basis: [] },
    candidates: 0,
  };
}

/**
 * Locate where a parsed value's text lives in the region plan. Matching is
 * digit/letter-tolerant (OCR noise): compares alphanumeric skeletons.
 */
export function locateFieldRegion(
  plan: RegionPlan,
  valueText: string,
  sourceBoxes?: SpatialLine[]
): {
  region: FinancialRegion;
  zone: RegionZone;
  lineIndex?: number;
  box?: { x0: number; y0: number; x1: number; y1: number };
} | null {
  const skeleton = (s: string) => s.toLowerCase().replace(/[^a-z0-9₹]/g, '');
  const needle = skeleton(valueText);
  if (needle.length < 2) return null;
  let best: { region: FinancialRegion; zone: RegionZone; lineIndex: number; score: number } | null = null;
  for (const a of plan.assignments) {
    const hay = skeleton(a.text);
    if (!hay) continue;
    let score = 0;
    if (hay.includes(needle) || needle.includes(hay)) score = 1;
    else {
      // Prefix/substring tolerance for partial OCR reads.
      const head = needle.slice(0, Math.max(3, Math.floor(needle.length * 0.6)));
      if (hay.includes(head)) score = 0.5;
    }
    if (score > 0) {
      const boosted = score + a.confidence * 0.2;
      if (!best || boosted > best.score) best = { region: a.region, zone: a.zone, lineIndex: a.lineIndex, score: boosted };
    }
  }
  if (!best) return null;
  const rawBox = sourceBoxes && typeof best.lineIndex === 'number' && sourceBoxes[best.lineIndex]
    ? {
        x0: sourceBoxes[best.lineIndex].x0,
        y0: sourceBoxes[best.lineIndex].y0,
        x1: sourceBoxes[best.lineIndex].x1,
        y1: sourceBoxes[best.lineIndex].y1,
      }
    : undefined;
  return { region: best.region, zone: best.zone, lineIndex: best.lineIndex, box: rawBox };
}

/**
 * Region-weighted direction: actor evidence in counterparty/status regions
 * decides; generic words elsewhere can never flip it. Delegates ALL semantic
 * judgment to the canonical reasonDirection — this only orders evidence.
 */
export function reasonDirectionWithRegions(
  fullText: string,
  plan: RegionPlan
): DirectionEvidence {
  const actorText = [regionText(plan, 'counterparty'), regionText(plan, 'status')]
    .filter(Boolean)
    .join('\n');
  if (actorText.trim().length > 0) {
    const actorFirst = reasonDirection(actorText);
    // Hard actor anchors in the right regions are decisive.
    if (
      (actorFirst.direction === 'expense' || actorFirst.direction === 'income' || actorFirst.direction === 'transfer') &&
      !actorFirst.needsConfirmation
    ) {
      return actorFirst;
    }
    // Actor regions inconclusive → full-text reasoning, but a conflict that
    // only appears outside actor regions keeps the actor-region verdict when
    // it is decisive, else unknown-with-confirmation.
    const full = reasonDirection(fullText);
    if (actorFirst.direction !== 'unknown' && full.direction !== actorFirst.direction) {
      return { ...actorFirst, needsConfirmation: true, confidence: Math.min(actorFirst.confidence, 0.4) };
    }
    return full;
  }
  return reasonDirection(fullText);
}

/** Human region hint for review UI ("Spotted near the top"). No engine names. */
export function regionHint(region: FinancialRegion | null, zone: RegionZone | null): string | null {
  if (!region || region === 'body') return null;
  const place =
    zone === 'TOP' ? 'near the top'
    : zone === 'UPPER' ? 'in the upper section'
    : zone === 'CENTER' ? 'in the middle'
    : zone === 'LOWER' ? 'in the lower section'
    : zone === 'BOTTOM' ? 'near the bottom'
    : null;
  const what =
    region === 'amount' ? 'amount area'
    : region === 'counterparty' ? 'recipient area'
    : region === 'reference' ? 'reference area'
    : region === 'datetime' ? 'date area'
    : region === 'payment' ? 'payment details'
    : region === 'account' ? 'account details'
    : region === 'status' ? 'status area'
    : region === 'breakdown' ? 'bill breakdown'
    : null;
  if (!what) return null;
  return place ? `Spotted in the ${what} ${place}` : `Spotted in the ${what}`;
}
