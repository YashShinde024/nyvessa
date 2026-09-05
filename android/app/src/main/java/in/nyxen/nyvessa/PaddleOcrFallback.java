package in.nyxen.nyvessa;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.os.Build;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.lang.reflect.Constructor;
import java.lang.reflect.Method;
import java.nio.FloatBuffer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Optional-safe PaddleOCR-mobile (PP-OCR) fallback over ONNX Runtime.
 *
 * Activation contract (ALL must hold, otherwise {@link Status#available} is
 * false and the hybrid router silently keeps the ML Kit result):
 * 1. {@code assets/ocr/ppocr_manifest.json} exists and parses (see
 *    {@code android/app/src/main/assets/ocr/README.md} for the schema).
 * 2. ONNX Runtime Android classes are on the classpath
 *    ({@code ai.onnxruntime.OrtEnvironment}); checked via reflection so this
 *    file compiles and ships WITHOUT the ORT AAR bundled.
 * 3. Device ABI is one ORT supports ({@code arm64-v8a}, {@code armeabi-v7a},
 *    {@code x86_64}).
 * 4. Model bytes fit the caps below (mid-range memory safety).
 *
 * Model contract (PP-OCRv4 mobile, CPU):
 * - Detection: input NCHW float32, long side 960, multiple of 32, RGB
 *   normalized with mean [0.485,0.456,0.406] * 255 and std [0.229,0.224,0.225]
 *   * 255 (i.e. (px/255 - mean) / std). Output: single probability map
 *   [1,1,H,W]. Post-process: threshold 0.3, connected components, axis-aligned
 *   boxes expanded ~1.5x area (unclip approximation), min short side filter.
 * - Recognition: per-box crop from the ORIGINAL color frame, height 48,
 *   aspect-preserved width padded to a multiple of 4, same normalization.
 *   Output: [1,T,C] logits; greedy CTC decode (blank index 0, collapse
 *   repeats) against {@code rec_dict.txt} (one char per line, blank NOT in
 *   file). Field [0] is the confidence proxy (mean kept-step max prob).
 * - Direction classifier is intentionally NOT run: payment screenshots are
 *   upright captures, and skipping it saves a third model + session.
 *
 * Known simplifications (documented, not hidden):
 * - Axis-aligned boxes instead of quadrilateral unclip: fine for horizontal
 *   screenshot/receipt text; rotated text stays with the ML Kit path.
 * - Greedy CTC instead of beam search: bounded latency on mid-range SoCs.
 *
 * Everything runs on-device, synchronously on the calling (background)
 * thread, with a hard inference budget. Any failure returns an empty pass
 * with a reason — never throws into the router, never crashes the app.
 */
final class PaddleOcrFallback {

    private PaddleOcrFallback() {
    }

    /** Manifest asset path inside android/app/src/main/assets. */
    static final String MANIFEST_ASSET = "ocr/ppocr_manifest.json";
    /** Per-model byte cap (mobile det ~5MB / rec ~15MB; generous ceiling). */
    static final long MAX_MODEL_BYTES = 64L * 1024L * 1024L;
    /** Total fallback time budget including init. */
    static final long INFERENCE_BUDGET_MS = 20_000L;
    static final float DET_THRESHOLD = 0.3f;
    static final int DET_LONG_SIDE = 960;
    static final int REC_HEIGHT = 48;

    static final class Status {
        boolean available = false;
        String reason = "not checked";
        String detModel;
        String recModel;
        String dictAsset;
        String detInput = "x";
        String recInput = "x";
        /**
         * Output classes of the recognition graph. Official PP-OCRv4 exports
         * emit [1,T,C] with C = dict + 1 (blank) + 1 (space) = 6625 for
         * ppocr_keys_v1 (6623 chars): blank at index 0, space as the LAST
         * class. Defaults to dict+2, overridable via manifest "rec_classes".
         */
        int recClasses = -1;
        /** True when the rec graph already ends in softmax (probabilities). */
        boolean recOutputSoftmax = false;
    }

    /**
     * Pure availability probe: no ORT init, no model load, bounded asset read.
     * Safe to call on every OCR request (results should be cached by caller).
     */
    static Status check(Context ctx) {
        Status s = new Status();
        if (!abiSupported()) {
            s.reason = "unsupported ABI " + Arrays.toString(Build.SUPPORTED_ABIS);
            return s;
        }
        try {
            Class.forName("ai.onnxruntime.OrtEnvironment");
        } catch (Throwable t) {
            s.reason = "onnxruntime not bundled (add com.microsoft.onnxruntime:onnxruntime-android + models; see assets/ocr/README.md)";
            return s;
        }
        String manifest;
        try {
            manifest = readAssetText(ctx, MANIFEST_ASSET, 8192);
        } catch (Throwable t) {
            s.reason = "model manifest missing (" + MANIFEST_ASSET + " not packaged)";
            return s;
        }
        if (manifest == null) {
            s.reason = "model manifest missing (" + MANIFEST_ASSET + " not packaged)";
            return s;
        }
        s.detModel = jsonString(manifest, "det_model");
        s.recModel = jsonString(manifest, "rec_model");
        s.dictAsset = jsonString(manifest, "dict");
        String detInput = jsonString(manifest, "det_input");
        String recInput = jsonString(manifest, "rec_input");
        if (detInput != null) s.detInput = detInput;
        if (recInput != null) s.recInput = recInput;
        String classesStr = jsonString(manifest, "rec_classes");
        if (classesStr != null) {
            try {
                s.recClasses = Integer.parseInt(classesStr.trim());
            } catch (NumberFormatException ignored) {
            }
        }
        s.recOutputSoftmax = "true".equalsIgnoreCase(jsonString(manifest, "rec_output_softmax"));
        if (s.detModel == null || s.recModel == null || s.dictAsset == null) {
            s.reason = "manifest incomplete (need det_model, rec_model, dict)";
            return s;
        }
        try {
            long detSize = assetSize(ctx, s.detModel);
            long recSize = assetSize(ctx, s.recModel);
            if (detSize <= 0 || recSize <= 0) {
                s.reason = "model assets missing (det or rec not packaged)";
                return s;
            }
            if (detSize > MAX_MODEL_BYTES || recSize > MAX_MODEL_BYTES) {
                s.reason = "model exceeds size cap (det=" + detSize + " rec=" + recSize + ")";
                return s;
            }
        } catch (Throwable t) {
            s.reason = "model asset probe failed: " + t.getClass().getSimpleName();
            return s;
        }
        s.available = true;
        s.reason = "ready";
        return s;
    }

    /**
     * Runs det -> crop -> rec on a copy of {@code frame}. Never recycles the
     * input. Returns an empty pass (text "") on any failure.
     */
    static HybridOcrEngine.EnginePass run(Context ctx, Bitmap frame, Status status, long budgetMs) {
        HybridOcrEngine.EnginePass pass = new HybridOcrEngine.EnginePass();
        long deadline = android.os.SystemClock.elapsedRealtime()
                + Math.min(budgetMs > 0 ? budgetMs : INFERENCE_BUDGET_MS, INFERENCE_BUDGET_MS);
        OrtBridge ort = null;
        try {
            ort = new OrtBridge();
            byte[] detBytes = readAssetBytes(ctx, status.detModel, MAX_MODEL_BYTES);
            byte[] recBytes = readAssetBytes(ctx, status.recModel, MAX_MODEL_BYTES);
            List<String> dict = readDict(ctx, status.dictAsset);
            if (detBytes == null || recBytes == null || dict.isEmpty()) return pass;
            Object detSession = ort.createSession(detBytes);
            Object recSession = ort.createSession(recBytes);
            try {
                // --- Detection on a bounded copy ---
                int w = frame.getWidth();
                int h = frame.getHeight();
                float scale = DET_LONG_SIDE / (float) Math.max(w, h);
                if (scale > 1f) scale = 1f; // screenshots: never upscale for det
                int dw = Math.max(32, ((int) (w * scale) / 32) * 32);
                int dh = Math.max(32, ((int) (h * scale) / 32) * 32);
                Bitmap small = Bitmap.createScaledBitmap(frame, dw, dh, true);
                float[] detInput = bitmapToNchw(small, dw, dh);
                small.recycle();
                float[] prob = ort.runSingle(detSession, status.detInput, detInput,
                        new long[]{1, 3, dh, dw});
                if (prob == null) return pass;
                List<float[]> boxes = decodeDetBoxes(prob, dh, dw, w, h);
                if (boxes.isEmpty()) return pass;
                sortBoxesReadingOrder(boxes);
                // --- Recognition per box (bounded count for latency) ---
                StringBuilder full = new StringBuilder();
                List<HybridOcrEngine.LineBox> outBoxes = new ArrayList<>();
                float confSum = 0f;
                int confCount = 0;
                int maxBoxes = Math.min(boxes.size(), 64);
                for (int i = 0; i < maxBoxes; i++) {
                    if (android.os.SystemClock.elapsedRealtime() >= deadline) break;
                    float[] b = boxes.get(i);
                    Bitmap crop = cropClamped(frame, b);
                    if (crop == null) continue;
                    RecResult rec = recognizeCrop(ort, recSession, status.recInput, crop, dict,
                            status.recClasses, status.recOutputSoftmax);
                    crop.recycle();
                    if (rec == null || rec.text.isEmpty()) continue;
                    if (full.length() > 0) full.append('\n');
                    full.append(rec.text);
                    HybridOcrEngine.LineBox lb = new HybridOcrEngine.LineBox();
                    lb.text = rec.text;
                    lb.x0 = b[0] / w;
                    lb.y0 = b[1] / h;
                    lb.x1 = b[2] / w;
                    lb.y1 = b[3] / h;
                    outBoxes.add(lb);
                    confSum += rec.confidence;
                    confCount++;
                }
                pass.text = full.toString().trim();
                pass.boxes = outBoxes;
                pass.confidence = confCount == 0 ? 0f
                        : Math.min(0.95f, (confSum / confCount) * (outBoxes.size() >= 3 ? 1f : 0.8f));
            } finally {
                ort.closeSession(detSession);
                ort.closeSession(recSession);
            }
        } catch (Throwable t) {
            pass.text = "";
            pass.error = t.getClass().getSimpleName();
        } finally {
            if (ort != null) {
                try {
                    ort.close();
                } catch (Throwable ignored) {
                }
            }
        }
        return pass;
    }

    // ---------------- Reflection bridge to ONNX Runtime ----------------
    // Every ORT type is touched by name only, so compilation never requires
    // the AAR. If signatures drift across ORT versions this fails closed
    // (unavailable) instead of crashing.

    private static final class OrtBridge {
        private final Object env;

        OrtBridge() throws Exception {
            Class<?> envClass = Class.forName("ai.onnxruntime.OrtEnvironment");
            Method getEnv = envClass.getMethod("getEnvironment");
            env = getEnv.invoke(null);
        }

        Object createSession(byte[] modelBytes) throws Exception {
            Class<?> optsClass = Class.forName("ai.onnxruntime.OrtSession$SessionOptions");
            Object opts = optsClass.getDeclaredConstructor().newInstance();
            try {
                Method setThreads = optsClass.getMethod("setIntraOpNumThreads", int.class);
                setThreads.invoke(opts, Math.max(1, Runtime.getRuntime().availableProcessors() - 1));
            } catch (NoSuchMethodException ignored) {
            }
            Method create = env.getClass().getMethod("createSession", byte[].class, optsClass);
            return create.invoke(env, modelBytes, opts);
        }

        /** Runs a session with one float input; returns the first float[] output flattened. */
        float[] runSingle(Object session, String inputName, float[] input, long[] shape) throws Exception {
            Class<?> tensorClass = Class.forName("ai.onnxruntime.OnnxTensor");
            Method createTensor = tensorClass.getMethod("createTensor",
                    Class.forName("ai.onnxruntime.OrtEnvironment"), java.nio.FloatBuffer.class, long[].class);
            Class<?> sessionClass = Class.forName("ai.onnxruntime.OrtSession");
            Object tensor = createTensor.invoke(null, env, FloatBuffer.wrap(input), shape);
            Map<String, Object> inputs = new HashMap<>();
            inputs.put(inputName, tensor);
            Object result = null;
            try {
                Method run = sessionClass.getMethod("run", Map.class);
                result = run.invoke(session, inputs);
                Method get = result.getClass().getMethod("get", int.class);
                Object value = get.invoke(result, 0);
                // OrtValue.getValue() returns nested float arrays; flatten generically.
                return flatten(value);
            } finally {
                closeQuietly(tensor);
                closeQuietly(result);
            }
        }

        void closeSession(Object session) {
            closeQuietly(session);
        }

        void close() {
            closeQuietly(env);
        }

        private static void closeQuietly(Object o) {
            if (o == null) return;
            try {
                Method close = o.getClass().getMethod("close");
                close.invoke(o);
            } catch (Throwable ignored) {
            }
        }

        private static float[] flatten(Object value) {
            ArrayList<Float> flat = new ArrayList<>();
            flattenInto(value, flat);
            float[] out = new float[flat.size()];
            for (int i = 0; i < flat.size(); i++) out[i] = flat.get(i);
            return out;
        }

        private static void flattenInto(Object value, List<Float> flat) {
            if (value instanceof float[]) {
                for (float f : (float[]) value) flat.add(f);
            } else if (value instanceof Object[]) {
                for (Object o : (Object[]) value) flattenInto(o, flat);
            } else if (value instanceof Float) {
                flat.add((Float) value);
            }
        }
    }

    // ---------------- Image helpers ----------------

    private static final float[] MEAN = {0.485f * 255f, 0.456f * 255f, 0.406f * 255f};
    private static final float[] STD = {0.229f * 255f, 0.224f * 255f, 0.225f * 255f};

    private static float[] bitmapToNchw(Bitmap bmp, int w, int h) {
        int[] pixels = new int[w * h];
        bmp.getPixels(pixels, 0, w, 0, 0, w, h);
        float[] out = new float[3 * w * h];
        for (int i = 0; i < pixels.length; i++) {
            int px = pixels[i];
            out[i] = (Color.red(px) - MEAN[0]) / STD[0];
            out[w * h + i] = (Color.green(px) - MEAN[1]) / STD[1];
            out[2 * w * h + i] = (Color.blue(px) - MEAN[2]) / STD[2];
        }
        return out;
    }

    /** Threshold + flood-fill components + expanded axis-aligned boxes (image coords). */
    private static List<float[]> decodeDetBoxes(float[] prob, int ph, int pw, int imgW, int imgH) {
        int w = pw;
        int h = ph;
        boolean[] fg = new boolean[w * h];
        int n = Math.min(prob.length, w * h);
        for (int i = 0; i < n; i++) fg[i] = prob[i] > DET_THRESHOLD;
        boolean[] seen = new boolean[w * h];
        List<float[]> boxes = new ArrayList<>();
        int[] stack = new int[4096];
        for (int i = 0; i < w * h; i++) {
            if (!fg[i] || seen[i]) continue;
            int minX = w, minY = h, maxX = -1, maxY = -1, count = 0;
            int sp = 0;
            stack[sp++] = i;
            seen[i] = true;
            while (sp > 0) {
                int cur = stack[--sp];
                int cx = cur % w;
                int cy = cur / w;
                if (cx < minX) minX = cx;
                if (cx > maxX) maxX = cx;
                if (cy < minY) minY = cy;
                if (cy > maxY) maxY = cy;
                count++;
                if (count > 200_000) break; // degenerate guard
                if (cx > 0 && fg[cur - 1] && !seen[cur - 1]) {
                    seen[cur - 1] = true;
                    if (sp < stack.length) stack[sp++] = cur - 1;
                }
                if (cx + 1 < w && fg[cur + 1] && !seen[cur + 1]) {
                    seen[cur + 1] = true;
                    if (sp < stack.length) stack[sp++] = cur + 1;
                }
                if (cy > 0 && fg[cur - w] && !seen[cur - w]) {
                    seen[cur - w] = true;
                    if (sp < stack.length) stack[sp++] = cur - w;
                }
                if (cy + 1 < h && fg[cur + w] && !seen[cur + w]) {
                    seen[cur + w] = true;
                    if (sp < stack.length) stack[sp++] = cur + w;
                }
            }
            int bw = maxX - minX + 1;
            int bh = maxY - minY + 1;
            if (bw < 4 || bh < 4 || count < 24) continue;
            // Unclip approximation: expand ~1.5x area around the center.
            float cx = (minX + maxX) / 2f;
            float cy = (minY + maxY) / 2f;
            float ex = bw * 1.25f;
            float ey = bh * 1.6f;
            float sx = w / (float) imgW;
            float sy = h / (float) imgH;
            float x0 = Math.max(0, (cx - ex) / sx);
            float y0 = Math.max(0, (cy - ey) / sy);
            float x1 = Math.min(imgW, (cx + ex) / sx);
            float y1 = Math.min(imgH, (cy + ey) / sy);
            if (x1 - x0 >= 12 && y1 - y0 >= 8) {
                boxes.add(new float[]{x0, y0, x1, y1});
            }
        }
        return boxes;
    }

    private static void sortBoxesReadingOrder(List<float[]> boxes) {
        Collections.sort(boxes, new Comparator<float[]>() {
            @Override
            public int compare(float[] a, float[] b) {
                float ay = (a[1] + a[3]) / 2f;
                float by = (b[1] + b[3]) / 2f;
                float ah = Math.max(1f, a[3] - a[1]);
                // Same text row (vertical overlap within half height): left first.
                if (Math.abs(ay - by) < ah * 0.6f) {
                    return Float.compare(a[0], b[0]);
                }
                return Float.compare(ay, by);
            }
        });
    }

    private static Bitmap cropClamped(Bitmap frame, float[] b) {
        try {
            int x0 = Math.max(0, (int) b[0]);
            int y0 = Math.max(0, (int) b[1]);
            int x1 = Math.min(frame.getWidth(), (int) Math.ceil(b[2]));
            int y1 = Math.min(frame.getHeight(), (int) Math.ceil(b[3]));
            if (x1 - x0 < 8 || y1 - y0 < 8) return null;
            return Bitmap.createBitmap(frame, x0, y0, x1 - x0, y1 - y0);
        } catch (Throwable t) {
            return null;
        }
    }

    private static final class RecResult {
        String text = "";
        float confidence = 0f;
        String error = null;
    }

    private static RecResult recognizeCrop(OrtBridge ort, Object recSession, String inputName,
                                           Bitmap crop, List<String> dict, int recClassesOverride,
                                           boolean outputSoftmax) throws Exception {
        RecResult r = new RecResult();
        int w = crop.getWidth();
        int h = crop.getHeight();
        float scale = REC_HEIGHT / (float) h;
        int rw = Math.max(8, Math.round(w * scale));
        // CRNN width downsamples by 4; keep a multiple of 4, cap for latency.
        rw = Math.min(640, ((rw + 3) / 4) * 4);
        Bitmap resized = Bitmap.createScaledBitmap(crop, rw, REC_HEIGHT, true);
        try {
            float[] input = bitmapToNchw(resized, rw, REC_HEIGHT);
            float[] logits = ort.runSingle(recSession, inputName, input, new long[]{1, 3, REC_HEIGHT, rw});
            if (logits == null || logits.length == 0) return r;
            // Class layout (PaddleOCR CTC export): 0 = blank, 1..dict = dict
            // chars, LAST class = space. Official ch_PP-OCRv4 with
            // ppocr_keys_v1: C = 6625 (dict 6623 + blank + space).
            int classes = recClassesOverride > 0
                    ? recClassesOverride
                    : dict.size() + 2;
            if (classes <= 1 || logits.length % classes != 0) {
                // Shape mismatch: wrong model/dict pairing. Fail closed rather
                // than decode garbage into the financial pipeline.
                r.error = "class-mismatch";
                return r;
            }
            int steps = logits.length / classes;
            StringBuilder sb = new StringBuilder();
            float sumMax = 0f;
            int kept = 0;
            int prev = -1;
            for (int t = 0; t < steps; t++) {
                int best = 0;
                float bestV = logits[t * classes];
                for (int c = 1; c < classes; c++) {
                    float v = logits[t * classes + c];
                    if (v > bestV) {
                        bestV = v;
                        best = c;
                    }
                }
                if (best != 0 && best != prev) {
                    if (best == classes - 1) {
                        sb.append(' '); // trailing space class
                    } else if (best - 1 < dict.size()) {
                        sb.append(dict.get(best - 1));
                    }
                    // Confidence: probabilities when the graph ends in softmax
                    // (official PP-OCR export), else a clamped logit proxy.
                    float conf = outputSoftmax ? bestV : Math.max(0f, Math.min(1f, (bestV + 3f) / 6f));
                    sumMax += Math.max(0f, Math.min(1f, conf));
                    kept++;
                }
                prev = best;
            }
            r.text = sb.toString().trim();
            r.confidence = kept == 0 ? 0f : sumMax / kept;
        } finally {
            resized.recycle();
        }
        return r;
    }

    // ---------------- Asset / manifest helpers ----------------

    private static boolean abiSupported() {
        for (String abi : Build.SUPPORTED_ABIS) {
            if ("arm64-v8a".equals(abi) || "armeabi-v7a".equals(abi) || "x86_64".equals(abi)) return true;
        }
        return false;
    }

    private static String readAssetText(Context ctx, String asset, int cap) throws Exception {
        InputStream is = null;
        try {
            is = ctx.getAssets().open(asset);
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int total = 0;
            int read;
            while ((read = is.read(buf)) >= 0) {
                total += read;
                if (total > cap) throw new Exception("asset too large");
                bos.write(buf, 0, read);
            }
            return bos.toString("UTF-8");
        } finally {
            if (is != null) {
                try {
                    is.close();
                } catch (Throwable ignored) {
                }
            }
        }
    }

    private static byte[] readAssetBytes(Context ctx, String asset, long cap) {
        InputStream is = null;
        try {
            is = ctx.getAssets().open(asset);
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            long total = 0;
            int read;
            while ((read = is.read(buf)) >= 0) {
                total += read;
                if (total > cap) return null;
                bos.write(buf, 0, read);
            }
            return bos.toByteArray();
        } catch (Throwable t) {
            return null;
        } finally {
            if (is != null) {
                try {
                    is.close();
                } catch (Throwable ignored) {
                }
            }
        }
    }

    private static long assetSize(Context ctx, String asset) {
        InputStream is = null;
        try {
            is = ctx.getAssets().open(asset);
            long total = 0;
            byte[] buf = new byte[16384];
            int read;
            while ((read = is.read(buf)) >= 0) {
                total += read;
                if (total > MAX_MODEL_BYTES) return total;
            }
            return total;
        } catch (Throwable t) {
            return -1;
        } finally {
            if (is != null) {
                try {
                    is.close();
                } catch (Throwable ignored) {
                }
            }
        }
    }

    private static List<String> readDict(Context ctx, String asset) {
        List<String> dict = new ArrayList<>();
        try {
            String text = readAssetText(ctx, asset, 1_000_000);
            if (text == null) return dict;
            for (String line : text.split("\n")) {
                if (!line.isEmpty()) dict.add(line);
                if (dict.size() > 30_000) break;
            }
        } catch (Throwable ignored) {
        }
        return dict;
    }

    /** Minimal flat-JSON string extractor (manifest only; avoids a JSON dep). */
    private static String jsonString(String json, String key) {
        String needle = "\"" + key + "\"";
        int i = json.indexOf(needle);
        if (i < 0) return null;
        int colon = json.indexOf(':', i + needle.length());
        if (colon < 0) return null;
        int q1 = json.indexOf('"', colon + 1);
        if (q1 < 0) return null;
        int q2 = json.indexOf('"', q1 + 1);
        if (q2 < 0) return null;
        return json.substring(q1 + 1, q2);
    }
}
