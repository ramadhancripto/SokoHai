package com.sokohai.app.mobile.notifications

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager as SystemNotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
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
 * Firebase Cloud Messaging service for handling push notifications.
 * Handles foreground, background, and terminated app states.
 */
class SokoHaiFirebaseMessagingService : FirebaseMessagingService() {

    private val TAG = "SokoHaiFCM"
    private val CHANNEL_ID = "sokohai_default"

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        val uid = FirebaseAuth.getInstance().currentUser?.uid ?: return
        CoroutineScope(Dispatchers.IO).launch {
            try {
                FirebaseFunctions.getInstance("europe-west1").getHttpsCallable("pushRegisterToken")
                    .call(mapOf("token" to token, "platform" to "android", "ua" to (Build.MODEL ?: "Android").take(160)))
                    .await()
                getSharedPreferences("sokohai_push_state", MODE_PRIVATE).edit()
                    .putString("owner_uid", uid).putString("registered_fcm_token", token).apply()
            } catch (error: Exception) {
                Log.e(TAG, "FCM token registration failed; it will retry on next enable/refresh", error)
            }
        }
    }

    override fun onMessageReceived(remoteMessage: RemoteMessage) {
        super.onMessageReceived(remoteMessage)
        val data = remoteMessage.data
        val type = data["type"] ?: data["event"] ?: data["category"].orEmpty()
        val notification = remoteMessage.notification

        // Android displays notification payloads itself while backgrounded. Avoid posting a second copy.
        if (notification == null && data.isNotEmpty()) {
            val isCall = type.contains("call", ignoreCase = true) || data["callId"] != null
            val title = if (isCall) "Simu inayoingia — SokoHai" else "SokoHai"
            val body = when {
                isCall -> "Fungua SokoHai ili kupokea simu."
                type.contains("chat", ignoreCase = true) || type.contains("message", ignoreCase = true) -> "Una ujumbe mpya. Fungua SokoHai kuusoma."
                else -> "Una taarifa mpya. Fungua SokoHai kuendelea."
            }
            sendNotification(title, body, data, isCall)
        } else if (notification != null) {
            sendNotification(
                notification.title ?: "SokoHai",
                notification.body ?: "Una taarifa mpya.",
                data,
                false
            )
        }
    }

    private fun sendNotification(title: String, body: String, data: Map<String, String>, isCall: Boolean) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return

        val safeData = data.filterKeys { it in setOf("type", "event", "category", "conversationId", "otherUserId", "callId", "notifId") }
        val intent = Intent(this, MainActivity::class.java).apply {
            safeData.forEach { (key, value) -> putExtra(key, value) }
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        val requestCode = (safeData["callId"] ?: safeData["conversationId"] ?: safeData["notifId"] ?: typeKey(safeData)).hashCode()
        val pendingIntent = PendingIntent.getActivity(
            this,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val channelId = createNotificationChannel(isCall)
        val privateText = if (isCall) "Fungua SokoHai ili kupokea simu." else "Una taarifa mpya. Fungua SokoHai kuendelea."
        val notification = NotificationCompat.Builder(this, channelId)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(if (isCall) "Simu inayoingia — SokoHai" else "SokoHai")
            .setContentText(privateText)
            .setStyle(NotificationCompat.BigTextStyle().bigText(privateText))
            .setColor(getColor(R.color.notification_color))
            .setPriority(if (isCall) NotificationCompat.PRIORITY_HIGH else NotificationCompat.PRIORITY_DEFAULT)
            .setFullScreenIntent(if (isCall) pendingIntent else null, isCall)
            .setCategory(if (isCall) NotificationCompat.CATEGORY_CALL else NotificationCompat.CATEGORY_MESSAGE)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setContentIntent(pendingIntent)
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .build()

        NotificationManagerCompat.from(this).notify(requestCode, notification)
    }

    private fun typeKey(data: Map<String, String>): String = data["type"] ?: data["event"] ?: data["category"] ?: "notice"

    private fun createNotificationChannel(isCall: Boolean): String {
        val channelId = if (isCall) "sokohai_calls" else CHANNEL_ID
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                channelId,
                if (isCall) "SokoHai Calls" else "SokoHai Notifications",
                if (isCall) SystemNotificationManager.IMPORTANCE_HIGH else SystemNotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = if (isCall) "Incoming SokoHai call alerts" else "SokoHai account and message alerts"
                enableLights(true)
                lightColor = Color.parseColor("#0F7A5C")
                enableVibration(true)
                vibrationPattern = if (isCall) longArrayOf(0, 500, 300, 500, 300, 900) else longArrayOf(0, 250, 150, 250)
                lockscreenVisibility = Notification.VISIBILITY_PRIVATE
            }
            val manager = getSystemService(Context.NOTIFICATION_SERVICE) as SystemNotificationManager
            manager.createNotificationChannel(channel)
        }
        return channelId
    }
}