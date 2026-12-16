package com.sokohai.app.mobile.ui.screens.chat

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.Button
import androidx.compose.material3.OutlinedTextField
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.livedata.observeAsState
import kotlinx.coroutines.launch
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.sokohai.app.mobile.data.model.Conversation
import com.sokohai.app.mobile.data.repository.ChatRepository
import com.sokohai.app.mobile.util.FirebaseUtil

@Composable
fun ChatListScreen(
    viewModel: ChatListViewModel,
    chatRepository: ChatRepository,
    onConversationClick: (String, String, String, String?) -> Unit,
    onNavigateToAuth: () -> Unit
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val conversations by chatRepository.conversations.observeAsState(emptyList())
    var searchText by remember { mutableStateOf("") }

    LaunchedEffect(Unit) {
        chatRepository.startListening()
    }

    val context = androidx.compose.ui.platform.LocalContext.current
    val scope = androidx.compose.runtime.rememberCoroutineScope()

    Column(modifier = Modifier.fillMaxSize()) {
        Text(
            text = "Mazungumzo",
            style = MaterialTheme.typography.headlineSmall,
            modifier = Modifier.padding(16.dp)
        )
        OutlinedTextField(
            value = searchText,
            onValueChange = { searchText = it },
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp),
            label = { Text("Tafuta mtumiaji kwa jina") },
            singleLine = true
        )
        if (searchText.trim().length >= 2) {
            Button(
                onClick = {
                    val query = searchText.trim()
                    scope.launch {
                        val result = viewModel.searchUsers(query)
                        result.getOrNull()?.firstOrNull()?.let { profile ->
                            onConversationClick(
                                chatRepository.getConversationId(FirebaseUtil.getCurrentUserId().orEmpty(), profile.uid),
                                profile.uid,
                                profile.displayNameOrEmail,
                                profile.photoUrl
                            )
                        }
                    }
                },
                modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp)
            ) { Text("Tafuta na fungua mazungumzo") }
        }

        if (uiState.isLoading && conversations.isEmpty()) {
            Text("Inapakia mazungumzo...", modifier = Modifier.padding(16.dp))
        } else if (conversations.isEmpty()) {
            Text(
                text = uiState.error ?: "Huna mazungumzo bado. Tafuta jina la mtumiaji kuanza.",
                modifier = Modifier.padding(16.dp)
            )
        } else {
            val currentUserId = FirebaseUtil.getCurrentUserId().orEmpty()
            val visibleConversations = conversations.filter { conversation ->
                val otherUid = conversation.participants.firstOrNull { it != currentUserId }.orEmpty()
                val name = if (conversation.type == "group") conversation.name.orEmpty()
                    else conversation.participantMeta[otherUid]?.name.orEmpty()
                searchText.isBlank() || name.contains(searchText.trim(), ignoreCase = true) ||
                    conversation.lastMessage.orEmpty().contains(searchText.trim(), ignoreCase = true)
            }
            LazyColumn(
                modifier = Modifier.weight(1f).fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                items(visibleConversations) { conversation ->
                    val otherUserId = conversation.participants.firstOrNull { it != currentUserId }.orEmpty()
                    val isGroup = conversation.type == "group"
                    val name = if (isGroup) conversation.name?.takeIf { it.isNotBlank() } ?: "Kikundi SokoHai"
                        else conversation.participantMeta[otherUserId]?.name?.takeIf { it.isNotBlank() } ?: "Mwanachama SokoHai"
                    val targetId = if (isGroup) conversation.groupId.orEmpty() else otherUserId
                    ChatConversationCard(
                        conversation = conversation,
                        currentUserId = currentUserId,
                        name = name,
                        onClick = {
                            onConversationClick(
                                conversation.conversationId,
                                targetId,
                                name,
                                conversation.participantMeta[otherUserId]?.photoUrl
                            )
                        }
                    )
                }
            }
        }
    }
}

@Composable
private fun ChatConversationCard(
    conversation: Conversation,
    currentUserId: String,
    name: String,
    onClick: () -> Unit
) {
    val unreadCount = conversation.unreadCounts[currentUserId] ?: 0

    Card(
        onClick = onClick,
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp)
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Text(
                text = name,
                style = MaterialTheme.typography.titleMedium
            )
            Text(
                text = conversation.lastMessage ?: "Haujapatana mawasiliano",
                style = MaterialTheme.typography.bodyMedium
            )
            if (unreadCount > 0) {
                Text(
                    text = "Ujumbe mpya: $unreadCount",
                    color = MaterialTheme.colorScheme.primary,
                    style = MaterialTheme.typography.labelMedium
                )
            }
        }
    }
}