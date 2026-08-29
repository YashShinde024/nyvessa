package in.nyxen.nyvessa;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        registerPlugin(NyvessaNativePlugin.class);
        // Deliver any share intent that launched the app cold
        handleIncomingIntent(getIntent(), true);
        // Deliver any Google OAuth redirect that launched the app cold
        handleOAuthRedirectIntent(getIntent(), true);
    }

    @Override
    public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleIncomingIntent(intent, false);
        handleOAuthRedirectIntent(intent, false);
    }

    /**
     * Google OAuth deep-link return: in.nyxen.nyvessa://oauth2redirect#access_token=...
     * The full URI is forwarded into the WebView where the JS redirect handler
     * completes the sign-in promise.
     */
    private void handleOAuthRedirectIntent(final Intent intent, boolean coldStart) {
        if (intent == null) return;
        if (!Intent.ACTION_VIEW.equals(intent.getAction())) return;

        Uri data = intent.getData();
        if (data == null) return;
        if (!"in.nyxen.nyvessa".equals(data.getScheme())) return;
        if (!"oauth2redirect".equals(data.getHost())) return;

        final String uri = data.toString();
        postOAuthRedirectWithRetry(uri, 0);
    }

    private void postOAuthRedirectWithRetry(final String uri, int attempt) {
        if (isFinishing() || attempt > 40) return; // ~10s max wait
        runOnUiThread(() -> {
            if (getBridge() == null || getBridge().getWebView() == null) {
                postOAuthRedirectWithRetry(uri, attempt + 1);
                return;
            }
            getBridge().getWebView().evaluateJavascript(
                    "(function(){var f=window.__handleNyvessaOAuthRedirect;if(typeof f==='function'){f(" +
                            jsString(uri) + ");return true;}return false;})()",
                    value -> {
                        if (value != null && value.contains("false")) {
                            postOAuthRedirectWithRetry(uri, attempt + 1);
                        }
                    });
        });
    }

    private void handleIncomingIntent(final Intent intent, final boolean coldStart) {
        if (intent == null) return;
        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action)) return;

        String type = intent.getType();
        if (type == null || !type.startsWith("text/")) return;

        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (text == null || text.trim().isEmpty()) {
            Uri stream = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            text = stream != null ? stream.toString() : null;
        }
        if (text == null || text.trim().isEmpty()) return;

        final String payload = text;

        // The WebView may not have loaded the app yet on cold start; retry briefly.
        postSharePayloadWithRetry(payload, null, 0);
    }

    private void postSharePayloadWithRetry(final String payload, final String sourceApp, int attempt) {
        if (isFinishing() || attempt > 40) return; // ~10s max wait
        runOnUiThread(() -> {
            if (getBridge() == null || getBridge().getWebView() == null) {
                postSharePayloadWithRetry(payload, sourceApp, attempt + 1);
                return;
            }
            getBridge().getWebView().evaluateJavascript(
                    "(function(){var f=window.__handleAndroidShareIntent;if(typeof f==='function'){f(" +
                            jsString(payload) + "," + jsString(sourceApp) + ");return true;}return false;})()",
                    value -> {
                        if (value != null && value.contains("false")) {
                            postSharePayloadWithRetry(payload, sourceApp, attempt + 1);
                        }
                    });
        });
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
