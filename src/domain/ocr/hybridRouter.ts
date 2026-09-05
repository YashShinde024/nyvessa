/**
 * JS-side hybrid OCR router + cross-engine field fusion.
 *
 * Native `hybridOcr` returns the common schema (winner text + per-engine
 * texts + boxes + escalation metadata). This module:
 * 1. Routes: prefers `hybridOcr`, falls back to legacy `ocrReceipt` /
 *    `ocrDocument` when the method is missing (older APK / web preview).
 * 2. Fuses: parses the ML Kit winner AND the Paddle text independently,
 *    then fuses FIELD-BY-FIELD (amount consensus, merchant spelling,
 *    direction evidence priority). Never picks a whole-engine winner twice
 *    and never invents a second financial parser — `parseReceipt` and
 *    `reasonDirection` are the only field logic.
 * 3. Disagreement: conflicting engines mark the field uncertain
 *    (`needsCloserCheck`) instead of guessing. Review stays authoritative.
 *
 * User-facing surfaces must NEVER show engine names; use `needsCloserCheck`
 * ("Some details needed a closer check."). Engine identities are DEV-only.
 */

import { parseReceipt, type ParsedReceipt } from './receiptParser';
import { reasonDirection, type DirectionEvidence } from '../direction/directionReasoner';
import { fuseAmountField, fuseTextField, type FieldCandidate } from './fieldFusion';
import type { SpatialLine } from './regions';
import { getNativePlugin } from '../../native/nativeBridge';

export type HybridEngineId = 'mlkit' | 'mlkit-enhanced' | 'paddle';

export interface HybridEngineText {
  engine: string;
  text: string;
  confidence: number; // 0..1
}

export interface HybridNativeResult {
  engine: string;
  text: string;
  lines: string[];
  boxes: Array<{ text: string; x0: number; x1: number; y0: number; y1: number }>;
  engineTexts: HybridEngineText[];
  confidence: number; // 0..1
  escalationScore: number; // 0..1
  candidatesTried: number;
  processingMs: number;
  fallbackAttempted: boolean;
  fallbackStatus: string;
  darkScreenshot: boolean;
  sourceType: string;
  usedDevanagari?: boolean;
}

export interface RoutedOcr {
  text: string;
  lines: string[];
  boxes: SpatialLine[];
  confidence01: number;
  engine: HybridEngineId;
  /** True when the Paddle fallback contributed (UX flag only, no names). */
  fallbackUsed: boolean;
  /** True when engines disagreed or the fallback ran weak: Review highlights. */
  needsCloserCheck: boolean;
  escalationScore: number;
  processingMs: number;
  usedDevanagari?: boolean;
  darkScreenshot: boolean;
  /** Cross-engine texts for field fusion (paddle entries only; ML Kit winner is `text`). */
  paddleTexts: HybridEngineText[];
}

const ROUTER_TIMEOUT_MS = 45_000;

function toSpatialBoxes(
  boxes: HybridNativeResult['boxes'] | undefined
): SpatialLine[] {
  if (!boxes) return [];
  return boxes
    .filter((b) => b && typeof b.text === 'string' && b.text.trim().length > 0)
    .slice(0, 200)
    .map((b) => ({ text: b.text, x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1 }));
}

function normalizeEngine(engine: string, fallbackUsed: boolean): HybridEngineId {
  if (engine === 'paddle') return 'paddle';
  if (engine === 'mlkit-enhanced') return 'mlkit-enhanced';
  return 'mlkit';
}

/**
 * UX predicate: Review highlights fields when the fallback contributed, or
 * when escalation ran but the winner is still weak. Pure (unit-testable).
 */
export function wantsCloserCheck(
  fallbackUsed: boolean,
  fallbackAttempted: boolean,
  escalationScore: number
): boolean {
  return fallbackUsed || (fallbackAttempted && escalationScore < 0.55);
}

/**
 * Prefers native hybridOcr; degrades to legacy ocrReceipt/ocrDocument when the
 * method is absent. Never rejects on absence — absence is a normal state.
 */
export async function routeHybridOcr(
  opts: { uri?: string; base64?: string; maxDim?: number },
  sourceHint: 'auto' | 'receipt' | 'screenshot' | 'document',
  onProgress?: (stage: string, progress: number, message: string) => void
): Promise<RoutedOcr> {
  const native = getNativePlugin();
  if (!native) throw new Error('native unavailable');
  const payload = { ...opts, maxDim: opts.maxDim ?? 2048 };

  const hybrid = (native as unknown as {
    hybridOcr?: (o: typeof payload & { sourceHint: string }) => Promise<HybridNativeResult>;
  }).hybridOcr;

  if (typeof hybrid === 'function') {
    onProgress?.('recognizing', 0.45, 'Reading payment details on-device…');
    const r = await Promise.race([
      hybrid.call(native, { ...payload, sourceHint }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('hybrid ocr timeout')), ROUTER_TIMEOUT_MS)
      ),
    ]);
    const text = (r.text || '').trim();
    const paddleTexts = (r.engineTexts || []).filter(
      (e) => e.engine === 'paddle' && e.text && e.text.trim().length > 0
    );
    const fallbackUsed = r.fallbackAttempted === true && r.fallbackStatus === 'ok';
    return {
      text,
      lines: (r.lines || []).filter(Boolean),
      boxes: toSpatialBoxes(r.boxes),
      confidence01: typeof r.confidence === 'number' ? r.confidence : 0.5,
      engine: normalizeEngine(r.engine || '', fallbackUsed),
      fallbackUsed,
      // A closer check is warranted when the fallback ran, or when the
      // winner is still weak after escalation.
      needsCloserCheck: wantsCloserCheck(
        fallbackUsed,
        r.fallbackAttempted === true,
        typeof r.escalationScore === 'number' ? r.escalationScore : 0.5
      ),
      escalationScore: typeof r.escalationScore === 'number' ? r.escalationScore : 0.5,
      processingMs: typeof r.processingMs === 'number' ? r.processingMs : 0,
      usedDevanagari: r.usedDevanagari,
      darkScreenshot: r.darkScreenshot === true,
      paddleTexts,
    };
  }

  // Legacy path: single ML Kit result shaped as a one-engine route.
  onProgress?.('recognizing', 0.45, 'Reading payment details on-device…');
  const legacy = await Promise.race([
    (opts.uri && typeof native.ocrDocument === 'function'
      ? native.ocrDocument({ uri: opts.uri, maxDim: payload.maxDim, mode: sourceHint === 'receipt' ? 'receipt' : 'screenshot' })
      : native.ocrReceipt({
          ...(opts.uri ? { uri: opts.uri } : { base64: opts.base64 }),
          maxDim: payload.maxDim,
          mode: sourceHint === 'receipt' ? 'receipt' : 'screenshot',
        })) as Promise<{
      text?: string;
      lines?: string[];
      boxes?: Array<{ text: string; x0: number; x1: number; y0: number; y1: number }>;
      confidence?: number;
      usedDevanagari?: boolean;
      processingMs?: number;
    }>,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('ocr timeout')), ROUTER_TIMEOUT_MS)
    ),
  ]);
  const text = (legacy.text || '').trim();
  return {
    text,
    lines: (legacy.lines || []).filter(Boolean),
    boxes: toSpatialBoxes(legacy.boxes),
    confidence01: typeof legacy.confidence === 'number' ? legacy.confidence : 0.5,
    engine: 'mlkit',
    fallbackUsed: false,
    needsCloserCheck: false,
    escalationScore: 0.5,
    processingMs: typeof legacy.processingMs === 'number' ? legacy.processingMs : 0,
    usedDevanagari: legacy.usedDevanagari,
    darkScreenshot: false,
    paddleTexts: [],
  };
}

// ---------------- Cross-engine field fusion ----------------

export interface FusedParse {
  receipt: ParsedReceipt;
  /** Engines that contributed (e.g. ['mlkit-enhanced','paddle']). DEV + meta only. */
  fusedFrom: string[];
  needsCloserCheck: boolean;
  direction: DirectionEvidence;
}

/**
 * Parses the ML Kit winner and each Paddle text with the CANONICAL parser,
 * then fuses field-by-field. Amount uses consensus voting; text fields use
 * agreement voting; direction uses evidence priority over concatenated
 * evidence (more actor context, never less).
 */
export function fuseParsedAcrossEngines(
  primaryText: string,
  primaryConfidence01: number,
  paddleTexts: HybridEngineText[],
  docLines?: SpatialLine[]
): FusedParse {
  const primary = parseReceipt(primaryText, {
    ocrConfidence: primaryConfidence01,
    docLines,
  });
  if (paddleTexts.length === 0) {
    return {
      receipt: primary,
      fusedFrom: ['mlkit'],
      needsCloserCheck: false,
      direction: reasonDirection(primaryText),
    };
  }

  const alts = paddleTexts
    .slice(0, 2)
    .map((p) =>
      parseReceipt(p.text, { ocrConfidence: Math.min(1, Math.max(0, p.confidence)) })
    );
  let needsCloserCheck = false;
  const fusedFrom = ['mlkit', ...paddleTexts.slice(0, 2).map((p) => 'paddle')];
  const fused: ParsedReceipt = { ...primary };

  // --- Amount: consensus across engines; 10x-style conflicts stay uncertain.
  {
    const cands: FieldCandidate<number>[] = [];
    if (primary.total.value !== undefined) {
      cands.push({ value: primary.total.value, confidence: primary.total.confidence, source: 'mlkit' });
    }
    for (const a of alts) {
      if (a.total.value !== undefined) {
        cands.push({ value: a.total.value, confidence: a.total.confidence, source: 'paddle' });
      }
    }
    if (cands.length > 1) {
      const distinct = new Set(cands.map((c) => c.value.toFixed(2)));
      const result = fuseAmountField(cands);
      if (result.value !== undefined) {
        fused.total = { ...primary.total, value: result.value, confidence: result.confidence };
      }
      if (distinct.size > 1) {
        // Genuine conflict (e.g. 799 vs 7990): keep the consensus value but
        // force Review attention instead of trusting either engine.
        const vals = [...distinct].map(Number);
        const ratio = Math.max(...vals) / Math.max(1, Math.min(...vals));
        if (ratio >= 2 || result.confidence < 0.5) {
          fused.total = { ...fused.total, confidence: Math.min(fused.total.confidence, 0.35) };
          needsCloserCheck = true;
        }
      }
      // Independent safety net: phone/UTR-length digit runs are never amounts.
      if (fused.total.value !== undefined) {
        const digits = String(Math.round(fused.total.value)).replace(/\D/g, '');
        if (/^[6-9]\d{9}$/.test(digits) || /^\d{12}$/.test(digits)) {
          fused.total = { confidence: 0 };
          needsCloserCheck = true;
        }
      }
    }
  }

  // --- Text fields: fill only when primary is missing or weak.
  const fillText = (
    key: 'merchant' | 'date' | 'time' | 'upiId' | 'referenceNumber' | 'gstin' | 'invoiceNumber'
  ) => {
    const cur = fused[key];
    if (cur.value && cur.confidence >= 0.5) return;
    const cands: FieldCandidate<string>[] = [];
    for (const a of alts) {
      const v = a[key].value;
      if (v) cands.push({ value: String(v), confidence: a[key].confidence, source: 'paddle' });
    }
    if (cur.value) cands.push({ value: String(cur.value), confidence: cur.confidence, source: 'mlkit' });
    if (cands.length === 0) return;
    const r = fuseTextField(cands);
    if (r.value) {
      (fused[key] as { value?: string; confidence: number }).value = r.value;
      (fused[key] as { value?: string; confidence: number }).confidence = Math.min(
        r.confidence,
        cur.value ? cur.confidence : r.confidence
      );
      if (!cur.value) needsCloserCheck = true;
    }
  };
  fillText('merchant');
  fillText('date');
  fillText('time');
  fillText('upiId');
  fillText('referenceNumber');
  fillText('gstin');
  fillText('invoiceNumber');

  // --- Payment method/app: prefer any confident detection.
  for (const a of alts) {
    if (!fused.paymentMethod.value && a.paymentMethod.value) {
      fused.paymentMethod = a.paymentMethod;
      needsCloserCheck = true;
    }
    if (!fused.paymentApp.value && a.paymentApp.value) {
      fused.paymentApp = a.paymentApp;
    }
  }

  // --- Direction: evidence priority. Concatenated texts give the reasoner
  // strictly more actor context; explicit actor evidence always beats
  // unknown, and a direct expense/income conflict keeps the anchored side.
  const combined = [primaryText, ...paddleTexts.map((p) => p.text)].join('\n');
  let direction = reasonDirection(combined);
  const perEngine = [primaryText, ...paddleTexts.map((p) => p.text)].map(reasonDirection);
  const dirs = new Set(perEngine.map((d) => d.direction).filter((d) => d !== 'unknown'));
  if (dirs.has('income') && dirs.has('expense')) {
    // True conflict: trust the stronger read (the ML Kit winner selected by
    // financial strength) when IT carries a hard actor anchor; the weaker
    // second opinion cannot flip an anchored direction — but Review must
    // confirm either way.
    const primaryDirection = reasonDirection(primaryText);
    if (primaryDirection.direction === 'income' || primaryDirection.direction === 'expense') {
      direction = primaryDirection;
    }
    needsCloserCheck = true;
  }
  if (direction.needsConfirmation) needsCloserCheck = true;

  return { receipt: fused, fusedFrom, needsCloserCheck, direction };
}
