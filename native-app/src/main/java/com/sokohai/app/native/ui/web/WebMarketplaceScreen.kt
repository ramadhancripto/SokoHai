package com.sokohai.app.mobile.ui.web

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Message
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.SslErrorHandler
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.net.http.SslError
import android.os.Bundle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.net.toUri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.saveable.rememberSaveable
import android.graphics.BitmapFactory
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.core.app.ActivityCompat
import android.app.Activity
import android.content.ClipData
import android.provider.MediaStore
import android.provider.Settings
import androidx.core.content.FileProvider
import java.io.File
import com.sokohai.app.mobile.notifications.NativeBridgeEvent
import com.sokohai.app.mobile.notifications.NativeBridgeEvents
import org.json.JSONObject
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.sokohai.app.BuildConfig
import java.net.URI
import kotlinx.coroutines.delay

internal fun marketplaceWebCacheMode(isOnline: Boolean): Int =
    if (isOnline) WebSettings.LOAD_DEFAULT else WebSettings.LOAD_CACHE_ELSE_NETWORK

internal fun marketplaceShouldReserveNoticeSpace(hasSuccessfulPage: Boolean, hasLoadError: Boolean): Boolean =
    hasSuccessfulPage && hasLoadError

private val DEFAULT_MARKETPLACE_URL = BuildConfig.MARKETPLACE_URL
private const val STARTUP_TIMEOUT_MS = 25_000L
private const val STARTUP_CHANNEL = "SokoHaiStartup"
internal val WEB_STARTUP_HANDOFF = """
    (function () {
        if (window !== window.top) return;
        function prepare() {
            var root = document.documentElement;
            if (!root) return false;
            if (root.classList.contains('skh-booting')) root.classList.remove('skh-booting');
            var splash = document.getElementById('skhBootSplash');
            if (splash) splash.remove();
            return true;
        }
        var observer = new MutationObserver(prepare);
        observer.observe(document, {childList:true, subtree:true, attributes:true, attributeFilter:['class']});
        prepare();
        function ready() {
            observer.disconnect();
            if (prepare() && document.body && window.SokoHaiStartup) {
                window.SokoHaiStartup.postMessage('first-screen');
            }
        }
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, {once:true});
        else ready();
    })();
""".trimIndent()

/**
 * Live SokoHai marketplace hosted inside the native Compose application.
 * No addJavascriptInterface is exposed. A narrow origin-locked message channel (SokoHaiWebBridge) handles
 * push-token registration and ongoing-call state only. Web-to-native media permissions are granted only
 * for the configured trusted origin and only after Android runtime permission succeeds.
 */
@Composable
fun WebMarketplaceScreen(
    requestedUrl: String?,
    onOpenExternalLink: (String) -> Unit = {},
    onStartupProgress: (Int) -> Unit = {},
    onStartupReady: () -> Unit = {}
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    var webView by remember { mutableStateOf<WebView?>(null) }
    var rendererLost by remember { mutableStateOf(false) }
    var canGoBack by remember { mutableStateOf(false) }
    var isLoading by remember { mutableStateOf(true) }
    var loadError by remember { mutableStateOf<String?>(null) }
    var progress by remember { mutableIntStateOf(0) }
    var isOnline by remember { mutableStateOf(isNetworkAvailable(context)) }
    var pageLoaded by remember { mutableStateOf(false) }
    var hasSuccessfulPage by remember { mutableStateOf(false) }
    var startupResolved by remember { mutableStateOf(false) }
    fun resolveStartup() {
        if (!startupResolved) {
            startupResolved = true
            onStartupReady()
        }
    }
    LaunchedEffect(webView) {
        val view = webView ?: return@LaunchedEffect
        if (startupResolved) return@LaunchedEffect
        delay(STARTUP_TIMEOUT_MS)
        if (!startupResolved && webView === view) {
            isLoading = false
            loadError = if (isOnline) "Ukurasa umechelewa kupakia. Jaribu tena."
                else "Hakuna muunganisho wa intaneti. Angalia mtandao kisha ujaribu tena."
            view.stopLoading()
            resolveStartup()
        }
    }
    var fileLaunch by rememberSaveable { mutableStateOf<String?>(null) }
    var captureName by rememberSaveable { mutableStateOf<String?>(null) }
    val fileResult = remember { ActivityResultSlot<Array<Uri>>(fileLaunch != null) }
    var runtimeInFlight by rememberSaveable { mutableStateOf(false) }
    var permissionOwner by remember { mutableStateOf<Any?>(null) }
    var pendingMediaRequest by remember { mutableStateOf<PermissionRequest?>(null) }
    var pendingGeoCallback by remember { mutableStateOf<GeolocationPermissions.Callback?>(null) }
    var pendingGeoOrigin by remember { mutableStateOf<String?>(null) }
    var pendingRuntimeResult by remember { mutableStateOf<((Map<String, Boolean>) -> Unit)?>(null) }
    var permissionExplanation by remember { mutableStateOf<String?>(null) }
    var pendingPermissions by remember { mutableStateOf<List<String>>(emptyList()) }
    // [PERMISSIONS 2026-12-12] permanently denied -> explain and offer the app's Settings page.
    var settingsHint by remember { mutableStateOf<String?>(null) }
    fun cancelRuntimePermission(owner: Any? = null) {
        if (owner != null && permissionOwner !== owner) return
        val callback = pendingRuntimeResult
        permissionOwner = null
        pendingRuntimeResult = null
        permissionExplanation = null
        pendingPermissions = emptyList()
        callback?.invoke(emptyMap())
    }

    val runtimePermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { result ->
        runtimeInFlight = false
        val callback = pendingRuntimeResult
        pendingRuntimeResult = null
        permissionOwner = null
        if (callback != null) callback(result)
        val activity = context as? Activity
        val permanentlyDenied = result.filterValues { !it }.keys.filter { permission ->
            callback != null && activity != null &&
                !(permission == Manifest.permission.ACCESS_FINE_LOCATION &&
                    ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) &&
                !ActivityCompat.shouldShowRequestPermissionRationale(activity, permission)
        }
        if (permanentlyDenied.isNotEmpty()) {
            settingsHint = when {
                permanentlyDenied.any { it == Manifest.permission.RECORD_AUDIO || it == Manifest.permission.CAMERA } ->
                    "Ruhusa ya kipaza sauti/kamera imezuiwa. Ili kupiga au kupokea simu, iwashe kwenye Mipangilio > Ruhusa."
                Manifest.permission.POST_NOTIFICATIONS in permanentlyDenied ->
                    "Ruhusa ya arifa imezuiwa. Unaweza kuiwasha kwenye Mipangilio > Ruhusa."
                else -> "Ruhusa ya eneo imezuiwa. Unaweza kuiwasha kwenye Mipangilio > Ruhusa."
            }
        }
    }
    fun completeFile(launch: String, result: Array<Uri>?) {
        if (fileLaunch != launch) return
        fileLaunch = null
        fileResult.complete(result)
    }
    val singleDocumentLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri ->
        completeFile("single", uri?.takeIf { it.scheme == "content" }?.let { arrayOf(it) })
    }
    val multipleDocumentLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments()
    ) { uris ->
        completeFile("multiple", uris.filter { it.scheme == "content" }.takeIf { it.isNotEmpty() }?.toTypedArray())
    }
    val captureDirectory = remember(context) { File(context.cacheDir, "marketplace-photos") }
    val captureFlags = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
    fun captureUri(file: File) = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
    val cameraLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { outcome ->
        if (fileLaunch == "camera") {
            val file = captureName?.let { File(captureDirectory, it) }
            captureName = null
            val uri = file?.let { captureUri(it) }
            if (uri != null) context.revokeUriPermission(uri, captureFlags)
            val valid = file != null && fileResult.hasRecipient && outcome.resultCode == Activity.RESULT_OK &&
                BitmapFactory.Options().apply {
                    inJustDecodeBounds = true
                    BitmapFactory.decodeFile(file.path, this)
                }.let { it.outWidth > 0 && it.outHeight > 0 && it.outMimeType == "image/jpeg" }
            if (!valid) file?.delete()
            completeFile("camera", uri?.takeIf { valid }?.let { arrayOf(it) })
        }
    }

    fun launchDocument(mimeTypes: Array<String>, multiple: Boolean) {
        val launch = if (multiple) "multiple" else "single"
        fileLaunch = launch
        try {
            if (multiple) multipleDocumentLauncher.launch(mimeTypes) else singleDocumentLauncher.launch(mimeTypes)
        } catch (_: ActivityNotFoundException) {
            completeFile(launch, null)
        } catch (_: SecurityException) {
            completeFile(launch, null)
        } catch (_: IllegalStateException) {
            completeFile(launch, null)
        }
    }

    fun launchPhoto(mimeTypes: Array<String>) {
        var output: File? = null
        try {
            captureDirectory.mkdirs()
            val expired = System.currentTimeMillis() - 86_400_000L
            captureDirectory.listFiles()?.filter { it.name.startsWith("photo-") && it.lastModified() < expired }
                ?.forEach { it.delete() }
            val file = File.createTempFile("photo-", ".jpg", captureDirectory)
            output = file
            val uri = captureUri(file)
            captureName = file.name
            fileLaunch = "camera"
            cameraLauncher.launch(Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                putExtra(MediaStore.EXTRA_OUTPUT, uri)
                clipData = ClipData.newRawUri("SokoHai photo", uri)
                addFlags(captureFlags)
            })
            return
        } catch (_: ActivityNotFoundException) {
            // No installed camera handler; let the user choose an existing image.
        } catch (_: SecurityException) {
        } catch (_: IllegalStateException) {
        } catch (_: java.io.IOException) {
        } catch (_: IllegalArgumentException) {
        }
        output?.delete()
        captureName = null
        launchDocument(mimeTypes, multiple = false)
    }

    fun cancelFileRecipient(notify: Boolean = true) {
        fileResult.cancelRecipient(notify)
        if (fileLaunch == null) fileResult.complete(null)
    }

    fun clearPageRecipients(rendererAlive: Boolean = true) {
        val media = pendingMediaRequest
        val geo = pendingGeoCallback
        val origin = pendingGeoOrigin
        pendingMediaRequest = null
        pendingGeoCallback = null
        pendingGeoOrigin = null
        cancelFileRecipient(notify = rendererAlive)
        cancelRuntimePermission()
        settingsHint = null
        if (rendererAlive) {
            media?.deny()
            geo?.invoke(origin.orEmpty(), false, false)
        }
    }

    fun askRuntimePermissions(
        owner: Any,
        permissions: List<String>,
        explanation: String,
        onResult: (Map<String, Boolean>) -> Unit
    ) {
        val uniquePermissions = permissions.distinct()
        val missing = uniquePermissions.filter {
            ContextCompat.checkSelfPermission(context, it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isEmpty()) {
            onResult(uniquePermissions.associateWith { true })
            return
        }
        if (runtimeInFlight || pendingRuntimeResult != null || settingsHint != null) {
            onResult(emptyMap())
            return
        }
        permissionOwner = owner
        pendingRuntimeResult = onResult
        pendingPermissions = missing
        permissionExplanation = explanation
    }

    val bridge = remember(context) {
        SokoHaiWebBridge(context) { onResult ->
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
                onResult(false)
            } else {
                val permission = Manifest.permission.POST_NOTIFICATIONS
                askRuntimePermissions(
                    onResult, listOf(permission),
                    "Washa arifa za SokoHai ili kupata taarifa za oda, ujumbe na simu."
                ) { result -> onResult(result.containsKey(permission)) }
            }
        }
    }
    LaunchedEffect(bridge) {
        NativeBridgeEvents.flow.collect { event ->
            when (event) {
                is NativeBridgeEvent.PushToken -> if (bridge.notificationPermission() == "granted") {
                    bridge.post(JSONObject().put("type", "push:token").put("token", event.token).put("rotated", true))
                }
                NativeBridgeEvent.HangUpCall -> bridge.post(JSONObject().put("type", "call:hangup"))
            }
        }
    }

    val networkCallback = remember {
        object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                isOnline = isNetworkAvailable(context)
            }

            override fun onLost(network: Network) {
                isOnline = isNetworkAvailable(context)
            }

            override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) {
                val hasInternet = capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                val isValidated = capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
                isOnline = hasInternet && isValidated
            }
        }
    }

    DisposableEffect(context, networkCallback) {
        val manager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        var registered = false
        try {
            if (manager != null) {
                manager.registerDefaultNetworkCallback(networkCallback)
                registered = true
            }
        } catch (_: Exception) {
            // The current connectivity state and retry action remain available without callbacks.
        }
        onDispose {
            if (registered) {
                try {
                    manager?.unregisterNetworkCallback(networkCallback)
                } catch (_: Exception) {
                    // The callback may already have been removed by the system.
                }
            }
        }
    }

    LaunchedEffect(isOnline, webView, pageLoaded) {
        webView?.settings?.cacheMode = marketplaceWebCacheMode(isOnline)
        if (isOnline && loadError == "Hakuna muunganisho wa intaneti. Angalia mtandao kisha ujaribu tena.") {
            loadError = null
            pageLoaded = false
            progress = 0
            isLoading = true
            webView?.reload() ?: webView?.loadUrl(DEFAULT_MARKETPLACE_URL)
        }
        val onlineValue = if (isOnline) "true" else "false"
        webView?.evaluateJavascript(
            "window.dispatchEvent(new CustomEvent('skh:native-network',{detail:{online:$onlineValue}}));",
            null
        )
    }

    DisposableEffect(lifecycleOwner, webView) {
        val currentWebView = webView
        val observer = LifecycleEventObserver { _, event ->
            if (webView === currentWebView) {
                when (event) {
                    Lifecycle.Event.ON_RESUME -> currentWebView?.onResume()
                    Lifecycle.Event.ON_PAUSE -> currentWebView?.onPause()
                    else -> Unit
                }
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    LaunchedEffect(requestedUrl) {
        val destination = requestedUrl?.takeIf(::isTrustedSokoHaiUrl) ?: DEFAULT_MARKETPLACE_URL
        val current = webView?.url
        if (webView != null && current != destination) {
            loadError = null
            isLoading = true
            webView?.loadUrl(destination)
        }
    }

    BackHandler(enabled = canGoBack) {
        webView?.takeIf { it.canGoBack() }?.goBack()
        canGoBack = webView?.canGoBack() == true
    }

    val showCompactNetworkNotice = marketplaceShouldReserveNoticeSpace(hasSuccessfulPage, loadError != null)
    Box(Modifier.fillMaxSize()) {
        if (permissionExplanation != null) {
            AlertDialog(
                onDismissRequest = { cancelRuntimePermission() },
                title = { Text("Ruhusa ya SokoHai") },
                text = { Text(permissionExplanation.orEmpty()) },
                confirmButton = {
                    Button(onClick = {
                        val requested = pendingPermissions.toTypedArray()
                        permissionExplanation = null
                        pendingPermissions = emptyList()
                        if (requested.isNotEmpty() && pendingRuntimeResult != null) {
                            runtimeInFlight = true
                            try {
                                runtimePermissionLauncher.launch(requested)
                            } catch (_: IllegalStateException) {
                                runtimeInFlight = false
                                cancelRuntimePermission()
                            } catch (_: SecurityException) {
                                runtimeInFlight = false
                                cancelRuntimePermission()
                            }
                        }
                    }) { Text("Endelea") }
                },
                dismissButton = {
                    Button(onClick = { cancelRuntimePermission() }) { Text("Sio sasa") }
                }
            )
        }
        if (settingsHint != null) {
            AlertDialog(
                onDismissRequest = { settingsHint = null },
                title = { Text("Ruhusa imezuiwa") },
                text = { Text(settingsHint.orEmpty()) },
                confirmButton = {
                    Button(onClick = {
                        settingsHint = null
                        try {
                            context.startActivity(
                                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))
                                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                            )
                        } catch (_: ActivityNotFoundException) { }
                    }) { Text("Fungua Mipangilio") }
                },
                dismissButton = { Button(onClick = { settingsHint = null }) { Text("Sio sasa") } }
            )
        }
        if (!rendererLost) AndroidView(
            modifier = Modifier.fillMaxSize().padding(top = if (showCompactNetworkNotice) 56.dp else 0.dp),
            factory = { viewContext ->
                val browser = WebView(viewContext)
                val startupOrigin = Uri.parse(DEFAULT_MARKETPLACE_URL).let { "${it.scheme}://${it.encodedAuthority}" }
                var pageRevision = 0L
                val hasEarlyHandoff = WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT) &&
                    WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)
                fun awaitFirstFrame(view: WebView) {
                    if (startupResolved || loadError != null) return
                    view.postVisualStateCallback(pageRevision, object : WebView.VisualStateCallback() {
                        override fun onComplete(requestId: Long) {
                            if (webView !== view || pageRevision != requestId || loadError != null) return
                            hasSuccessfulPage = true
                            resolveStartup()
                        }
                    })
                }
                browser.apply {
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.databaseEnabled = true
                    settings.cacheMode = marketplaceWebCacheMode(isOnline)
                    settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                    settings.allowFileAccess = false
                    settings.allowContentAccess = true
                    settings.javaScriptCanOpenWindowsAutomatically = false
                    settings.setSupportMultipleWindows(false)
                    settings.mediaPlaybackRequiresUserGesture = true
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        settings.safeBrowsingEnabled = true
                    }
                    CookieManager.getInstance().setAcceptCookie(true)
                    CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
                    isSaveEnabled = true
                    isFocusableInTouchMode = true

                    webViewClient = object : WebViewClient() {
                        override fun shouldOverrideUrlLoading(
                            view: WebView,
                            request: WebResourceRequest
                        ): Boolean {
                            val target = request.url.toString()
                            if (isTrustedSokoHaiUrl(target)) return false
                            if (request.isForMainFrame) openSafeExternalUrl(viewContext, target, onOpenExternalLink)
                            return true
                        }

                        override fun onPageStarted(view: WebView, url: String?, favicon: android.graphics.Bitmap?) {
                            if (webView !== view) return
                            super.onPageStarted(view, url, favicon)
                            pageRevision++
                            pageLoaded = false
                            bridge.clearPage()
                            clearPageRecipients()
                            if (url != null && !isTrustedSokoHaiUrl(url)) {
                                view.stopLoading()
                                loadError = "Kiungo hiki hakiruhusiwi ndani ya SokoHai."
                                isLoading = false
                                resolveStartup()
                                return
                            }
                            loadError = null
                            isLoading = true
                            progress = 0
                            onStartupProgress(0)
                            canGoBack = view.canGoBack()
                        }

                        override fun onPageCommitVisible(view: WebView, url: String?) {
                            if (webView === view && !hasEarlyHandoff && loadError == null &&
                                url != null && isTrustedSokoHaiUrl(url)
                            ) view.evaluateJavascript(WEB_STARTUP_HANDOFF, null)
                        }

                        override fun onPageFinished(view: WebView, url: String?) {
                            if (webView !== view || loadError != null || url == null ||
                                !isTrustedSokoHaiUrl(url) || view.url != url
                            ) return
                            super.onPageFinished(view, url)
                            pageLoaded = true
                            hasSuccessfulPage = true
                            isLoading = false
                            progress = 100
                            onStartupProgress(100)
                            if (!startupResolved) {
                                val finishedRevision = pageRevision
                                view.evaluateJavascript(WEB_STARTUP_HANDOFF) {
                                    if (webView === view && finishedRevision == pageRevision) awaitFirstFrame(view)
                                }
                            }
                            canGoBack = view.canGoBack()
                            CookieManager.getInstance().flush()
                        }

                        override fun onReceivedError(
                            view: WebView,
                            request: WebResourceRequest,
                            error: WebResourceError
                        ) {
                            if (webView !== view) return
                            super.onReceivedError(view, request, error)
                            if (request.isForMainFrame) {
                                pageLoaded = false
                                isLoading = false
                                loadError = if (!isOnline) {
                                    "Hakuna muunganisho wa intaneti. Angalia mtandao kisha ujaribu tena."
                                } else {
                                    "Ukurasa haukupatikana kwa sasa. Tafadhali jaribu tena."
                                }
                                resolveStartup()
                            }
                        }

                        override fun onReceivedHttpError(
                            view: WebView,
                            request: WebResourceRequest,
                            errorResponse: android.webkit.WebResourceResponse
                        ) {
                            if (webView !== view) return
                            super.onReceivedHttpError(view, request, errorResponse)
                            if (request.isForMainFrame && errorResponse.statusCode >= 500) {
                                isLoading = false
                                loadError = "Huduma haipatikani kwa sasa (${errorResponse.statusCode}). Jaribu tena."
                                resolveStartup()
                            }
                        }

                        override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
                            handler.cancel()
                            if (webView !== view) return
                            isLoading = false
                            loadError = "Muunganisho salama haukuweza kuthibitishwa. Taarifa zako zinalindwa."
                            resolveStartup()
                        }

                        override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
                            if (webView === view) {
                                webView = null
                                bridge.detach(view)
                                clearPageRecipients(rendererAlive = false)
                                rendererLost = true // Remove the AndroidView; onRelease destroys it.
                                pageLoaded = false
                                hasSuccessfulPage = false
                                isLoading = false
                                canGoBack = false
                                loadError = "Ukurasa ulifungwa baada ya hitilafu. Gusa Jaribu tena."
                                resolveStartup()
                            }
                            return true
                        }
                    }

                    webChromeClient = object : WebChromeClient() {
                        override fun onProgressChanged(view: WebView, newProgress: Int) {
                            if (webView !== view) return
                            progress = newProgress
                            onStartupProgress(newProgress)
                            isLoading = newProgress < 100 && loadError == null
                        }

                        override fun onPermissionRequest(request: PermissionRequest) {
                            if (webView !== browser) return
                            if (!isTrustedSokoHaiOrigin(request.origin) || !isTrustedSokoHaiUrl(url.orEmpty())) {
                                request.deny()
                                return
                            }
                            val requested = request.resources.toSet()
                            val androidPermissions = buildList {
                                if (PermissionRequest.RESOURCE_VIDEO_CAPTURE in requested) add(Manifest.permission.CAMERA)
                                if (PermissionRequest.RESOURCE_AUDIO_CAPTURE in requested) add(Manifest.permission.RECORD_AUDIO)
                            }
                            val allowedResources = requested.filter {
                                it == PermissionRequest.RESOURCE_VIDEO_CAPTURE ||
                                    it == PermissionRequest.RESOURCE_AUDIO_CAPTURE
                            }.toTypedArray()
                            if (androidPermissions.isEmpty() || allowedResources.isEmpty()) {
                                request.deny()
                                return
                            }
                            if (pendingMediaRequest != null) {
                                request.deny()
                                return
                            }
                            pendingMediaRequest = request
                            val permissionReason = when {
                                Manifest.permission.CAMERA in androidPermissions && Manifest.permission.RECORD_AUDIO in androidPermissions ->
                                    "SokoHai inahitaji kamera na kipaza sauti kwa video call uliyoanzisha."
                                Manifest.permission.CAMERA in androidPermissions ->
                                    "SokoHai inahitaji kamera kwa kipengele hiki cha video."
                                else -> "SokoHai inahitaji kipaza sauti ili kuunganisha simu ya sauti uliyoanzisha."
                            }
                            askRuntimePermissions(request, androidPermissions, permissionReason) { results ->
                                if (pendingMediaRequest !== request) return@askRuntimePermissions
                                pendingMediaRequest = null
                                val granted = allowedResources.filter { resource ->
                                    val permission = when (resource) {
                                        PermissionRequest.RESOURCE_VIDEO_CAPTURE -> Manifest.permission.CAMERA
                                        PermissionRequest.RESOURCE_AUDIO_CAPTURE -> Manifest.permission.RECORD_AUDIO
                                        else -> ""
                                    }
                                    permission.isNotEmpty() &&
                                        (results[permission] == true || ContextCompat.checkSelfPermission(
                                            viewContext,
                                            permission
                                        ) == PackageManager.PERMISSION_GRANTED)
                                }.toTypedArray()
                                if (granted.isNotEmpty()) request.grant(granted) else request.deny()
                            }
                        }

                        override fun onPermissionRequestCanceled(request: PermissionRequest) {
                            if (pendingMediaRequest === request) {
                                pendingMediaRequest = null
                                cancelRuntimePermission(request)
                            }
                        }

                        override fun onGeolocationPermissionsShowPrompt(
                            origin: String,
                            callback: GeolocationPermissions.Callback
                        ) {
                            if (webView !== browser) return
                            if (!isTrustedSokoHaiOrigin(origin.toUri()) ||
                                !isTrustedSokoHaiUrl(url.orEmpty()) || pendingGeoCallback != null
                            ) {
                                callback.invoke(origin, false, false)
                                return
                            }
                            pendingGeoCallback = callback
                            pendingGeoOrigin = origin
                            askRuntimePermissions(
                                callback,
                                listOf(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION),
                                "SokoHai inahitaji eneo lako ili kuonyesha matokeo na ramani zilizo karibu nawe."
                            ) { results ->
                                if (pendingGeoCallback !== callback || pendingGeoOrigin != origin) return@askRuntimePermissions
                                pendingGeoCallback = null
                                pendingGeoOrigin = null
                                val granted = results[Manifest.permission.ACCESS_COARSE_LOCATION] == true ||
                                    results[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
                                    ContextCompat.checkSelfPermission(
                                        viewContext,
                                        Manifest.permission.ACCESS_COARSE_LOCATION
                                    ) == PackageManager.PERMISSION_GRANTED ||
                                    ContextCompat.checkSelfPermission(
                                        viewContext,
                                        Manifest.permission.ACCESS_FINE_LOCATION
                                    ) == PackageManager.PERMISSION_GRANTED
                                callback.invoke(origin, granted, false)
                            }
                        }

                        override fun onGeolocationPermissionsHidePrompt() {
                            if (webView !== browser) return
                            val callback = pendingGeoCallback
                            pendingGeoCallback = null
                            pendingGeoOrigin = null
                            if (callback != null) cancelRuntimePermission(callback)
                        }

                        override fun onShowFileChooser(
                            view: WebView,
                            filePathCallback: ValueCallback<Array<Uri>>,
                            fileChooserParams: FileChooserParams
                        ): Boolean {
                            if (webView !== view) return false
                            if (!isTrustedSokoHaiUrl(view.url.orEmpty()) ||
                                !fileResult.begin { uris -> filePathCallback.onReceiveValue(uris) }
                            ) {
                                filePathCallback.onReceiveValue(null)
                                return true
                            }
                            val mimeTypes = fileChooserParams.acceptTypes
                                .flatMap { it.split(',') }
                                .map { it.trim() }
                                .filter { it.contains('/') && !it.contains("..") }
                                .distinct()
                                .ifEmpty { listOf("*/*") }
                                .toTypedArray()
                            val multiple = fileChooserParams.mode == FileChooserParams.MODE_OPEN_MULTIPLE
                            val capture = !multiple && fileChooserParams.isCaptureEnabled &&
                                mimeTypes.any { it.equals("image/*", true) || it.equals("image/jpeg", true) }
                            if (capture) {
                                askRuntimePermissions(
                                    fileResult, listOf(Manifest.permission.CAMERA),
                                    "Ruhusu kamera kupiga picha. Usiporuhusu, unaweza kuchagua picha iliyopo."
                                ) { granted ->
                                    if (!fileResult.hasRecipient) return@askRuntimePermissions
                                    if (granted[Manifest.permission.CAMERA] == true) launchPhoto(mimeTypes)
                                    else launchDocument(mimeTypes, multiple = false)
                                }
                            } else {
                                launchDocument(mimeTypes, multiple)
                            }
                            return true
                        }

                        override fun onCreateWindow(
                            view: WebView?,
                            isDialog: Boolean,
                            isUserGesture: Boolean,
                            resultMsg: Message?
                        ): Boolean = false
                    }

                    if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT) &&
                        WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)
                    ) {
                        val origins = setOf(startupOrigin)
                        WebViewCompat.addWebMessageListener(this, STARTUP_CHANNEL, origins) { view, message, origin, mainFrame, _ ->
                            if (view === webView && mainFrame && isTrustedSokoHaiOrigin(origin) &&
                                message.data == "first-screen"
                            ) awaitFirstFrame(view)
                        }
                        WebViewCompat.addDocumentStartJavaScript(this, WEB_STARTUP_HANDOFF, origins)
                    }
                    bridge.install(this)
                    webView = this
                    loadUrl(requestedUrl?.takeIf(::isTrustedSokoHaiUrl) ?: DEFAULT_MARKETPLACE_URL)
                }
            },
            onRelease = { view ->
                if (webView === view) {
                    webView = null
                    bridge.detach(view)
                    clearPageRecipients()
                    view.stopLoading()
                }
                (view.parent as? ViewGroup)?.removeView(view)
                view.destroy()
            }
        )

        if (loadError != null) {
            if (showCompactNetworkNotice) {
                Surface(
                    modifier = Modifier.align(Alignment.TopCenter).fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp),
                    shape = MaterialTheme.shapes.medium,
                    color = MaterialTheme.colorScheme.errorContainer
                ) {
                    Row(
                        modifier = Modifier.heightIn(min = 44.dp).padding(start = 12.dp, end = 4.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            if (!isOnline) "Nje ya mtandao · maudhui yaliyohifadhiwa bado yanaonekana."
                            else "Ukurasa haupatikani. Jaribu tena.",
                            modifier = Modifier.weight(1f),
                            color = MaterialTheme.colorScheme.onErrorContainer,
                            style = MaterialTheme.typography.bodySmall,
                            maxLines = 1
                        )
                        if (isOnline) TextButton(onClick = {
                            loadError = null
                            isLoading = true
                            progress = 0
                            pageLoaded = false
                            if (rendererLost) rendererLost = false else webView?.reload()
                        }) { Text("Jaribu tena") }
                    }
                }
            } else {
                Column(
                    modifier = Modifier.align(Alignment.Center).padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Text("SokoHai", style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.primary)
                    Text(loadError.orEmpty(), style = MaterialTheme.typography.bodyMedium)
                    Button(onClick = {
                        loadError = null
                        isLoading = true
                        progress = 0
                        pageLoaded = false
                        if (rendererLost) rendererLost = false else webView?.reload()
                    }) { Text("Jaribu tena") }
                    if (!isOnline) Text("Mtandao haupatikani", color = MaterialTheme.colorScheme.error)
                }
            }
        } else if (!startupResolved && isLoading && progress < 100) {
            Column(
                modifier = Modifier.align(Alignment.TopCenter).padding(top = 16.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                CircularProgressIndicator()
                Text("Inafungua SokoHai…", modifier = Modifier.padding(top = 8.dp), style = MaterialTheme.typography.labelMedium)
            }
        }
    }
}

internal fun isTrustedSokoHaiOrigin(uri: Uri): Boolean =
    isTrustedSokoHaiUrl(uri.toString())

internal fun isTrustedSokoHaiUrl(rawUrl: String): Boolean =
    isTrustedMarketplaceUrl(rawUrl, BuildConfig.MARKETPLACE_URL, BuildConfig.DEBUG)

internal fun isTrustedMarketplaceUrl(rawUrl: String, configuredUrl: String, debug: Boolean): Boolean {
    val target = try { URI(rawUrl) } catch (_: Exception) { return false }
    val configured = try { URI(configuredUrl) } catch (_: Exception) { return false }
    val targetScheme = target.scheme?.lowercase() ?: return false
    val configuredScheme = configured.scheme?.lowercase() ?: return false
    val targetHost = target.host?.lowercase() ?: return false
    val configuredHost = configured.host?.lowercase() ?: return false
    if (!target.isAbsolute || !configured.isAbsolute || target.rawUserInfo != null || configured.rawUserInfo != null ||
        target.rawFragment != null || configured.rawFragment != null
    ) return false

    val targetPort = if (target.port >= 0) target.port else if (targetScheme == "https") 443 else 80
    val configuredPort = if (configured.port >= 0) configured.port else if (configuredScheme == "https") 443 else 80
    val configuredIsAllowed =
        (configuredScheme == "https" && configuredHost in setOf("sokohai.com", "www.sokohai.com") && configuredPort == 443) ||
            (debug && configuredScheme == "http" && configuredHost == "localhost" && configured.port in 1..65535)
    if (!configuredIsAllowed) return false

    val targetIsAllowed =
        (targetScheme == "https" && targetHost in setOf("sokohai.com", "www.sokohai.com") && targetPort == 443) ||
            // [ADMIN PORTAL 2026-12-24] The separate admin app lives on admin.sokohai.com and the
            // marketplace redirects there for admin mode. Navigation may enter it from the
            // marketplace WebView, but the native bridge stays sokohai.com-only
            // (SokoHaiWebBridge.ALLOWED_ORIGINS): the portal gets no native capabilities.
            (targetScheme == "https" && targetHost == "admin.sokohai.com" && targetPort == 443) ||
            (debug && targetScheme == "http" && targetHost == "localhost" && target.port in 1..65535)
    val sameHostOrAdminPortal = targetHost == configuredHost ||
        (targetHost == "admin.sokohai.com" &&
            (configuredHost == "sokohai.com" || configuredHost == "www.sokohai.com"))
    return targetIsAllowed && targetScheme == configuredScheme &&
        sameHostOrAdminPortal && targetPort == configuredPort
}

private fun openSafeExternalUrl(context: Context, rawUrl: String, onOpen: (String) -> Unit) {
    val uri = try { rawUrl.toUri() } catch (_: Exception) { return }
    if (isTrustedSokoHaiOrigin(uri)) return
    val scheme = uri.scheme?.lowercase() ?: return
    if (scheme !in setOf("https", "http", "mailto", "tel") || uri.userInfo != null) return
    try {
        context.startActivity(Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE))
        onOpen(rawUrl)
    } catch (_: ActivityNotFoundException) {
        // No installed handler for this external scheme; keep the app on the trusted page.
    } catch (_: SecurityException) {
        // External handlers may be unavailable under profile/device policy.
    }
}

private fun isNetworkAvailable(context: Context): Boolean {
    val manager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return false
    val network = manager.activeNetwork ?: return false
    val capabilities = manager.getNetworkCapabilities(network) ?: return false
    val hasInternet = capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    val isValidated = capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    return hasInternet && isValidated
}
