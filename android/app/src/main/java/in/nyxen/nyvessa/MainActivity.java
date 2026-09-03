package in.nyxen.nyvessa;

import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;

import com.getcapacitor.BridgeActivity;

import java.util.LinkedHashSet;
import java.util.Set;

/** Android share entry point. Native queues are the single handoff path for
 * cold start, warm start and a backgrounded activity. */
public class MainActivity extends BridgeActivity {
    private static final long WEBVIEW_READY_RETRY_MS = 250L;
    private static final int WEBVIEW_READY_MAX_ATTEMPTS = 20;
    private final Handler handler = new Handler(Looper.getMainLooper());

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Capacitor enumerates plugins during super.onCreate/load().
        registerPlugin(NyvessaNativePlugin.class);
        super.onCreate(savedInstanceState);
        handleIncomingIntent(getIntent());
        handleOAuthRedirectIntent(getIntent(), true);
    }

    @Override
    public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        boolean shared = handleIncomingIntent(intent);
        handleOAuthRedirectIntent(intent, false);
        if (shared) notifyWebViewOfPendingShares(0);
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    /** Handles SEND, SEND_MULTIPLE and file ACTION_VIEW without touching JS. */
    private boolean handleIncomingIntent(Intent intent) {
        if (intent == null) return false;
        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action)
                && !Intent.ACTION_SEND_MULTIPLE.equals(action)
                && !Intent.ACTION_VIEW.equals(action)) return false;

        // OAuth is an ACTION_VIEW too, but is owned by its dedicated handler.
        Uri data = intent.getData();
        if (Intent.ACTION_VIEW.equals(action) && data != null
                && "in.nyxen.nyvessa".equals(data.getScheme())
                && "oauth2redirect".equals(data.getHost())) return false;

        String mime = intent.getType();
        boolean queued = false;
        // Text can arrive as EXTRA_TEXT (SEND), per-item ClipData text
        // (SEND_MULTIPLE from some apps), or not at all (URI-only shares).
        for (String text : collectTexts(intent)) {
            NyvessaNativePlugin.queueShareText(text);
            queued = true;
        }

        for (Uri uri : collectUris(intent)) {
            retainReadPermission(uri, intent.getFlags());
            String resolvedMime = getContentResolver().getType(uri);
            NyvessaNativePlugin.queueShareUri(uri.toString(), resolvedMime != null ? resolvedMime : mime);
            queued = true;
        }
        if (!queued) {
            // A share with no extractable payload must still surface visibly
            // in JS ("nothing received") rather than vanish silently.
            NyvessaNativePlugin.queueShareEmpty();
            return true;
        }
        return true;
    }

    private java.util.List<String> collectTexts(Intent intent) {
        java.util.List<String> texts = new java.util.ArrayList<>();
        String extra = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (extra != null && !extra.trim().isEmpty()) texts.add(extra);
        ClipData clip = intent.getClipData();
        if (clip != null) {
            for (int i = 0; i < clip.getItemCount(); i++) {
                CharSequence itemText = clip.getItemAt(i).getText();
                if (itemText != null && itemText.toString().trim().length() > 0
                        && (extra == null || !extra.equals(itemText.toString()))) {
                    texts.add(itemText.toString());
                }
            }
        }
        return texts;
    }

    private Set<Uri> collectUris(Intent intent) {
        Set<Uri> uris = new LinkedHashSet<>();
        Uri stream = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        if (stream != null) uris.add(stream);
        ClipData clip = intent.getClipData();
        if (clip != null) {
            for (int i = 0; i < clip.getItemCount(); i++) {
                Uri uri = clip.getItemAt(i).getUri();
                if (uri != null) uris.add(uri);
            }
        }
        if (Intent.ACTION_VIEW.equals(intent.getAction()) && intent.getData() != null) uris.add(intent.getData());
        return uris;
    }

    /** Retain the grant only when the sender explicitly made it persistable. */
    private void retainReadPermission(Uri uri, int intentFlags) {
        if (!"content".equals(uri.getScheme())) return;
        int granted = intentFlags & (Intent.FLAG_GRANT_READ_URI_PERMISSION
                | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        if ((granted & Intent.FLAG_GRANT_READ_URI_PERMISSION) == 0
                || (granted & Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION) == 0) return;
        try {
            getContentResolver().takePersistableUriPermission(uri,
                    granted & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION));
        } catch (SecurityException ignored) {
            // Most share providers intentionally offer only a one-shot grant.
        }
    }

    /** Warm-start notification only. JS atomically drains the native queue. */
    private void notifyWebViewOfPendingShares(final int attempt) {
        if (isFinishing() || attempt > WEBVIEW_READY_MAX_ATTEMPTS) return;
        handler.postDelayed(() -> runOnUiThread(() -> {
            if (isFinishing() || getBridge() == null || getBridge().getWebView() == null) {
                notifyWebViewOfPendingShares(attempt + 1);
                return;
            }
            getBridge().getWebView().evaluateJavascript(
                    "(function(){var f=window.__nyvessaPendingSharesAvailable;" +
                            "if(typeof f==='function'){f();return true;}return false;})()",
                    value -> { if (value == null || !value.contains("true")) notifyWebViewOfPendingShares(attempt + 1); });
        }), WEBVIEW_READY_RETRY_MS);
    }

    private void handleOAuthRedirectIntent(final Intent intent, boolean coldStart) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return;
        Uri data = intent.getData();
        if (data == null || !"in.nyxen.nyvessa".equals(data.getScheme())
                || !"oauth2redirect".equals(data.getHost())) return;
        NyvessaNativePlugin.queueOAuthRedirect(data.toString());
        if (!coldStart) postOAuthRedirectWithRetry(data.toString(), 0);
    }

    private void postOAuthRedirectWithRetry(final String uri, int attempt) {
        if (isFinishing() || attempt > WEBVIEW_READY_MAX_ATTEMPTS) return;
        handler.postDelayed(() -> runOnUiThread(() -> {
            if (isFinishing() || getBridge() == null || getBridge().getWebView() == null) {
                postOAuthRedirectWithRetry(uri, attempt + 1);
                return;
            }
            getBridge().getWebView().evaluateJavascript(
                    "(function(){var f=window.__handleNyvessaOAuthRedirect;if(typeof f==='function'){f(" +
                            jsString(uri) + ");return true;}return false;})()",
                    value -> { if (value != null && value.contains("true")) NyvessaNativePlugin.clearPendingOAuthRedirect();
                        else postOAuthRedirectWithRetry(uri, attempt + 1); });
        }), WEBVIEW_READY_RETRY_MS);
    }

    private static String jsString(String s) {
        if (s == null) return "null";
        StringBuilder sb = new StringBuilder("\"");
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '\\': sb.append("\\\\"); break;
                case '\"': sb.append("\\\""); break;
                case '\n': sb.append("\\n"); break;
                case '\r': sb.append("\\r"); break;
                case '\t': sb.append("\\t"); break;
                default: if (c < 0x20) sb.append(String.format("\\u%04x", (int) c)); else sb.append(c);
            }
        }
        return sb.append('\"').toString();
    }
}
