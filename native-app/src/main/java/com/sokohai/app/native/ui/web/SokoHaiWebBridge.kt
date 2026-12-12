package com.sokohai.app.mobile.ui.web

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import android.webkit.WebView
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.google.firebase.messaging.FirebaseMessaging
import com.sokohai.app.mobile.notifications.CallForegroundService
import com.sokohai.app.mobile.notifications.CallNotifications
import org.json.JSONObject

/**
 * [CALLS/PUSH 2026-12-12] Narrow, origin-locked web <-> native channel for the hybrid app.
 *
 * Uses androidx.webkit addWebMessageListener (NOT addJavascriptInterface): the `SokoHaiNative` object is
 * injected ONLY into main-frame documents whose origin is exactly https://sokohai.com or
 * https://www.sokohai.com; every message is re-checked here. The page can only:
 *   hello                    -> capabilities + notification permission state
 *   push:token               -> this device's FCM token (the web session registers it with its own auth)
 *   push:request-permission  -> Android 13+ POST_NOTIFICATIONS prompt (user-initiated in the web UI)
 *   push:open-settings       -> app notification settings (permission permanently denied / channel off)
 *   call:state active|ended  -> start/stop the ongoing-call foreground service
 * Nothing else is reachable: no file, account, contacts or arbitrary intent access.
 */
class SokoHaiWebBridge(
    private val context: Context,
    private val requestNotificationPermission: (onResult: (Boolean) -> Unit) -> Unit
) {
    private var replyProxy: JavaScriptReplyProxy? = null
    private val prefs = context.getSharedPreferences("sokohai_bridge", Context.MODE_PRIVATE)

    @SuppressLint("RequiresFeature")
    fun install(webView: WebView): Boolean {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            Log.w(TAG, "WebView too old for WEB_MESSAGE_LISTENER; native push/call bridge unavailable")
            return false
        }
        WebViewCompat.addWebMessageListener(webView, OBJECT_NAME, ALLOWED_ORIGINS) { _, message, sourceOrigin, isMainFrame, proxy ->
            if (!isMainFrame || !isAllowed(sourceOrigin)) return@addWebMessageListener
            replyProxy = proxy
            handle(message, proxy)
        }
        return true
    }

    private fun isAllowed(origin: Uri): Boolean =
        origin.scheme == "https" && origin.host in setOf("sokohai.com", "www.sokohai.com") &&
            (origin.port == -1 || origin.port == 443)

    private fun handle(message: WebMessageCompat, proxy: JavaScriptReplyProxy) {
        val raw = message.data ?: return
        if (raw.length > 2_000) return
        val json = try { JSONObject(raw) } catch (_: Exception) { return }
        when (json.optString("type")) {
            "hello" -> reply(proxy, JSONObject()
                .put("type", "hello").put("v", 1)
                .put("permission", notificationPermission())
                .put("fullScreenCalls", CallNotifications.canUseFullScreenIntent(context)))
            "push:token" -> sendToken(proxy)
            "push:request-permission" -> requestNotificationPermission { granted ->
                prefs.edit().putBoolean(KEY_ASKED, true).apply()
                reply(proxy, JSONObject().put("type", "push:permission").put("permission", if (granted) "granted" else notificationPermission()))
                if (granted) sendToken(proxy)
            }
            "push:open-settings" -> openNotificationSettings()
            "call:state" -> when (json.optString("state")) {
                "active" -> CallForegroundService.start(context, isVideo = json.optString("kind") == "video")
                "ended" -> CallForegroundService.stop(context)
            }
        }
    }

    /** granted | default (never asked) | denied (may ask again) | blocked (permanently denied / app notifications off) */
    fun notificationPermission(): String {
        val enabled = NotificationManagerCompat.from(context).areNotificationsEnabled()
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return if (enabled) "granted" else "blocked"
        val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        if (granted) return if (enabled) "granted" else "blocked"
        if (!prefs.getBoolean(KEY_ASKED, false)) return "default"
        val activity = context as? Activity
        val canAskAgain = activity != null && ActivityCompat.shouldShowRequestPermissionRationale(activity, Manifest.permission.POST_NOTIFICATIONS)
        return if (canAskAgain) "denied" else "blocked"
    }

    private fun sendToken(proxy: JavaScriptReplyProxy) {
        if (notificationPermission() != "granted") {
            reply(proxy, JSONObject().put("type", "push:token").put("token", JSONObject.NULL).put("permission", notificationPermission()))
            return
        }
        FirebaseMessaging.getInstance().token
            .addOnSuccessListener { token -> reply(proxy, JSONObject().put("type", "push:token").put("token", token).put("permission", "granted")) }
            .addOnFailureListener { error ->
                Log.w(TAG, "FCM token unavailable", error)
                reply(proxy, JSONObject().put("type", "push:token").put("token", JSONObject.NULL).put("error", "token_unavailable"))
            }
    }

    /** Native-originated events (token rotation, hang-up from the ongoing-call notification). */
    fun post(json: JSONObject) {
        replyProxy?.let { reply(it, json) }
    }

    private fun reply(proxy: JavaScriptReplyProxy, json: JSONObject) {
        try { proxy.postMessage(json.toString()) } catch (error: Exception) { Log.w(TAG, "bridge reply failed", error) }
    }

    private fun openNotificationSettings() {
        val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
        } else {
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))
        }
        try {
            context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (error: Exception) {
            Log.w(TAG, "Cannot open notification settings", error)
        }
    }

    companion object {
        private const val TAG = "SokoHaiBridge"
        private const val OBJECT_NAME = "SokoHaiNative"
        private const val KEY_ASKED = "notification_permission_asked"
        private val ALLOWED_ORIGINS = setOf("https://sokohai.com", "https://www.sokohai.com")
    }
}
