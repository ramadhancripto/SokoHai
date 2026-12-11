package com.sokohai.app.mobile.ui.screens.auth

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.sokohai.app.mobile.data.repository.AuthRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class AuthViewModel @Inject constructor(
    private val authRepository: AuthRepository
) : ViewModel() {

    private val _uiState = MutableStateFlow(AuthUiState())
    val uiState = _uiState.asStateFlow()

    fun signIn(email: String, password: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }
            val result = authRepository.signInWithEmailAndPassword(email, password)
            _uiState.update {
                it.copy(
                    isLoading = false,
                    isSignedIn = result.isSuccess,
                    error = result.exceptionOrNull()?.message
                )
            }
        }
    }

    fun createAccount(email: String, password: String, fullName: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }
            val result = authRepository.createUserWithEmailAndPassword(email, password, fullName)
            _uiState.update {
                it.copy(
                    isLoading = false,
                    isSignedIn = result.isSuccess,
                    error = result.exceptionOrNull()?.message
                )
            }
        }
    }

    fun sendPasswordReset(email: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }
            val result = authRepository.sendPasswordResetEmail(email)
            _uiState.update {
                it.copy(
                    isLoading = false,
                    resetEmailSent = result.isSuccess,
                    error = result.exceptionOrNull()?.message
                )
            }
        }
    }

    fun signOut() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }
            val result = authRepository.signOut()
            _uiState.update {
                it.copy(
                    isLoading = false,
                    isSignedIn = !result.isSuccess,
                    error = result.exceptionOrNull()?.message
                )
            }
        }
    }

    fun clearError() {
        _uiState.update { it.copy(error = null) }
    }

    fun clearResetEmailSent() {
        _uiState.update { it.copy(resetEmailSent = false) }
    }
}

data class AuthUiState(
    val isLoading: Boolean = false,
    val isSignedIn: Boolean = false,
    val error: String? = null,
    val resetEmailSent: Boolean = false
)
