package com.sokohai.app.mobile.ui.screens.profile

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.sokohai.app.mobile.data.model.UserProfile
import com.sokohai.app.mobile.data.repository.UserRepository
import com.sokohai.app.mobile.data.repository.AuthRepository
import com.sokohai.app.mobile.notifications.AndroidPushRepository
import com.sokohai.app.mobile.util.FirebaseUtil
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class ProfileViewModel @Inject constructor(
    private val userRepository: UserRepository,
    private val authRepository: AuthRepository,
    private val androidPushRepository: AndroidPushRepository
) : ViewModel() {

    private val _uiState = MutableStateFlow(ProfileUiState())
    val uiState = _uiState.asStateFlow()

    fun loadUserProfile() {
        val userId = FirebaseUtil.getCurrentUserId()
        if (userId == null) {
            _uiState.update { it.copy(userProfile = null, isLoading = false) }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }
            val result = userRepository.getUserProfile(userId)
            _uiState.update {
                it.copy(
                    isLoading = false,
                    userProfile = result.getOrNull(),
                    error = result.exceptionOrNull()?.message
                )
            }
        }
    }

    fun updateProfile(displayName: String?, photoUrl: String?) {
        val userId = FirebaseUtil.getCurrentUserId()
        if (userId == null) {
            _uiState.update { it.copy(error = "Tafadhali ingia kwanza.") }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }

            val updates = buildMap<String, Any> {
                displayName?.let {
                    put("displayName", it)
                    put("fullName", it)
                }
                photoUrl?.let { put("photoUrl", it) }
            }

            val result = userRepository.updateProfile(userId, updates)
            _uiState.update {
                it.copy(
                    isLoading = false,
                    error = result.exceptionOrNull()?.message
                )
            }

            if (result.isSuccess) loadUserProfile()
        }
    }

    fun refreshPushStatus() {
        viewModelScope.launch {
            _uiState.update { it.copy(isPushLoading = true, pushError = null) }
            val enabled = androidPushRepository.isEnabledForCurrentUser()
            _uiState.update { it.copy(isPushLoading = false, pushEnabled = enabled) }
        }
    }

    fun enablePush() {
        viewModelScope.launch {
            _uiState.update { it.copy(isPushLoading = true, pushError = null) }
            val result = androidPushRepository.enableForCurrentUser()
            _uiState.update { it.copy(isPushLoading = false, pushEnabled = result.isSuccess, pushError = result.exceptionOrNull()?.message) }
        }
    }

    fun disablePush() {
        viewModelScope.launch {
            _uiState.update { it.copy(isPushLoading = true, pushError = null) }
            val result = androidPushRepository.disableForCurrentUser()
            _uiState.update { it.copy(isPushLoading = false, pushEnabled = result.isFailure, pushError = result.exceptionOrNull()?.message) }
        }
    }

    /**
     * [LOGOUT FIX 2026-12-12] Unregister this device's FCM token for the CURRENT user before signing out,
     * otherwise the previous account keeps receiving notifications on this device. A failed unregister
     * (offline / server unavailable) is reported but never blocks the sign-out itself.
     */
    fun logout(onSignedOut: () -> Unit = {}) {
        viewModelScope.launch {
            androidPushRepository.disableForCurrentUser().exceptionOrNull()?.let { error ->
                android.util.Log.w("SokoHaiLogout", "Push token unregister failed; signing out anyway", error)
                _uiState.update { it.copy(pushError = error.message) }
            }
            authRepository.signOut()
            onSignedOut()
        }
    }

    fun uiStateFlow() = uiState
}

data class ProfileUiState(
    val isLoading: Boolean = false,
    val userProfile: UserProfile? = null,
    val error: String? = null,
    val isPushLoading: Boolean = false,
    val pushEnabled: Boolean = false,
    val pushError: String? = null
)
