package com.sokohai.app.mobile.util

import com.google.firebase.auth.FirebaseAuth

/**
 * Firebase utility functions for common operations.
 */
object FirebaseUtil {

    /**
     * Get current user ID safely.
     */
    fun getCurrentUserId(): String? {
        return FirebaseAuth.getInstance().currentUser?.uid
    }

    /**
     * Get current user email safely.
     */
    fun getCurrentUserEmail(): String? {
        return FirebaseAuth.getInstance().currentUser?.email
    }

    /**
     * Check if user is signed in.
     */
    fun isUserSignedIn(): Boolean {
        return FirebaseAuth.getInstance().currentUser != null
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