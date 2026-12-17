package com.sokohai.app.mobile.util

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth

/**
 * Firebase utility functions for common operations.
 */
object FirebaseUtil {

    /**
     * True only after google-services.json (or explicit FirebaseOptions) created a default app.
     * Debug APKs can ship without that file: the WebView still loads sokohai.com; FCM is blocked.
     */
    fun isConfigured(context: Context): Boolean {
        return try {
            FirebaseApp.getApps(context).isNotEmpty()
        } catch (_: Exception) {
            false
        }
    }

    /**
     * Get current user ID safely.
     */
    fun getCurrentUserId(): String? {
        return try {
            FirebaseAuth.getInstance().currentUser?.uid
        } catch (_: Exception) {
            null
        }
    }

    /**
     * Get current user email safely.
     */
    fun getCurrentUserEmail(): String? {
        return try {
            FirebaseAuth.getInstance().currentUser?.email
        } catch (_: Exception) {
            null
        }
    }

    /**
     * Check if user is signed in.
     */
    fun isUserSignedIn(): Boolean {
        return try {
            FirebaseAuth.getInstance().currentUser != null
        } catch (_: Exception) {
            false
        }
    }

    /**
     * Get human-readable error message from Firebase Auth exception.
     */
    fun getAuthErrorMessage(e: Exception): String {
        val message = e.message ?: ""
        return when {
            message.contains("INVALID_EMAIL") -> "Barua pepe sio sahihi"
            message.contains("WEAK_PASSWORD") -> "Nywila dhaifu sana. Tumia angalau herufi 6"
            message.contains("EMAIL_EXISTS") -> "Barua pepe hii tayari imeandikishwa"
            message.contains("USER_NOT_FOUND") -> "Hatumiaji haitapatikani"
            message.contains("WRONG_PASSWORD") -> "Nywila si sahihi"
            message.contains("TOO_MANY_REQUESTS") -> "Matarajio mengi. Subiri kidogo na ujaribu tena"
            message.contains("NETWORK_ERROR") -> "Hitilafu ya mtandao. Angalia muunganisho wako"
            else -> "Hitilafu: $message"
        }
    }
}