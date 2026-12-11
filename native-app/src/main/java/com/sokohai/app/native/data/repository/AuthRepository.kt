package com.sokohai.app.mobile.data.repository
import javax.inject.Singleton
import kotlinx.coroutines.tasks.await
import android.util.Log
import androidx.lifecycle.LiveData
import androidx.lifecycle.MutableLiveData
import androidx.lifecycle.map
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.UserProfileChangeRequest
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.SetOptions
import com.sokohai.app.mobile.data.model.UserProfile
import com.sokohai.app.mobile.util.FirebaseUtil
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Repository for authentication operations.
 * Handles Firebase Auth, user profile management, and session persistence.
 */
@Singleton
class AuthRepository @Inject constructor(
    private val firebaseAuth: FirebaseAuth = FirebaseAuth.getInstance(),
    private val firestore: FirebaseFirestore = FirebaseFirestore.getInstance()
) {

    private val _authState = MutableLiveData<FirebaseUser?>()
    val authState: LiveData<FirebaseUser?> = _authState

    private val _currentUserProfile = MutableLiveData<UserProfile?>()
    val currentUserProfile: LiveData<UserProfile?> = _currentUserProfile

    private val _authError = MutableLiveData<String?>()
    val authError: LiveData<String?> = _authError

    private val _isLoading = MutableLiveData(false)
    val isLoading: LiveData<Boolean> = _isLoading

    init {
        observeAuthState()
    }

    private fun observeAuthState() {
    val listener = FirebaseAuth.IdTokenListener { auth ->
        val user = auth.currentUser
        _authState.postValue(user)
        if (user != null) {
            loadUserProfile(user.uid)
        } else {
            _currentUserProfile.postValue(null)
        }
    }
    firebaseAuth.addIdTokenListener(listener)
}

    /**
     * Sign in with email and password.
     */
    suspend fun signInWithEmailAndPassword(
        email: String,
        password: String
    ): Result<FirebaseUser> {
        _isLoading.postValue(true)
        _authError.postValue(null)

        return try {
            val result = firebaseAuth.signInWithEmailAndPassword(email, password).await()
            _isLoading.postValue(false)
            Result.success(result.user!!)
        } catch (e: Exception) {
            _isLoading.postValue(false)
            val errorMessage = FirebaseUtil.getAuthErrorMessage(e)
            _authError.postValue(errorMessage)
            Log.e("AuthRepository", "Sign in failed", e)
            Result.failure(e)
        }
    }

    /**
     * Create new account with email and password.
     */
    suspend fun createUserWithEmailAndPassword(
        email: String,
        password: String,
        fullName: String
    ): Result<FirebaseUser> {
        _isLoading.postValue(true)
        _authError.postValue(null)

        return try {
            val result = firebaseAuth.createUserWithEmailAndPassword(email, password).await()
            val user = result.user!!

            // Update display name
            val profileChangeRequest = UserProfileChangeRequest.Builder()
                .setDisplayName(fullName)
                .build()
            user.updateProfile(profileChangeRequest).await()

            // Create user profile in Firestore
            val userProfile = UserProfile(
                uid = user.uid,
                email = email,
                fullName = fullName,
                displayName = fullName,
                createdAt = System.currentTimeMillis(),
                updatedAt = System.currentTimeMillis()
            )
            createUserProfile(userProfile)

            _isLoading.postValue(false)
            Result.success(user)
        } catch (e: Exception) {
            _isLoading.postValue(false)
            val errorMessage = FirebaseUtil.getAuthErrorMessage(e)
            _authError.postValue(errorMessage)
            Log.e("AuthRepository", "Account creation failed", e)
            Result.failure(e)
        }
    }

    /**
     * Sign out the current user.
     */
    suspend fun signOut(): Result<Unit> {
        _isLoading.postValue(true)
        return try {
            firebaseAuth.signOut()
            _currentUserProfile.postValue(null)
            _isLoading.postValue(false)
            Result.success(Unit)
        } catch (e: Exception) {
            _isLoading.postValue(false)
            Log.e("AuthRepository", "Sign out failed", e)
            Result.failure(e)
        }
    }

    /**
     * Send password reset email.
     */
    suspend fun sendPasswordResetEmail(email: String): Result<Unit> {
        _isLoading.postValue(true)
        _authError.postValue(null)

        return try {
            firebaseAuth.sendPasswordResetEmail(email).await()
            _isLoading.postValue(false)
            Result.success(Unit)
        } catch (e: Exception) {
            _isLoading.postValue(false)
            val errorMessage = FirebaseUtil.getAuthErrorMessage(e)
            _authError.postValue(errorMessage)
            Log.e("AuthRepository", "Password reset failed", e)
            Result.failure(e)
        }
    }

    /**
     * Update user profile (display name, photo).
     */
    suspend fun updateUserProfile(
        displayName: String? = null,
        photoUrl: String? = null
    ): Result<Unit> {
        val user = firebaseAuth.currentUser ?: return Result.failure(IllegalStateException("No user signed in"))

        return try {
            val profileChangeRequest = UserProfileChangeRequest.Builder()
                .apply { displayName?.let { setDisplayName(it) } }
                .apply { photoUrl?.let { setPhotoUri(android.net.Uri.parse(it)) } }
                .build()
            user.updateProfile(profileChangeRequest).await()

            // Update Firestore profile
            val updates = mutableMapOf<String, Any>(
                "updatedAt" to System.currentTimeMillis()
            )
            displayName?.let { updates["displayName"] = it; updates["fullName"] = it }
            photoUrl?.let { updates["photoUrl"] = it }

            firestore.collection("users").document(user.uid)
                .set(updates, SetOptions.merge())
                .await()

            Result.success(Unit)
        } catch (e: Exception) {
            Log.e("AuthRepository", "Profile update failed", e)
            Result.failure(e)
        }
    }

    /**
     * Load user profile from Firestore.
     */
    private fun loadUserProfile(uid: String) {
        firestore.collection("users").document(uid)
            .get()
            .addOnSuccessListener { document ->
                if (document.exists()) {
                    val data = document.data
                    if (data != null) {
                        val profile = UserProfile.fromMap(data, uid)
                        _currentUserProfile.postValue(profile)
                    } else {
                        Log.w("AuthRepository", "User profile document has no data")
                        _currentUserProfile.postValue(null)
                    }
                } else {
                    _currentUserProfile.postValue(null)
                }
            }
            .addOnFailureListener { e ->
                Log.e("AuthRepository", "Failed to load user profile", e)
            }
    }

    /**
     * Create user profile in Firestore.
     */
    private fun createUserProfile(profile: UserProfile) {
        firestore.collection("users").document(profile.uid)
            .set(profile)
            .addOnSuccessListener {
                _currentUserProfile.postValue(profile)
            }
            .addOnFailureListener { e ->
                Log.e("AuthRepository", "Failed to create user profile", e)
            }
    }

    /**
     * Get current user ID.
     */
    fun getCurrentUserId(): String? {
        return firebaseAuth.currentUser?.uid
    }

    /**
     * Check if user is signed in.
     */
    fun isSignedIn(): Boolean {
        return firebaseAuth.currentUser != null
    }

    /**
     * Re-authenticate user for sensitive operations.
     */
    suspend fun reauthenticate(password: String): Result<Unit> {
        val user = firebaseAuth.currentUser ?: return Result.failure(IllegalStateException("No user signed in"))
        val email = user.email ?: return Result.failure(IllegalStateException("User has no email"))

        return try {
            val credential = com.google.firebase.auth.EmailAuthProvider.getCredential(email, password)
            user.reauthenticate(credential).await()
            Result.success(Unit)
        } catch (e: Exception) {
            Log.e("AuthRepository", "Re-authentication failed", e)
            Result.failure(e)
        }
    }

    /**
     * Delete user account.
     */
    suspend fun deleteAccount(): Result<Unit> {
        val user = firebaseAuth.currentUser ?: return Result.failure(IllegalStateException("No user signed in"))

        return try {
            // Delete user profile from Firestore
            firestore.collection("users").document(user.uid).delete().await()

            // Delete Firebase Auth account
            user.delete().await()

            Result.success(Unit)
        } catch (e: Exception) {
            Log.e("AuthRepository", "Account deletion failed", e)
            Result.failure(e)
        }
    }
}

