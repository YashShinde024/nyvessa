package in.nyxen.nyvessa;

import android.graphics.Bitmap;
import android.graphics.Color;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

/**
 * Hybrid on-device OCR router (ML Kit fast path + optional PaddleOCR fallback).
 *
 * Pipeline:
 *   IMAGE -> SourceAnalyzer -> ML Kit fast pass -> financial confidence gate
 *   -> strong: return
 *   -> weak: enhanced ML Kit candidates (screenshot-safe A-G ladder)
 *   -> still weak: PaddleOCR/ONNX fallback (only when packaged; else stop)
 *   -> field-level candidate set -> common result -> existing finance pipeline
 *
 * Design constraints (do not relax without an ADR):
 * - ML Kit is the fast path and is never removed; this router only ADDS
 *   escalation. Receipt/photo mode keeps the existing aggressive ladder.
 * - Screenshots are DIGITAL documents: no binarization, no rotation rescue,
 *   no destructive thresholding. Candidates are contrast-preserving.
 * - Never assume dark == invert: inversion runs only for MEASURED dark
 *   screenshots (OcrEngine.isDarkScreenshot) and only while still weak.
 * - Bounded work for mid-range devices: screenshot ladder runs at most
 *   5 ML Kit passes + 1 fallback; every pass is early-exit gated at 0.72.
 * - All engines return text + lines + boxes in ONE common schema so the
 *   downstream financial extractor stays engine-agnostic (single pipeline).
 * - Bitmap ownership: the router owns every intermediate bitmap. The
 *   {@link Recognizer} must never recycle the frame it is given. OcrEngine
 *   transforms recycle their input, so every candidate starts from a copy.
 */
final class HybridOcrEngine {

    private HybridOcrEngine() {
    }

    // ---------------- Common result schema ----------------

    /** Image source; drives which ladder runs. Never derived from filename. */
    enum SourceType {
        RECEIPT_PHOTO,
        PAYMENT_SCREENSHOT,
        DOCUMENT
    }

    /** Which engine produced the winning text. Internal only (never shown to users). */
    enum EngineId {
        MLKIT,
        MLKIT_ENHANCED,
        PADDLE
    }

    /** Normalized line box, page fractions 0..1 (same contract as ocrDocument). */
    static final class LineBox {
        String text = "";
        float x0;
        float x1;
        float y0;
        float y1;
    }

    /** One engine's full output, kept bounded (<=3 entries in the result). */
    static final class EngineText {
        String engine = ""; // 'mlkit' | 'mlkit-enhanced' | 'paddle'
        String text = "";
        float confidence = 0f;
    }

    /** Single recognition pass output from the injected recognizer. */
    static final class EnginePass {
        String text = "";
        float confidence = 0f;
        List<LineBox> boxes = new ArrayList<>();
        long processingMs = 0;
        String error = null;
    }

    /** Injected text recognizer (ML Kit lives in the plugin; this router stays testable). */
    interface Recognizer {
        EnginePass recognize(Bitmap frame);
    }

    /** Injected PaddleOCR fallback runner. */
    interface PaddleRunner {
        boolean isAvailable();

        String availabilityReason();

        EnginePass run(Bitmap frame, long budgetMs);
    }

    /** Router output: the single contract every caller consumes. */
    static final class CommonResult {
        String engine = "mlkit"; // 'mlkit' | 'mlkit-enhanced' | 'paddle'
        String text = "";
        List<String> lines = new ArrayList<>();
        List<LineBox> boxes = new ArrayList<>();
        List<EngineText> engineTexts = new ArrayList<>();
        float confidence = 0f;
        /** 0..1 financial strength of the winning text (higher = stronger). */
        float escalationScore = 0f;
        int candidatesTried = 0;
        long processingMs = 0;
        boolean fallbackAttempted = false;
        /** 'not-needed' | 'ok' | 'unavailable: <reason>' | 'failed: <cause>'. */
        String fallbackStatus = "not-needed";
        boolean darkScreenshot = false;
        SourceType sourceType = SourceType.RECEIPT_PHOTO;
        boolean usedDevanagari = false;
        String firstEngineError = null;
    }

    // ---------------- Tunables (budgets for mid-range hardware) ----------------

    /** Financial-score early exit: good frames cost exactly one pass. */
    static final float STRONG_THRESHOLD = 0.72f;
    /** Escalate to Paddle below this strength (higher bar for dark screenshots). */
    static final float ESCALATE_THRESHOLD = 0.55f;
    static final float ESCALATE_THRESHOLD_DARK = 0.65f;
    static final int MAX_SCREENSHOT_PASSES = 5;
    static final int MAX_RECEIPT_PASSES = 3;

    // ---------------- Source analyzer ----------------

    /**
     * Pre-OCR source classification from IMAGE signals only (aspect ratio,
     * luminance profile, edge density). Text cues refine it post-fast-pass.
     * Filenames and metadata are never consulted.
     */
    static SourceType analyzeSource(Bitmap bitmap) {
        if (bitmap == null) return SourceType.RECEIPT_PHOTO;
        int w = bitmap.getWidth();
        int h = bitmap.getHeight();
        if (w <= 0 || h <= 0) return SourceType.RECEIPT_PHOTO;
        float aspect = Math.min(w, h) / (float) Math.max(w, h);
        boolean tallPortrait = h > w && aspect > 0.35f && aspect < 0.75f;
        OcrEngine.LuminanceProfile profile = OcrEngine.analyzeLuminance(copyOf(bitmap));
        boolean dark = OcrEngine.isDarkScreenshot(profile);
        // Tall portrait + dark UI signature, or tall portrait with dense flat
        // UI edges, is overwhelmingly a phone screenshot.
        if (tallPortrait && (dark || profile.edgeDensity >= 1.2f)) {
            return SourceType.PAYMENT_SCREENSHOT;
        }
        return SourceType.RECEIPT_PHOTO;
    }

    /** Post-fast-pass refinement using recovered text (UI chrome vocabulary). */
    static SourceType refineSourceWithText(SourceType initial, String text) {
        if (text == null || text.isEmpty()) return initial;
        String upper = text.toUpperCase(Locale.US);
        boolean paymentUi = upper.contains("PAID TO") || upper.contains("SENT TO")
                || upper.contains("RECEIVED FROM") || upper.contains("PAYMENT SUCCESS")
                || upper.contains("TRANSACTION SUCCESS") || upper.contains("UPI")
                || upper.contains("DEBITED") || upper.contains("CREDITED");
        boolean receiptUi = upper.contains("GSTIN") || upper.contains("TAX INVOICE")
                || upper.contains("CGST") || upper.contains("SGST") || upper.contains("CASHIER");
        if (paymentUi && !receiptUi) return SourceType.PAYMENT_SCREENSHOT;
        if (receiptUi && !paymentUi) return SourceType.RECEIPT_PHOTO;
        return initial;
    }

    // ---------------- Escalation score ----------------

    /**
     * Deterministic 0..1 financial strength used for escalation decisions.
     * Factors: amount / merchant / date / direction / reference evidence,
     * text density, box count, screenshot quality, candidate agreement.
     */
    static float escalationScore(String text, int boxCount, OcrEngine.LuminanceProfile profile,
                                 List<EnginePass> candidates) {
        if (text == null || text.trim().isEmpty()) return 0f;
        float score = 0f;
        if (OcrEngine.containsAmount(text)) score += 0.25f;
        if (OcrEngine.containsTotalKeyword(text)) score += 0.15f;
        if (OcrEngine.containsDateLike(text)) score += 0.10f;
        String upper = text.toUpperCase(Locale.US);
        boolean direction = upper.contains("PAID") || upper.contains("SENT")
                || upper.contains("RECEIVED") || upper.contains("DEBITED")
                || upper.contains("CREDITED");
        if (direction) score += 0.15f;
        boolean reference = upper.contains("UTR") || upper.contains("UPI")
                || upper.contains("REF") || upper.contains("TRANSACTION");
        if (reference) score += 0.05f;
        int lineCount = 0;
        for (String l : text.split("\n")) {
            if (l.trim().length() >= 2) lineCount++;
        }
        score += Math.min(1f, lineCount / 8f) * 0.10f;
        score += Math.min(1f, boxCount / 10f) * 0.10f;
        // Screenshot quality: dark frames with real text structure read worse
        // on the fast pass, so measured quality gates the aggressive route.
        if (profile != null && OcrEngine.isDarkScreenshot(profile)) {
            score += 0.05f; // dark signal present; routing handles the rest
        }
        // Candidate agreement: 2+ frames converging on the same financial
        // strength means the reading is stable even if individually weak.
        if (candidates != null && candidates.size() >= 2) {
            float best = 0f;
            float second = 0f;
            for (EnginePass p : candidates) {
                float s = OcrEngine.scoreFinancialExtraction(p.text);
                if (s > best) {
                    second = best;
                    best = s;
                } else if (s > second) {
                    second = s;
                }
            }
            if (best > 0.3f && Math.abs(best - second) <= 0.05f) score += 0.10f;
        }
        return Math.max(0f, Math.min(1f, score));
    }

    static boolean shouldEscalate(float score, boolean darkScreenshot, boolean paddleAvailable,
                                  long elapsedMs, long budgetMs) {
        if (!paddleAvailable) return false;
        if (elapsedMs >= budgetMs) return false;
        float bar = darkScreenshot ? ESCALATE_THRESHOLD_DARK : ESCALATE_THRESHOLD;
        return score < bar;
    }

    // ---------------- Screenshot candidates A-G ----------------

    /**
     * Mild luminance normalization (candidate B): 2nd-98th percentile stretch
     * applied to luminance while PRESERVING color (screenshots carry meaning
     * in green/white mixed text). Non-destructive; never binarizes.
     */
    static Bitmap luminanceNormalize(Bitmap src) {
        if (src == null) return null;
        int w = src.getWidth();
        int h = src.getHeight();
        if ((long) w * h > 8_000_000L) return src;
        int total = w * h;
        int[] pixels;
        try {
            pixels = new int[total];
        } catch (OutOfMemoryError e) {
            return src;
        }
        src.getPixels(pixels, 0, w, 0, 0, w, h);
        int[] hist = new int[256];
        for (int px : pixels) {
            int lum = (int) (0.299f * Color.red(px) + 0.587f * Color.green(px) + 0.114f * Color.blue(px));
            hist[lum]++;
        }
        int cut = Math.max(1, (int) (total * 0.02));
        int acc = 0;
        int lo = 0;
        while (lo < 255 && acc + hist[lo] <= cut) {
            acc += hist[lo];
            lo++;
        }
        acc = 0;
        int hi = 255;
        while (hi > 0 && acc + hist[hi] <= cut) {
            acc += hist[hi];
            hi--;
        }
        if (hi - lo < 30) {
            lo = 0;
            hi = 255;
        }
        float scale = 255f / Math.max(1, hi - lo);
        for (int i = 0; i < total; i++) {
            int px = pixels[i];
            int r = Color.red(px);
            int g = Color.green(px);
            int b = Color.blue(px);
            int lum = (int) (0.299f * r + 0.587f * g + 0.114f * b);
            float f = lum == 0 ? 1f : Math.min(3f, ((lum - lo) * scale) / (float) lum);
            int nr = Math.max(0, Math.min(255, Math.round(r * f)));
            int ng = Math.max(0, Math.min(255, Math.round(g * f)));
            int nb = Math.max(0, Math.min(255, Math.round(b * f)));
            pixels[i] = Color.argb(Color.alpha(px), nr, ng, nb);
        }
        Bitmap out;
        try {
            out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        } catch (OutOfMemoryError e) {
            return src;
        }
        out.setPixels(pixels, 0, w, 0, 0, w, h);
        src.recycle();
        return out;
    }

    /**
     * Screenshot-safe text enhancement (candidate G): gentle path for frames
     * where full contrast stretching overshoots (washed pastels, thin grey
     * fonts). Luminance-normalize, then a single mild sharpen.
     */
    static Bitmap screenshotSafeEnhance(Bitmap src) {
        if (src == null) return null;
        Bitmap norm = luminanceNormalize(src);
        if (norm == src) return src;
        return OcrEngine.sharpen(norm);
    }

    // ---------------- Main entry ----------------

    /**
     * Runs the hybrid pipeline on an already-decoded bitmap.
     *
     * @param original   decoded, EXIF-corrected, resolution-bounded bitmap.
     *                   Ownership transfers to the router (recycled inside).
     * @param sourceHint 'auto' | 'receipt' | 'screenshot' (routing preference;
     *                   'auto' uses the SourceAnalyzer).
     * @param recognizer ML Kit recognizer (text + boxes, never recycles input).
     * @param paddle     PaddleOCR fallback (optional-safe; may be unavailable).
     * @param budgetMs   overall time budget for ML Kit passes (fallback excluded).
     */
    static CommonResult run(Bitmap original, String sourceHint, Recognizer recognizer,
                            PaddleRunner paddle, long budgetMs) {
        long startMs = android.os.SystemClock.elapsedRealtime();
        CommonResult out = new CommonResult();
        List<EnginePass> mlkitPasses = new ArrayList<>();
        Bitmap owned = original;
        try {
            SourceType source = SourceType.RECEIPT_PHOTO;
            if ("screenshot".equals(sourceHint)) {
                source = SourceType.PAYMENT_SCREENSHOT;
            } else if (!"receipt".equals(sourceHint) && !"document".equals(sourceHint)) {
                source = analyzeSource(owned);
            } else if ("document".equals(sourceHint)) {
                source = SourceType.DOCUMENT;
            }
            out.sourceType = source;

            OcrEngine.LuminanceProfile profile =
                    OcrEngine.analyzeLuminance(copyOf(owned));
            boolean dark = OcrEngine.isDarkScreenshot(profile);
            out.darkScreenshot = dark;

            // FAST PATH: original frame, always.
            EnginePass fast = recognizeCopy(owned, "A:original", recognizer);
            out.candidatesTried++;
            mlkitPasses.add(fast);
            if (fast.error != null && out.firstEngineError == null) {
                out.firstEngineError = fast.error;
            }
            SourceType refined = refineSourceWithText(source, fast.text);
            out.sourceType = refined;
            boolean screenshotMode = refined == SourceType.PAYMENT_SCREENSHOT;
            // Dark frames are screenshots even when the tall-portrait gate
            // missed (cropped shares, chat bubbles): measured luminance wins.
            if (!screenshotMode && dark && fast.text != null
                    && fast.text.toUpperCase(Locale.US).matches("(?s).*(PAID|SENT|RECEIVED|UPI|PAYMENT).*(SUCCESS|SUCCESSFUL|₹|RS\\.?|INR).*|.*(₹|RS\\.?|INR).*(PAID|SENT|RECEIVED|UPI|PAYMENT).*")) {
                screenshotMode = true;
                out.sourceType = SourceType.PAYMENT_SCREENSHOT;
            }

            String bestText = fast.text;
            float bestConf = fast.confidence;
            EnginePass bestPass = fast;
            boolean enhanced = false;

            float fastScore = OcrEngine.scoreFinancialExtraction(bestText);
            if (fastScore < STRONG_THRESHOLD) {
                if (screenshotMode) {
                    // ENHANCED screenshot ladder B-G (bounded, early-exit).
                    String[][] ladder = dark
                            // Dark route: normalize, contrast, shadow/highlight
                            // balance (subsumes gamma for AMOLED), inversion last.
                            ? new String[][]{
                                    {"B:luminance-normalized", "norm"},
                                    {"C:local-contrast", "contrast"},
                                    {"D:shadow-highlight-balanced", "balance"},
                                    {"F:intelligent-inversion", "invert"},
                            }
                            // Light route: normalize, contrast, gamma, safe-enhance.
                            : new String[][]{
                                    {"B:luminance-normalized", "norm"},
                                    {"C:local-contrast", "contrast"},
                                    {"D:gamma-adjusted", "gamma"},
                                    {"G:screenshot-safe-enhancement", "safe"},
                            };
                    for (String[] step : ladder) {
                        if (out.candidatesTried >= MAX_SCREENSHOT_PASSES) break;
                        if (elapsed(startMs) >= budgetMs) break;
                        if (OcrEngine.scoreFinancialExtraction(bestText) >= STRONG_THRESHOLD) break;
                        Bitmap frame = buildScreenshotCandidate(owned, step[1]);
                        if (frame == null) continue;
                        EnginePass pass = recognizeOwned(frame, step[0], recognizer);
                        out.candidatesTried++;
                        mlkitPasses.add(pass);
                        enhanced = true;
                        if (pass.error != null && out.firstEngineError == null) {
                            out.firstEngineError = pass.error;
                        }
                        if (OcrEngine.isBetterFinancialCandidate(pass.text, pass.confidence, bestText, bestConf)) {
                            bestText = pass.text;
                            bestConf = pass.confidence;
                            bestPass = pass;
                        }
                    }
                } else {
                    // Receipt/document ladder: bounded grayscale + sharpen pass
                    // (never binarized here; the aggressive threshold ladder
                    // stays in the legacy pipeline for photo scans).
                    if (out.candidatesTried < MAX_RECEIPT_PASSES && elapsed(startMs) < budgetMs) {
                        Bitmap gray = OcrEngine.toGrayscaleContrastStretch(copyOf(owned));
                        Bitmap sharp = OcrEngine.sharpen(gray);
                        EnginePass pass = recognizeOwned(sharp, "B:contrast-sharpen", recognizer);
                        out.candidatesTried++;
                        mlkitPasses.add(pass);
                        enhanced = true;
                        if (OcrEngine.isBetterFinancialCandidate(pass.text, pass.confidence, bestText, bestConf)) {
                            bestText = pass.text;
                            bestConf = pass.confidence;
                            bestPass = pass;
                        }
                    }
                }
            }

            // Record ML Kit engine texts (bounded to 3, best first).
            ArrayList<EnginePass> ranked = new ArrayList<>(mlkitPasses);
            Collections.sort(ranked, new Comparator<EnginePass>() {
                @Override
                public int compare(EnginePass a, EnginePass b) {
                    return Float.compare(
                            OcrEngine.scoreFinancialExtraction(b.text),
                            OcrEngine.scoreFinancialExtraction(a.text));
                }
            });
            for (int i = 0; i < Math.min(3, ranked.size()); i++) {
                EnginePass p = ranked.get(i);
                EngineText et = new EngineText();
                et.engine = enhanced ? "mlkit-enhanced" : "mlkit";
                et.text = p.text;
                et.confidence = p.confidence;
                out.engineTexts.add(et);
            }

            float score = escalationScore(bestText, bestPass.boxes.size(), profile, mlkitPasses);
            out.escalationScore = score;
            boolean paddleAvailable = paddle != null && paddle.isAvailable();

            EnginePass paddlePass = null;
            if (shouldEscalate(score, dark, paddleAvailable,
                    elapsed(startMs), budgetMs)) {
                out.fallbackAttempted = true;
                try {
                    paddlePass = paddle.run(owned, 20_000L);
                    if (paddlePass != null && paddlePass.text != null && !paddlePass.text.trim().isEmpty()) {
                        out.fallbackStatus = "ok";
                        EngineText et = new EngineText();
                        et.engine = "paddle";
                        et.text = paddlePass.text;
                        et.confidence = paddlePass.confidence;
                        out.engineTexts.add(et);
                    } else {
                        out.fallbackStatus = "failed: empty result";
                    }
                } catch (Throwable t) {
                    out.fallbackStatus = "failed: " + t.getClass().getSimpleName();
                }
            } else if (!paddleAvailable && score < (dark ? ESCALATE_THRESHOLD_DARK : ESCALATE_THRESHOLD)) {
                out.fallbackAttempted = false;
                out.fallbackStatus = paddle != null
                        ? "unavailable: " + paddle.availabilityReason()
                        : "unavailable: no fallback wired";
            }

            // Winner selection: financial strength first, never raw length.
            // Paddle wins only when it is materially stronger; otherwise the
            // ML Kit best stands (stability over churn).
            EngineId winner = enhanced ? EngineId.MLKIT_ENHANCED : EngineId.MLKIT;
            String winText = bestText;
            float winConf = bestConf;
            List<LineBox> winBoxes = bestPass.boxes;
            if (paddlePass != null && paddlePass.text != null && !paddlePass.text.trim().isEmpty()) {
                float paddleField = OcrEngine.scoreFinancialExtraction(paddlePass.text);
                float bestField = OcrEngine.scoreFinancialExtraction(bestText);
                if (paddleField >= bestField + 0.04f) {
                    winner = EngineId.PADDLE;
                    winText = paddlePass.text;
                    winConf = paddlePass.confidence;
                    winBoxes = paddlePass.boxes;
                }
            }

            out.engine = winner == EngineId.PADDLE ? "paddle"
                    : winner == EngineId.MLKIT_ENHANCED ? "mlkit-enhanced" : "mlkit";
            out.text = winText == null ? "" : winText;
            out.confidence = winConf;
            out.lines = splitLines(out.text);
            out.boxes = winBoxes == null ? new ArrayList<LineBox>() : winBoxes;
            out.escalationScore = escalationScore(out.text, out.boxes.size(), profile, mlkitPasses);

            // Devanagari merge flag:-winning text carries Devanagari codepoints
            // (the recognizer chain already merged them upstream when present).
            out.usedDevanagari = OcrEngine.containsDevanagari(out.text);
            out.processingMs = elapsed(startMs);
            return out;
        } finally {
            if (owned != null && !owned.isRecycled()) {
                owned.recycle();
            }
        }
    }

    // ---------------- Helpers ----------------

    private static long elapsed(long startMs) {
        return android.os.SystemClock.elapsedRealtime() - startMs;
    }

    private static List<String> splitLines(String text) {
        List<String> lines = new ArrayList<>();
        if (text == null) return lines;
        for (String l : text.split("\n")) {
            String t = l.trim();
            if (!t.isEmpty()) lines.add(t);
        }
        return lines;
    }

    private static EnginePass recognizeCopy(Bitmap base, String name, Recognizer recognizer) {
        Bitmap frame = copyOf(base);
        if (frame == null) {
            EnginePass empty = new EnginePass();
            empty.text = "";
            return empty;
        }
        return recognizeOwned(frame, name, recognizer);
    }

    private static EnginePass recognizeOwned(Bitmap frame, String name, Recognizer recognizer) {
        long t0 = android.os.SystemClock.elapsedRealtime();
        EnginePass pass;
        try {
            pass = recognizer.recognize(frame);
            if (pass == null) {
                pass = new EnginePass();
            }
        } catch (Throwable t) {
            pass = new EnginePass();
            pass.error = t.getClass().getSimpleName() + ": " + t.getMessage();
        } finally {
            if (frame != null && !frame.isRecycled()) {
                frame.recycle();
            }
        }
        pass.processingMs = android.os.SystemClock.elapsedRealtime() - t0;
        return pass;
    }

    /** Builds one screenshot candidate; takes ownership of a fresh copy. */
    private static Bitmap buildScreenshotCandidate(Bitmap base, String kind) {
        Bitmap copy = copyOf(base);
        if (copy == null) return null;
        try {
            switch (kind) {
                case "norm":
                    return luminanceNormalize(copy);
                case "contrast":
                    return OcrEngine.enhanceForDarkScreenshot(copy);
                case "invert":
                    return OcrEngine.invertGrayscale(copy);
                case "gamma":
                    return OcrEngine.gammaLift(copy, 1.6);
                case "balance":
                    return OcrEngine.shadowHighlightBalance(copy);
                case "safe":
                    return screenshotSafeEnhance(copy);
                default:
                    copy.recycle();
                    return null;
            }
        } catch (OutOfMemoryError e) {
            try {
                copy.recycle();
            } catch (Throwable ignored) {
            }
            return null;
        }
    }

    static Bitmap copyOf(Bitmap src) {
        if (src == null || src.isRecycled()) return null;
        try {
            return src.copy(Bitmap.Config.ARGB_8888, false);
        } catch (OutOfMemoryError e) {
            return null;
        }
    }
}
