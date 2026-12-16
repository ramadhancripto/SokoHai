package com.sokohai.app.mobile.ui.screens.chat

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.runtime.livedata.observeAsState
import com.sokohai.app.mobile.data.model.Message
import com.sokohai.app.mobile.data.repository.ChatRepository
import com.sokohai.app.mobile.util.FirebaseUtil

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ConversationScreen(
    viewModel: ConversationViewModel,
    onBack: () -> Unit,
    chatRepository: ChatRepository,
    userPhoto: String? = null
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val messages by chatRepository.messages.observeAsState(initial = emptyList())
    var messageText by remember { mutableStateOf("") }

    LaunchedEffect(Unit) {
        viewModel.markMessagesRead()
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        viewModel.otherUserName,
                        fontWeight = FontWeight.SemiBold
                    )
                },
                navigationIcon = {
                    TextButton(onClick = onBack) {
                        Text("Rudi")
                    }
                }
            )
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
        ) {
            LazyColumn(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                contentPadding = PaddingValues(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                if (messages.isEmpty()) {
                    item {
                        Text(
                            "Bado hakuna ujumbe kwenye mazungumzo haya.",
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(24.dp),
                            textAlign = TextAlign.Center
                        )
                    }
                } else {
                    items(messages) { message ->
                        MessageBubble(
                            message = message,
                            currentUserId = FirebaseUtil.getCurrentUserId() ?: "",
                            onReact = { emoji -> viewModel.toggleReaction(message.messageId, emoji) }
                        )
                    }
                }
            }

            state.error?.let {
                Text(
                    it,
                    color = MaterialTheme.colorScheme.error,
                    modifier = Modifier.padding(horizontal = 12.dp)
                )
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                OutlinedTextField(
                    value = messageText,
                    onValueChange = {
                        messageText = it
                        viewModel.onMessageTextChange(it)
                    },
                    modifier = Modifier.weight(1f),
                    placeholder = { Text("Andika ujumbe...") },
                    maxLines = 4,
                    enabled = !state.isSending
                )
                Spacer(Modifier.width(8.dp))
                Button(
                    onClick = {
                        viewModel.onMessageTextChange(messageText)
                        viewModel.sendCurrentMessage()
                    },
                    enabled = messageText.isNotBlank() && state.canSendMessage && !state.isSending
                ) {
                    Text(if (state.isSending) "Inatuma…" else "Tuma")
                }
            }
        }
    }
}

@Composable
fun MessageBubble(message: Message, currentUserId: String, onReact: (String) -> Unit = {}) {
    val ownMessage = message.senderId == currentUserId

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = if (ownMessage) Arrangement.End else Arrangement.Start
    ) {
        Surface(
            color = if (ownMessage) MaterialTheme.colorScheme.primary
                else MaterialTheme.colorScheme.surfaceVariant,
            contentColor = if (ownMessage) MaterialTheme.colorScheme.onPrimary
                else MaterialTheme.colorScheme.onSurfaceVariant,
            shape = MaterialTheme.shapes.medium,
            tonalElevation = 1.dp
        ) {
            Column(modifier = Modifier.padding(8.dp)) {
                Text(text = message.content, modifier = Modifier.padding(4.dp), fontSize = 14.sp)
                val byEmoji = message.normalizedReactions()
                Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                    listOf("👍", "❤️", "😂", "😮", "😢", "🙏").forEach { emoji ->
                        val count = byEmoji[emoji]?.size ?: 0
                        TextButton(onClick = { onReact(emoji) }, contentPadding = PaddingValues(horizontal = 5.dp, vertical = 0.dp)) {
                            Text(if (count > 0) "$emoji $count" else emoji, fontSize = 12.sp)
                        }
                    }
                }
            }
        }
    }
}