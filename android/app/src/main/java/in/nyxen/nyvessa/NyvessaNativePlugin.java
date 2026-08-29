package in.nyxen.nyvessa;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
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

import java.io.ByteArrayOutputStream;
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

    // ---------------- On-device OCR (Google ML Kit Text Recognition v2) ----------------

    @PluginMethod
    public void ocrText(PluginCall call) {
        String base64 = call.getString("base64");
        if (base64 == null || base64.isEmpty()) {
            call.reject("base64 image data required");
            return;
        }
        // Strip data URL prefix if present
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

        Bitmap bitmap = BitmapFactory.decodeByteArray(imageBytes, 0, imageBytes.length);
        if (bitmap == null) {
            call.reject("Could not decode image");
            return;
        }
        if (bitmap.getConfig() != Bitmap.Config.ARGB_8888 && !bitmap.isMutable()) {
            Bitmap copy = bitmap.copy(Bitmap.Config.ARGB_8888, false);
            bitmap.recycle();
            bitmap = copy;
        }

        InputImage image = InputImage.fromBitmap(bitmap, 0);
        TextRecognizer recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);

        final Bitmap bmpRef = bitmap;
        recognizer.process(image)
                .addOnSuccessListener(visionText -> {
                    StringBuilder sb = new StringBuilder();
                    for (com.google.mlkit.vision.text.Text.TextBlock block : visionText.getTextBlocks()) {
                        sb.append(block.getText());
                        sb.append('\n');
                    }
                    JSObject ret = new JSObject();
                    ret.put("text", sb.toString().trim());
                    recognizer.close();
                    bmpRef.recycle();
                    call.resolve(ret);
                })
                .addOnFailureListener(e -> {
                    recognizer.close();
                    bmpRef.recycle();
                    call.reject("ML Kit OCR failed: " + e.getMessage());
                });
    }
}
