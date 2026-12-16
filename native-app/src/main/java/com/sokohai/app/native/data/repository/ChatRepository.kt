package com.sokohai.app.mobile.data.repository
import javax.inject.Singleton
import kotlinx.coroutines.tasks.await
import androidx.lifecycle.asLiveData

import android.util.Log
import androidx.lifecycle.LiveData
import androidx.lifecycle.MutableLiveData
import androidx.lifecycle.map
import com.google.firebase.firestore.DocumentChange
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Query
import com.sokohai.app.mobile.data.model.Conversation
import com.sokohai.app.mobile.data.model.Message
import com.sokohai.app.mobile.data.model.UserProfile
import com.sokohai.app.mobile.util.FirebaseUtil
import kotlinx.coroutines.flow.MutableStateFlow
import javax.inject.Inject

/**
 * Repository for chat and messaging operations.
 * Handles real-time conversations, message delivery, and group chats.
 * Uses the same conversation ID algorithm as the Web App (conv_<sorted_uids>).
 */
@Singleton
class ChatRepository @Inject constructor(
    private val firestore: FirebaseFirestore = FirebaseFirestore.getInstance(),
    private val userRepository: UserRepository
) {

    private val _conversations = MutableStateFlow<List<Conversation>>(emptyList())
    val conversations: LiveData<List<Conversation>> = _conversations.asLiveData()

    private val _messages = MutableStateFlow<List<Message>>(emptyList())
    val messages: LiveData<List<Message>> = _messages.asLiveData()

    private val _selectedConversation = MutableLiveData<Conversation?>()
    val selectedConversation: LiveData<Conversation?> = _selectedConversation

    private var conversationListener: com.google.firebase.firestore.ListenerRegistration? = null
    private var conversationAccessListener: com.google.firebase.firestore.ListenerRegistration? = null
    private var messageQueryListener: com.google.firebase.firestore.ListenerRegistration? = null
    private var listeningParticipants: Set<String> = emptySet()
    private var listeningUserId: String? = null
    private var messagesConversationId: String? = null
    private var listeningConversationId: String? = null
    private var messagesCurrentUserId: String? = null

    /**
     * Get or create a conversation with a specific user using the same deterministic ID algorithm as the Web App.
     * Web App algorithm: conv_<sorted_currentUserId_partnerUid>
     */
    suspend fun getOrStartConversation(otherUserId: String): Result<Conversation> {
        val currentUserId = FirebaseUtil.getCurrentUserId()
            ?: return Result.failure(IllegalStateException("Ingia ili kuanza mazungumzo."))
        if (otherUserId.isBlank() || otherUserId == currentUserId) {
            return Result.failure(IllegalArgumentException("Chagua mtumiaji mwingine wa kuzungumza naye."))
        }

        val conversationId = getConversationId(currentUserId, otherUserId)
        return try {
            val conversationRef = firestore.collection("conversations").document(conversationId)
            val document = conversationRef.get().await()
            val expectedParticipants = setOf(currentUserId, otherUserId)

            if (document.exists()) {
                val data = document.data ?: emptyMap()
                val participants = (data["participants"] as? List<*>)?.filterIsInstance<String>()?.toSet().orEmpty()
                if (participants != expectedParticipants) {
                    return Result.failure(SecurityException("Huna ruhusa ya kufungua mazungumzo haya."))
                }
                val conversation = Conversation.fromMap(data, conversationId)
                _selectedConversation.postValue(conversation)
                Result.success(conversation)
            } else {
                val now = java.time.Instant.now().toString()
                val participants = listOf(currentUserId, otherUserId).sorted()
                // Match the website schema and its Firestore rule allowlist exactly.
                val data = mapOf(
                    "type" to "direct",
                    "participants" to participants,
                    "related" to emptyMap<String, Any>(),
                    "lastMessageAt" to now,
                    "lastReadAt" to emptyMap<String, Any>(),
                    "unread" to participants.associateWith { 0 },
                    "typing" to null,
                    "status" to "active",
                    "createdAt" to now,
                    "updatedAt" to now
                )
                conversationRef.set(data).await()
                @Suppress("UNCHECKED_CAST")
                val created = Conversation.fromMap(data.filterValues { it != null } as Map<String, Any>, conversationId)
                _selectedConversation.postValue(created)
                Result.success(created)
            }
        } catch (e: Exception) {
            Log.e("ChatRepository", "Failed to get or start conversation", e)
            Result.failure(e)
        }
    }

    /**
     * Generate the same deterministic conversation ID as the Web App.
     * Web App: conv_<sorted_currentUserId_partnerUid>
     */
    suspend fun searchUsers(query: String): Result<List<UserProfile>> {
        val uid = FirebaseUtil.getCurrentUserId()
            ?: return Result.failure(SecurityException("Ingia ili kutafuta wanachama."))
        val normalized = query.trim()
        if (normalized.length < 2) return Result.failure(IllegalArgumentException("Andika angalau herufi mbili."))
        return try {
            val users = firestore.collection("userCards")
                .orderBy("displayName")
                .startAt(normalized)
                .endAt(normalized + "")
                .limit(20)
                .get().await().documents.mapNotNull { document ->
                    if (!document.exists() || document.id == uid) null
                    else UserProfile.fromMap(document.data ?: emptyMap(), document.id)
                }
            Result.success(users)
        } catch (error: Exception) {
            Log.e("ChatRepository", "Member search failed", error)
            Result.failure(error)
        }
    }

    fun getConversationId(currentUserId: String, otherUserId: String): String {
        val sorted = listOf(currentUserId, otherUserId).sorted().joinToString("_")
        return "conv_$sorted"
    }

    /**
     * Start listening to conversations for the current user.
     */
    fun startListening() {
        val currentUserId = FirebaseUtil.getCurrentUserId() ?: return
        if (listeningUserId == currentUserId && conversationListener != null) return
        stopListening()
        listeningUserId = currentUserId

        conversationListener = firestore.collection("conversations")
            .whereArrayContains("participants", currentUserId)
            .addSnapshotListener { snapshots, error ->
                if (error != null) {
                    Log.e("ChatRepository", "Conversations listener error", error)
                    return@addSnapshotListener
                }

                val conversationsList = snapshots?.documents?.mapNotNull { document ->
                    val data = document.data ?: return@mapNotNull null
                    val conversation = Conversation.fromMap(data, document.id)
                    if (currentUserId !in conversation.participants) null else conversation
                }.orEmpty().sortedByDescending { it.updatedAt ?: it.lastMessageTime }

                _conversations.value = conversationsList
            }
    }

    /**
     * Start listening to messages for a specific conversation.
     */
    fun startListeningMessages(conversationId: String) {
        val currentUserId = FirebaseUtil.getCurrentUserId() ?: return
        if (conversationId.isBlank()) return
        if (messagesConversationId == conversationId && messagesCurrentUserId == currentUserId && conversationAccessListener != null) return
        stopListeningMessages()
        messagesConversationId = conversationId
        messagesCurrentUserId = currentUserId
        _messages.value = emptyList()

        conversationAccessListener = firestore.collection("conversations").document(conversationId)
            .addSnapshotListener { conversationSnapshot, conversationError ->
                if (conversationError != null) {
                    Log.e("ChatRepository", "Conversation authorization/listener error", conversationError)
                    return@addSnapshotListener
                }
                val participants = (conversationSnapshot?.get("participants") as? List<*>)
                    ?.filterIsInstance<String>()?.toSet().orEmpty()
                if (currentUserId !in participants) {
                    messageQueryListener?.remove()
                    messageQueryListener = null
                    _messages.value = emptyList()
                    return@addSnapshotListener
                }
                if (listeningConversationId != conversationId || listeningParticipants != participants) {
                    listeningConversationId = conversationId
                    listeningParticipants = participants
                    attachAuthorizedMessageListener(conversationId)
                }
            }
    }

    private fun attachAuthorizedMessageListener(conversationId: String) {
        messageQueryListener?.remove()
        messageQueryListener = firestore.collection("conversations").document(conversationId)
            .collection("messages")
            // Web group messages use `at`; direct messages use `createdAt`. Ordering a query on
            // a missing field silently omits those documents from Android's group history.
            .orderBy(if (conversationId.startsWith("conv_group_")) "at" else "createdAt", Query.Direction.ASCENDING)
            .addSnapshotListener { snapshots, error ->
                if (error != null) {
                    Log.e("ChatRepository", "Messages listener error", error)
                    return@addSnapshotListener
                }
                val allowedSenders = listeningParticipants
                _messages.value = snapshots?.documents?.mapNotNull { document ->
                    val data = document.data ?: return@mapNotNull null
                    val senderId = data["senderId"] as? String ?: return@mapNotNull null
                    if (senderId !in allowedSenders) return@mapNotNull null
                    val mappedData = if (data.containsKey("text") && !data.containsKey("content")) {
                        data + ("content" to (data["text"] as? String).orEmpty())
                    } else data
                    Message.fromMap(mappedData, document.id).also { it.messageId = document.id }
                } ?: emptyList()
            }
    }

    /**
     * Send a message to a conversation.
     */
    suspend fun sendMessage(
        conversationId: String,
        content: String,
        type: Message.Type = Message.Type.TEXT,
        metadata: Map<String, Any> = emptyMap()
    ): Result<Message> {
        val currentUserId = FirebaseUtil.getCurrentUserId() ?: return Result.failure(IllegalStateException("No user signed in"))

        // Get sender profile for name/photo
        val senderName = userRepository.getCurrentUserProfile()?.displayName ?: "User"
        val senderPhotoUrl = userRepository.getCurrentUserProfile()?.photoUrl

        if (content.isBlank()) return Result.failure(IllegalArgumentException("Ujumbe hauwezi kuwa tupu."))
        return try {
            val conversationRef = firestore.collection("conversations").document(conversationId)
            val conversationSnapshot = conversationRef.get().await()
            if (!conversationSnapshot.exists()) return Result.failure(IllegalStateException("Mazungumzo hayapo."))
            val participants = (conversationSnapshot.get("participants") as? List<*>)
                ?.filterIsInstance<String>()?.toSet().orEmpty()
            val groupId = conversationSnapshot.getString("groupId")
            val isGroup = conversationSnapshot.getString("type") == "group" &&
                !groupId.isNullOrBlank() && conversationId == "conv_group_$groupId"
            if (currentUserId !in participants || (!isGroup && participants.size != 2) || (isGroup && participants.size < 1)) {
                return Result.failure(SecurityException("Huna ruhusa ya kutuma ujumbe kwenye mazungumzo haya."))
            }
            if (isGroup) {
                val membership = firestore.collection("chatGroups").document(groupId!!)
                    .collection("members").document(currentUserId).get().await()
                if (!membership.exists() || membership.getString("status") != "active") {
                    return Result.failure(SecurityException("Uanachama wa kikundi hiki haupo active."))
                }
            }
            val now = java.time.Instant.now().toString()
            val messageRef = conversationRef.collection("messages").document()
            val message = Message(
                messageId = messageRef.id,
                conversationId = conversationId,
                senderId = currentUserId,
                senderName = senderName,
                senderPhotoUrl = senderPhotoUrl,
                content = content.trim(),
                type = type,
                metadata = metadata,
                createdAt = System.currentTimeMillis()
            )
            val messageFields = linkedMapOf<String, Any>(
                "senderId" to currentUserId,
                "text" to content.trim(),
                "createdAt" to now,
                "type" to type.name.lowercase(),
                "readBy" to listOf(currentUserId)
            )
            if (isGroup) {
                // Group Web clients consume senderUid + at; keep both schemas aligned for cross-client history.
                messageFields["senderUid"] = currentUserId
                messageFields["at"] = now
                messageFields["mentions"] = emptyList<String>()
            }
            if (senderName.isNotBlank()) messageFields["senderName"] = senderName
            senderPhotoUrl?.let { messageFields["senderPhoto"] = it }
            metadata.takeIf { it.isNotEmpty() }?.let { messageFields["metadata"] = it }

            val recipients = participants.filter { it != currentUserId }
            val batch = firestore.batch()
            batch.set(messageRef, messageFields)
            val conversationPatch = linkedMapOf<String, Any>(
                "lastMessage" to mapOf("text" to content.trim().take(120), "senderId" to currentUserId, "at" to now, "type" to type.name.lowercase()),
                "lastMessageAt" to now,
                "updatedAt" to now
            )
            if (isGroup) {
                recipients.forEach { recipient ->
                    conversationPatch["unread.$recipient"] = com.google.firebase.firestore.FieldValue.increment(1)
                }
            } else {
                val otherUserId = recipients.single()
                conversationPatch["unread.$otherUserId"] = com.google.firebase.firestore.FieldValue.increment(1)
                conversationPatch["deletedForUser.$currentUserId"] = false
                conversationPatch["deletedForUser.$otherUserId"] = false
            }
            batch.update(conversationRef, conversationPatch)
            batch.commit().await()
            // Same in-app notification-centre entry the website writes (34-chat-core.js notify()).
            // Best-effort: the message is already delivered; a failure here must not fail the send.
            val mutedMap = conversationSnapshot.get("muted") as? Map<*, *> ?: emptyMap<Any, Any>()
            recipients.forEach { recipient ->
                if (mutedMap[recipient] != true) {
                    firestore.collection("notifications").add(mapOf(
                        "userId" to recipient,
                        "title" to "Ujumbe Mpya",
                        "body" to content.trim().take(120),
                        "createdAt" to now,
                        "read" to false,
                        "type" to "chat",
                        "conversationId" to conversationId,
                        "fromUid" to currentUserId
                    )).addOnFailureListener { error ->
                        Log.w("ChatRepository", "Notification-centre entry not written", error)
                    }
                }
            }
            Result.success(message)
        } catch (e: Exception) {
            Log.e("ChatRepository", "Failed to send message", e)
            Result.failure(e)
        }
    }

    /**
     * Toggle one of the product's supported reactions. Direct-message writes use a per-user map
     * whose security-rule diff can be restricted to the caller's uid; group messages retain the
     * existing emoji -> [uids] schema consumed by the hosted group chat.
     */
    suspend fun toggleReaction(conversationId: String, messageId: String, emoji: String): Result<Unit> {
        val uid = FirebaseUtil.getCurrentUserId() ?: return Result.failure(IllegalStateException("Ingia ili kuitikia ujumbe."))
        val supported = setOf("👍", "❤️", "😂", "😮", "😢", "🙏")
        if (conversationId.isBlank() || messageId.isBlank() || emoji !in supported) {
            return Result.failure(IllegalArgumentException("Emoji ya mwitikio haikubaliki."))
        }
        return runCatching {
            val ref = firestore.collection("conversations").document(conversationId).collection("messages").document(messageId)
            val isGroup = conversationId.startsWith("conv_group_")
            firestore.runTransaction { tx ->
                val snap = tx.get(ref)
                check(snap.exists()) { "Ujumbe haupatikani." }
                if (isGroup) {
                    val reactions = (snap.get("reactions") as? Map<*, *>)?.entries?.mapNotNull { (key, value) ->
                        val reactionEmoji = key as? String ?: return@mapNotNull null
                        reactionEmoji to ((value as? List<*>)?.mapNotNull { it as? String }?.toMutableList() ?: mutableListOf())
                    }?.toMap()?.toMutableMap() ?: mutableMapOf()
                    val users = reactions[emoji] ?: mutableListOf()
                    if (uid in users) users.removeAll { it == uid } else users.add(uid)
                    if (users.isEmpty()) reactions.remove(emoji) else reactions[emoji] = users
                    tx.update(ref, "reactions", reactions)
                } else {
                    val byUser = (snap.get("reactionByUser") as? Map<*, *>)?.entries?.mapNotNull { (key, value) ->
                        val userId = key as? String ?: return@mapNotNull null
                        userId to ((value as? List<*>)?.mapNotNull { it as? String }?.toMutableList() ?: mutableListOf())
                    }?.toMap()?.toMutableMap() ?: mutableMapOf()
                    val emojis = byUser[uid] ?: run {
                        val legacy = (snap.get("reactions") as? Map<*, *>) ?: emptyMap<Any, Any>()
                        legacy.entries.mapNotNull { (key, value) ->
                            val oldEmoji = key as? String ?: return@mapNotNull null
                            if ((value as? List<*>)?.contains(uid) == true) oldEmoji else null
                        }.toMutableList()
                    }
                    if (emoji in emojis) emojis.removeAll { it == emoji } else emojis.add(emoji)
                    byUser[uid] = emojis // retain empty uid entry to prevent a legacy reaction reappearing.
                    tx.update(ref, "reactionByUser", byUser)
                }
                Unit
            }.await()
        }
    }

    /**
     * Mark messages as read for a user.
     */
    suspend fun markMessagesRead(conversationId: String, userId: String) {
        if (conversationId.isBlank() || userId.isBlank() || FirebaseUtil.getCurrentUserId() != userId) return
        try {
            firestore.collection("conversations").document(conversationId)
                .update(mapOf(
                    "lastReadAt.$userId" to java.time.Instant.now().toString(),
                    "unread.$userId" to 0
                )).await()
        } catch (e: Exception) {
            Log.e("ChatRepository", "Failed to mark messages read", e)
        }
    }

    /**
     * Get conversation by ID.
     */
    suspend fun getConversation(conversationId: String): Result<Conversation> {
        return try {
            val document = firestore.collection("conversations").document(conversationId).get().await()
            if (document.exists()) {
                Result.success(Conversation.fromMap(document.data!!, conversationId))
            } else {
                Result.failure(IllegalStateException("Conversation not found"))
            }
        } catch (e: Exception) {
            Log.e("ChatRepository", "Failed to get conversation", e)
            Result.failure(e)
        }
    }

    /**
     * Start listening to conversations and messages for a conversation.
     */
    fun startConversation(conversationId: String) {
        val currentUserId = FirebaseUtil.getCurrentUserId() ?: return
        stopListening()
        stopListeningMessages()

        startListening()
        startListeningMessages(conversationId)
    }

    /**
     * Stop all listeners.
     */
    fun stopListening() {
        conversationListener?.remove()
        conversationListener = null
        listeningUserId = null
        _conversations.value = emptyList()
    }

    fun stopListeningMessages() {
        conversationAccessListener?.remove()
        conversationAccessListener = null
        messageQueryListener?.remove()
        messageQueryListener = null
        messagesConversationId = null
        messagesCurrentUserId = null
        listeningConversationId = null
        listeningParticipants = emptySet()
        _messages.value = emptyList()
    }

    fun cleanup() {
        stopListening()
        stopListeningMessages()
    }
}