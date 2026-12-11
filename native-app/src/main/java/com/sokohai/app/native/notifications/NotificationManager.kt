package com.sokohai.app.mobile.notifications

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.app.PendingIntent
import android.os.Bundle
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.sokohai.app.R
import com.sokohai.app.mobile.data.model.UserProfile
import com.sokohai.app.mobile.util.FirebaseUtil

object NotificationManager {

    private const val CHANNEL_ID = "sokohai_default"
    private const val CHANNEL_NAME = "SokoHai Notifications"
    private const val CHANNEL_DESC = "Maelekezo ya SokoHai"

    fun createNotificationChannels(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                CHANNEL_NAME,
                android.app.NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = CHANNEL_DESC
                enableLights(true)
                lightColor = 0xFF0F7A5C.toInt()
                enableVibration(true)
                vibrationPattern = longArrayOf(0, 1000, 500, 1000)
            }
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            manager.createNotificationChannel(channel)
        }
    }

    /**
     * Send a notification.
     */
    fun sendNotification(
        context: Context,
        title: String,
        body: String,
        intent: android.content.Intent,
        data: Map<String, Any>? = null
    ) {
        val pendingIntent = PendingIntent.getActivity(
            context,
            0,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setColor(0xFF0F7A5C.toInt())
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setContentIntent(pendingIntent)
            .setAutoCancel(true)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setDefaults(NotificationCompat.DEFAULT_SOUND)
            .setDefaults(NotificationCompat.DEFAULT_VIBRATE)
            .setExtras(if (data != null) Bundle().apply { data?.forEach { (key, value) -> putString(key, value.toString()) } } else Bundle()).build()

        NotificationManagerCompat.from(context).notify(
            data?.get("notifId")?.toString().hashCode().let { (it and Int.MAX_VALUE) } ?: 0,
            notification
        )
    }

    /**
     * Cancel a notification.
     */
    fun cancelNotification(context: Context, notifId: Int) {
        NotificationManagerCompat.from(context).cancel(notifId)
    }

    /**
     * Cancel all notifications.
     */
    fun cancelAllNotifications(context: Context) {
        NotificationManagerCompat.from(context).cancelAll()
    }
}