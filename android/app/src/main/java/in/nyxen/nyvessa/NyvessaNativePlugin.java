package in.nyxen.nyvessa;

import android.app.Activity;
import android.graphics.Bitmap;
import android.net.Uri;
import android.util.Base64;
import android.view.WindowManager;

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

import java.security.KeyStore;
import java.util.concurrent.Executor;

    @CapacitorPlugin(name = "NyvessaNative")
public class NyvessaNativePlugin extends Plugin {

    private static final String PREFS_FILE = "nyvessa_secure_vault";
    private android.content.SharedPreferences securePrefs = null;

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
            result.text = "";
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

            TextRecognizer latin = getLatinRecognizer();
            PassResult pass1 = runRecognition(latin, original);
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
}
