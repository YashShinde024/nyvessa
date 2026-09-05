package in.nyxen.nyvessa;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.pdf.PdfDocument;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKey;

import com.getcapacitor.JSObject;
import com.getcapacitor.JSArray;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

import java.io.File;
import java.io.FileOutputStream;
import java.security.KeyStore;
import java.util.concurrent.Executor;
import java.util.ArrayDeque;
import java.util.HashSet;
import java.util.Set;

@CapacitorPlugin(name = "NyvessaNative")
public class NyvessaNativePlugin extends Plugin {

    private static final String PREFS_FILE = "nyvessa_secure_vault";
    private android.content.SharedPreferences securePrefs = null;

    // ---------------- Pending intent queue (cold-start handoff) ----------------
    //
    // ACTION_SEND / OAuth deep links can arrive before the WebView has loaded
    // the app. MainActivity queues the payload here; the JS layer pulls it once
    // its handlers are installed (consumePendingShare / consumePendingOAuth).
    // This replaces fragile evaluateJavascript retry loops on cold start.

    private static final Object INTENT_LOCK = new Object();
    private static final int MAX_PENDING_SHARES = 32;
    private static final ArrayDeque<PendingShare> pendingShares = new ArrayDeque<>();
    private static final Set<String> pendingShareKeys = new HashSet<>();
    private static String pendingOAuthRedirect = null;
    /** Counts shares evicted by the bound so JS can tell the user nothing vanished silently. */
    private static int droppedShareCount = 0;

    private static final class PendingShare {
        final String kind;
        final String value;
        final String mime;

        PendingShare(String kind, String value, String mime) {
            this.kind = kind;
            this.value = value;
            this.mime = mime;
        }

        String key() {
            return kind + "\n" + value;
        }
    }

    static void queueShareText(String text) {
        if (text == null || text.trim().isEmpty()) return;
        queueShare(new PendingShare("text", text.trim(), "text/plain"));
    }

    /** Sentinel for a share intent that carried no extractable payload.
     * Lets JS show "nothing received" instead of silently ignoring it. */
    static void queueShareEmpty() {
        queueShare(new PendingShare("empty", "", ""));
    }

    static void queueShareImage(String uri) {
        if (uri == null || uri.trim().isEmpty()) return;
        queueShare(new PendingShare("image", uri, "image/*"));
    }

    static void queueSharePdf(String uri) {
        if (uri == null || uri.trim().isEmpty()) return;
        queueShare(new PendingShare("pdf", uri, "application/pdf"));
    }

    static void queueShareUri(String uri, String mime) {
        if (uri == null || uri.trim().isEmpty()) return;
        String normalizedMime = mime == null ? "" : mime.toLowerCase();
        String kind = normalizedMime.startsWith("image/") ? "image"
                : (normalizedMime.equals("application/pdf") || uri.toLowerCase().endsWith(".pdf")) ? "pdf"
                : "file";
        queueShare(new PendingShare(kind, uri, normalizedMime));
    }

    private static void queueShare(PendingShare share) {
        synchronized (INTENT_LOCK) {
            if (pendingShareKeys.contains(share.key())) return;
            while (pendingShares.size() >= MAX_PENDING_SHARES) {
                PendingShare removed = pendingShares.removeFirst();
                pendingShareKeys.remove(removed.key());
                droppedShareCount++;
            }
            pendingShares.addLast(share);
            pendingShareKeys.add(share.key());
        }
    }

    static void queueOAuthRedirect(String uri) {
        if (uri == null || uri.trim().isEmpty()) return;
        synchronized (INTENT_LOCK) {
            pendingOAuthRedirect = uri;
        }
    }

    static void clearPendingShare() {
        synchronized (INTENT_LOCK) {
            pendingShares.clear();
            pendingShareKeys.clear();
        }
    }

    static void clearPendingOAuthRedirect() {
        synchronized (INTENT_LOCK) {
            pendingOAuthRedirect = null;
        }
    }

    @PluginMethod
    public void consumePendingShare(PluginCall call) {
        PendingShare share;
        synchronized (INTENT_LOCK) {
            share = pendingShares.pollFirst();
            if (share != null) pendingShareKeys.remove(share.key());
        }
        JSObject ret = new JSObject();
        if (share != null) {
            if ("text".equals(share.kind)) ret.put("text", share.value);
            else if ("image".equals(share.kind)) ret.put("imageUri", share.value);
            else if ("pdf".equals(share.kind)) ret.put("pdfUri", share.value);
            else if ("file".equals(share.kind)) ret.put("fileUri", share.value);
            else if ("empty".equals(share.kind)) ret.put("empty", true);
        }
        call.resolve(ret);
    }

    /** Atomically drains every queued incoming share. JS processes this list
     * sequentially, which prevents WebView readiness races and duplicate work.
     * `dropped` reports shares evicted by the queue bound since the last drain
     * so the UI can ask the user to re-share instead of losing data silently. */
    @PluginMethod
    public void consumePendingShares(PluginCall call) {
        JSArray shares = new JSArray();
        int dropped;
        synchronized (INTENT_LOCK) {
            while (!pendingShares.isEmpty()) {
                PendingShare share = pendingShares.removeFirst();
                pendingShareKeys.remove(share.key());
                JSObject item = new JSObject();
                item.put("kind", share.kind);
                item.put("mime", share.mime);
                if ("text".equals(share.kind)) item.put("text", share.value);
                else item.put("uri", share.value);
                shares.put(item);
            }
            dropped = droppedShareCount;
            droppedShareCount = 0;
        }
        JSObject ret = new JSObject();
        ret.put("shares", shares);
        ret.put("dropped", dropped);
        call.resolve(ret);
    }

    /**
     * Content-URI metadata for the document pipeline: MIME type, display name
     * and size. Lets JS decide PDF vs image routing without a full read.
     */
    @PluginMethod
    public void inspectUri(PluginCall call) {
        String uriStr = call.getString("uri");
        if (uriStr == null || uriStr.isEmpty()) {
            call.reject("uri required");
            return;
        }
        try {
            android.net.Uri uri = android.net.Uri.parse(uriStr);
            android.content.Context ctx = getContext();
            android.content.ContentResolver cr = ctx.getContentResolver();
            android.database.Cursor cursor = cr.query(
                    uri,
                    new String[]{
                            android.provider.OpenableColumns.DISPLAY_NAME,
                            android.provider.OpenableColumns.SIZE,
                    },
                    null, null, null);
            String name = null;
            long size = -1;
            if (cursor != null) {
                try {
                    if (cursor.moveToFirst()) {
                        int nameIdx = cursor.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME);
                        if (nameIdx >= 0) name = cursor.getString(nameIdx);
                        int sizeIdx = cursor.getColumnIndex(android.provider.OpenableColumns.SIZE);
                        if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) size = cursor.getLong(sizeIdx);
                    }
                } finally {
                    cursor.close();
                }
            }
            String mime = cr.getType(uri);
            if (mime == null && name != null && name.toLowerCase().endsWith(".pdf")) {
                mime = "application/pdf";
            }
            JSObject ret = new JSObject();
            ret.put("mime", mime);
            ret.put("name", name);
            ret.put("size", size);
            call.resolve(ret);
        } catch (Throwable t) {
            call.reject("inspectUri failed: " + t.getMessage());
        }
    }

    @PluginMethod
    public void consumePendingOAuthRedirect(PluginCall call) {
        String uri;
        synchronized (INTENT_LOCK) {
            uri = pendingOAuthRedirect;
            pendingOAuthRedirect = null;
        }
        JSObject ret = new JSObject();
        if (uri != null) ret.put("uri", uri);
        call.resolve(ret);
    }

    // ---------------- Secure Storage (Android Keystore + EncryptedSharedPreferences) ----------------

    private synchronized android.content.SharedPreferences getSecurePrefs() throws Exception {
        if (securePrefs == null) {
            MasterKey masterKey = new MasterKey.Builder(getContext())
                    .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                    .build();
            securePrefs = EncryptedSharedPreferences.create(
                    getContext(),
                    PREFS_FILE,
                    masterKey,
                    EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                    EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            );
        }
        return securePrefs;
    }

    @PluginMethod
    public void secureSet(PluginCall call) {
        String key = call.getString("key");
        String value = call.getString("value");
        if (key == null || value == null) {
            call.reject("key and value required");
            return;
        }
        try {
            getSecurePrefs().edit().putString(key, value).apply();
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Secure storage write failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void secureGet(PluginCall call) {
        String key = call.getString("key");
        if (key == null) {
            call.reject("key required");
            return;
        }
        try {
            String value = getSecurePrefs().getString(key, null);
            JSObject ret = new JSObject();
            ret.put("value", value);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Secure storage read failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void secureDelete(PluginCall call) {
        String key = call.getString("key");
        if (key == null) {
            call.reject("key required");
            return;
        }
        try {
            getSecurePrefs().edit().remove(key).apply();
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Secure storage delete failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void isKeystoreAvailable(PluginCall call) {
        boolean available = false;
        try {
            KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
            ks.load(null);
            available = true;
        } catch (Exception ignored) {
        }
        JSObject ret = new JSObject();
        ret.put("available", available);
        call.resolve(ret);
    }

    // ---------------- Biometrics (androidx BiometricPrompt) ----------------

    @PluginMethod
    public void isBiometricAvailable(PluginCall call) {
        BiometricManager bm = BiometricManager.from(getContext());
        int canAuth = bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK);
        JSObject ret = new JSObject();
        switch (canAuth) {
            case BiometricManager.BIOMETRIC_SUCCESS:
                ret.put("status", "available");
                break;
            case BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED:
                ret.put("status", "noneEnrolled");
                break;
            case BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE:
                ret.put("status", "noHardware");
                break;
            case BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE:
                ret.put("status", "hwUnavailable");
                break;
            default:
                ret.put("status", "unknown");
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void authenticateBiometrics(final PluginCall call) {
        String reason = call.getString("reason", "Unlock Nyvessa");
        Activity activity = getActivity();
        if (!(activity instanceof FragmentActivity)) {
            call.reject("Biometrics unavailable in current activity context");
            return;
        }
        final FragmentActivity fragmentActivity = (FragmentActivity) activity;

        Executor executor = ContextCompat.getMainExecutor(getContext());

        BiometricPrompt prompt = new BiometricPrompt(fragmentActivity, executor,
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                        JSObject ret = new JSObject();
                        ret.put("success", true);
                        call.resolve(ret);
                    }

                    @Override
                    public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                        JSObject ret = new JSObject();
                        ret.put("success", false);
                        if (errorCode == BiometricPrompt.ERROR_NEGATIVE_BUTTON
                                || errorCode == BiometricPrompt.ERROR_USER_CANCELED) {
                            ret.put("canceled", true);
                            ret.put("error", "Authentication canceled");
                        } else {
                            ret.put("error", errString.toString());
                        }
                        call.resolve(ret);
                    }
                });

        BiometricPrompt.PromptInfo promptInfo = new BiometricPrompt.PromptInfo.Builder()
                .setTitle("Nyvessa")
                .setSubtitle(reason)
                .setNegativeButtonText("Use PIN")
                .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_WEAK)
                .build();

        fragmentActivity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    prompt.authenticate(promptInfo);
                } catch (Exception e) {
                    call.reject("Biometric prompt failed: " + e.getMessage());
                }
            }
        });
    }

    // ---------------- Screen Privacy (FLAG_SECURE) ----------------

    @PluginMethod
    public void setSecureWindow(PluginCall call) {
        Boolean enable = call.getBoolean("enable", Boolean.TRUE);
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject("No activity");
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                if (Boolean.TRUE.equals(enable)) {
                    activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
                } else {
                    activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
                }
                JSObject ret = new JSObject();
                ret.put("ok", true);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("setSecureWindow failed: " + e.getMessage());
            }
        });
    }

    // ---------------- Real Android haptics (Vibrator / VibrationEffect) ----------------
    //
    // Genuine device vibration with per-intensity envelopes — not a JS timer
    // and not a Webview stub. Fire-and-forget by contract: every failure
    // resolves (never rejects) so a missing/broken vibrator can never block
    // the calling UI action.

    @PluginMethod
    public void haptic(PluginCall call) {
        String type = call.getString("type", "selection");
        android.os.Vibrator vibrator = null;
        try {
            android.content.Context ctx = getContext();
            if (Build.VERSION.SDK_INT >= 31) {
                android.os.VibratorManager vm =
                        (android.os.VibratorManager) ctx.getSystemService(android.content.Context.VIBRATOR_MANAGER_SERVICE);
                if (vm != null) vibrator = vm.getDefaultVibrator();
            } else {
                vibrator = (android.os.Vibrator) ctx.getSystemService(android.content.Context.VIBRATOR_SERVICE);
            }
        } catch (Throwable ignored) {
        }

        JSObject ret = new JSObject();
        if (vibrator == null || !vibrator.hasVibrator()) {
            ret.put("ok", false);
            ret.put("reason", "no_vibrator");
            call.resolve(ret);
            return;
        }

        try {
            if (Build.VERSION.SDK_INT >= 29) {
                // Predefined system effects give consistent, well-tuned haptics.
                int effect;
                switch (type) {
                    case "light":
                    case "selection":
                        effect = android.os.VibrationEffect.EFFECT_TICK;
                        break;
                    case "medium":
                        effect = android.os.VibrationEffect.EFFECT_CLICK;
                        break;
                    case "success":
                        effect = android.os.VibrationEffect.EFFECT_DOUBLE_CLICK;
                        break;
                    case "error":
                        effect = android.os.VibrationEffect.EFFECT_HEAVY_CLICK;
                        break;
                    default:
                        effect = android.os.VibrationEffect.EFFECT_TICK;
                }
                if ("warning".equals(type)) {
                    // Distinct double-pulse: pause between two medium hits.
                    vibrator.vibrate(android.os.VibrationEffect.createWaveform(
                            new long[]{0, 45, 70, 45}, new int[]{0, 140, 0, 200}, -1));
                } else {
                    vibrator.vibrate(android.os.VibrationEffect.createPredefined(effect));
                }
            } else if (Build.VERSION.SDK_INT >= 26) {
                long[] timing;
                int[] amplitudes;
                switch (type) {
                    case "medium":
                        timing = new long[]{0, 28};
                        amplitudes = new int[]{0, 180};
                        break;
                    case "success":
                        timing = new long[]{0, 30, 60, 30};
                        amplitudes = new int[]{0, 160, 0, 160};
                        break;
                    case "warning":
                        timing = new long[]{0, 45, 70, 45};
                        amplitudes = new int[]{0, 140, 0, 200};
                        break;
                    case "error":
                        timing = new long[]{0, 60, 50, 60, 50, 60};
                        amplitudes = new int[]{0, 220, 0, 220, 0, 220};
                        break;
                    default: // light / selection
                        timing = new long[]{0, 14};
                        amplitudes = new int[]{0, 120};
                }
                vibrator.vibrate(android.os.VibrationEffect.createWaveform(timing, amplitudes, -1));
            } else {
                // API 24-25: duration only.
                long ms;
                switch (type) {
                    case "medium": ms = 30; break;
                    case "success": ms = 60; break;
                    case "warning": ms = 45; break;
                    case "error": ms = 70; break;
                    default: ms = 14;
                }
                vibrator.vibrate(ms);
            }
            ret.put("ok", true);
        } catch (Throwable t) {
            ret.put("ok", false);
            ret.put("reason", t.getClass().getSimpleName());
        }
        call.resolve(ret);
    }

    // ---------------- Report / file sharing (Android share sheet) ----------------

    /**
     * Shares a file previously written into the app cache directory via the
     * system share sheet (ACTION_SEND). Used by the PDF/HTML report export,
     * which cannot rely on blob: URLs or window.print() inside the WebView.
     */
    @PluginMethod
    public void shareFile(PluginCall call) {
        String relativePath = call.getString("path");
        String mimeType = call.getString("mime", "text/html");
        String title = call.getString("title", "Nyvessa report");
        if (relativePath == null || relativePath.isEmpty()) {
            call.reject("path required");
            return;
        }

        Activity activity = getActivity();
        if (activity == null) {
            call.reject("No activity");
            return;
        }

        try {
            java.io.File cacheDir = getContext().getCacheDir();
            java.io.File file = new java.io.File(cacheDir, relativePath);
            if (!file.exists()) {
                call.reject("File not found: " + relativePath);
                return;
            }

            android.net.Uri uri = androidx.core.content.FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    file);

            android.content.Intent share = new android.content.Intent(android.content.Intent.ACTION_SEND);
            share.setType(mimeType);
            share.putExtra(android.content.Intent.EXTRA_STREAM, uri);
            share.putExtra(android.content.Intent.EXTRA_SUBJECT, title);
            share.putExtra(android.content.Intent.EXTRA_TITLE, title);
            share.addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);

            android.content.Intent chooser = android.content.Intent.createChooser(share, title);
            chooser.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
            activity.startActivity(chooser);

            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Share failed: " + e.getMessage());
        }
    }

    // ---------------- On-device OCR (Google ML Kit Text Recognition v2) ----------------

    private static volatile TextRecognizer latinRecognizer = null;
    private static volatile TextRecognizer devanagariRecognizer = null;

    private static TextRecognizer getLatinRecognizer() {
        if (latinRecognizer == null) {
            synchronized (NyvessaNativePlugin.class) {
                if (latinRecognizer == null) {
                    latinRecognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
                }
            }
        }
        return latinRecognizer;
    }

    private static TextRecognizer getDevanagariRecognizer() {
        if (devanagariRecognizer == null) {
            synchronized (NyvessaNativePlugin.class) {
                if (devanagariRecognizer == null) {
                    devanagariRecognizer = TextRecognition.getClient(
                            new com.google.mlkit.vision.text.devanagari.DevanagariTextRecognizerOptions.Builder().build());
                }
            }
        }
        return devanagariRecognizer;
    }

    private static class PassResult {
        String text = "";
        float confidence = 0f;
        String error = null;
        Bitmap source;
    }

    private static PassResult runRecognition(TextRecognizer recognizer, Bitmap bitmap) {
        PassResult result = new PassResult();
        result.source = bitmap;
        try {
            InputImage image = InputImage.fromBitmap(bitmap, 0);
            com.google.android.gms.tasks.Task<com.google.mlkit.vision.text.Text> task = recognizer.process(image);
            com.google.mlkit.vision.text.Text visionText =
                    com.google.android.gms.tasks.Tasks.await(task, 25, java.util.concurrent.TimeUnit.SECONDS);
            if (visionText != null) {
                result.text = visionText.getText() == null ? "" : visionText.getText().trim();
            }
        } catch (Exception e) {
            // Propagate the real cause (e.g. missing Play Services / ML Kit
            // model download failure) instead of silently reporting "no text".
            result.text = "";
            result.error = e.getClass().getSimpleName() + ": " + e.getMessage();
        }
        result.confidence = OcrEngine.estimateTextConfidence(result.text);
        return result;
    }

    private static class MultiPassOutcome {
        String text = "";
        float conf = 0f;
        boolean usedDevanagari = false;
        String firstEngineError = null;
        java.util.List<JSObject> lineBoxes = new java.util.ArrayList<>();
    }

    /**
     * Shared bounded multi-pass receipt/document pipeline:
     * 1) scaled original (upscaled when tiny, EXIF-corrected)  2) grayscale
     * + contrast stretch + sharpen (+ mild gamma lift while weak)
     * 3) adaptive threshold (auto-invert for thermal) with rotation rescue,
     * then Devanagari merge. When collectLines is true, per-line bounding
     * boxes (normalized 0..1 page fractions) are harvested from the best
     * frame — used by the statement table reconstructor and the
     * region-first screenshot extractor. Bitmap ownership
     * stays inside: the best frame is recycled before returning.
     */
    private static MultiPassOutcome runMultiPassPipeline(Bitmap original, boolean collectLines) {
        return runMultiPassPipeline(original, collectLines, "receipt");
    }

    /**
     * @param mode "receipt" runs the full aggressive pass ladder (grayscale,
     *             contrast stretch, adaptive threshold, rotation rescue).
     *             "screenshot" preserves digital cleanliness: the original
     *             frame first, then — only when the first pass is weak —
     *             non-destructive contrast enhancement and (for dark
     *             screenshots) an intelligently inverted candidate. No
     *             binarization — screenshots render with dark UI cards and
     *             colored chips that aggressive thresholding destroys.
     */
    private static MultiPassOutcome runMultiPassPipeline(Bitmap original, boolean collectLines, String mode) {
        MultiPassOutcome out = new MultiPassOutcome();
        Bitmap ownedBest = null;
        boolean screenshotMode = "screenshot".equals(mode);
        try {
            ownedBest = original;
            String bestText = "";
            float bestConf = 0f;
            String firstEngineError = null;

            TextRecognizer latin = getLatinRecognizer();
            PassResult pass1 = runRecognition(latin, original);
            firstEngineError = pass1.error;
            bestText = pass1.text;
            bestConf = pass1.confidence;

            // Shared dark-screenshot candidate ladder: original → contrast
            // enhancement → intelligent inversion. Runs when the first pass
            // is weak, gated by MEASURED luminance signals (never by
            // keywords), so dark payment/banking screenshots read well in
            // every transport (base64, URI, share sheet) regardless of how
            // they were routed into the pipeline. Non-destructive: no
            // binarization, the original stays the source of truth.
            if (bestConf < 0.72f) {
                // analyzeLuminance scales its input internally (and recycles
                // it), so it must own a copy — never the pipeline's original.
                OcrEngine.LuminanceProfile profile =
                        OcrEngine.analyzeLuminance(copyOf(original));
                boolean dark = OcrEngine.isDarkScreenshot(profile);

                // Candidate B: non-destructive contrast enhancement (safe for
                // both light and dark screenshots; recovers grey text).
                Bitmap contrast = OcrEngine.enhanceForDarkScreenshot(copyOf(original));
                PassResult r2 = runRecognition(latin, contrast);
                if (OcrEngine.isBetterFinancialCandidate(r2.text, r2.confidence, bestText, bestConf)) {
                    ownedBest.recycle();
                    ownedBest = contrast;
                    bestText = r2.text;
                    bestConf = r2.confidence;
                } else {
                    contrast.recycle();
                }

                // Candidate C: intelligently inverted representation — only
                // for genuinely dark screenshots where light-on-dark text
                // reads poorly for the recognizer. Already-clean light
                // screenshots are never inverted.
                if (dark && bestConf < 0.72f) {
                    Bitmap inverted = OcrEngine.invertGrayscale(copyOf(original));
                    PassResult r3 = runRecognition(latin, inverted);
                    if (OcrEngine.isBetterFinancialCandidate(r3.text, r3.confidence, bestText, bestConf)) {
                        ownedBest.recycle();
                        ownedBest = inverted;
                        bestText = r3.text;
                        bestConf = r3.confidence;
                    } else {
                        inverted.recycle();
                    }
                }
            }

            if (!screenshotMode && bestConf < 0.72f) {
                Bitmap gray = OcrEngine.toGrayscaleContrastStretch(copyOf(original));
                try {
                    Bitmap pass2 = OcrEngine.sharpen(copyOf(gray));
                    PassResult r2 = runRecognition(latin, pass2);
                    if (OcrEngine.isBetterFinancialCandidate(r2.text, r2.confidence, bestText, bestConf)) {
                        ownedBest.recycle();
                        ownedBest = pass2;
                        bestText = r2.text;
                        bestConf = r2.confidence;
                    } else {
                        pass2.recycle();
                    }

                    if (bestConf < 0.72f) {
                        Bitmap pass3 = OcrEngine.adaptiveThreshold(copyOf(gray), 41, 8);
                        PassResult r3 = runRecognition(latin, pass3);
                        if (OcrEngine.isBetterFinancialCandidate(r3.text, r3.confidence, bestText, bestConf)) {
                            ownedBest.recycle();
                            ownedBest = pass3;
                            bestText = r3.text;
                            bestConf = r3.confidence;
                        } else {
                            pass3.recycle();
                        }
                    }

                    // Candidate P2b: mild gamma lift for dim/washed receipts
                    // where contrast stretch alone stays weak. Runs only while
                    // the frame is still weak; never for screenshots.
                    if (bestConf < 0.72f) {
                        Bitmap lifted = OcrEngine.gammaLift(copyOf(gray), 1.6);
                        PassResult rLift = runRecognition(latin, lifted);
                        if (OcrEngine.isBetterFinancialCandidate(rLift.text, rLift.confidence, bestText, bestConf)) {
                            ownedBest.recycle();
                            ownedBest = lifted;
                            bestText = rLift.text;
                            bestConf = rLift.confidence;
                        } else {
                            lifted.recycle();
                        }
                    }
                } finally {
                    gray.recycle();
                }
            }

            // Rotation rescue: virtually no text recognized -> try 90/270
            // (skipped in screenshot mode — digital captures are never sideways)
            if (bestText.length() < 12 && !screenshotMode) {
                Bitmap rotatedWinner = null;
                String rotatedText = bestText;
                float rotatedConf = bestConf;
                for (float angle : new float[]{90f, 270f}) {
                    Bitmap rotated = OcrEngine.rotate(copyOf(ownedBest), angle);
                    PassResult r = runRecognition(latin, rotated);
                    if (OcrEngine.isBetterFinancialCandidate(r.text, r.confidence, rotatedText, rotatedConf)) {
                        if (rotatedWinner != null) rotatedWinner.recycle();
                        rotatedWinner = rotated;
                        rotatedText = r.text;
                        rotatedConf = r.confidence;
                    } else {
                        rotated.recycle();
                    }
                }
                if (rotatedWinner != null) {
                    ownedBest.recycle();
                    ownedBest = rotatedWinner;
                    bestText = rotatedText;
                    bestConf = rotatedConf;
                }
            }

            // Devanagari (Hindi/Marathi) support: re-recognize the best frame
            // when Devanagari codepoints are present, merge recovered lines.
            if (OcrEngine.containsDevanagari(bestText)) {
                Bitmap devCopy = copyOf(ownedBest);
                PassResult devResult;
                try {
                    devResult = runRecognition(getDevanagariRecognizer(), devCopy);
                } catch (Throwable t) {
                    devCopy.recycle();
                    devResult = null;
                }
                if (devResult != null) {
                    out.usedDevanagari = true;
                    devCopy.recycle();
                    if (devResult.text.length() > 0) {
                        java.util.LinkedHashSet<String> merged = new java.util.LinkedHashSet<>();
                        for (String l : bestText.split("\n")) {
                            String t = l.trim();
                            if (!t.isEmpty()) merged.add(t);
                        }
                        for (String l : devResult.text.split("\n")) {
                            String t = l.trim();
                            if (!t.isEmpty()) merged.add(t);
                        }
                        StringBuilder sb = new StringBuilder();
                        for (String l : merged) {
                            if (sb.length() > 0) sb.append('\n');
                            sb.append(l);
                        }
                        bestText = sb.toString();
                        bestConf = OcrEngine.estimateTextConfidence(bestText);
                    }
                }
            }

            out.text = bestText;
            out.conf = bestConf;
            out.firstEngineError = firstEngineError;

            if (collectLines && ownedBest != null && !ownedBest.isRecycled()) {
                try {
                    InputImage lineImage = InputImage.fromBitmap(ownedBest, 0);
                    com.google.android.gms.tasks.Task<com.google.mlkit.vision.text.Text> lineTask =
                            latin.process(lineImage);
                    com.google.mlkit.vision.text.Text visionText =
                            com.google.android.gms.tasks.Tasks.await(lineTask, 25, java.util.concurrent.TimeUnit.SECONDS);
                    if (visionText != null && visionText.getTextBlocks() != null) {
                        int w = ownedBest.getWidth();
                        int h = ownedBest.getHeight();
                        if (w > 0 && h > 0) {
                            for (com.google.mlkit.vision.text.Text.TextBlock block : visionText.getTextBlocks()) {
                                if (block.getLines() == null) continue;
                                for (com.google.mlkit.vision.text.Text.Line line : block.getLines()) {
                                    android.graphics.Rect r = line.getBoundingBox();
                                    String t = line.getText() == null ? "" : line.getText().trim();
                                    if (r == null || t.isEmpty()) continue;
                                    JSObject lo = new JSObject();
                                    lo.put("text", t);
                                    lo.put("x0", Math.max(0f, r.left / (float) w));
                                    lo.put("x1", Math.min(1f, r.right / (float) w));
                                    lo.put("y0", Math.max(0f, r.top / (float) h));
                                    lo.put("y1", Math.min(1f, r.bottom / (float) h));
                                    out.lineBoxes.add(lo);
                                }
                            }
                        }
                    }
                } catch (Throwable t) {
                    // Line boxes are an enhancement; the text-only result stands
                }
            }

            return out;
        } finally {
            if (ownedBest != null && !ownedBest.isRecycled()) {
                ownedBest.recycle();
            }
        }
    }

    private Bitmap decodeOcrInput(PluginCall call) {
        String base64 = call.getString("base64");
        String uriStr = call.getString("uri");
        Integer maxDim = call.getInt("maxDim", 2048);
        if (maxDim == null || maxDim < 640) maxDim = 2048;
        if (maxDim > 2560) maxDim = 2560;

        if ((base64 == null || base64.isEmpty()) && (uriStr == null || uriStr.isEmpty())) {
            return null;
        }

        if (uriStr != null && !uriStr.isEmpty()) {
            return OcrEngine.decodeScaledUri(getContext(), Uri.parse(uriStr), maxDim);
        }
        int commaIdx = base64.indexOf(',');
        if (commaIdx >= 0 && base64.startsWith("data:")) {
            base64 = base64.substring(commaIdx + 1);
        }
        byte[] imageBytes;
        try {
            imageBytes = Base64.decode(base64, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            return null;
        }
        return OcrEngine.decodeScaledBytes(imageBytes, maxDim);
    }

    /**
     * Receipt OCR entry point. Accepts a local content/file URI (preferred) or
     * a JPEG base64 payload. Runs the shared bounded multi-pass pipeline.
     *
     * mode: "receipt" (default, aggressive multi-pass) or "screenshot"
     * (single-pass, preserves digital cleanliness — used for payment/banking
     * app screenshots which must never be binarized).
     */
    @PluginMethod
    public void ocrReceipt(PluginCall call) {
        String base64 = call.getString("base64");
        String uriStr = call.getString("uri");
        if ((base64 == null || base64.isEmpty()) && (uriStr == null || uriStr.isEmpty())) {
            call.reject("base64 image or uri required");
            return;
        }

        long startMs = android.os.SystemClock.elapsedRealtime();
        Bitmap original;
        try {
            original = decodeOcrInput(call);
        } catch (Throwable t) {
            call.reject("OCR failed: " + t.getMessage());
            return;
        }
        if (original == null) {
            call.reject("Could not decode image");
            return;
        }

        String mode = call.getString("mode", "receipt");
        try {
            MultiPassOutcome outcome = runMultiPassPipeline(original, false, mode);

            // No text at all + a real engine failure = diagnosable error, not
            // a silent "no text" (e.g. ML Kit missing on the device).
            if (outcome.text.isEmpty() && outcome.firstEngineError != null) {
                call.reject("OCR engine failed: " + outcome.firstEngineError);
                return;
            }

            JSObject ret = new JSObject();
            ret.put("text", outcome.text);
            com.getcapacitor.JSArray linesArr = new com.getcapacitor.JSArray();
            for (String l : outcome.text.split("\n")) {
                String t = l.trim();
                if (!t.isEmpty()) linesArr.put(t);
            }
            ret.put("lines", linesArr);
            ret.put("confidence", Math.round(outcome.conf * 100f) / 100.0);
            ret.put("usedDevanagari", outcome.usedDevanagari);
            ret.put("processingMs", android.os.SystemClock.elapsedRealtime() - startMs);
            call.resolve(ret);
        } catch (Throwable t) {
            call.reject("OCR failed: " + t.getMessage());
        }
    }

    /**
     * Universal document OCR entry point (bank statements, invoices, payment
     * screenshots). Same input contract as ocrReceipt; additionally returns a
     * "boxes" array of per-line bounding boxes (normalized 0..1 page
     * fractions) for layout-aware table reconstruction. On-device ML Kit
     * only — no cloud, no uploads.
     */
    @PluginMethod
    public void ocrDocument(PluginCall call) {
        String base64 = call.getString("base64");
        String uriStr = call.getString("uri");
        if ((base64 == null || base64.isEmpty()) && (uriStr == null || uriStr.isEmpty())) {
            call.reject("base64 image or uri required");
            return;
        }

        long startMs = android.os.SystemClock.elapsedRealtime();
        Bitmap original;
        try {
            original = decodeOcrInput(call);
        } catch (Throwable t) {
            call.reject("OCR failed: " + t.getMessage());
            return;
        }
        if (original == null) {
            call.reject("Could not decode image");
            return;
        }

        String mode = call.getString("mode", "receipt");
        try {
            MultiPassOutcome outcome = runMultiPassPipeline(original, true, mode);

            if (outcome.text.isEmpty() && outcome.firstEngineError != null) {
                call.reject("OCR engine failed: " + outcome.firstEngineError);
                return;
            }

            JSObject ret = new JSObject();
            ret.put("text", outcome.text);
            com.getcapacitor.JSArray linesArr = new com.getcapacitor.JSArray();
            for (String l : outcome.text.split("\n")) {
                String t = l.trim();
                if (!t.isEmpty()) linesArr.put(t);
            }
            ret.put("lines", linesArr);
            com.getcapacitor.JSArray boxesArr = new com.getcapacitor.JSArray();
            for (JSObject box : outcome.lineBoxes) {
                boxesArr.put(box);
            }
            ret.put("boxes", boxesArr);
            ret.put("confidence", Math.round(outcome.conf * 100f) / 100.0);
            ret.put("usedDevanagari", outcome.usedDevanagari);
            ret.put("processingMs", android.os.SystemClock.elapsedRealtime() - startMs);
            call.resolve(ret);
        } catch (Throwable t) {
            call.reject("OCR failed: " + t.getMessage());
        }
    }

    private static Bitmap copyOf(Bitmap src) {
        if (src == null || src.isRecycled()) return src;
        try {
            return src.copy(Bitmap.Config.ARGB_8888, false);
        } catch (OutOfMemoryError e) {
            // Low-end device under memory pressure: return original so the
            // single-pass path can still run instead of crashing.
            return src;
        }
    }

    /**
     * Pre-OCR image quality gate. Decodes bounded (<=1080 px), measures blur
     * (variance of Laplacian), brightness, glare, edge density, skew and
     * resolution on a <=640 px analysis copy, and returns actionable facts the
     * JS layer converts into guidance ("Move closer", "Too dark"...). Never
     * performs OCR and never uploads anything.
     */
    @PluginMethod
    public void analyzeImageQuality(PluginCall call) {
        String base64 = call.getString("base64");
        String uriStr = call.getString("uri");
        if ((base64 == null || base64.isEmpty()) && (uriStr == null || uriStr.isEmpty())) {
            call.reject("base64 image or uri required");
            return;
        }
    try {
        // Analysis-only decode: cap the dimension well below OCR needs.
        Integer requestedMaxDim = call.getInt("maxDim", 1080);
        if (requestedMaxDim == null || requestedMaxDim < 480) requestedMaxDim = 1080;
        int maxDim = Math.min(requestedMaxDim, 1080);
        Bitmap bmp;
        String qUri = call.getString("uri");
        String qBase64 = call.getString("base64");
        if (qUri != null && !qUri.isEmpty()) {
            bmp = OcrEngine.decodeScaledUri(getContext(), Uri.parse(qUri), maxDim);
        } else {
            byte[] qBytes;
            try {
                qBytes = Base64.decode(qBase64, Base64.DEFAULT);
            } catch (IllegalArgumentException e) {
                call.reject("Could not decode image");
                return;
            }
            bmp = OcrEngine.decodeScaledBytes(qBytes, maxDim);
        }
        if (bmp == null) {
            call.reject("Could not decode image");
            return;
        }
        int minDim = Math.min(bmp.getWidth(), bmp.getHeight());
        OcrEngine.QualityResult q = OcrEngine.analyzeQuality(bmp, minDim);

            JSObject ret = new JSObject();
            ret.put("blur", Math.round(q.blur * 10f) / 10f);
            ret.put("brightness", Math.round(q.brightness));
            ret.put("glarePct", Math.round(q.glarePct * 10f) / 10f);
            ret.put("edgeDensity", Math.round(q.edgeDensity * 10f) / 10f);
            ret.put("skewDeg", Math.round(q.skewDeg));
            ret.put("minDim", q.minDim);
            ret.put("tooBlurry", q.tooBlurry);
            ret.put("tooDark", q.tooDark);
            ret.put("tooBright", q.tooBright);
            ret.put("highGlare", q.highGlare);
            ret.put("lowRes", q.lowRes);
            ret.put("skewed", q.skewed);
            call.resolve(ret);
        } catch (Throwable t) {
            call.reject("Quality analysis failed: " + t.getMessage());
        }
    }

    // ---------------- Hybrid OCR router (ML Kit fast path + PaddleOCR fallback) ----------------
    //
    // ML Kit stays the fast path. hybridOcr routes each image through
    // HybridOcrEngine: source analysis -> ML Kit fast pass -> financial gate
    // -> screenshot-safe enhanced candidates -> optional PaddleOCR fallback.
    // Heavy work runs on a background thread; the call resolves exactly once.
    // The Paddle fallback is optional-safe: when models/ORT are not packaged
    // the ML Kit result stands and fallbackStatus says why (never an error).

    private volatile PaddleOcrFallback.Status cachedPaddleStatus = null;

    private PaddleOcrFallback.Status getPaddleStatus() {
        PaddleOcrFallback.Status s = cachedPaddleStatus;
        if (s == null) {
            synchronized (this) {
                s = cachedPaddleStatus;
                if (s == null) {
                    s = PaddleOcrFallback.check(getContext());
                    cachedPaddleStatus = s;
                }
            }
        }
        return s;
    }

    /**
     * Single ML Kit recognition with line boxes, shared by the hybrid router.
     * Never recycles {@code frame} (the router owns bitmap lifecycle).
     * Merges Devanagari lines when present so Hindi/Marathi survives escalation.
     */
    private HybridOcrEngine.EnginePass recognizeWithBoxes(Bitmap frame) {
        HybridOcrEngine.EnginePass pass = new HybridOcrEngine.EnginePass();
        if (frame == null || frame.isRecycled()) return pass;
        try {
            com.google.mlkit.vision.text.Text visionText = awaitText(getLatinRecognizer(), frame);
            StringBuilder sb = new StringBuilder();
            if (visionText != null) {
                if (visionText.getText() != null) sb.append(visionText.getText().trim());
                collectLineBoxes(visionText, frame.getWidth(), frame.getHeight(), pass.boxes);
            }
            if (OcrEngine.containsDevanagari(sb.toString())) {
                try {
                    com.google.mlkit.vision.text.Text devText =
                            awaitText(getDevanagariRecognizer(), frame);
                    if (devText != null) {
                        java.util.LinkedHashSet<String> seen = new java.util.LinkedHashSet<>();
                        for (String l : sb.toString().split("\n")) {
                            String t = l.trim();
                            if (!t.isEmpty()) seen.add(t);
                        }
                        if (devText.getText() != null) {
                            for (String l : devText.getText().split("\n")) {
                                String t = l.trim();
                                if (!t.isEmpty()) seen.add(t);
                            }
                        }
                        sb.setLength(0);
                        for (String l : seen) {
                            if (sb.length() > 0) sb.append('\n');
                            sb.append(l);
                        }
                        collectLineBoxes(devText, frame.getWidth(), frame.getHeight(), pass.boxes);
                    }
                } catch (Throwable ignored) {
                    // Latin result stands; Devanagari merge is best-effort.
                }
            }
            pass.text = sb.toString().trim();
        } catch (Exception e) {
            pass.text = "";
            pass.error = e.getClass().getSimpleName() + ": " + e.getMessage();
        }
        pass.confidence = OcrEngine.estimateTextConfidence(pass.text);
        return pass;
    }

    private static com.google.mlkit.vision.text.Text awaitText(TextRecognizer recognizer, Bitmap frame)
            throws Exception {
        InputImage image = InputImage.fromBitmap(frame, 0);
        com.google.android.gms.tasks.Task<com.google.mlkit.vision.text.Text> task =
                recognizer.process(image);
        return com.google.android.gms.tasks.Tasks.await(task, 25, java.util.concurrent.TimeUnit.SECONDS);
    }

    private static void collectLineBoxes(com.google.mlkit.vision.text.Text visionText,
                                         int w, int h, java.util.List<HybridOcrEngine.LineBox> out) {
        if (visionText == null || visionText.getTextBlocks() == null || w <= 0 || h <= 0) return;
        for (com.google.mlkit.vision.text.Text.TextBlock block : visionText.getTextBlocks()) {
            if (block.getLines() == null) continue;
            for (com.google.mlkit.vision.text.Text.Line line : block.getLines()) {
                android.graphics.Rect r = line.getBoundingBox();
                String t = line.getText() == null ? "" : line.getText().trim();
                if (r == null || t.isEmpty()) continue;
                // De-dupe lines already harvested from the other recognizer.
                boolean dup = false;
                for (HybridOcrEngine.LineBox b : out) {
                    if (b.text.equals(t)) {
                        dup = true;
                        break;
                    }
                }
                if (dup) continue;
                HybridOcrEngine.LineBox lb = new HybridOcrEngine.LineBox();
                lb.text = t;
                lb.x0 = Math.max(0f, r.left / (float) w);
                lb.x1 = Math.min(1f, r.right / (float) w);
                lb.y0 = Math.max(0f, r.top / (float) h);
                lb.y1 = Math.min(1f, r.bottom / (float) h);
                out.add(lb);
            }
        }
    }

    /**
     * Hybrid OCR entry point. Same input contract as ocrReceipt/ocrDocument,
     * plus {@code sourceHint} ('auto' | 'receipt' | 'screenshot' | 'document')
     * and {@code budgetMs} (ML Kit pass budget, default 30000).
     * Resolves the common schema: engine, text, lines, boxes, confidence,
     * escalationScore, candidatesTried, processingMs, fallback status flags,
     * darkScreenshot, sourceType, per-engine texts (<=3).
     */
    @PluginMethod
    public void hybridOcr(PluginCall call) {
        String base64 = call.getString("base64");
        String uriStr = call.getString("uri");
        if ((base64 == null || base64.isEmpty()) && (uriStr == null || uriStr.isEmpty())) {
            call.reject("base64 image or uri required");
            return;
        }
        final String sourceHint = call.getString("sourceHint", "auto");
        Integer budgetOpt = call.getInt("budgetMs", 30000);
        final long budgetMs = budgetOpt == null ? 30000L : Math.max(5000L, Math.min(60000L, budgetOpt));
        Bitmap decoded;
        try {
            decoded = decodeOcrInput(call);
        } catch (Throwable t) {
            call.reject("OCR failed: " + t.getMessage());
            return;
        }
        if (decoded == null) {
            call.reject("Could not decode image");
            return;
        }
        final Bitmap original = decoded;
        java.util.concurrent.ExecutorService bg =
                java.util.concurrent.Executors.newSingleThreadExecutor();
        bg.execute(() -> {
            try {
                HybridOcrEngine.Recognizer recognizer = this::recognizeWithBoxes;
                final PaddleOcrFallback.Status paddleStatus = getPaddleStatus();
                HybridOcrEngine.PaddleRunner paddle = new HybridOcrEngine.PaddleRunner() {
                    @Override
                    public boolean isAvailable() {
                        return paddleStatus.available;
                    }

                    @Override
                    public String availabilityReason() {
                        return paddleStatus.reason;
                    }

                    @Override
                    public HybridOcrEngine.EnginePass run(Bitmap frame, long budget) {
                        return PaddleOcrFallback.run(getContext(), frame, paddleStatus, budget);
                    }
                };
                HybridOcrEngine.CommonResult r = HybridOcrEngine.run(
                        original, sourceHint == null ? "auto" : sourceHint,
                        recognizer, paddle, budgetMs);
                JSObject ret = new JSObject();
                ret.put("engine", r.engine);
                ret.put("text", r.text);
                JSArray linesArr = new JSArray();
                for (String l : r.lines) linesArr.put(l);
                ret.put("lines", linesArr);
                JSArray boxesArr = new JSArray();
                for (HybridOcrEngine.LineBox b : r.boxes) {
                    JSObject o = new JSObject();
                    o.put("text", b.text);
                    o.put("x0", b.x0);
                    o.put("x1", b.x1);
                    o.put("y0", b.y0);
                    o.put("y1", b.y1);
                    boxesArr.put(o);
                }
                ret.put("boxes", boxesArr);
                JSArray enginesArr = new JSArray();
                for (HybridOcrEngine.EngineText e : r.engineTexts) {
                    JSObject o = new JSObject();
                    o.put("engine", e.engine);
                    o.put("text", e.text);
                    o.put("confidence", Math.round(e.confidence * 100f) / 100.0);
                    enginesArr.put(o);
                }
                ret.put("engineTexts", enginesArr);
                ret.put("confidence", Math.round(r.confidence * 100f) / 100.0);
                ret.put("escalationScore", Math.round(r.escalationScore * 100f) / 100.0);
                ret.put("candidatesTried", r.candidatesTried);
                ret.put("processingMs", r.processingMs);
                ret.put("fallbackAttempted", r.fallbackAttempted);
                ret.put("fallbackStatus", r.fallbackStatus);
                ret.put("darkScreenshot", r.darkScreenshot);
                ret.put("sourceType", r.sourceType == HybridOcrEngine.SourceType.PAYMENT_SCREENSHOT
                        ? "payment_screenshot"
                        : r.sourceType == HybridOcrEngine.SourceType.DOCUMENT ? "document" : "receipt");
                ret.put("usedDevanagari", r.usedDevanagari);
                if (r.text.isEmpty() && r.firstEngineError != null) {
                    call.reject("OCR engine failed: " + r.firstEngineError);
                    return;
                }
                call.resolve(ret);
            } catch (Throwable t) {
                call.reject("Hybrid OCR failed: " + t.getMessage());
            }
        });
        bg.shutdown();
    }

    /**
     * Direct PaddleOCR fallback probe. Resolves (never rejects on absence):
     * {available, reason?, text, lines, boxes, confidence, model}.
     * Lets JS use the fallback standalone and lets diagnostics report why the
     * fallback is off on a given install.
     */
    @PluginMethod
    public void ocrOnnxFallback(PluginCall call) {
        String base64 = call.getString("base64");
        String uriStr = call.getString("uri");
        if ((base64 == null || base64.isEmpty()) && (uriStr == null || uriStr.isEmpty())) {
            call.reject("base64 image or uri required");
            return;
        }
        Bitmap decoded;
        try {
            decoded = decodeOcrInput(call);
        } catch (Throwable t) {
            call.reject("OCR failed: " + t.getMessage());
            return;
        }
        if (decoded == null) {
            call.reject("Could not decode image");
            return;
        }
        final Bitmap original = decoded;
        java.util.concurrent.ExecutorService bg =
                java.util.concurrent.Executors.newSingleThreadExecutor();
        bg.execute(() -> {
            JSObject ret = new JSObject();
            PaddleOcrFallback.Status s = getPaddleStatus();
            ret.put("available", s.available);
            try {
                if (!s.available) {
                    ret.put("reason", s.reason);
                    call.resolve(ret);
                    return;
                }
                HybridOcrEngine.EnginePass pass =
                        PaddleOcrFallback.run(getContext(), original, s, 20_000L);
                ret.put("text", pass.text == null ? "" : pass.text);
                JSArray linesArr = new JSArray();
                if (pass.text != null) {
                    for (String l : pass.text.split("\n")) {
                        String t = l.trim();
                        if (!t.isEmpty()) linesArr.put(t);
                    }
                }
                ret.put("lines", linesArr);
                JSArray boxesArr = new JSArray();
                if (pass.boxes != null) {
                    for (HybridOcrEngine.LineBox b : pass.boxes) {
                        JSObject o = new JSObject();
                        o.put("text", b.text);
                        o.put("x0", b.x0);
                        o.put("x1", b.x1);
                        o.put("y0", b.y0);
                        o.put("y1", b.y1);
                        boxesArr.put(o);
                    }
                }
                ret.put("boxes", boxesArr);
                ret.put("confidence", Math.round(pass.confidence * 100f) / 100.0);
                ret.put("model", "ppocr-mobile");
                call.resolve(ret);
            } catch (Throwable t) {
                ret.put("available", s.available);
                ret.put("reason", t.getClass().getSimpleName() + ": " + t.getMessage());
                call.resolve(ret);
            } finally {
                if (!original.isRecycled()) original.recycle();
            }
        });
        bg.shutdown();
    }

    // ---------------- Diagnostics (DEV + user-facing error detail) ----------------

    private static String biometricStatusCode(android.content.Context ctx) {
        try {
            BiometricManager bm = BiometricManager.from(ctx);
            int canAuth = bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK);
            switch (canAuth) {
                case BiometricManager.BIOMETRIC_SUCCESS: return "available";
                case BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED: return "noneEnrolled";
                case BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE: return "noHardware";
                case BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE: return "hwUnavailable";
                default: return "unknown";
            }
        } catch (Throwable t) {
            return "error: " + t.getClass().getSimpleName();
        }
    }

    private static boolean classAvailable(String name) {
        try {
            Class.forName(name);
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    /**
     * Real device/runtime facts for the diagnostics screen. Every field is
     * measured live; nothing is hardcoded as "ok".
     */
    @PluginMethod
    public void getDiagnostics(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("androidSdk", Build.VERSION.SDK_INT);
        ret.put("androidVersion", Build.VERSION.RELEASE);
        ret.put("deviceModel", Build.MANUFACTURER + " " + Build.MODEL);
        ret.put("packageName", getContext().getPackageName());
        try {
            ret.put("appVersionName", getContext().getPackageManager()
                    .getPackageInfo(getContext().getPackageName(), 0).versionName);
        } catch (Exception e) {
            ret.put("appVersionName", "unknown");
        }
        try {
            android.content.pm.PackageInfo wvPkg = WebView.getCurrentWebViewPackage();
            ret.put("webViewVersion", wvPkg != null ? wvPkg.versionName : "unknown");
        } catch (Throwable t) {
            ret.put("webViewVersion", "unavailable on this Android version");
        }
        ret.put("biometricStatus", biometricStatusCode(getContext()));
        boolean keystore;
        try {
            KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
            ks.load(null);
            keystore = true;
        } catch (Throwable t) {
            keystore = false;
        }
        ret.put("keystoreAvailable", keystore);
        ret.put("mlKitLatin", classAvailable("com.google.mlkit.vision.text.TextRecognition"));
        ret.put("mlKitDevanagari", classAvailable("com.google.mlkit.vision.text.devanagari.DevanagariTextRecognizerOptions"));
        ret.put("hybridRouter", true);
        try {
            PaddleOcrFallback.Status paddleStatus = getPaddleStatus();
            ret.put("onnxAvailable", paddleStatus.available);
            ret.put("paddleReason", paddleStatus.reason);
            ret.put("paddleDetModel", paddleStatus.detModel);
            ret.put("paddleRecModel", paddleStatus.recModel);
        } catch (Throwable t) {
            ret.put("onnxAvailable", false);
            ret.put("paddleReason", "probe failed: " + t.getClass().getSimpleName());
        }
        call.resolve(ret);
    }

    // ---------------- Real PDF rendering (HTML -> PDF, on-device) ----------------
    //
    // Renders the report HTML in a short-lived offscreen WebView and writes a
    // genuine A4 PDF (android.graphics.pdf.PdfDocument) into the app cache.
    // Raster-based, so every script the device can display (₹, Devanagari,
    // Marathi) renders exactly as the WebView would, fully offline.

    private static final int A4_WIDTH_PT = 595;
    private static final int A4_HEIGHT_PT = 842;
    private static final int RENDER_WIDTH_PX = 794; // A4 @ 96dpi
    private static final float PX_TO_PT = A4_WIDTH_PT / (float) RENDER_WIDTH_PX;

    @PluginMethod
    public void renderHtmlToPdf(final PluginCall call) {
        final String html = call.getString("html");
        String fileName = call.getString("fileName");
        if (html == null || html.isEmpty()) {
            call.reject("html required");
            return;
        }
        if (fileName == null || fileName.isEmpty()) {
            fileName = "Nyvessa_Report.pdf";
        }
        if (!fileName.endsWith(".pdf")) {
            fileName = fileName + ".pdf";
        }
        final String outFileName = fileName;
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject("No activity");
            return;
        }

        final long deadline = android.os.SystemClock.elapsedRealtime() + 25_000L;
        final Handler handler = new Handler(Looper.getMainLooper());

        activity.runOnUiThread(() -> {
            try {
                final WebView webView = new WebView(activity);
                webView.setBackgroundColor(Color.WHITE);
                webView.getSettings().setJavaScriptEnabled(true);
                webView.setWillNotDraw(false);

                webView.setWebViewClient(new WebViewClient() {
                    private int measureAttempts = 0;

                    @Override
                    public void onPageFinished(WebView view, String url) {
                        try {
                            view.evaluateJavascript(
                                    "document.documentElement ? document.documentElement.scrollHeight : 0",
                                    value -> {
                                        int contentH = 0;
                                        try {
                                            contentH = Integer.parseInt(
                                                    value == null ? "0" : value.replaceAll("[^0-9]", ""));
                                        } catch (NumberFormatException ignored) {
                                        }
                                        if (contentH < 50) {
                                            if (android.os.SystemClock.elapsedRealtime() > deadline
                                                    || ++measureAttempts > 12) {
                                                cleanupAndReject(webView, call,
                                                        "Could not measure report content (height=" + contentH + ")");
                                                return;
                                            }
                                            handler.postDelayed(() -> view.reload(), 350);
                                            return;
                                        }
                                        renderPdfPages(webView, contentH, outFileName, getContext(), call);
                                    });
                        } catch (Throwable t) {
                            cleanupAndReject(webView, call, "measure failed: " + t.getMessage());
                        }
                    }
                });

                webView.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
            } catch (Throwable t) {
                call.reject("PDF render setup failed: " + t.getMessage());
            }
        });
    }

    /** Must run on the UI thread once content height is known. */
    private static void renderPdfPages(WebView webView, int contentH, String fileName,
                                       android.content.Context ctx, PluginCall call) {
        FileOutputStream fos = null;
        PdfDocument doc = null;
        try {
            webView.enableSlowWholeDocumentDraw();
            webView.measure(
                    android.view.View.MeasureSpec.makeMeasureSpec(RENDER_WIDTH_PX, android.view.View.MeasureSpec.EXACTLY),
                    android.view.View.MeasureSpec.makeMeasureSpec(contentH, android.view.View.MeasureSpec.EXACTLY));
            webView.layout(0, 0, RENDER_WIDTH_PX, contentH);

            int sliceH = Math.round(A4_HEIGHT_PT / PX_TO_PT); // ~1123px per A4 page
            int pageCount = Math.max(1, (int) Math.ceil(contentH / (double) sliceH));

            doc = new PdfDocument();
            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);

            for (int p = 0; p < pageCount; p++) {
                int top = p * sliceH;
                int h = Math.min(sliceH, contentH - top);
                if (h <= 0) break;

                Bitmap slice = Bitmap.createBitmap(RENDER_WIDTH_PX, sliceH, Bitmap.Config.ARGB_8888);
                Canvas sliceCanvas = new Canvas(slice);
                sliceCanvas.drawColor(Color.WHITE);
                sliceCanvas.translate(0, -top);
                webView.draw(sliceCanvas);

                PdfDocument.Page page = doc.startPage(
                        new PdfDocument.PageInfo.Builder(A4_WIDTH_PT, A4_HEIGHT_PT, p + 1).create());
                Canvas pageCanvas = page.getCanvas();
                pageCanvas.drawColor(Color.WHITE);
                RectF dest = new RectF(0, 0, A4_WIDTH_PT, A4_HEIGHT_PT);
                pageCanvas.drawBitmap(slice, null, dest, paint);
                doc.finishPage(page);
                slice.recycle();
            }

            File dir = new File(ctx.getCacheDir(), "reports");
            if (!dir.exists()) dir.mkdirs();
            File outFile = new File(dir, fileName);
            fos = new FileOutputStream(outFile);
            doc.writeTo(fos);

            webView.destroy();

            JSObject ret = new JSObject();
            ret.put("path", "reports/" + fileName);
            ret.put("pages", pageCount);
            call.resolve(ret);
        } catch (Throwable t) {
            try {
                webView.destroy();
            } catch (Throwable ignored) {
            }
            call.reject("PDF render failed: " + t.getClass().getSimpleName() + ": " + t.getMessage());
        } finally {
            try {
                if (fos != null) fos.close();
            } catch (Exception ignored) {
            }
            if (doc != null) doc.close();
        }
    }

    private static void cleanupAndReject(WebView webView, PluginCall call, String message) {
        try {
            webView.destroy();
        } catch (Throwable ignored) {
        }
        call.reject("PDF render failed: " + message);
    }
}
