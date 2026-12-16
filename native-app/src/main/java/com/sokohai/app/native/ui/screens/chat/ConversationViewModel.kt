package com.sokohai.app.mobile.ui.screens.chat

import androidx.lifecycle.ViewModel
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.viewModelScope
import com.sokohai.app.mobile.data.repository.ChatRepository
import com.sokohai.app.mobile.util.FirebaseUtil
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class ConversationViewModel @Inject constructor(
    private val chatRepository: ChatRepository,
    savedStateHandle: SavedStateHandle
) : ViewModel() {
    private val conversationId: String = checkNotNull(savedStateHandle["conversationId"])
    // For group routes this carries the group id; only conversationId is authoritative for reads/writes.
    private val otherUserId: String = savedStateHandle.get<String>("otherUserId").orEmpty()
    val otherUserName: String = savedStateHandle["otherUserName"] ?: ""
    private val otherUserPhoto: String? =
        savedStateHandle.get<String>("otherUserPhoto")?.takeIf { it.isNotBlank() }

    private val _uiState = MutableStateFlow(ConversationUiState())
    val uiState = _uiState.asStateFlow()

    var currentMessageText: String = ""
        private set

    init {
        chatRepository.startListeningMessages(conversationId)
        markMessagesRead()
    }

    fun sendCurrentMessage() {
        val message = currentMessageText.trim()
        if (message.isEmpty()) return

        viewModelScope.launch {
            _uiState.update { it.copy(error = null, isSending = true) }
            val result = chatRepository.sendMessage(conversationId, message)

            if (result.isSuccess) {
                currentMessageText = ""
                _uiState.update { it.copy(isSending = false, error = null) }
            } else {
                _uiState.update {
                    it.copy(
                        isSending = false,
                        error = result.exceptionOrNull()?.message ?: "Ujumbe haukutumwa."
                    )
                }
            }
        }
    }

    fun onMessageTextChange(text: String) {
        currentMessageText = text
    }

    fun toggleReaction(messageId: String, emoji: String) {
        viewModelScope.launch {
            val result = chatRepository.toggleReaction(conversationId, messageId, emoji)
            _uiState.update { it.copy(error = result.exceptionOrNull()?.message) }
        }
    }

    fun markMessagesRead() {
        val uid = FirebaseUtil.getCurrentUserId() ?: return
        viewModelScope.launch {
            chatRepository.markMessagesRead(conversationId, uid)
        }
    }

    fun refresh() {
        chatRepository.startListeningMessages(conversationId)
    }
}

data class ConversationUiState(
    val isLoadingMessages: Boolean = false,
    val messages: List<com.sokohai.app.mobile.data.model.Message> = emptyList(),
    val error: String? = null,
    val canSendMessage: Boolean = true,
    val isSending: Boolean = false
)