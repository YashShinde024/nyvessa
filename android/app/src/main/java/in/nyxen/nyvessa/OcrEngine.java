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
        decoded = ensureArgb(decoded);
        if (decoded == null) return null;

        int rotation = readExifRotationBytes(data);
        if (rotation != 0) {
            Bitmap rotated = rotate(decoded, rotation);
            decoded.recycle();
            decoded = rotated;
        }
        // Small screenshots/documents lose thin UI fonts to the recognizer;
        // upscale modestly (bounded) instead of feeding tiny text to ML Kit.
        return upscaleIfSmall(decoded, 720, maxDim);
    }

    private static int readExifRotationBytes(byte[] data) {
        try {
            java.io.ByteArrayInputStream is = new java.io.ByteArrayInputStream(data);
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
                case androidx.exifinterface.media.ExifInterface.ORIENTATION_TRANSPOSE:
                    return 90;
                case androidx.exifinterface.media.ExifInterface.ORIENTATION_TRANSVERSE:
                    return 270;
                case androidx.exifinterface.media.ExifInterface.ORIENTATION_FLIP_HORIZONTAL:
                case androidx.exifinterface.media.ExifInterface.ORIENTATION_FLIP_VERTICAL:
                    return 180;
                default:
                    return 0;
            }
        } catch (Exception e) {
            return 0;
        }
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
        return upscaleIfSmall(decoded, 720, maxDim);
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
                case androidx.exifinterface.media.ExifInterface.ORIENTATION_TRANSPOSE:
                    return 90;
                case androidx.exifinterface.media.ExifInterface.ORIENTATION_TRANSVERSE:
                    return 270;
                case androidx.exifinterface.media.ExifInterface.ORIENTATION_FLIP_HORIZONTAL:
                case androidx.exifinterface.media.ExifInterface.ORIENTATION_FLIP_VERTICAL:
                    return 180;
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

    /**
     * Controlled resolution strategy for small text: if the smaller side is
     * below targetMinDim, upscale modestly (at most 2x, never beyond maxDim)
     * so thin screenshot/receipt fonts reach a readable size for ML Kit.
     * Already-sufficient images pass through untouched; huge images are
     * never upscaled. Single encode, bounded memory.
     */
    static Bitmap upscaleIfSmall(Bitmap src, int targetMinDim, int maxDim) {
        if (src == null) return null;
        int w = src.getWidth();
        int h = src.getHeight();
        int smaller = Math.min(w, h);
        int larger = Math.max(w, h);
        if (smaller <= 0 || smaller >= targetMinDim) return src;
        float factor = Math.min(2.0f, targetMinDim / (float) smaller);
        if (larger * factor > maxDim) {
            factor = maxDim / (float) larger;
        }
        if (factor <= 1.0f) return src;
        int nw = Math.max(1, Math.round(w * factor));
        int nh = Math.max(1, Math.round(h * factor));
        Bitmap out = Bitmap.createScaledBitmap(src, nw, nh, true);
        if (out != src) src.recycle();
        return out;
    }

    /**
     * Color-preserving shadow/highlight balancer for dark screenshots
     * (AMOLED black, dark grey cards, colored success banners). Dark-grey
     * text is lifted toward midtones while bright text is gently compressed,
     * improving text/background separation for thin fonts and low-contrast
     * grey labels. Gains are computed from luminance but applied per-channel
     * as a ratio, so green/white/yellow payment-UI hues survive (ML Kit reads
     * color screenshots better than destructive grayscale). Recycles input.
     */
    static Bitmap shadowHighlightBalance(Bitmap src) {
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
        for (int i = 0; i < total; i++) {
            int px = pixels[i];
            int a = Color.alpha(px);
            int r = Color.red(px);
            int g = Color.green(px);
            int b = Color.blue(px);
            float lum = 0.299f * r + 0.587f * g + 0.114f * b;
            float target;
            if (lum < 90f) {
                // Shadow lift: smooth curve toward 150, strongest in deep darks.
                float t = lum / 90f;
                target = 150f * (1f - (1f - t) * (1f - t));
            } else if (lum > 200f) {
                // Highlight compression: keep bright text bright, avoid clipping.
                target = 200f + (lum - 200f) * 0.6f;
            } else {
                // Midtones: gentle S-curve for separation.
                float t = (lum - 90f) / 110f;
                target = 150f + 50f * (t * t * (3f - 2f * t));
            }
            float gain = lum > 1f ? target / lum : 1f;
            // Clamp gain so near-black noise is not amplified into speckle.
            if (gain > 6f) gain = 6f;
            int nr = Math.max(0, Math.min(255, Math.round(r * gain)));
            int ng = Math.max(0, Math.min(255, Math.round(g * gain)));
            int nb = Math.max(0, Math.min(255, Math.round(b * gain)));
            pixels[i] = Color.argb(a, nr, ng, nb);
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
     * Mild per-channel gamma lift (gamma > 1 brightens shadows) for washed
     * or dim receipts. Non-destructive curve — no binarization.
     */
    static Bitmap gammaLift(Bitmap src, double gamma) {        if (src == null || gamma <= 0) return src;
        int w = src.getWidth();
        int h = src.getHeight();
        if ((long) w * h > 8_000_000L) return src;
        double inv = 1.0 / gamma;
        byte[] lut = new byte[256];
        for (int i = 0; i < 256; i++) {
            int v = (int) Math.round(255.0 * Math.pow(i / 255.0, inv));
            lut[i] = (byte) Math.max(0, Math.min(255, v));
        }
        int total = w * h;
        int[] pixels = new int[total];
        src.getPixels(pixels, 0, w, 0, 0, w, h);
        for (int i = 0; i < total; i++) {
            int px = pixels[i];
            int a = Color.alpha(px);
            int r = lut[Color.red(px)] & 0xFF;
            int g = lut[Color.green(px)] & 0xFF;
            int b = lut[Color.blue(px)] & 0xFF;
            pixels[i] = Color.argb(a, r, g, b);
        }
        Bitmap out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        out.setPixels(pixels, 0, w, 0, 0, w, h);
        src.recycle();
        return out;
    }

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
        Bitmap analysis = null;
        try {
            analysis = scaleToMax(src, 640);
            int w = analysis.getWidth();
            int h = analysis.getHeight();
            q.minDim = originalMinDim > 0 ? originalMinDim : Math.min(w, h);
            if (w < 16 || h < 16) {
                if (analysis != src && !analysis.isRecycled()) analysis.recycle();
                else if (analysis == src && !src.isRecycled()) src.recycle();
                return q;
            }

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
            if (analysis != src && !analysis.isRecycled()) analysis.recycle();
            else if (analysis == src && !src.isRecycled()) src.recycle();
            return q;
        } catch (Exception e) {
            try {
                if (analysis != null && analysis != src && !analysis.isRecycled()) analysis.recycle();
            } catch (Exception ignored) {}
            return q;
        }
    }

    // ---------------- Dark-screenshot detection ----------------

    /**
     * Measured luminance facts for screenshot-mode classification. Pure
     * bitmap math on a bounded copy; deterministic, no ML.
     */
    static final class LuminanceProfile {
        float meanLuminance;     // 0..255 background brightness proxy
        float darkPixelPct;      // % pixels below 60 luminance
        float brightPixelPct;    // % pixels above 200 luminance
        float foregroundContrast; // mean |lum - meanLuminance| of bright pixels vs dark background
        float edgeDensity;       // % strong-gradient pixels (text presence proxy)
    }

    /**
     * Analyzes an image for dark-screenshot mode. Dark screenshots are
     * characterized by: mostly dark background + a small fraction of bright
     * text pixels standing out against it. Camera photos and printed receipts
     * distribute luminance broadly (white paper dominates), so they score
     * differently.
     */
    static LuminanceProfile analyzeLuminance(Bitmap src) {
        LuminanceProfile p = new LuminanceProfile();
        Bitmap analysis = scaleToMax(src, 480);
        int w = analysis.getWidth();
        int h = analysis.getHeight();
        if (w < 16 || h < 16) {
            if (!analysis.isRecycled()) analysis.recycle();
            return p;
        }
        try {
            int[] pixels = new int[w * h];
            analysis.getPixels(pixels, 0, w, 0, 0, w, h);
            int total = w * h;

            long lumSum = 0;
            int darkCount = 0;
            int brightCount = 0;
            long brightLumSum = 0;
            int[] gray = new int[total];
            for (int i = 0; i < total; i++) {
                int px = pixels[i];
                int g = (int) (0.299f * Color.red(px) + 0.587f * Color.green(px) + 0.114f * Color.blue(px));
                gray[i] = g;
                lumSum += g;
                if (g < 60) {
                    darkCount++;
                } else if (g > 200) {
                    brightCount++;
                    brightLumSum += g;
                }
            }
            p.meanLuminance = lumSum / (float) total;
            p.darkPixelPct = darkCount * 100f / total;
            p.brightPixelPct = brightCount * 100f / total;
            p.foregroundContrast = brightCount > 0
                    ? (brightLumSum / (float) brightCount) - p.meanLuminance
                    : 0f;

            // Edge density (Sobel magnitude > 90) on the same pass — text
            // presence proxy that separates dark UI screenshots (sparse bright
            // text on flat dark bg) from genuinely dark photos.
            int edgeCount = 0;
            for (int y = 1; y < h - 1; y++) {
                for (int x = 1; x < w - 1; x++) {
                    int i = y * w + x;
                    int gx = gray[i + 1] - gray[i - 1];
                    int gy = gray[i + w] - gray[i - w];
                    if (Math.abs(gx) + Math.abs(gy) > 90) edgeCount++;
                }
            }
            p.edgeDensity = edgeCount * 100f / (float) Math.max(1, (w - 2) * (h - 2));
            return p;
        } finally {
            if (!analysis.isRecycled()) analysis.recycle();
        }
    }

    /**
     * True when the image is dominated by a dark background with bright text
     * standing out — the signature of a dark-mode payment/banking screenshot.
     * Conservative: requires strong dark dominance AND visible bright text
     * contrast AND real edge structure, so normal dark photos of receipts
     * under poor lighting are not misclassified.
     */
    static boolean isDarkScreenshot(LuminanceProfile p) {
        return p.darkPixelPct >= 45f            // mostly dark background
                && p.brightPixelPct >= 1.5f     // real bright text exists
                && p.foregroundContrast >= 70f  // text clearly stands out
                && p.edgeDensity >= 0.4f;       // actual text/UI structure present
    }

    /**
     * Non-destructive dark-frame enhancement: grayscale + 2nd-98th percentile
     * stretch + gamma lift (exponent 0.55) which brightens midtones of grey
     * text on black backgrounds without clipping the bright text. The original
     * bitmap is never mutated; the caller owns both bitmaps.
     */
    static Bitmap enhanceForDarkScreenshot(Bitmap src) {
        int w = src.getWidth();
        int h = src.getHeight();
        // Bounded memory: refuse full-res int[] + bitmap on huge frames.
        // Callers downsample to <=2048px; this is a second guard for low-end devices.
        if ((long) w * h > 8_000_000L) return src;
        Bitmap out;
        try {
            out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        } catch (OutOfMemoryError e) {
            return src;
        }
        Canvas canvas = new Canvas(out);
        Paint paint = new Paint();
        ColorMatrix gray = new ColorMatrix();
        gray.setSaturation(0);
        paint.setColorFilter(new ColorMatrixColorFilter(gray));
        canvas.drawBitmap(src, 0, 0, paint);

        int[] pixels = new int[w * h];
        out.getPixels(pixels, 0, w, 0, 0, w, h);
        int total = w * h;
        int[] hist = new int[256];
        for (int i = 0; i < total; i++) {
            int px = pixels[i];
            int g = (int) (0.299f * Color.red(px) + 0.587f * Color.green(px) + 0.114f * Color.blue(px));
            hist[g]++;
        }

        int lowCut = Math.max(1, (int) (total * 0.02));
        int acc = 0;
        int lo = 0;
        while (lo < 255 && acc + hist[lo] <= lowCut) {
            acc += hist[lo];
            lo++;
        }
        acc = 0;
        int hi = 255;
        while (hi > 0 && acc + hist[hi] <= lowCut) {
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
            int g = (int) (0.299f * Color.red(px) + 0.587f * Color.green(px) + 0.114f * Color.blue(px));
            int v = Math.round((g - lo) * scale);
            v = Math.max(0, Math.min(255, v));
            // Gamma lift: 255 * (v/255)^0.55 brightens the dark-grey text
            // region; bright text saturates and stays readable.
            double lifted = 255.0 * Math.pow(v / 255.0, 0.55);
            int outVal = (int) Math.min(255, Math.max(0, Math.round(lifted)));
            pixels[i] = Color.argb(255, outVal, outVal, outVal);
        }
        out.setPixels(pixels, 0, w, 0, 0, w, h);
        return out;
    }

    /**
     * Intelligently inverted candidate: grayscale + full inversion so dark
     * screenshots read as black-on-white for the recognizer. Original is
     * never mutated; the returned bitmap is a new allocation.
     */
    static Bitmap invertGrayscale(Bitmap src) {
        int w = src.getWidth();
        int h = src.getHeight();
        Bitmap out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(out);
        Paint paint = new Paint();
        // Combine grayscale + inversion in ONE matrix: first desaturate via
        // luminance row, then invert. setSaturation(0) must NOT be called
        // after building the inversion matrix — it overwrites it (previous bug
        // produced grayscale, never inverted).
        ColorMatrix grayThenInvert = new ColorMatrix(new float[]{
                -0.299f, -0.587f, -0.114f, 0, 255,
                -0.299f, -0.587f, -0.114f, 0, 255,
                -0.299f, -0.587f, -0.114f, 0, 255,
                0, 0, 0, 1, 0
        });
        paint.setColorFilter(new ColorMatrixColorFilter(grayThenInvert));
        canvas.drawBitmap(src, 0, 0, paint);
        return out;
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
     * Scores whether an OCR candidate contains a usable financial event, not
     * simply how much text ML Kit recovered. This deliberately rewards an
     * amount only when payment/receipt context corroborates it, so a large UI
     * counter, phone number, or unrelated label cannot become the winner.
     */
    static float scoreFinancialExtraction(String text) {
        if (text == null || text.trim().isEmpty()) return 0f;
        String upper = text.toUpperCase(Locale.US);
        float score = 0f;
        boolean hasAmount = containsAmount(text)
                || java.util.regex.Pattern.compile("(?:^|[^0-9])[0-9]{1,3}(?:,[0-9]{2,3})*(?:\\.[0-9]{1,2})?(?:$|[^0-9])")
                .matcher(text).find();
        boolean paymentSemantic = upper.matches("(?s).*(PAID|SENT|RECEIVED|PAYMENT\\s+SUCCESS|TRANSACTION\\s+SUCCESS|PAID\\s+TO|RECEIVED\\s+FROM|DEBITED|CREDITED|TOTAL|PAYABLE).*" );
        boolean success = upper.matches("(?s).*(SUCCESSFUL|SUCCESS|COMPLETED|PAID|SENT|RECEIVED).*" );
        boolean reference = upper.matches("(?s).*(UTR|UPI|TRANSACTION\\s*(ID|NO)|REFERENCE|REF\\s*(NO|ID)?).*" );
        boolean account = upper.matches("(?s).*(BANK|A/C|ACCOUNT|XXXX|\\*{2,}).*" );
        if (hasAmount) score += 0.42f;
        if (paymentSemantic) score += 0.25f;
        if (success) score += 0.10f;
        if (containsDateLike(text)) score += 0.08f;
        if (reference) score += 0.10f;
        if (account) score += 0.05f;
        // An amount without any corroborating payment/receipt anchor remains
        // intentionally weak; Review will show it as uncertain rather than
        // treating every prominent number as a transaction amount.
        if (hasAmount && !paymentSemantic && !reference) score -= 0.20f;
        return Math.max(0f, Math.min(1f, score));
    }

    static boolean isBetterFinancialCandidate(String candidateText, float candidateConfidence,
                                              String currentText, float currentConfidence) {
        float candidateFieldScore = scoreFinancialExtraction(candidateText);
        float currentFieldScore = scoreFinancialExtraction(currentText);
        if (candidateFieldScore >= currentFieldScore + 0.04f) return true;
        if (currentFieldScore >= candidateFieldScore + 0.08f) return false;
        // Once financial evidence is comparable, structural OCR confidence is
        // the tie-breaker—not the primary selection criterion.
        return candidateConfidence > currentConfidence + 0.015f;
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
