package com.jungyoon.zombieschool;

import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.io.IOException;
import java.io.InputStream;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * QA app launcher: runs the VITE_QA_APP=1 web bundle from the APK's own assets
 * in a Capacitor WebView instead of the production TWA URL.
 *
 * Capacitor's local server (html5mode) answers every path whose last segment has
 * no "." with the app's root index.html, so "/minigame/sltera-run/?course=..."
 * opened the main app (test page) instead of the racer. Real web hosts, including
 * Cloudflare Pages behind the production TWA, serve a folder's own index.html.
 * This client does the same: a path ending in "/" whose folder has a bundled
 * index.html is served as "<folder>/index.html" (same query, same document URL,
 * so relative asset URLs keep resolving inside the folder). Every other request,
 * including SPA routes like "/test", goes to Capacitor unchanged.
 *
 * System bars: on Android 15+ (targetSdk 36) the window is always edge-to-edge,
 * and Capacitor's SystemBars plugin lets the WebView draw under the status and
 * navigation bars whenever the page uses viewport-fit=cover (WebView 140+). Pages
 * that do not pad with env(safe-area-inset-*), such as the Sltera racer's bottom
 * bar and the coin shop's bottom button, then sat under the 3-button nav bar. The
 * QA app instead pads the WebView's parent by the system-bar/cutout insets (and
 * the keyboard when it is open) and consumes them, so the WebView never draws
 * under a system bar. The production app is a TWA and never runs this activity.
 */
public class QaActivity extends BridgeActivity {

    private static final String WEB_ASSET_DIR = "public";

    private final Map<String, Boolean> folderIndexCache = new ConcurrentHashMap<>();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (bridge == null) return;
        keepWebViewInsideSystemBars();
        bridge.setWebViewClient(
            new BridgeWebViewClient(bridge) {
                @Override
                public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    WebResourceRequest rewritten = folderIndexRequest(request);
                    return super.shouldInterceptRequest(view, rewritten != null ? rewritten : request);
                }
            }
        );
    }

    /**
     * Replaces SystemBars' inset listener on the WebView's parent (set during
     * super.onCreate) with one that always pads by the system bars and cutout.
     */
    private void keepWebViewInsideSystemBars() {
        WebView webView = bridge.getWebView();
        if (webView == null || !(webView.getParent() instanceof View)) return;
        View parent = (View) webView.getParent();
        parent.setBackgroundColor(Color.BLACK);
        ViewCompat.setOnApplyWindowInsetsListener(parent, (v, insets) -> {
            int types = WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout();
            Insets bars = insets.getInsets(types);
            int bottom = bars.bottom;
            if (insets.isVisible(WindowInsetsCompat.Type.ime())) {
                bottom = Math.max(bottom, insets.getInsets(WindowInsetsCompat.Type.ime()).bottom);
            }
            v.setPadding(bars.left, bars.top, bars.right, bottom);
            // Zero instead of CONSUMED so the WebView keeps recalculating env() (chromium 461332423).
            return new WindowInsetsCompat.Builder(insets)
                .setInsets(types, Insets.NONE)
                .setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE)
                .build();
        });
        ViewCompat.requestApplyInsets(parent);
    }

    private WebResourceRequest folderIndexRequest(final WebResourceRequest request) {
        final Uri url = request.getUrl();
        if (url == null || !bridge.getHost().equalsIgnoreCase(url.getHost())) return null;
        String path = url.getPath();
        if (path == null || path.length() < 2 || !path.endsWith("/")) return null;
        if (!hasFolderIndex(path)) return null;
        final Uri indexUrl = url.buildUpon().path(path + "index.html").build();
        return new WebResourceRequest() {
            @Override
            public Uri getUrl() {
                return indexUrl;
            }

            @Override
            public boolean isForMainFrame() {
                return request.isForMainFrame();
            }

            @Override
            public boolean isRedirect() {
                return request.isRedirect();
            }

            @Override
            public boolean hasGesture() {
                return request.hasGesture();
            }

            @Override
            public String getMethod() {
                return request.getMethod();
            }

            @Override
            public Map<String, String> getRequestHeaders() {
                return request.getRequestHeaders();
            }
        };
    }

    private boolean hasFolderIndex(String folderPath) {
        Boolean cached = folderIndexCache.get(folderPath);
        if (cached != null) return cached;
        boolean exists;
        try (InputStream in = getAssets().open(WEB_ASSET_DIR + folderPath + "index.html")) {
            exists = true;
        } catch (IOException e) {
            exists = false;
        }
        folderIndexCache.put(folderPath, exists);
        return exists;
    }
}
