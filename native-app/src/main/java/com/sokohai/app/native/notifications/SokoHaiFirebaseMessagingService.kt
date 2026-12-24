package com.sokohai.app.mobile.notifications

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager as SystemNotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import androidx.core.graphics.toColorInt
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.functions.FirebaseFunctions
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.sokohai.app.R
import com.sokohai.app.mobile.ui.screens.MainActivity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await

/**
 * Firebase Cloud Messaging for the hybrid app.  [CALLS/PUSH 2026-12-12]
 *
 * Server payloads (functions/push.js):
 *  - incoming_call  : DATA-ONLY, high priority, so this service always runs (foreground, background,
 *                     app closed) and can show Accept/Decline + full-screen UI. Never a system-drawn copy.
 *  - call_state     : DATA-ONLY; stops the ringing notification (answered/declined/cancelled/missed) and
 *                     posts a missed-call notification for "missed".
 *  - chat / orders / payments / alerts: notification+data with a per-item tag. Android draws them itself in
 *                     the background; in the foreground we draw the same tag here (one notification, no
 *                     duplicate when the server later re-sends for the same item).
 * Message text on the lock screen is always generic (no names, amounts or message content).
 */
class SokoHaiFirebaseMessagingService : FirebaseMessagingService() {

    private val TAG = "SokoHaiFCM"
    private val CHANNEL_ID = "sokohai_default"

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        getSharedPreferences("sokohai_push_state", MODE_PRIVATE).edit()
            .putString("latest_fcm_token", token).apply()
        // Hybrid app: the signed-in session lives in the WebView, which re-registers this token
        // (pushRegisterToken, platform=android) as soon as it receives this event.
        NativeBridgeEvents.emit(NativeBridgeEvent.PushToken(token))
        // Native sign-in (if used) registers directly as before.
        val uid = FirebaseAuth.getInstance().currentUser?.uid ?: return
        CoroutineScope(Dispatchers.IO).launch {
            try {
                FirebaseFunctions.getInstance("europe-west1").getHttpsCallable("pushRegisterToken")
                    .call(mapOf("token" to token, "platform" to "android", "ua" to (Build.MODEL ?: "Android").take(160)))
                    .await()
                getSharedPreferences("sokohai_push_state", MODE_PRIVATE).edit {
                    putString("owner_uid", uid)
                    putString("registered_fcm_token", token)
                }
            } catch (error: Exception) {
                Log.e(TAG, "FCM token registration failed; it will retry on next enable/refresh", error)
            }
        }
    }

    override fun onMessageReceived(remoteMessage: RemoteMessage) {
        super.onMessageReceived(remoteMessage)
        val data = remoteMessage.data
        val type = data["type"] ?: data["event"] ?: data["category"].orEmpty()
        val callId = data["callId"]

        when (type) {
            "incoming_call" -> {
                if (callId != null) {
                    val posted = CallNotifications.showIncoming(this, callId, isVideo = data["kind"] == "video")
                    Log.i(TAG, "incoming_call notification posted=$posted")
                }
                return
            }
            "call_state" -> {
                if (callId != null) {
                    CallNotifications.cancelIncoming(this, callId)
                    if (data["state"] == "missed") CallNotifications.showMissed(this, callId, isVideo = data["kind"] == "video")
                }
                return
            }
        }

        val notification = remoteMessage.notification
        if (notification == null && data.isEmpty()) return
        val isChat = type.contains("chat", ignoreCase = true) || type.contains("message", ignoreCase = true)
        val body = when {
            isChat -> "Una ujumbe mpya. Fungua SokoHai kuusoma."
            else -> "Una taarifa mpya. Fungua SokoHai kuendelea."
        }
        sendNotification(notification?.tag ?: dedupeTag(data), body, data)
    }

    private fun dedupeTag(data: Map<String, String>): String =
        data["conversationId"]?.let { "skh-chat-$it" }
            ?: data["notifId"]?.let { "skh-notif-$it" }
            ?: "skh-${data["category"] ?: "notice"}"

    private fun sendNotification(tag: String, body: String, data: Map<String, String>) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return

        val safeData = data.filterKeys { it in setOf("type", "event", "category", "conversationId", "otherUserId", "notifId") }
        val intent = Intent(this, MainActivity::class.java).apply {
            safeData.forEach { (key, value) -> putExtra(key, value) }
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        val pendingIntent = PendingIntent.getActivity(
            this, tag.hashCode(), intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        createDefaultChannel()
        val notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("SokoHai")
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setColor(getColor(R.color.notification_color))
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setContentIntent(pendingIntent)
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .build()
        try {
            // Tag + id 0 = the same slot Android uses for the server's tag, so no duplicate.
            NotificationManagerCompat.from(this).notify(tag, 0, notification)
        } catch (error: SecurityException) {
            Log.w(TAG, "Notification permission revoked while posting", error)
        }
    }

    private fun createDefaultChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(CHANNEL_ID, "SokoHai Notifications", SystemNotificationManager.IMPORTANCE_DEFAULT).apply {
                description = "Ujumbe, oda, malipo na taarifa za akaunti"
                enableLights(true)
                lightColor = "#0F7A5C".toColorInt()
                enableVibration(true)
                vibrationPattern = longArrayOf(0, 250, 150, 250)
                lockscreenVisibility = Notification.VISIBILITY_PRIVATE
            }
            (getSystemService(Context.NOTIFICATION_SERVICE) as SystemNotificationManager).createNotificationChannel(channel)
        }
    }
}
