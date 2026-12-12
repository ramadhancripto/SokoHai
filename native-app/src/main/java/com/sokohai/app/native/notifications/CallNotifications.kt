package com.sokohai.app.mobile.notifications

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.Person
import androidx.core.content.ContextCompat
import com.sokohai.app.R
import com.sokohai.app.mobile.ui.screens.MainActivity

/**
 * [CALLS/PUSH 2026-12-12] Incoming / missed call notifications for the hybrid app.
 *
 * - Incoming: high-importance ringing channel, Accept + Decline actions, full-screen intent where
 *   Android allows it (Android 14+: NotificationManager.canUseFullScreenIntent()); CallStyle is only
 *   used together with a full-screen intent (Android rejects CallStyle without FSI / foreground service).
 * - Both actions open MainActivity with callId + callAction; the signed-in web session performs the
 *   answer/decline on calls/{callId} (the native layer has no web auth and never writes call docs).
 * - Auto-timeout after CALL_RING_MS so a stale call never keeps ringing.
 * - Lock screen shows only "Simu inayoingia" (VISIBILITY_PRIVATE + public version without the name).
 */
object CallNotifications {
    const val CHANNEL_INCOMING = "sokohai_incoming_calls"
    const val CHANNEL_MISSED = "sokohai_missed_calls"
    const val CHANNEL_ONGOING = "sokohai_ongoing_call"
    const val EXTRA_CALL_ID = "callId"
    const val EXTRA_CALL_ACTION = "callAction"
    const val ACTION_ACCEPT = "accept"
    const val ACTION_DECLINE = "decline"
    const val ACTION_OPEN = "open"
    private const val CALL_RING_MS = 60_000L
    private val SAFE_ID = Regex("^[A-Za-z0-9_-]{1,128}$")

    fun isValidCallId(id: String?): Boolean = id != null && SAFE_ID.matches(id)

    private fun tag(callId: String) = "skh-call-$callId"

    fun ensureChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        val ringtone = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
        val incoming = NotificationChannel(CHANNEL_INCOMING, "Simu zinazoingia", NotificationManager.IMPORTANCE_HIGH).apply {
            description = "Simu za sauti na video za SokoHai zinazoingia"
            setSound(ringtone, AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build())
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 800, 600, 800, 600, 800)
            lockscreenVisibility = Notification.VISIBILITY_PRIVATE
        }
        val missed = NotificationChannel(CHANNEL_MISSED, "Simu ulizokosa", NotificationManager.IMPORTANCE_DEFAULT).apply {
            description = "Simu za SokoHai ambazo hukupokea"
            lockscreenVisibility = Notification.VISIBILITY_PRIVATE
        }
        val ongoing = NotificationChannel(CHANNEL_ONGOING, "Simu inayoendelea", NotificationManager.IMPORTANCE_LOW).apply {
            description = "Huonyeshwa wakati simu ya SokoHai inaendelea"
            setSound(null, null)
            enableVibration(false)
        }
        manager.createNotificationChannels(listOf(incoming, missed, ongoing))
    }

    fun canPost(context: Context): Boolean =
        (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) &&
            NotificationManagerCompat.from(context).areNotificationsEnabled()

    fun canUseFullScreenIntent(context: Context): Boolean =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            context.getSystemService(NotificationManager::class.java)?.canUseFullScreenIntent() == true
        } else true

    private fun activityIntent(context: Context, callId: String, action: String, requestSalt: Int): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            putExtra(EXTRA_CALL_ID, callId)
            putExtra(EXTRA_CALL_ACTION, action)
            putExtra("type", "incoming_call")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        return PendingIntent.getActivity(
            context, (callId + action).hashCode() + requestSalt, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    /** @return true if a notification was posted. */
    fun showIncoming(context: Context, callId: String, isVideo: Boolean): Boolean {
        if (!isValidCallId(callId) || !canPost(context)) return false
        ensureChannels(context)
        val title = if (isVideo) "Simu ya video inayoingia" else "Simu ya sauti inayoingia"
        val text = "Mtumiaji wa SokoHai anakupigia"
        val open = activityIntent(context, callId, ACTION_OPEN, 0)
        val accept = activityIntent(context, callId, ACTION_ACCEPT, 1)
        val decline = activityIntent(context, callId, ACTION_DECLINE, 2)
        val fullScreen = canUseFullScreenIntent(context)

        val publicVersion = NotificationCompat.Builder(context, CHANNEL_INCOMING)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("SokoHai")
            .setContentText("Simu inayoingia")
            .build()

        val builder = NotificationCompat.Builder(context, CHANNEL_INCOMING)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(context.getColor(R.color.notification_color))
            .setContentTitle(title)
            .setContentText(text)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(publicVersion)
            .setContentIntent(open)
            .setOngoing(true)
            .setAutoCancel(true)
            .setTimeoutAfter(CALL_RING_MS)
            .setOnlyAlertOnce(false)

        if (fullScreen) {
            builder.setFullScreenIntent(open, true)
            builder.setStyle(
                NotificationCompat.CallStyle.forIncomingCall(
                    Person.Builder().setName("Mtumiaji wa SokoHai").setImportant(true).build(),
                    decline, accept
                ).setIsVideo(isVideo)
            )
        } else {
            // Android 14+ without full-screen permission: a heads-up notification with explicit actions.
            builder.addAction(0, "Kataa", decline)
            builder.addAction(0, "Pokea", accept)
        }
        val notification = builder.build().apply { flags = flags or Notification.FLAG_INSISTENT }
        return try {
            NotificationManagerCompat.from(context).notify(tag(callId), 0, notification)
            true
        } catch (_: SecurityException) {
            false
        } catch (_: IllegalArgumentException) {
            // Some OEM builds still reject CallStyle: retry as a plain notification with actions.
            val plain = NotificationCompat.Builder(context, CHANNEL_INCOMING)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(title).setContentText(text)
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setPublicVersion(publicVersion)
                .setContentIntent(open).setAutoCancel(true).setTimeoutAfter(CALL_RING_MS)
                .addAction(0, "Kataa", decline).addAction(0, "Pokea", accept)
                .build()
            try { NotificationManagerCompat.from(context).notify(tag(callId), 0, plain); true } catch (_: SecurityException) { false }
        }
    }

    /** The call stopped ringing (answered elsewhere, cancelled, declined, missed): stop the ringtone. */
    fun cancelIncoming(context: Context, callId: String) {
        if (!isValidCallId(callId)) return
        NotificationManagerCompat.from(context).cancel(tag(callId), 0)
    }

    fun showMissed(context: Context, callId: String, isVideo: Boolean) {
        if (!isValidCallId(callId) || !canPost(context)) return
        ensureChannels(context)
        val open = activityIntent(context, callId, ACTION_OPEN, 3)
        val notification = NotificationCompat.Builder(context, CHANNEL_MISSED)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(context.getColor(R.color.notification_color))
            .setContentTitle(if (isVideo) "Simu ya video uliyokosa" else "Simu uliyokosa")
            .setContentText("Fungua SokoHai kuona aliyekupigia")
            .setCategory(NotificationCompat.CATEGORY_MISSED_CALL)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        try { NotificationManagerCompat.from(context).notify("skh-missed-$callId", 0, notification) } catch (_: SecurityException) { }
    }
}
