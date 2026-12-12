package com.jungyoon.zombieschool;

import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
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
 */
public class QaActivity extends BridgeActivity {

    private static final String WEB_ASSET_DIR = "public";

    private final Map<String, Boolean> folderIndexCache = new ConcurrentHashMap<>();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (bridge == null) return;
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
