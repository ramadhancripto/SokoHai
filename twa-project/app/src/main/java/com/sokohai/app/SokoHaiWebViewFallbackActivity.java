package com.sokohai.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.Log;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.net.http.SslError;
import android.widget.FrameLayout;
import android.widget.ProgressBar;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Chrome-less fallback used only when no Trusted Web Activity provider is installed.
 * Origin-locked to https://sokohai.com. Camera / microphone / location / file picker
 * are granted only after Android runtime permission succeeds, matching the native
 * Kotlin WebView client. No JavascriptInterface. No Bluetooth / Wi-Fi Direct.
 */
public final class SokoHaiWebViewFallbackActivity extends Activity {
    static final String EXTRA_URL = "com.sokohai.app.FALLBACK_URL";
    private static final String TAG = "SokoHaiFallback";
    private static final String DEFAULT_URL = "https://sokohai.com/index.html?source=pwa";
    private static final int REQ_PERMISSIONS = 4402;
    private static final int REQ_FILE = 4401;
    private static final Set<String> TRUSTED_HOSTS =
            new HashSet<>(Arrays.asList("sokohai.com", "www.sokohai.com"));

    private WebView webView;
    private ProgressBar progressBar;
    private PermissionRequest pendingMediaRequest;
    private GeolocationPermissions.Callback pendingGeoCallback;
    private String pendingGeoOrigin;
    private ValueCallback<Uri[]> pendingFileCallback;
    private String[] pendingPermissionIds;

    static boolean isTrustedOrigin(Uri uri) {
        if (uri == null) return false;
        if (!"https".equalsIgnoreCase(uri.getScheme())) return false;
        String host = uri.getHost();
        if (host == null || !TRUSTED_HOSTS.contains(host.toLowerCase())) return false;
        int port = uri.getPort();
        if (port != -1 && port != 443) return false;
        return uri.getUserInfo() == null;
    }

    static boolean isTrustedUrl(String raw) {
        if (raw == null || raw.isEmpty()) return false;
        try {
            return isTrustedOrigin(Uri.parse(raw));
        } catch (Exception e) {
            return false;
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        FrameLayout root = new FrameLayout(this);
        root.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.setBackgroundColor(Color.WHITE);

        webView = new WebView(this);
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        configureWebView(webView);

        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        FrameLayout.LayoutParams barLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 8);
        progressBar.setLayoutParams(barLp);
        progressBar.setMax(100);
        progressBar.setProgress(0);

        root.addView(webView);
        root.addView(progressBar);
        setContentView(root);

        String target = DEFAULT_URL;
        String extra = getIntent() != null ? getIntent().getStringExtra(EXTRA_URL) : null;
        if (isTrustedUrl(extra)) {
            target = extra;
        }
        webView.loadUrl(target);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView(WebView view) {
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setGeolocationEnabled(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            settings.setSafeBrowsingEnabled(true);
        }
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(view, true);

        view.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (isTrustedOrigin(uri)) return false;
                openSafeExternal(uri);
                return true;
            }

            @Override
            public void onPageStarted(WebView v, String url, android.graphics.Bitmap favicon) {
                if (url != null && !isTrustedUrl(url)) {
                    v.stopLoading();
                    return;
                }
                denyPending("navigation");
                progressBar.setVisibility(android.view.View.VISIBLE);
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                progressBar.setProgress(100);
                progressBar.setVisibility(android.view.View.GONE);
                CookieManager.getInstance().flush();
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    Log.w(TAG, "main-frame error " + error.getErrorCode());
                }
            }

            @Override
            public void onReceivedSslError(WebView v, SslErrorHandler handler, SslError error) {
                handler.cancel();
            }
        });

        view.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView v, int newProgress) {
                progressBar.setProgress(newProgress);
                progressBar.setVisibility(newProgress < 100 ? android.view.View.VISIBLE : android.view.View.GONE);
            }

            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                if (!isTrustedOrigin(request.getOrigin()) || !isTrustedUrl(view.getUrl())) {
                    request.deny();
                    return;
                }
                List<String> androidPerms = new ArrayList<>();
                List<String> allowed = new ArrayList<>();
                for (String resource : request.getResources()) {
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) {
                        androidPerms.add(Manifest.permission.CAMERA);
                        allowed.add(resource);
                    } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) {
                        androidPerms.add(Manifest.permission.RECORD_AUDIO);
                        allowed.add(resource);
                    }
                }
                if (androidPerms.isEmpty()) {
                    request.deny();
                    return;
                }
                if (pendingMediaRequest != null) pendingMediaRequest.deny();
                pendingMediaRequest = request;
                String reason;
                boolean cam = androidPerms.contains(Manifest.permission.CAMERA);
                boolean mic = androidPerms.contains(Manifest.permission.RECORD_AUDIO);
                if (cam && mic) {
                    reason = "SokoHai inahitaji kamera na kipaza sauti kwa video call uliyoanzisha.";
                } else if (cam) {
                    reason = "SokoHai inahitaji kamera kwa kipengele hiki cha video.";
                } else {
                    reason = "SokoHai inahitaji kipaza sauti ili kuunganisha simu ya sauti uliyoanzisha.";
                }
                requestRuntime(androidPerms.toArray(new String[0]), reason, granted -> {
                    if (pendingMediaRequest != request) return;
                    pendingMediaRequest = null;
                    List<String> ok = new ArrayList<>();
                    for (String resource : allowed) {
                        String perm = PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)
                                ? Manifest.permission.CAMERA
                                : Manifest.permission.RECORD_AUDIO;
                        if (granted.contains(perm) || hasPermission(perm)) ok.add(resource);
                    }
                    if (ok.isEmpty()) request.deny();
                    else request.grant(ok.toArray(new String[0]));
                });
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pendingMediaRequest == request) pendingMediaRequest = null;
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                Uri originUri;
                try {
                    originUri = Uri.parse(origin);
                } catch (Exception e) {
                    callback.invoke(origin, false, false);
                    return;
                }
                if (!isTrustedOrigin(originUri)) {
                    callback.invoke(origin, false, false);
                    return;
                }
                if (pendingGeoCallback != null) {
                    pendingGeoCallback.invoke(pendingGeoOrigin == null ? "" : pendingGeoOrigin, false, false);
                }
                pendingGeoCallback = callback;
                pendingGeoOrigin = origin;
                requestRuntime(
                        new String[]{Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION},
                        "SokoHai inahitaji eneo lako ili kuonyesha matokeo na ramani zilizo karibu nawe.",
                        granted -> {
                            if (pendingGeoCallback != callback) return;
                            pendingGeoCallback = null;
                            pendingGeoOrigin = null;
                            boolean ok = granted.contains(Manifest.permission.ACCESS_COARSE_LOCATION)
                                    || granted.contains(Manifest.permission.ACCESS_FINE_LOCATION)
                                    || hasPermission(Manifest.permission.ACCESS_COARSE_LOCATION)
                                    || hasPermission(Manifest.permission.ACCESS_FINE_LOCATION);
                            callback.invoke(origin, ok, false);
                        });
            }

            @Override
            public void onGeolocationPermissionsHidePrompt() {
                if (pendingGeoCallback != null) {
                    pendingGeoCallback.invoke(pendingGeoOrigin == null ? "" : pendingGeoOrigin, false, false);
                }
                pendingGeoCallback = null;
                pendingGeoOrigin = null;
            }

            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> filePathCallback, FileChooserParams params) {
                if (!isTrustedUrl(v.getUrl())) {
                    filePathCallback.onReceiveValue(null);
                    return false;
                }
                if (pendingFileCallback != null) pendingFileCallback.onReceiveValue(null);
                pendingFileCallback = filePathCallback;
                Intent intent = params.createIntent();
                try {
                    startActivityForResult(intent, REQ_FILE);
                    return true;
                } catch (ActivityNotFoundException e) {
                    pendingFileCallback = null;
                    filePathCallback.onReceiveValue(null);
                    return false;
                }
            }
        });
    }

    private interface PermissionResult {
        void onResult(Set<String> granted);
    }

    private PermissionResult pendingPermissionResult;

    private void requestRuntime(String[] permissions, String explanation, PermissionResult onResult) {
        List<String> missing = new ArrayList<>();
        Set<String> already = new HashSet<>();
        for (String p : permissions) {
            if (hasPermission(p)) already.add(p);
            else missing.add(p);
        }
        if (missing.isEmpty()) {
            onResult.onResult(already);
            return;
        }
        pendingPermissionResult = granted -> {
            Set<String> all = new HashSet<>(already);
            all.addAll(granted);
            onResult.onResult(all);
        };
        pendingPermissionIds = missing.toArray(new String[0]);
        new AlertDialog.Builder(this)
                .setTitle("Ruhusa ya SokoHai")
                .setMessage(explanation)
                .setPositiveButton("Endelea", (d, w) ->
                        requestPermissions(pendingPermissionIds, REQ_PERMISSIONS))
                .setNegativeButton("Sio sasa", (d, w) -> {
                    PermissionResult cb = pendingPermissionResult;
                    pendingPermissionResult = null;
                    if (cb != null) cb.onResult(new HashSet<String>());
                    if (pendingMediaRequest != null) {
                        pendingMediaRequest.deny();
                        pendingMediaRequest = null;
                    }
                })
                .setOnCancelListener(d -> {
                    PermissionResult cb = pendingPermissionResult;
                    pendingPermissionResult = null;
                    if (cb != null) cb.onResult(new HashSet<String>());
                })
                .show();
    }

    private boolean hasPermission(String permission) {
        return checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        if (requestCode != REQ_PERMISSIONS) {
            super.onRequestPermissionsResult(requestCode, permissions, grantResults);
            return;
        }
        Set<String> granted = new HashSet<>();
        List<String> permanentlyDenied = new ArrayList<>();
        for (int i = 0; i < permissions.length; i++) {
            if (grantResults[i] == PackageManager.PERMISSION_GRANTED) {
                granted.add(permissions[i]);
            } else if (!shouldShowRequestPermissionRationale(permissions[i])) {
                permanentlyDenied.add(permissions[i]);
            }
        }
        PermissionResult cb = pendingPermissionResult;
        pendingPermissionResult = null;
        if (cb != null) cb.onResult(granted);
        if (!permanentlyDenied.isEmpty()) {
            boolean media = permanentlyDenied.contains(Manifest.permission.CAMERA)
                    || permanentlyDenied.contains(Manifest.permission.RECORD_AUDIO);
            String msg = media
                    ? "Ruhusa ya kipaza sauti/kamera imezuiwa. Ili kupiga au kupokea simu, iwashe kwenye Mipangilio > Ruhusa."
                    : "Ruhusa ya eneo imezuiwa. Unaweza kuiwasha kwenye Mipangilio > Ruhusa.";
            new AlertDialog.Builder(this)
                    .setTitle("Ruhusa imezuiwa")
                    .setMessage(msg)
                    .setPositiveButton("Fungua Mipangilio", (d, w) -> {
                        try {
                            startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                    Uri.fromParts("package", getPackageName(), null)));
                        } catch (ActivityNotFoundException ignored) { }
                    })
                    .setNegativeButton("Sio sasa", null)
                    .show();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode != REQ_FILE) {
            super.onActivityResult(requestCode, resultCode, data);
            return;
        }
        Uri[] uris = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
        if (pendingFileCallback != null) {
            pendingFileCallback.onReceiveValue(uris);
            pendingFileCallback = null;
        }
    }

    private void openSafeExternal(Uri uri) {
        if (uri == null) return;
        String scheme = uri.getScheme();
        if (scheme == null) return;
        scheme = scheme.toLowerCase();
        if (!scheme.equals("https") && !scheme.equals("http") && !scheme.equals("mailto") && !scheme.equals("tel")) {
            return;
        }
        if (uri.getUserInfo() != null) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (ActivityNotFoundException ignored) {
        } catch (SecurityException ignored) {
        }
    }

    private void denyPending(String reason) {
        if (pendingMediaRequest != null) {
            pendingMediaRequest.deny();
            pendingMediaRequest = null;
        }
        if (pendingGeoCallback != null) {
            pendingGeoCallback.invoke(pendingGeoOrigin == null ? "" : pendingGeoOrigin, false, false);
            pendingGeoCallback = null;
            pendingGeoOrigin = null;
        }
        if (pendingFileCallback != null) {
            pendingFileCallback.onReceiveValue(null);
            pendingFileCallback = null;
        }
        Log.d(TAG, "cleared pending web prompts (" + reason + ")");
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        denyPending("destroy");
        if (webView != null) {
            webView.stopLoading();
            webView.setWebChromeClient(null);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
