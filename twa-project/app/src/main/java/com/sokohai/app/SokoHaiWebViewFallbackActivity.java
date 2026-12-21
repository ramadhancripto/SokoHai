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
import java.util.Locale;
import java.util.Set;

/**
 * Chrome-less fallback used only when no Trusted Web Activity provider is installed.
 * Origin-locked to the SokoHai HTTPS hosts. Camera, microphone and location
 * require Android permission; files go through Android's chooser.
 * No JavascriptInterface. No Bluetooth / Wi-Fi Direct.
 */
public final class SokoHaiWebViewFallbackActivity extends Activity {
    static final String EXTRA_URL = "com.sokohai.app.FALLBACK_URL";
    private static final String TAG = "SokoHaiFallback";
    private static final String DEFAULT_URL = "https://sokohai.com/index.html?source=pwa";
    private static final int REQ_PERMISSIONS = 4402;
    private static final int REQ_FILE = 4401;
    private static final String STATE_FILE_IN_FLIGHT = "fallback.fileInFlight";
    private static final String STATE_PERMISSIONS_IN_FLIGHT = "fallback.permissionsInFlight";
    private static final Set<String> TRUSTED_HOSTS =
            new HashSet<>(Arrays.asList("sokohai.com", "www.sokohai.com"));

    // The fixed platform request codes cannot be reused until their results arrive,
    // even when a navigation or Activity teardown abandons the WebView recipient.
    private static final class PlatformRequests {
        boolean fileInFlight;
        boolean permissionsInFlight;
    }

    private WebView webView;
    private ProgressBar progressBar;
    private PlatformRequests platformRequests;
    private String committedHost;
    private long documentGeneration;
    private boolean destroyed;
    private FilePrompt filePrompt;
    private PermissionPrompt permissionPrompt;
    private AlertDialog permissionDialog;

    private static final class FilePrompt {
        final long generation;
        final ValueCallback<Uri[]> callback;

        FilePrompt(long generation, ValueCallback<Uri[]> callback) {
            this.generation = generation;
            this.callback = callback;
        }
    }

    private static final class PermissionPrompt {
        final long generation;
        final String origin;
        final String[] permissions;
        final PermissionRequest media;
        final GeolocationPermissions.Callback geo;

        PermissionPrompt(long generation, PermissionRequest media, String[] permissions) {
            this.generation = generation;
            this.origin = media.getOrigin().toString();
            this.permissions = permissions;
            this.media = media;
            this.geo = null;
        }

        PermissionPrompt(long generation, String origin, GeolocationPermissions.Callback geo) {
            this.generation = generation;
            this.origin = origin;
            this.permissions = new String[]{Manifest.permission.ACCESS_COARSE_LOCATION,
                    Manifest.permission.ACCESS_FINE_LOCATION};
            this.media = null;
            this.geo = geo;
        }

        void deny() {
            if (media != null) media.deny();
            else geo.invoke(origin, false, false);
        }
    }

    // This routing check is shared with LauncherActivity; its Chrome TWA behavior is unchanged.
    static boolean isTrustedOrigin(Uri uri) {
        if (uri == null) return false;
        if (!"https".equalsIgnoreCase(uri.getScheme())) return false;
        String host = uri.getHost();
        if (host == null || !TRUSTED_HOSTS.contains(host.toLowerCase())) return false;
        int port = uri.getPort();
        if (port != -1 && port != 443) return false;
        return uri.getUserInfo() == null;
    }

    private static String trustedDocumentHost(String raw) {
        if (raw == null || raw.isEmpty()) return null;
        Uri uri = Uri.parse(raw);
        if (!"https".equalsIgnoreCase(uri.getScheme())) return null;
        String authority = uri.getEncodedAuthority();
        if (authority == null) return null;
        // Compare the complete authority: getPort() also returns -1 for malformed ports.
        authority = authority.toLowerCase(Locale.ROOT);
        if (authority.endsWith(":443")) authority = authority.substring(0, authority.length() - 4);
        return TRUSTED_HOSTS.contains(authority) ? authority : null;
    }

    private static boolean isTrustedUrl(String raw) {
        return trustedDocumentHost(raw) != null;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        platformRequests = (PlatformRequests) getLastNonConfigurationInstance();
        if (platformRequests == null) {
            platformRequests = new PlatformRequests();
            if (savedInstanceState != null) {
                platformRequests.fileInFlight = savedInstanceState.getBoolean(STATE_FILE_IN_FLIGHT);
                platformRequests.permissionsInFlight = savedInstanceState.getBoolean(STATE_PERMISSIONS_IN_FLIGHT);
            }
        }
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
                boolean trusted = isTrustedUrl(uri.toString());
                if (!request.isForMainFrame()) return !trusted;
                if (trusted) {
                    if (!isFragmentChange(v.getUrl(), uri)) abandonDocument();
                    return false;
                }
                openSafeExternal(uri);
                return true;
            }

            @Override
            public void onPageStarted(WebView v, String url, android.graphics.Bitmap favicon) {
                abandonDocument();
                if (!isTrustedUrl(url)) {
                    v.stopLoading();
                    return;
                }
                progressBar.setVisibility(android.view.View.VISIBLE);
            }

            @Override
            public void onPageCommitVisible(WebView v, String url) {
                if (destroyed || v != webView) return;
                abandonDocument();
                String host = trustedDocumentHost(url);
                // The visible URL may already have changed via same-document history APIs.
                if (host != null && host.equals(trustedDocumentHost(v.getUrl()))) committedHost = host;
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
                Uri origin = request.getOrigin();
                if (!canAcceptPermission(view) || origin == null || !isTrustedUrl(origin.toString())) {
                    request.deny();
                    return;
                }
                Set<String> androidPerms = new HashSet<>();
                for (String resource : request.getResources()) {
                    String permission = mediaPermission(resource);
                    if (permission != null) androidPerms.add(permission);
                }
                if (androidPerms.isEmpty()) {
                    request.deny();
                    return;
                }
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
                requestRuntime(new PermissionPrompt(documentGeneration, request,
                        androidPerms.toArray(new String[0])), reason);
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest request) {
                if (permissionPrompt != null && permissionPrompt.media == request) {
                    takePermissionPrompt();
                }
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                if (!canAcceptPermission(view) || !isTrustedUrl(origin)) {
                    callback.invoke(origin, false, false);
                    return;
                }
                requestRuntime(new PermissionPrompt(documentGeneration, origin, callback),
                        "SokoHai inahitaji eneo lako ili kuonyesha matokeo na ramani zilizo karibu nawe.");
            }

            @Override
            public void onGeolocationPermissionsHidePrompt() {
                if (permissionPrompt != null && permissionPrompt.geo != null) {
                    takePermissionPrompt();
                }
            }

            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> filePathCallback, FileChooserParams params) {
                // WebView supplies no initiating frame origin here; enforce top-level trust.
                if (!isActiveDocument(v, documentGeneration) || platformRequests.fileInFlight) {
                    filePathCallback.onReceiveValue(null);
                    return true;
                }
                filePrompt = new FilePrompt(documentGeneration, filePathCallback);
                platformRequests.fileInFlight = true;
                try {
                    startActivityForResult(params.createIntent(), REQ_FILE);
                } catch (ActivityNotFoundException | SecurityException e) {
                    platformRequests.fileInFlight = false;
                    filePrompt = null;
                    filePathCallback.onReceiveValue(null);
                }
                // Once the callback is handled (including rejection), do not fall back to WebView.
                return true;
            }
        });
    }

    private static boolean isFragmentChange(String currentUrl, Uri next) {
        if (currentUrl == null || currentUrl.equals(next.toString())) return false;
        Uri current = Uri.parse(currentUrl);
        return current.buildUpon().fragment(null).build().equals(next.buildUpon().fragment(null).build());
    }

    private boolean isActiveDocument(WebView view, long generation) {
        if (destroyed || isFinishing() || view == null || view != webView
                || committedHost == null || generation != documentGeneration) return false;
        // Same-document URL changes are allowed, but not a different top-level origin.
        return committedHost.equals(trustedDocumentHost(view.getUrl()));
    }

    private boolean canAcceptPermission(WebView view) {
        return isActiveDocument(view, documentGeneration) && !platformRequests.permissionsInFlight
                && permissionPrompt == null && permissionDialog == null;
    }

    private boolean canDeliverPermission(PermissionPrompt prompt) {
        return isActiveDocument(webView, prompt.generation) && isTrustedUrl(prompt.origin);
    }

    private static String mediaPermission(String resource) {
        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) return Manifest.permission.CAMERA;
        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) return Manifest.permission.RECORD_AUDIO;
        return null;
    }

    private void requestRuntime(PermissionPrompt prompt, String explanation) {
        // Coarse is sufficient; do not ask users who chose approximate to upgrade to precise.
        if (prompt.geo != null && hasLocationPermission()) {
            completePermission(prompt);
            return;
        }
        List<String> missing = new ArrayList<>();
        for (String permission : prompt.permissions) {
            if (!hasPermission(permission)) missing.add(permission);
        }
        if (missing.isEmpty()) {
            completePermission(prompt);
            return;
        }
        String[] toRequest = missing.toArray(new String[0]);
        permissionPrompt = prompt;
        showPermissionDialog(new AlertDialog.Builder(this)
                .setTitle("Ruhusa ya SokoHai")
                .setMessage(explanation)
                .setPositiveButton("Endelea", (d, w) -> launchPermissions(prompt, toRequest))
                .setNegativeButton("Sio sasa", (d, w) -> denyPermission(prompt))
                .setOnCancelListener(d -> denyPermission(prompt)));
    }

    private void launchPermissions(PermissionPrompt prompt, String[] permissions) {
        if (permissionPrompt != prompt || platformRequests.permissionsInFlight) return;
        if (!canDeliverPermission(prompt)) {
            denyPermission(prompt);
            return;
        }
        dismissPermissionDialog();
        platformRequests.permissionsInFlight = true;
        try {
            requestPermissions(permissions, REQ_PERMISSIONS);
        } catch (IllegalArgumentException | SecurityException e) {
            platformRequests.permissionsInFlight = false;
            denyPermission(prompt);
        }
    }

    private void denyPermission(PermissionPrompt prompt) {
        if (permissionPrompt == prompt) takePermissionPrompt().deny();
    }

    private PermissionPrompt takePermissionPrompt() {
        PermissionPrompt prompt = permissionPrompt;
        permissionPrompt = null;
        dismissPermissionDialog();
        return prompt;
    }

    private void showPermissionDialog(AlertDialog.Builder builder) {
        AlertDialog dialog = builder.create();
        permissionDialog = dialog;
        dialog.setOnDismissListener(d -> {
            if (permissionDialog == d) permissionDialog = null;
        });
        dialog.show();
    }

    private void dismissPermissionDialog() {
        AlertDialog dialog = permissionDialog;
        permissionDialog = null;
        if (dialog != null) dialog.dismiss();
    }

    private boolean hasPermission(String permission) {
        return checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean hasLocationPermission() {
        return hasPermission(Manifest.permission.ACCESS_COARSE_LOCATION)
                || hasPermission(Manifest.permission.ACCESS_FINE_LOCATION);
    }

    private void completePermission(PermissionPrompt prompt) {
        if (!canDeliverPermission(prompt)) {
            prompt.deny();
        } else if (prompt.geo != null) {
            prompt.geo.invoke(prompt.origin, hasLocationPermission(), false);
        } else {
            List<String> allowed = new ArrayList<>();
            for (String resource : prompt.media.getResources()) {
                String permission = mediaPermission(resource);
                if (permission != null && hasPermission(permission)) allowed.add(resource);
            }
            if (allowed.isEmpty()) prompt.deny();
            else prompt.media.grant(allowed.toArray(new String[0]));
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        if (requestCode != REQ_PERMISSIONS) {
            super.onRequestPermissionsResult(requestCode, permissions, grantResults);
            return;
        }
        if (!platformRequests.permissionsInFlight) return;
        platformRequests.permissionsInFlight = false;
        PermissionPrompt prompt = takePermissionPrompt();
        if (prompt == null) return; // An abandoned document or Activity owned this result.
        if (!canDeliverPermission(prompt) || permissions.length == 0 || permissions.length != grantResults.length) {
            prompt.deny();
            return;
        }
        completePermission(prompt);
        if (prompt.geo != null && hasLocationPermission()) return;
        for (int i = 0; i < permissions.length; i++) {
            if (grantResults[i] == PackageManager.PERMISSION_DENIED
                    && Arrays.asList(prompt.permissions).contains(permissions[i])
                    && !shouldShowRequestPermissionRationale(permissions[i])) {
                showBlockedPermissionDialog(prompt);
                return;
            }
        }
    }

    private void showBlockedPermissionDialog(PermissionPrompt prompt) {
        if (!canDeliverPermission(prompt) || !canAcceptPermission(webView)) return;
        String msg = prompt.media != null
                ? "Ruhusa ya kipaza sauti/kamera imezuiwa. Ili kupiga au kupokea simu, iwashe kwenye Mipangilio > Ruhusa."
                : "Ruhusa ya eneo imezuiwa. Unaweza kuiwasha kwenye Mipangilio > Ruhusa.";
        showPermissionDialog(new AlertDialog.Builder(this)
                .setTitle("Ruhusa imezuiwa")
                .setMessage(msg)
                .setPositiveButton("Fungua Mipangilio", (d, w) -> {
                    if (permissionDialog != d || !canDeliverPermission(prompt)) return;
                    try {
                        startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                Uri.fromParts("package", getPackageName(), null)));
                    } catch (ActivityNotFoundException | SecurityException ignored) { }
                })
                .setNegativeButton("Sio sasa", null));
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode != REQ_FILE) {
            super.onActivityResult(requestCode, resultCode, data);
            return;
        }
        if (!platformRequests.fileInFlight) return;
        platformRequests.fileInFlight = false;
        FilePrompt prompt = filePrompt;
        filePrompt = null;
        if (prompt != null) {
            prompt.callback.onReceiveValue(isActiveDocument(webView, prompt.generation)
                    ? WebChromeClient.FileChooserParams.parseResult(resultCode, data) : null);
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

    private void abandonDocument() {
        documentGeneration++;
        committedHost = null;
        FilePrompt file = filePrompt;
        filePrompt = null;
        PermissionPrompt permission = takePermissionPrompt();
        if (file != null) file.callback.onReceiveValue(null);
        if (permission != null) permission.deny();
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        state.putBoolean(STATE_FILE_IN_FLIGHT, platformRequests.fileInFlight);
        state.putBoolean(STATE_PERMISSIONS_IN_FLIGHT, platformRequests.permissionsInFlight);
    }

    @Override
    public Object onRetainNonConfigurationInstance() {
        // Keep just the platform slots, never the WebView, rationale, or its callbacks.
        return platformRequests;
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
        destroyed = true;
        abandonDocument();
        if (webView != null) {
            webView.stopLoading();
            webView.setWebChromeClient(null);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
