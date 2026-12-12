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
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.core.app.ActivityCompat
import android.app.Activity
import android.provider.Settings
import com.sokohai.app.mobile.notifications.NativeBridgeEvent
import com.sokohai.app.mobile.notifications.NativeBridgeEvents
import org.json.JSONObject
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner

private const val DEFAULT_MARKETPLACE_URL = "https://sokohai.com/index.html?source=android-hybrid"

/**
 * Live SokoHai marketplace hosted inside the native Compose application.
 * No addJavascriptInterface is exposed. A narrow origin-locked message channel (SokoHaiWebBridge) handles
 * push-token registration and ongoing-call state only. Web-to-native media permissions are granted only
 * for trusted HTTPS SokoHai origins and only after Android runtime permission succeeds.
 */
@Composable
fun WebMarketplaceScreen(
    requestedUrl: String?,
    onOpenExternalLink: (String) -> Unit = {}
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    var webView by remember { mutableStateOf<WebView?>(null) }
    var canGoBack by remember { mutableStateOf(false) }
    var isLoading by remember { mutableStateOf(true) }
    var loadError by remember { mutableStateOf<String?>(null) }
    var progress by remember { mutableIntStateOf(0) }
    var isOnline by remember { mutableStateOf(isNetworkAvailable(context)) }
    var pageLoaded by remember { mutableStateOf(false) }
    var pendingFileCallback by remember { mutableStateOf<ValueCallback<Array<Uri>>?>(null) }
    var pendingMediaRequest by remember { mutableStateOf<PermissionRequest?>(null) }
    var pendingGeoCallback by remember { mutableStateOf<GeolocationPermissions.Callback?>(null) }
    var pendingGeoOrigin by remember { mutableStateOf<String?>(null) }
    var pendingRuntimeResult by remember { mutableStateOf<((Map<String, Boolean>) -> Unit)?>(null) }
    var permissionExplanation by remember { mutableStateOf<String?>(null) }
    var pendingPermissions by remember { mutableStateOf<List<String>>(emptyList()) }
    // [PERMISSIONS 2026-12-12] permanently denied -> explain and offer the app's Settings page.
    var settingsHint by remember { mutableStateOf<String?>(null) }
    var pendingNotificationResult by remember { mutableStateOf<((Boolean) -> Unit)?>(null) }
    val notificationPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        val callback = pendingNotificationResult
        pendingNotificationResult = null
        callback?.invoke(granted)
    }
    val bridge = remember(context) {
        SokoHaiWebBridge(context) { onResult ->
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
            ) {
                onResult(true)
            } else {
                pendingNotificationResult?.invoke(false)
                pendingNotificationResult = onResult
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }
    LaunchedEffect(bridge) {
        NativeBridgeEvents.flow.collect { event ->
            when (event) {
                is NativeBridgeEvent.PushToken -> bridge.post(JSONObject().put("type", "push:token").put("token", event.token).put("rotated", true))
                NativeBridgeEvent.HangUpCall -> bridge.post(JSONObject().put("type", "call:hangup"))
            }
        }
    }

    val runtimePermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { result ->
        val callback = pendingRuntimeResult
        pendingRuntimeResult = null
        callback?.invoke(result)
        val activity = context as? Activity
        val permanentlyDenied = result.filterValues { !it }.keys.filter { permission ->
            activity != null && !ActivityCompat.shouldShowRequestPermissionRationale(activity, permission)
        }
        if (permanentlyDenied.isNotEmpty()) {
            settingsHint = when {
                permanentlyDenied.any { it == Manifest.permission.RECORD_AUDIO || it == Manifest.permission.CAMERA } ->
                    "Ruhusa ya kipaza sauti/kamera imezuiwa. Ili kupiga au kupokea simu, iwashe kwenye Mipangilio > Ruhusa."
                else -> "Ruhusa ya eneo imezuiwa. Unaweza kuiwasha kwenye Mipangilio > Ruhusa."
            }
        }
    }
    val singleDocumentLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri ->
        pendingFileCallback?.onReceiveValue(uri?.let { arrayOf(it) })
        pendingFileCallback = null
    }
    val multipleDocumentLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments()
    ) { uris ->
        pendingFileCallback?.onReceiveValue(uris.takeIf { it.isNotEmpty() }?.toTypedArray())
        pendingFileCallback = null
    }

    fun askRuntimePermissions(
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
        pendingRuntimeResult?.invoke(emptyMap())
        pendingRuntimeResult = onResult
        pendingPermissions = missing
        permissionExplanation = explanation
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
                val isValidated = Build.VERSION.SDK_INT < Build.VERSION_CODES.M ||
                    capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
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
            when (event) {
                Lifecycle.Event.ON_RESUME -> currentWebView?.onResume()
                Lifecycle.Event.ON_PAUSE -> currentWebView?.onPause()
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    DisposableEffect(Unit) {
        onDispose {
            pendingMediaRequest?.deny()
            pendingMediaRequest = null
            pendingGeoCallback?.invoke(pendingGeoOrigin.orEmpty(), false, false)
            pendingGeoCallback = null
            pendingGeoOrigin = null
            pendingFileCallback?.onReceiveValue(null)
            pendingFileCallback = null
            pendingRuntimeResult?.invoke(emptyMap())
            pendingRuntimeResult = null
            permissionExplanation = null
            pendingPermissions = emptyList()
            webView?.stopLoading()
            webView?.webChromeClient = null
            webView?.destroy()
            webView = null
        }
    }

    LaunchedEffect(requestedUrl, webView) {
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

    Box(Modifier.fillMaxSize()) {
        if (permissionExplanation != null) {
            AlertDialog(
                onDismissRequest = {
                    permissionExplanation = null
                    pendingRuntimeResult?.invoke(emptyMap())
                    pendingRuntimeResult = null
                    pendingPermissions = emptyList()
                    pendingMediaRequest?.deny()
                    pendingMediaRequest = null
                },
                title = { Text("Ruhusa ya SokoHai") },
                text = { Text(permissionExplanation.orEmpty()) },
                confirmButton = {
                    Button(onClick = {
                        val requested = pendingPermissions.toTypedArray()
                        permissionExplanation = null
                        pendingPermissions = emptyList()
                        if (requested.isNotEmpty()) runtimePermissionLauncher.launch(requested)
                    }) { Text("Endelea") }
                },
                dismissButton = {
                    Button(onClick = {
                        permissionExplanation = null
                        pendingPermissions = emptyList()
                        pendingRuntimeResult?.invoke(emptyMap())
                        pendingRuntimeResult = null
                        pendingMediaRequest?.deny()
                        pendingMediaRequest = null
                    }) { Text("Sio sasa") }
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
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { viewContext ->
                WebView(viewContext).apply {
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.databaseEnabled = true
                    settings.cacheMode = WebSettings.LOAD_DEFAULT
                    settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                    settings.allowFileAccess = false
                    settings.allowContentAccess = true
                    settings.javaScriptCanOpenWindowsAutomatically = false
                    settings.setSupportMultipleWindows(false)
                    settings.mediaPlaybackRequiresUserGesture = true
                    settings.safeBrowsingEnabled = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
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
                            super.onPageStarted(view, url, favicon)
                            pageLoaded = false
                            if (url != null && !isTrustedSokoHaiUrl(url)) {
                                view.stopLoading()
                                loadError = "Kiungo hiki hakiruhusiwi ndani ya SokoHai."
                                isLoading = false
                                return
                            }
                            pendingMediaRequest?.deny()
                            pendingMediaRequest = null
                            pendingGeoCallback?.invoke(pendingGeoOrigin.orEmpty(), false, false)
                            pendingGeoCallback = null
                            pendingGeoOrigin = null
                            pendingFileCallback?.onReceiveValue(null)
                            pendingFileCallback = null
                            loadError = null
                            isLoading = true
                            canGoBack = view.canGoBack()
                        }

                        override fun onPageFinished(view: WebView, url: String?) {
                            super.onPageFinished(view, url)
                            pageLoaded = true
                            isLoading = false
                            progress = 100
                            canGoBack = view.canGoBack()
                            CookieManager.getInstance().flush()
                        }

                        override fun onReceivedError(
                            view: WebView,
                            request: WebResourceRequest,
                            error: WebResourceError
                        ) {
                            super.onReceivedError(view, request, error)
                            if (request.isForMainFrame) {
                                pageLoaded = false
                                isLoading = false
                                loadError = if (!isOnline) {
                                    "Hakuna muunganisho wa intaneti. Angalia mtandao kisha ujaribu tena."
                                } else {
                                    "Ukurasa haukupatikana kwa sasa. Tafadhali jaribu tena."
                                }
                            }
                        }

                        override fun onReceivedHttpError(
                            view: WebView,
                            request: WebResourceRequest,
                            errorResponse: android.webkit.WebResourceResponse
                        ) {
                            super.onReceivedHttpError(view, request, errorResponse)
                            if (request.isForMainFrame && errorResponse.statusCode >= 500) {
                                isLoading = false
                                loadError = "Huduma haipatikani kwa sasa (${errorResponse.statusCode}). Jaribu tena."
                            }
                        }

                        override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
                            handler.cancel()
                            isLoading = false
                            loadError = "Muunganisho salama haukuweza kuthibitishwa. Taarifa zako zinalindwa."
                        }

                        override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
                            isLoading = false
                            loadError = "Ukurasa ulianza upya baada ya hitilafu. Gusa Jaribu tena."
                            canGoBack = false
                            return true
                        }
                    }

                    webChromeClient = object : WebChromeClient() {
                        override fun onProgressChanged(view: WebView, newProgress: Int) {
                            progress = newProgress
                            isLoading = newProgress < 100 && loadError == null
                        }

                        override fun onPermissionRequest(request: PermissionRequest) {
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
                            pendingMediaRequest?.deny()
                            pendingMediaRequest = request
                            val permissionReason = when {
                                Manifest.permission.CAMERA in androidPermissions && Manifest.permission.RECORD_AUDIO in androidPermissions ->
                                    "SokoHai inahitaji kamera na kipaza sauti kwa video call uliyoanzisha."
                                Manifest.permission.CAMERA in androidPermissions ->
                                    "SokoHai inahitaji kamera kwa kipengele hiki cha video."
                                else -> "SokoHai inahitaji kipaza sauti ili kuunganisha simu ya sauti uliyoanzisha."
                            }
                            askRuntimePermissions(androidPermissions, permissionReason) { results ->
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
                            if (pendingMediaRequest === request) pendingMediaRequest = null
                        }

                        override fun onGeolocationPermissionsShowPrompt(
                            origin: String,
                            callback: GeolocationPermissions.Callback
                        ) {
                            if (!isTrustedSokoHaiOrigin(Uri.parse(origin))) {
                                callback.invoke(origin, false, false)
                                return
                            }
                            pendingGeoCallback?.invoke(pendingGeoOrigin.orEmpty(), false, false)
                            pendingGeoCallback = callback
                            pendingGeoOrigin = origin
                            askRuntimePermissions(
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
                            pendingGeoCallback?.invoke(pendingGeoOrigin.orEmpty(), false, false)
                            pendingGeoCallback = null
                            pendingGeoOrigin = null
                        }

                        override fun onShowFileChooser(
                            view: WebView,
                            filePathCallback: ValueCallback<Array<Uri>>,
                            fileChooserParams: FileChooserParams
                        ): Boolean {
                            if (!isTrustedSokoHaiUrl(view.url.orEmpty())) {
                                filePathCallback.onReceiveValue(null)
                                return false
                            }
                            pendingFileCallback?.onReceiveValue(null)
                            pendingFileCallback = filePathCallback
                            val mimeTypes = fileChooserParams.acceptTypes
                                .flatMap { it.split(',') }
                                .map { it.trim() }
                                .filter { it.contains('/') && !it.contains("..") }
                                .distinct()
                                .ifEmpty { listOf("*/*") }
                                .toTypedArray()
                            if (fileChooserParams.mode == FileChooserParams.MODE_OPEN_MULTIPLE) {
                                multipleDocumentLauncher.launch(mimeTypes)
                            } else {
                                singleDocumentLauncher.launch(mimeTypes)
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

                    bridge.install(this)
                    webView = this
                    loadUrl(requestedUrl?.takeIf(::isTrustedSokoHaiUrl) ?: DEFAULT_MARKETPLACE_URL)
                }
            },
            update = { view ->
                if (view.url.isNullOrBlank()) {
                    view.loadUrl(requestedUrl?.takeIf(::isTrustedSokoHaiUrl) ?: DEFAULT_MARKETPLACE_URL)
                }
                webView = view
            }
        )

        if (loadError != null) {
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
                    webView?.reload() ?: webView?.loadUrl(DEFAULT_MARKETPLACE_URL)
                }) { Text("Jaribu tena") }
                if (!isOnline) Text("Mtandao haupatikani", color = MaterialTheme.colorScheme.error)
            }
        } else if (isLoading && progress < 100) {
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
    uri.scheme.equals("https", ignoreCase = true) &&
        uri.host?.lowercase() in setOf("sokohai.com", "www.sokohai.com") &&
        (uri.port == -1 || uri.port == 443) && uri.userInfo == null

internal fun isTrustedSokoHaiUrl(rawUrl: String): Boolean = try {
    isTrustedSokoHaiOrigin(Uri.parse(rawUrl))
} catch (_: Exception) {
    false
}

private fun openSafeExternalUrl(context: Context, rawUrl: String, onOpen: (String) -> Unit) {
    val uri = try { Uri.parse(rawUrl) } catch (_: Exception) { return }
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
    val isValidated = Build.VERSION.SDK_INT < Build.VERSION_CODES.M ||
        capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    return hasInternet && isValidated
}
