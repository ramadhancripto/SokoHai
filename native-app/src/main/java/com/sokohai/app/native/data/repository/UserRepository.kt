package com.sokohai.app.mobile.data.repository
import javax.inject.Singleton
import kotlinx.coroutines.tasks.await

import android.util.Log
import androidx.lifecycle.LiveData
import androidx.lifecycle.MutableLiveData
import androidx.lifecycle.map
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.ListenerRegistration
import com.google.firebase.firestore.Query
import com.sokohai.app.mobile.data.model.UserProfile
import com.sokohai.app.mobile.util.FirebaseUtil
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Repository for user profile operations.
 * Handles user data fetching, updates, and real-time listeners.
 */
@Singleton
class UserRepository @Inject constructor(
    private val firestore: FirebaseFirestore = FirebaseFirestore.getInstance()
) {

    private val _currentUser = MutableLiveData<UserProfile?>()
    val currentUser: LiveData<UserProfile?> = _currentUser

    private val _userCache = mutableMapOf<String, UserProfile>()
    private var _userListener: ListenerRegistration? = null

    /**
     * Ensure user profile is loaded for the current user.
     */
    fun ensureUserProfileLoaded(uid: String) {
        if (_userCache.containsKey(uid)) {
            _currentUser.postValue(_userCache[uid])
            startUserListener(uid)
            return
        }

        CoroutineScope(Dispatchers.IO).launch { loadUserProfile(uid) }
    }

    /**
     * Load user profile from Firestore.
     */
    suspend fun loadUserProfile(uid: String): Result<UserProfile> {
        return try {
            val document = firestore.collection("users").document(uid).get().await()
            if (document.exists()) {
                val profile = UserProfile.fromMap(document.data!!, uid)
                _userCache[uid] = profile
                _currentUser.postValue(profile)
                startUserListener(uid)
                Result.success(profile)
            } else {
                Result.failure(IllegalStateException("User profile not found"))
            }
        } catch (e: Exception) {
            Log.e("UserRepository", "Failed to load user profile", e)
            Result.failure(e)
        }
    }

    /**
     * Start real-time listener for user profile changes.
     */
    private fun startUserListener(uid: String) {
        _userListener?.remove()
        _userListener = firestore.collection("users").document(uid)
            .addSnapshotListener { snapshot, error ->
                if (error != null) {
                    Log.e("UserRepository", "User listener error", error)
                    return@addSnapshotListener
                }
                snapshot?.let {
                    if (it.exists()) {
                        val profile = UserProfile.fromMap(it.data!!, uid)
                        _userCache[uid] = profile
                        _currentUser.postValue(profile)
                    }
                }
            }
    }

    /**
     * Update user profile fields.
     */
    suspend fun updateProfile(uid: String, updates: Map<String, Any>): Result<Unit> {
        val mergedUpdates = updates.toMutableMap()
        mergedUpdates["updatedAt"] = com.google.firebase.firestore.FieldValue.serverTimestamp()

        return try {
            firestore.collection("users").document(uid)
                .update(mergedUpdates)
                .await()
            Result.success(Unit)
        } catch (e: Exception) {
            Log.e("UserRepository", "Failed to update profile", e)
            Result.failure(e)
        }
    }

    /**
     * Update user's FCM token for push notifications.
     */
    suspend fun updateFcmToken(uid: String, token: String): Result<Unit> {
        return try {
            firestore.collection("users").document(uid)
                .update(mapOf(
                    "fcmToken" to token,
                    "deviceTokens" to com.google.firebase.firestore.FieldValue.arrayUnion(token),
                    "updatedAt" to com.google.firebase.firestore.FieldValue.serverTimestamp()
                ))
                .await()
            Result.success(Unit)
        } catch (e: Exception) {
            Log.e("UserRepository", "Failed to update FCM token", e)
            Result.failure(e)
        }
    }

    /**
     * Remove FCM token (on logout or token refresh).
     */
    suspend fun removeFcmToken(uid: String, token: String): Result<Unit> {
        return try {
            firestore.collection("users").document(uid)
                .update(mapOf(
                    "deviceTokens" to com.google.firebase.firestore.FieldValue.arrayRemove(token),
                    "updatedAt" to com.google.firebase.firestore.FieldValue.serverTimestamp()
                ))
                .await()
            Result.success(Unit)
        } catch (e: Exception) {
            Log.e("UserRepository", "Failed to remove FCM token", e)
            Result.failure(e)
        }
    }

    /**
     * Get user profile by UID (with caching).
     */
    suspend fun getUserProfile(uid: String): Result<UserProfile> {
        if (_userCache.containsKey(uid)) {
            return Result.success(_userCache[uid]!!)
        }
        return loadUserProfile(uid)
    }

    /**
     * Get current user profile from cache.
     */
    fun getCurrentUserProfile(): UserProfile? {
        val currentUserId = com.sokohai.app.mobile.util.FirebaseUtil.getCurrentUserId() ?: return null
        return _userCache[currentUserId]
    }

    /**
     * Search users by name or email.
     */
    suspend fun searchUsers(query: String, limit: Int = 20): Result<List<UserProfile>> {
        val lowercaseQuery = query.lowercase()

        return try {
            val users = firestore.collection("users")
                .whereGreaterThanOrEqualTo("displayName", lowercaseQuery)
                .whereLessThanOrEqualTo("displayName", lowercaseQuery + "")
                .limit(limit.toLong())
                .get()
                .await()
                .documents
                .map { UserProfile.fromMap(it.data ?: emptyMap(), it.id) }

            Result.success(users)
        } catch (e: Exception) {
            Log.e("UserRepository", "User search failed", e)
            Result.failure(e)
        }
    }

    /**
     * Get multiple user profiles by UIDs.
     */
    suspend fun getUserProfiles(uids: List<String>): Result<List<UserProfile>> {
        if (uids.isEmpty()) return Result.success(emptyList())

        // Firestore 'in' query limited to 10 items, batch if needed
        val batches = uids.chunked(10)
        val allProfiles = mutableListOf<UserProfile>()

        for (batch in batches) {
            try {
                val snapshots = firestore.collection("users")
                    .whereIn(com.google.firebase.firestore.FieldPath.documentId(), batch)
                    .get()
                    .await()
                    .documents

                for (snapshot in snapshots) {
                    if (snapshot.exists()) {
                        allProfiles.add(UserProfile.fromMap(snapshot.data ?: emptyMap(), snapshot.id))
                    }
                }
            } catch (e: Exception) {
                Log.e("UserRepository", "Batch get failed", e)
            }
        }

        return Result.success(allProfiles)
    }

    /**
     * Update last seen timestamp.
     */
    suspend fun updateLastSeen(uid: String): Result<Unit> {
        return try {
            firestore.collection("users").document(uid)
                .update(mapOf(
                    "lastSeenAt" to com.google.firebase.firestore.FieldValue.serverTimestamp()
                ))
                .await()
            Result.success(Unit)
        } catch (e: Exception) {
            Log.e("UserRepository", "Failed to update last seen", e)
            Result.failure(e)
        }
    }

    /**
     * Increment user stats.
     */
    suspend fun incrementStat(uid: String, field: String, amount: Int = 1): Result<Unit> {
        return try {
            firestore.collection("users").document(uid)
                .update(mapOf(field to com.google.firebase.firestore.FieldValue.increment(amount.toLong())))
                .await()
            Result.success(Unit)
        } catch (e: Exception) {
            Log.e("UserRepository", "Failed to increment stat", e)
            Result.failure(e)
        }
    }

    /**
     * Clean up listeners.
     */
    fun cleanup() {
        _userListener?.remove()
        _userListener = null
    }
}