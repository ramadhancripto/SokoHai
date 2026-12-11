package com.sokohai.app.mobile.ui.screens.chat

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.LiveData
import androidx.lifecycle.map
import com.sokohai.app.mobile.data.model.Conversation
import com.sokohai.app.mobile.data.repository.ChatRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class ChatListViewModel @Inject constructor(
    private val chatRepository: ChatRepository
) : ViewModel() {

    private val _uiState = MutableStateFlow(ChatListUiState())
    val uiState = _uiState.asStateFlow()

    init {
        chatRepository.startListening()
        observeConversations()
    }

    private fun observeConversations() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true) }
            // Conversations are observed via the repository's LiveData
        }
    }

    suspend fun searchUsers(query: String): Result<List<com.sokohai.app.mobile.data.model.UserProfile>> =
        chatRepository.searchUsers(query.trim())

    fun selectConversation(conversationId: String) {
        // Navigation opens the selected conversation.
    }

    fun refresh() {
        chatRepository.startListening()
    }
}

data class ChatListUiState(
    val isLoading: Boolean = false,
    val conversations: List<com.sokohai.app.mobile.data.model.Conversation> = emptyList(),
    val error: String? = null
)