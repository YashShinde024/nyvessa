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
    private static String pendingShareText = null;
    private static String pendingShareImageUri = null;
    private static String pendingOAuthRedirect = null;

    static void queueShareText(String text) {
        if (text == null || text.trim().isEmpty()) return;
        synchronized (INTENT_LOCK) {
            pendingShareText = text;
        }
    }

    static void queueShareImage(String uri) {
        if (uri == null || uri.trim().isEmpty()) return;
        synchronized (INTENT_LOCK) {
            pendingShareImageUri = uri;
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
            pendingShareText = null;
            pendingShareImageUri = null;
        }
    }

    static void clearPendingOAuthRedirect() {
        synchronized (INTENT_LOCK) {
            pendingOAuthRedirect = null;
        }
    }

    @PluginMethod
    public void consumePendingShare(PluginCall call) {
        String text;
        String image;
        synchronized (INTENT_LOCK) {
            text = pendingShareText;
            pendingShareText = null;
            image = pendingShareImageUri;
            pendingShareImageUri = null;
        }
        JSObject ret = new JSObject();
        if (text != null) ret.put("text", text);
        if (image != null) ret.put("imageUri", image);
        call.resolve(ret);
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

    /**
     * Receipt OCR entry point. Accepts a local content/file URI (preferred) or
     * a JPEG base64 payload. Runs a bounded multi-pass pipeline:
     * 1) scaled original  2) grayscale + contrast stretch + sharpen
     * 3) adaptive threshold (auto-invert for thermal) with rotation rescue.
     */
    @PluginMethod
    public void ocrReceipt(PluginCall call) {
        String base64 = call.getString("base64");
        String uriStr = call.getString("uri");
        Integer maxDim = call.getInt("maxDim", 2048);
        if (maxDim == null || maxDim < 640) maxDim = 2048;
        if (maxDim > 2560) maxDim = 2560;

        if ((base64 == null || base64.isEmpty()) && (uriStr == null || uriStr.isEmpty())) {
            call.reject("base64 image or uri required");
            return;
        }

        long startMs = android.os.SystemClock.elapsedRealtime();
        Bitmap ownedBest = null;
        try {
            Bitmap original;
            if (uriStr != null && !uriStr.isEmpty()) {
                original = OcrEngine.decodeScaledUri(getContext(), Uri.parse(uriStr), maxDim);
            } else {
                int commaIdx = base64.indexOf(',');
                if (commaIdx >= 0 && base64.startsWith("data:")) {
                    base64 = base64.substring(commaIdx + 1);
                }
                byte[] imageBytes;
                try {
                    imageBytes = Base64.decode(base64, Base64.DEFAULT);
                } catch (IllegalArgumentException e) {
                    call.reject("Invalid base64 image");
                    return;
                }
                original = OcrEngine.decodeScaledBytes(imageBytes, maxDim);
            }
            if (original == null) {
                call.reject("Could not decode image");
                return;
            }

            ownedBest = original;
            String bestText = "";
            float bestConf = 0f;
            String firstEngineError = null;

            TextRecognizer latin = getLatinRecognizer();
            PassResult pass1 = runRecognition(latin, original);
            firstEngineError = pass1.error;
            bestText = pass1.text;
            bestConf = pass1.confidence;

            if (bestConf < 0.72f) {
                Bitmap gray = OcrEngine.toGrayscaleContrastStretch(copyOf(original));
                try {
                    Bitmap pass2 = OcrEngine.sharpen(copyOf(gray));
                    PassResult r2 = runRecognition(latin, pass2);
                    if (r2.confidence > bestConf) {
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
                        if (r3.confidence > bestConf) {
                            ownedBest.recycle();
                            ownedBest = pass3;
                            bestText = r3.text;
                            bestConf = r3.confidence;
                        } else {
                            pass3.recycle();
                        }
                    }
                } finally {
                    gray.recycle();
                }
            }

            // Rotation rescue: virtually no text recognized -> try 90/270
            if (bestText.length() < 12) {
                Bitmap rotatedWinner = null;
                String rotatedText = bestText;
                float rotatedConf = bestConf;
                for (float angle : new float[]{90f, 270f}) {
                    Bitmap rotated = OcrEngine.rotate(copyOf(ownedBest), angle);
                    PassResult r = runRecognition(latin, rotated);
                    if (r.text.length() > rotatedText.length()) {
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
            boolean usedDevanagari = false;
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
                    usedDevanagari = true;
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

            // No text at all + a real engine failure = diagnosable error, not
            // a silent "no text" (e.g. ML Kit missing on the device).
            if (bestText.isEmpty() && firstEngineError != null) {
                call.reject("OCR engine failed: " + firstEngineError);
                return;
            }

            JSObject ret = new JSObject();
            ret.put("text", bestText);
            com.getcapacitor.JSArray linesArr = new com.getcapacitor.JSArray();
            for (String l : bestText.split("\n")) {
                String t = l.trim();
                if (!t.isEmpty()) linesArr.put(t);
            }
            ret.put("lines", linesArr);
            ret.put("confidence", Math.round(bestConf * 100f) / 100.0);
            ret.put("usedDevanagari", usedDevanagari);
            ret.put("processingMs", android.os.SystemClock.elapsedRealtime() - startMs);
            call.resolve(ret);
        } catch (Throwable t) {
            call.reject("OCR failed: " + t.getMessage());
        } finally {
            if (ownedBest != null) {
                ownedBest.recycle();
                ownedBest = null;
            }
        }
    }

    private static Bitmap copyOf(Bitmap src) {
        return src.copy(Bitmap.Config.ARGB_8888, false);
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
