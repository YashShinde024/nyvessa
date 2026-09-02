package in.nyxen.nyvessa;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    // Warm-start push retries: the app is already open, so handlers should be
    // installed; a short bounded backoff covers the moment an Activity restart
    // races an intent. COLD-START delivery no longer depends on these loops —
    // payloads are queued natively and pulled by JS at startup
    // (consumePendingShare / consumePendingOAuthRedirect), which is
    // deterministic and has no timing dependency on page load.
    private static final long PUSH_RETRY_DELAY_MS = 300L;
    private static final int PUSH_RETRY_MAX_ATTEMPTS = 20;
    private final Handler pushHandler = new Handler(Looper.getMainLooper());

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Custom plugins MUST be registered BEFORE super.onCreate() — the
        // Capacitor bridge is built inside super.onCreate() (via load()) and
        // enumerates initialPlugins at that moment. Registering afterwards
        // leaves window.Capacitor.Plugins.NyvessaNative undefined in the
        // WebView, breaking OCR, biometrics, secure storage and PDF sharing.
        registerPlugin(NyvessaNativePlugin.class);
        super.onCreate(savedInstanceState);
        // Cold start: queue only. The JS layer pulls via consumePendingShare /
        // consumePendingOAuthRedirect once its handlers are installed.
        handleIncomingIntent(getIntent(), true);
        handleOAuthRedirectIntent(getIntent(), true);
    }

    @Override
    public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleIncomingIntent(intent, false);
        handleOAuthRedirectIntent(intent, false);
    }

    @Override
    public void onDestroy() {
        pushHandler.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    /**
     * Google OAuth deep-link return: in.nyxen.nyvessa://oauth2redirect#access_token=...
     * Cold start: queue natively; JS consumes at boot. Warm start: queue and
     * push into the WebView (push success clears the queue to avoid a stale
     * payload being processed again on the next launch).
     */
    private void handleOAuthRedirectIntent(final Intent intent, boolean coldStart) {
        if (intent == null) return;
        if (!Intent.ACTION_VIEW.equals(intent.getAction())) return;

        Uri data = intent.getData();
        if (data == null) return;
        if (!"in.nyxen.nyvessa".equals(data.getScheme())) return;
        if (!"oauth2redirect".equals(data.getHost())) return;

        final String uri = data.toString();
        NyvessaNativePlugin.queueOAuthRedirect(uri);
        if (!coldStart) {
            postOAuthRedirectWithRetry(uri, 0);
        }
    }

    private void postOAuthRedirectWithRetry(final String uri, int attempt) {
        if (isFinishing() || attempt > PUSH_RETRY_MAX_ATTEMPTS) return;
        pushHandler.postDelayed(() -> {
            if (isFinishing()) return;
            runOnUiThread(() -> {
                if (getBridge() == null || getBridge().getWebView() == null) {
                    postOAuthRedirectWithRetry(uri, attempt + 1);
                    return;
                }
                getBridge().getWebView().evaluateJavascript(
                        "(function(){var f=window.__handleNyvessaOAuthRedirect;if(typeof f==='function'){f(" +
                                jsString(uri) + ");return true;}return false;})()",
                        value -> {
                            if (value != null && value.contains("true")) {
                                NyvessaNativePlugin.clearPendingOAuthRedirect();
                            } else {
                                postOAuthRedirectWithRetry(uri, attempt + 1);
                            }
                        });
            });
        }, PUSH_RETRY_DELAY_MS);
    }

    private void handleIncomingIntent(final Intent intent, final boolean coldStart) {
        if (intent == null) return;
        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action)) return;

        String type = intent.getType();
        if (type == null) return;

        // UPI apps (Google Pay / PhonePe / Paytm) commonly share payment
        // screenshots as images — route the content URI straight into the
        // native OCR pipeline (no base64, no re-encode).
        if (type.startsWith("image/")) {
            Uri stream = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (stream != null) {
                NyvessaNativePlugin.queueShareImage(stream.toString());
                if (!coldStart) {
                    postShareImageWithRetry(stream.toString(), 0);
                }
            }
            return;
        }

        // Bank statements / invoices shared as PDFs route into the document
        // pipeline (text extraction first, page-by-page OCR fallback).
        if (type.equalsIgnoreCase("application/pdf")) {
            Uri stream = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (stream != null) {
                NyvessaNativePlugin.queueSharePdf(stream.toString());
                if (!coldStart) {
                    postSharePdfWithRetry(stream.toString(), 0);
                }
            }
            return;
        }

        if (!type.startsWith("text/")) return;

        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (text == null || text.trim().isEmpty()) {
            Uri stream = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            text = stream != null ? stream.toString() : null;
        }
        if (text == null || text.trim().isEmpty()) return;

        NyvessaNativePlugin.queueShareText(text);
        if (!coldStart) {
            postSharePayloadWithRetry(text, null, 0);
        }
    }

    private void postShareImageWithRetry(final String imageUri, int attempt) {
        if (isFinishing() || attempt > PUSH_RETRY_MAX_ATTEMPTS) return;
        pushHandler.postDelayed(() -> {
            if (isFinishing()) return;
            runOnUiThread(() -> {
                if (getBridge() == null || getBridge().getWebView() == null) {
                    postShareImageWithRetry(imageUri, attempt + 1);
                    return;
                }
                getBridge().getWebView().evaluateJavascript(
                        "(function(){var f=window.__handleAndroidShareImage;if(typeof f==='function'){f(" +
                                jsString(imageUri) + ");return true;}return false;})()",
                        value -> {
                            if (value != null && value.contains("true")) {
                                NyvessaNativePlugin.clearPendingShare();
                            } else {
                                postShareImageWithRetry(imageUri, attempt + 1);
                            }
                        });
            });
        }, PUSH_RETRY_DELAY_MS);
    }

    private void postSharePdfWithRetry(final String pdfUri, int attempt) {
        if (isFinishing() || attempt > PUSH_RETRY_MAX_ATTEMPTS) return;
        pushHandler.postDelayed(() -> {
            if (isFinishing()) return;
            runOnUiThread(() -> {
                if (getBridge() == null || getBridge().getWebView() == null) {
                    postSharePdfWithRetry(pdfUri, attempt + 1);
                    return;
                }
                getBridge().getWebView().evaluateJavascript(
                        "(function(){var f=window.__handleAndroidSharePdf;if(typeof f==='function'){f(" +
                                jsString(pdfUri) + ");return true;}return false;})()",
                        value -> {
                            if (value != null && value.contains("true")) {
                                NyvessaNativePlugin.clearPendingShare();
                            } else {
                                postSharePdfWithRetry(pdfUri, attempt + 1);
                            }
                        });
            });
        }, PUSH_RETRY_DELAY_MS);
    }

    private void postSharePayloadWithRetry(final String payload, final String sourceApp, int attempt) {
        if (isFinishing() || attempt > PUSH_RETRY_MAX_ATTEMPTS) return;
        pushHandler.postDelayed(() -> {
            if (isFinishing()) return;
            runOnUiThread(() -> {
                if (getBridge() == null || getBridge().getWebView() == null) {
                    postSharePayloadWithRetry(payload, sourceApp, attempt + 1);
                    return;
                }
                getBridge().getWebView().evaluateJavascript(
                        "(function(){var f=window.__handleAndroidShareIntent;if(typeof f==='function'){f(" +
                                jsString(payload) + "," + jsString(sourceApp) + ");return true;}return false;})()",
                        value -> {
                            if (value != null && value.contains("true")) {
                                NyvessaNativePlugin.clearPendingShare();
                            } else {
                                postSharePayloadWithRetry(payload, sourceApp, attempt + 1);
                            }
                        });
            });
        }, PUSH_RETRY_DELAY_MS);
    }

    private static String jsString(String s) {
        if (s == null) return "null";
        StringBuilder sb = new StringBuilder("\"");
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '\\': sb.append("\\\\"); break;
                case '"': sb.append("\\\""); break;
                case '\n': sb.append("\\n"); break;
                case '\r': sb.append("\\r"); break;
                case '\t': sb.append("\\t"); break;
                default:
                    if (c < 0x20) {
                        sb.append(String.format("\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
            }
        }
        sb.append('"');
        return sb.toString();
    }
}
