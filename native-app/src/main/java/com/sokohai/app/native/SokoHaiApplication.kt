package com.sokohai.app.mobile

import com.sokohai.app.BuildConfig

import android.app.Application
import android.content.Context
import android.util.Log
import androidx.appcompat.app.AppCompatDelegate
import androidx.lifecycle.ProcessLifecycleOwner
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreSettings
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.crashlytics.FirebaseCrashlytics
import dagger.hilt.android.HiltAndroidApp
import com.sokohai.app.mobile.data.repository.AuthRepository
import com.sokohai.app.mobile.data.repository.UserRepository
import com.sokohai.app.mobile.notifications.NotificationManager
import com.sokohai.app.mobile.util.FirebaseUtil

/**
 * SokoHai Application class.
 * Initializes Firebase, Hilt, and core services.
 * Manages application lifecycle and global state.
 */
@HiltAndroidApp
class SokoHaiApplication : Application() {

    override fun onCreate() {
        super.onCreate()

        // Debug-only WebView inspection is needed to diagnose the hosted hybrid page on real devices.
        // Never enable remote WebView debugging in release APKs.
        if (BuildConfig.DEBUG) android.webkit.WebView.setWebContentsDebuggingEnabled(true)

        initializeFirebase()
        if (FirebaseApp.getApps(this).isNotEmpty()) {
            configureFirestore()
            initializeCrashlytics()
        } else {
            Log.w("SokoHai", "Firebase default app unavailable — generated Firebase resources are absent; FCM/Crashlytics/native auth blocked. WebView still loads https://sokohai.com")
        }

        // Initialize notification channels (does not need Firebase)
        NotificationManager.createNotificationChannels(this)

        // Force light theme for consistent branding (can be user-configurable later)
        AppCompatDelegate.setDefaultNightMode(AppCompatDelegate.MODE_NIGHT_NO)

        // Log application startup
        Log.i("SokoHai", "Application started - version: ${BuildConfig.VERSION_NAME}")

        if (FirebaseApp.getApps(this).isNotEmpty()) {
            ProcessLifecycleOwner.get().lifecycle.addObserver(AppLifecycleObserver())
        }
    }

    private fun initializeFirebase() {
        try {
            FirebaseApp.initializeApp(this) ?: return
            // App Check: callables may run with enforceAppCheck (functions/.env APP_CHECK_ENFORCE).
            // Release builds attest with Play Integrity; debug/sideloaded builds cannot pass Play
            // Integrity, so they skip installation and rely on enforcement being off for development.
            if (!BuildConfig.DEBUG) {
                com.google.firebase.appcheck.FirebaseAppCheck.getInstance().installAppCheckProviderFactory(
                    com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory.getInstance()
                )
            }
            Log.d("SokoHai", "Firebase initialized successfully")
        } catch (e: Exception) {
            Log.e("SokoHai", "Firebase initialization failed", e)
        }
    }

    private fun configureFirestore() {
        val settings = FirebaseFirestoreSettings.Builder()
            .setCacheSizeBytes(FirebaseFirestoreSettings.CACHE_SIZE_UNLIMITED)
            .build()
        FirebaseFirestore.getInstance().firestoreSettings = settings
    }

    private fun initializeCrashlytics() {
        FirebaseCrashlytics.getInstance().setCrashlyticsCollectionEnabled(BuildConfig.DEBUG.not())
    }

    companion object {
        @Suppress("UNUSED_PARAMETER")
        fun getInstance(context: Context): SokoHaiApplication {
            return context.applicationContext as SokoHaiApplication
        }
    }
}

/**
 * Lifecycle observer for app background/foreground state.
 * Used for FCM token management and call state handling.
 */
class AppLifecycleObserver : DefaultLifecycleObserver {

    override fun onStart(owner: LifecycleOwner) {
        Log.d("SokoHai", "App moved to foreground")
        // Refresh FCM token when app comes to foreground
        FirebaseMessaging.getInstance().token.addOnSuccessListener { token ->
            Log.d("SokoHai", "FCM token refreshed on foreground: ${token.take(20)}...")
        }
    }

    override fun onStop(owner: LifecycleOwner) {
        Log.d("SokoHai", "App moved to background")
    }
}