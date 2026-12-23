package com.sokohai.app.mobile.notifications

import android.Manifest
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.sokohai.app.R
import com.sokohai.app.mobile.ui.screens.MainActivity

/**
 * [CALLS/PUSH 2026-12-12] Keeps an active SokoHai call alive while the app is in the background or the
 * screen is locked (Android otherwise stops microphone/camera access for background apps).
 *
 * Started ONLY when the web call reports "active" through SokoHaiWebBridge (the user already granted
 * RECORD_AUDIO/CAMERA through the WebView permission flow), stopped when the call ends. Types are
 * declared per call: microphone always, camera only for video calls whose CAMERA permission is granted.
 * Replaces the former never-started dataSync service (least privilege: no FOREGROUND_SERVICE_DATA_SYNC).
 */
class CallForegroundService : Service() {

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_HANG_UP) {
            NativeBridgeEvents.emit(NativeBridgeEvent.HangUpCall)
            stopSelfSafely()
            return START_NOT_STICKY
        }
        val isVideo = intent?.getBooleanExtra(EXTRA_VIDEO, false) == true
        if (!hasPermission(Manifest.permission.RECORD_AUDIO)) {
            // Android 14+ would throw: never start a microphone FGS without the runtime permission.
            Log.w(TAG, "RECORD_AUDIO not granted; ongoing-call service not started")
            stopSelfSafely()
            return START_NOT_STICKY
        }
        CallNotifications.ensureChannels(this)
        val openApp = PendingIntent.getActivity(
            this, 4100,
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val hangUp = PendingIntent.getService(
            this, 4101,
            Intent(this, CallForegroundService::class.java).setAction(ACTION_HANG_UP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notification = NotificationCompat.Builder(this, CallNotifications.CHANNEL_ONGOING)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(getColor(R.color.notification_color))
            .setContentTitle(if (isVideo) "Simu ya video inaendelea" else "Simu inaendelea")
            .setContentText("Gusa kurudi kwenye simu ya SokoHai")
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setUsesChronometer(true)
            .setContentIntent(openApp)
            .addAction(0, "Kata simu", hangUp)
            .build()

        var types = 0
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            types = ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
            if (isVideo && hasPermission(Manifest.permission.CAMERA)) types = types or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
        }
        return try {
            ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, types)
            START_NOT_STICKY
        } catch (error: Exception) {
            // e.g. ForegroundServiceStartNotAllowedException when started from the background.
            Log.w(TAG, "Could not start ongoing-call foreground service", error)
            stopSelfSafely()
            START_NOT_STICKY
        }
    }

    private fun hasPermission(permission: String) =
        ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED

    private fun stopSelfSafely() {
        try { ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE) } catch (_: Exception) { }
        stopSelf()
    }

    companion object {
        private const val TAG = "SokoHaiCall"
        private const val NOTIFICATION_ID = 4100
        private const val EXTRA_VIDEO = "video"
        private const val ACTION_HANG_UP = "com.sokohai.app.CALL_HANG_UP"

        fun start(context: Context, isVideo: Boolean) {
            val intent = Intent(context, CallForegroundService::class.java).putExtra(EXTRA_VIDEO, isVideo)
            try {
                ContextCompat.startForegroundService(context, intent)
            } catch (error: Exception) {
                Log.w(TAG, "startForegroundService refused", error)
            }
        }

        fun stop(context: Context) {
            val intent = Intent(context, CallForegroundService::class.java)
            context.stopService(intent)
        }
    }
}
