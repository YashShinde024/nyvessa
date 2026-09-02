package in.nyxen.nyvessa;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.ColorMatrix;
import android.graphics.ColorMatrixColorFilter;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.net.Uri;

import java.io.InputStream;
import java.util.Locale;

/**
 * Receipt-focused bitmap decoding and preprocessing utilities for on-device OCR.
 * Pure bitmap operations; no ML Kit dependency so it stays testable and cheap.
 */
final class OcrEngine {

    private OcrEngine() {
    }

    // ---------------- Decoding ----------------

    static int calculateInSampleSize(int width, int height, int maxDim) {
        int sample = 1;
        int larger = Math.max(width, height);
        while (larger / (sample * 2) >= maxDim) {
            sample *= 2;
        }
        return sample;
    }

    static Bitmap decodeScaledBytes(byte[] data, int maxDim) {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(data, 0, data.length, bounds);
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;

        BitmapFactory.Options opts = new BitmapFactory.Options();
        opts.inSampleSize = calculateInSampleSize(bounds.outWidth, bounds.outHeight, maxDim);
        opts.inPreferredConfig = Bitmap.Config.ARGB_8888;
        Bitmap decoded = BitmapFactory.decodeByteArray(data, 0, data.length, opts);
        return ensureArgb(decoded);
    }

    static Bitmap decodeScaledUri(Context ctx, Uri uri, int maxDim) {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        try (InputStream is = ctx.getContentResolver().openInputStream(uri)) {
            BitmapFactory.decodeStream(is, null, bounds);
        } catch (Exception e) {
            return null;
        }
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;

        BitmapFactory.Options opts = new BitmapFactory.Options();
        opts.inSampleSize = calculateInSampleSize(bounds.outWidth, bounds.outHeight, maxDim);
        opts.inPreferredConfig = Bitmap.Config.ARGB_8888;
        Bitmap decoded;
        try (InputStream is = ctx.getContentResolver().openInputStream(uri)) {
            decoded = BitmapFactory.decodeStream(is, null, opts);
        } catch (Exception e) {
            return null;
        }
        if (decoded == null) return null;
        decoded = ensureArgb(decoded);

        int rotation = readExifRotation(ctx, uri);
        if (rotation != 0) {
            Bitmap rotated = rotate(decoded, rotation);
            decoded.recycle();
            decoded = rotated;
        }
        return decoded;
    }

    private static int readExifRotation(Context ctx, Uri uri) {
        try (InputStream is = ctx.getContentResolver().openInputStream(uri)) {
            if (is == null) return 0;
            androidx.exifinterface.media.ExifInterface exif = new androidx.exifinterface.media.ExifInterface(is);
            int orientation = exif.getAttributeInt(
                    androidx.exifinterface.media.ExifInterface.TAG_ORIENTATION,
                    androidx.exifinterface.media.ExifInterface.ORIENTATION_NORMAL);
            switch (orientation) {
                case androidx.exifinterface.media.ExifInterface.ORIENTATION_ROTATE_90:
                    return 90;
                case androidx.exifinterface.media.ExifInterface.ORIENTATION_ROTATE_180:
                    return 180;
                case androidx.exifinterface.media.ExifInterface.ORIENTATION_ROTATE_270:
                    return 270;
                default:
                    return 0;
            }
        } catch (Exception e) {
            return 0;
        }
    }

    private static Bitmap ensureArgb(Bitmap src) {
        if (src == null) return null;
        if (src.getConfig() == Bitmap.Config.ARGB_8888) return src;
        Bitmap copy = src.copy(Bitmap.Config.ARGB_8888, true);
        src.recycle();
        return copy;
    }

    // ---------------- Geometry ----------------

    static Bitmap scaleToMax(Bitmap src, int maxDim) {
        int w = src.getWidth();
        int h = src.getHeight();
        int larger = Math.max(w, h);
        if (larger <= maxDim) return src;
        float ratio = maxDim / (float) larger;
        int nw = Math.max(1, Math.round(w * ratio));
        int nh = Math.max(1, Math.round(h * ratio));
        Bitmap out = Bitmap.createScaledBitmap(src, nw, nh, true);
        if (out != src) src.recycle();
        return out;
    }

    static Bitmap rotate(Bitmap src, float degrees) {
        Matrix m = new Matrix();
        m.postRotate(degrees);
        Bitmap out = Bitmap.createBitmap(src, 0, 0, src.getWidth(), src.getHeight(), m, true);
        if (out != src) src.recycle();
        return out;
    }

    // ---------------- Preprocessing ----------------

    /**
     * Grayscale + histogram percentile stretch (2nd-98th). Improves low contrast
     * receipts and uneven exposure without destroying fine strokes.
     */
    static Bitmap toGrayscaleContrastStretch(Bitmap src) {
        int w = src.getWidth();
        int h = src.getHeight();
        Bitmap out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(out);
        Paint paint = new Paint();
        ColorMatrix gray = new ColorMatrix();
        gray.setSaturation(0);
        paint.setColorFilter(new ColorMatrixColorFilter(gray));
        canvas.drawBitmap(src, 0, 0, paint);

        int[] hist = new int[256];
        int total = w * h;
        int[] pixels = new int[total];
        out.getPixels(pixels, 0, w, 0, 0, w, h);
        for (int px : pixels) {
            int lum = (int) (0.299f * Color.red(px) + 0.587f * Color.green(px) + 0.114f * Color.blue(px));
            hist[lum]++;
        }

        int lowCut = Math.max(1, (int) (total * 0.02));
        int highCut = Math.max(1, (int) (total * 0.02));
        int acc = 0;
        int lo = 0;
        while (lo < 255 && acc + hist[lo] <= lowCut) {
            acc += hist[lo];
            lo++;
        }
        acc = 0;
        int hi = 255;
        while (hi > 0 && acc + hist[hi] <= highCut) {
            acc += hist[hi];
            hi--;
        }
        if (hi - lo < 30) {
            lo = 0;
            hi = 255;
        }

        float scale = 255f / Math.max(1, hi - lo);
        byte[] lut = new byte[256];
        for (int i = 0; i < 256; i++) {
            int v = Math.round((i - lo) * scale);
            lut[i] = (byte) Math.max(0, Math.min(255, v));
        }
        for (int i = 0; i < total; i++) {
            int px = pixels[i];
            int g = (int) (0.299f * Color.red(px) + 0.587f * Color.green(px) + 0.114f * Color.blue(px));
            int v = lut[g] & 0xFF;
            pixels[i] = Color.argb(Color.alpha(px), v, v, v);
        }
        out.setPixels(pixels, 0, w, 0, 0, w, h);
        src.recycle();
        return out;
    }

    /** Light unsharp mask via 3x3 kernel; skipped for very large bitmaps. */
    static Bitmap sharpen(Bitmap src) {
        int w = src.getWidth();
        int h = src.getHeight();
        if ((long) w * h > 8_000_000L) return src;

        int[] srcPix = new int[w * h];
        src.getPixels(srcPix, 0, w, 0, 0, w, h);
        int[] outPix = new int[w * h];

        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                int idx = y * w + x;
                if (x == 0 || y == 0 || x == w - 1 || y == h - 1) {
                    outPix[idx] = srcPix[idx];
                    continue;
                }
                int center = srcPix[idx];
                for (int c = 0; c < 3; c++) {
                    int shift = c == 0 ? 16 : (c == 1 ? 8 : 0);
                    int v = 5 * ((center >> shift) & 0xFF)
                            - ((srcPix[idx - 1] >> shift) & 0xFF)
                            - ((srcPix[idx + 1] >> shift) & 0xFF)
                            - ((srcPix[idx - w] >> shift) & 0xFF)
                            - ((srcPix[idx + w] >> shift) & 0xFF);
                    v = v < 0 ? 0 : (v > 255 ? 255 : v);
                    if (c == 0) {
                        outPix[idx] = (0xFF << 24) | (v << 16);
                    } else {
                        outPix[idx] |= v << shift;
                    }
                }
            }
        }
        Bitmap out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        out.setPixels(outPix, 0, w, 0, 0, w, h);
        src.recycle();
        return out;
    }

    /**
     * Adaptive mean threshold via integral image. Auto-inverts dark (thermal)
     * receipts so text ends up black on white.
     */
    static Bitmap adaptiveThreshold(Bitmap src, int blockSize, int bias) {
        int w = src.getWidth();
        int h = src.getHeight();
        int[] pixels = new int[w * h];
        src.getPixels(pixels, 0, w, 0, 0, w, h);

        long globalSum = 0;
        int[] gray = new int[w * h];
        for (int i = 0; i < pixels.length; i++) {
            int g = (int) (0.299f * Color.red(pixels[i]) + 0.587f * Color.green(pixels[i]) + 0.114f * Color.blue(pixels[i]));
            gray[i] = g;
            globalSum += g;
        }
        boolean invert = (globalSum / (double) pixels.length) < 110;

        long[] integral = new long[(w + 1) * (h + 1)];
        for (int y = 1; y <= h; y++) {
            long rowSum = 0;
            for (int x = 1; x <= w; x++) {
                rowSum += gray[(y - 1) * w + (x - 1)];
                integral[y * (w + 1) + x] = integral[(y - 1) * (w + 1) + x] + rowSum;
            }
        }

        int r = Math.max(4, blockSize / 2);
        for (int y = 0; y < h; y++) {
            int y1 = Math.max(0, y - r);
            int y2 = Math.min(h - 1, y + r);
            for (int x = 0; x < w; x++) {
                int x1 = Math.max(0, x - r);
                int x2 = Math.min(w - 1, x + r);
                long area = (long) (x2 - x1 + 1) * (y2 - y1 + 1);
                long sum = integral[(y2 + 1) * (w + 1) + (x2 + 1)]
                        - integral[y1 * (w + 1) + (x2 + 1)]
                        - integral[(y2 + 1) * (w + 1) + x1]
                        + integral[y1 * (w + 1) + x1];
                int mean = (int) (sum / area);
                int v = gray[y * w + x];
                boolean isText = invert ? (v > mean + bias) : (v < mean - bias);
                int outVal = isText ? 0 : 255;
                pixels[y * w + x] = Color.argb(255, outVal, outVal, outVal);
            }
        }
        Bitmap out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        out.setPixels(pixels, 0, w, 0, 0, w, h);
        src.recycle();
        return out;
    }

    // ---------------- Image quality gate ----------------

    /** Measured pre-OCR quality facts, consumed by the JS guidance UI. */
    static final class QualityResult {
        float blur;          // variance of Laplacian (higher = sharper)
        float brightness;    // mean luminance 0..255
        float glarePct;      // % pixels >= 250 (specular highlights)
        float edgeDensity;   // % strong-gradient pixels (text presence proxy)
        float skewDeg;       // dominant gradient-orientation offset from 0/90 (deg)
        int minDim;          // smaller side of the ORIGINAL image
        boolean tooBlurry;
        boolean tooDark;
        boolean tooBright;
        boolean lowRes;
        boolean highGlare;
        boolean skewed;
    }

    /**
     * Analyzes a decoded bitmap on a bounded analysis copy (<= 640 px).
     * Pure bitmap math — no ML Kit, deterministic, single allocation pass.
     * src is consumed (recycled) by this method.
     */
    static QualityResult analyzeQuality(Bitmap src, int originalMinDim) {
        QualityResult q = new QualityResult();
        try {
            Bitmap analysis = scaleToMax(src, 640);
            int w = analysis.getWidth();
            int h = analysis.getHeight();
            q.minDim = originalMinDim > 0 ? originalMinDim : Math.min(w, h);
            if (w < 16 || h < 16) return q;

            int[] pixels = new int[w * h];
            analysis.getPixels(pixels, 0, w, 0, 0, w, h);
            int total = w * h;

            int[] gray = new int[total];
            long lumSum = 0;
            int glareCount = 0;
            for (int i = 0; i < total; i++) {
                int px = pixels[i];
                int g = (int) (0.299f * Color.red(px) + 0.587f * Color.green(px) + 0.114f * Color.blue(px));
                gray[i] = g;
                lumSum += g;
                if (g >= 250) glareCount++;
            }
            q.brightness = lumSum / (float) total;
            q.glarePct = glareCount * 100f / total;

            // Variance of Laplacian (blur) + Sobel gradient (edge density/skew)
            double lapSum = 0;
            double lapSqSum = 0;
            int lapCount = 0;
            long gradMagSum = 0;
            int edgeCount = 0;
            double gxWeightedSin = 0;
            double gxWeightedCos = 0;
            int histBins = 36; // 10-degree bins over 0..360
            double[] orientationHist = new double[histBins];

            for (int y = 1; y < h - 1; y++) {
                for (int x = 1; x < w - 1; x++) {
                    int i = y * w + x;
                    int lap = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w];
                    lapSum += lap;
                    lapSqSum += (double) lap * lap;
                    lapCount++;

                    int gx = gray[i + 1] - gray[i - 1];
                    int gy = gray[i + w] - gray[i - w];
                    int mag = Math.abs(gx) + Math.abs(gy);
                    gradMagSum += mag;
                    if (mag > 90) {
                        edgeCount++;
                        double ang = Math.atan2(gy, gx); // -PI..PI
                        if (ang < 0) ang += Math.PI; // fold to 0..PI (orientation, not direction)
                        double deg = Math.toDegrees(ang); // 0..180
                        int bin = (int) (deg / 10.0) % histBins;
                        orientationHist[bin] += mag;
                    }
                }
            }

            if (lapCount > 0) {
                double mean = lapSum / lapCount;
                q.blur = (float) (lapSqSum / lapCount - mean * mean);
            }
            q.edgeDensity = edgeCount * 100f / (float) Math.max(1, (w - 2) * (h - 2));

            // Dominant text-stroke orientation: edges on flat text are ~0 or ~90
            // (mod 180). Distance of the histogram peak from the nearest multiple
            // of 90 degrees estimates document skew (5-degree granularity).
            int bestBin = 0;
            for (int b = 1; b < histBins; b++) {
                if (orientationHist[b] > orientationHist[bestBin]) bestBin = b;
            }
            double peakDeg = bestBin * 10.0;
            double mod90 = ((peakDeg % 90) + 90) % 90;
            double dist = Math.min(mod90, 90 - mod90);
            q.skewDeg = (float) Math.min(45.0, dist);

            // Thresholds tuned on the 640px analysis copy.
            q.tooBlurry = q.blur < 26f;
            q.tooDark = q.brightness < 52f;
            q.tooBright = q.brightness > 242f && q.glarePct > 30f;
            q.highGlare = q.glarePct > 22f;
            q.lowRes = q.minDim > 0 && q.minDim < 720;
            q.skewed = q.skewDeg >= 12f;
            return q;
        } finally {
            if (!src.isRecycled()) src.recycle();
        }
    }

    // ---------------- Heuristics ----------------

    static boolean containsDevanagari(String text) {
        if (text == null) return false;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c >= 0x0900 && c <= 0x097F) return true;
        }
        return false;
    }

    static boolean containsAmount(String text) {
        if (text == null || text.isEmpty()) return false;
        if (text.contains("\u20B9")) return true;
        String upper = text.toUpperCase(Locale.US);
        if (upper.contains("RS.") || upper.contains("RS ") || upper.contains("INR")) return true;
        return java.util.regex.Pattern.compile("[0-9]{2,}[.,][0-9]{2}\\b").matcher(text).find();
    }

    static boolean containsTotalKeyword(String text) {
        if (text == null) return false;
        String upper = text.toUpperCase(Locale.US);
        return upper.contains("TOTAL") || upper.contains("PAYABLE") || upper.contains("PAID")
                || upper.contains("AMOUNT") || upper.contains("BALANCE") || upper.contains("GST");
    }

    static boolean containsDateLike(String text) {
        if (text == null) return false;
        return java.util.regex.Pattern
                .compile("\\b[0-3]?[0-9][/.-][0-1]?[0-9][/.-][0-9]{2,4}\\b")
                .matcher(text).find();
    }

    /**
     * ML Kit v2 stable does not expose per-element confidence, so recognize
     * quality is estimated structurally from the recovered text.
     */
    static float estimateTextConfidence(String text) {
        if (text == null || text.trim().isEmpty()) return 0f;
        String[] rawLines = text.split("\n");
        int lineCount = 0;
        int totalLen = 0;
        for (String l : rawLines) {
            String t = l.trim();
            if (t.length() >= 2) {
                lineCount++;
                totalLen += t.length();
            }
        }
        if (lineCount == 0) return 0f;
        float avgLen = totalLen / (float) lineCount;

        float score = 0.30f;
        if (containsAmount(text)) score += 0.22f;
        if (containsTotalKeyword(text)) score += 0.15f;
        if (containsDateLike(text)) score += 0.10f;
        if (lineCount >= 6) score += 0.08f;
        else if (lineCount >= 4) score += 0.04f;
        if (avgLen >= 4f) score += 0.05f;
        if (lineCount >= 10 && containsAmount(text) && containsTotalKeyword(text)) score += 0.05f;
        return Math.min(0.95f, score);
    }
}
