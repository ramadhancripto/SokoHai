package com.sokohai.app.mobile.data.model
import com.sokohai.app.mobile.util.FirebaseUtil

import com.google.firebase.firestore.Exclude
import com.google.firebase.firestore.ServerTimestamp
import kotlinx.serialization.Serializable
import kotlinx.serialization.Contextual

/**
 * Message data model matching Firestore 'conversations/{conversationId}/messages/{messageId}' structure.
 * Aligns with existing SokoHai web app message data structure.
 */
@Serializable
data class Message(
    @Exclude
    var messageId: String = "",

    // Conversation reference
    var conversationId: String = "",

    // Sender info
    var senderId: String = "",
    var senderName: String = "",
    var senderPhotoUrl: String? = null,

    // Message content
    var content: String = "",
    var type: Type = Type.TEXT,
    var metadata: Map<String, @Contextual Any> = emptyMap(),
    // Web-compatible group reactions use emoji -> [uids]. Direct reactions use reactionByUser
    // so Firestore rules can safely constrain each account to its own map entry.
    var reactions: Map<String, List<String>> = emptyMap(),
    var reactionByUser: Map<String, List<String>> = emptyMap(),

    // Status tracking
    var readBy: List<String> = emptyList(),
    var deliveredAt: Long? = null,
    var readAt: Long? = null,

    // Reply/quote support
    var replyToMessageId: String? = null,
    var replyToContent: String? = null,
    var replyToSenderId: String? = null,

    // Edit/delete tracking
    var isEdited: Boolean = false,
    var editedAt: Long? = null,
    var isDeleted: Boolean = false,
    var deletedAt: Long? = null,

    // Timestamps
    var createdAt: Long? = null,

    var updatedAt: Long? = null
) {
    @Exclude
    fun normalizedReactions(): Map<String, List<String>> {
        if (reactionByUser.isEmpty()) return reactions
        val merged = linkedMapOf<String, MutableList<String>>()
        reactions.forEach { (emoji, users) ->
            users.filterNot { reactionByUser.containsKey(it) }.forEach { uid -> merged.getOrPut(emoji) { mutableListOf() }.add(uid) }
        }
        reactionByUser.forEach { (uid, emojis) -> emojis.forEach { emoji -> merged.getOrPut(emoji) { mutableListOf() }.add(uid) } }
        return merged.mapValues { it.value.distinct() }
    }

    @get:Exclude
    val isOwnMessage: Boolean
        get() = senderId == FirebaseUtil.getCurrentUserId()

    @get:Exclude
    val isRead: Boolean
        get() = FirebaseUtil.getCurrentUserId()?.let { readBy.contains(it) } ?: false

    @get:Exclude
    val isDelivered: Boolean
        get() = deliveredAt != null

    @Exclude
    fun toMap(): Map<String, Any> {
        return mapOf(
            "messageId" to messageId,
            "conversationId" to conversationId,
            "senderId" to senderId,
            "senderName" to senderName,
            "senderPhotoUrl" to senderPhotoUrl,
            "content" to content,
            "type" to type.name,
            "metadata" to metadata,
            "reactions" to reactions,
            "reactionByUser" to reactionByUser,
            "readBy" to readBy,
            "deliveredAt" to deliveredAt,
            "readAt" to readAt,
            "replyToMessageId" to replyToMessageId,
            "replyToContent" to replyToContent,
            "replyToSenderId" to replyToSenderId,
            "isEdited" to isEdited,
            "editedAt" to editedAt,
            "isDeleted" to isDeleted,
            "deletedAt" to deletedAt,
            "createdAt" to createdAt,
            "updatedAt" to updatedAt
        ) as Map<String, Any>
    }

    companion object {
        private fun parseTimestamp(value: Any?): Long? = when (value) {
            is Number -> value.toLong()
            is com.google.firebase.Timestamp -> value.toDate().time
            is java.util.Date -> value.time
            is String -> try { java.time.Instant.parse(value).toEpochMilli() } catch (_: Exception) {
                value.toLongOrNull()
            }
            else -> null
        }

        fun fromMap(map: Map<String, Any>, messageId: String): Message {
            return Message(
                messageId = messageId,
                conversationId = map["conversationId"] as? String ?: "",
                // Direct chat stores senderId/senderPhotoUrl; hosted group messages use
                // senderUid/senderPhoto. Normalize both so alignment and ownership work cross-client.
                senderId = map["senderId"] as? String ?: map["senderUid"] as? String ?: "",
                senderName = map["senderName"] as? String ?: "",
                senderPhotoUrl = map["senderPhotoUrl"] as? String ?: map["senderPhoto"] as? String,
                content = map["content"] as? String ?: map["text"] as? String ?: "",
                type = (map["type"] as? String)?.let { raw ->
                    Type.values().firstOrNull { it.name.equals(raw, ignoreCase = true) } ?: Type.TEXT
                } ?: Type.TEXT,
                metadata = (map["metadata"] as? Map<String, Any>) ?: emptyMap(),
                reactions = (map["reactions"] as? Map<*, *>)?.mapNotNull { (emoji, users) ->
                    val key = emoji as? String ?: return@mapNotNull null
                    key to ((users as? List<*>)?.mapNotNull { it as? String } ?: emptyList())
                }?.toMap() ?: emptyMap(),
                reactionByUser = (map["reactionByUser"] as? Map<*, *>)?.mapNotNull { (uid, emojis) ->
                    val key = uid as? String ?: return@mapNotNull null
                    key to ((emojis as? List<*>)?.mapNotNull { it as? String } ?: emptyList())
                }?.toMap() ?: emptyMap(),
                readBy = (map["readBy"] as? List<Any>)?.map { it.toString() } ?: emptyList(),
                deliveredAt = parseTimestamp(map["deliveredAt"]),
                readAt = parseTimestamp(map["readAt"]),
                replyToMessageId = map["replyToMessageId"] as? String,
                replyToContent = map["replyToContent"] as? String,
                replyToSenderId = map["replyToSenderId"] as? String,
                isEdited = map["isEdited"] as? Boolean ?: false,
                editedAt = parseTimestamp(map["editedAt"]),
                isDeleted = map["isDeleted"] as? Boolean ?: false,
                deletedAt = parseTimestamp(map["deletedAt"]),
                createdAt = parseTimestamp(map["createdAt"] ?: map["at"]),
                updatedAt = parseTimestamp(map["updatedAt"])
            )
        }
    }
    /** Message type enumeration. */
    @Serializable
    enum class Type {
        TEXT,
        IMAGE,
        VIDEO,
        AUDIO,
        DOCUMENT,
        LOCATION,
        CONTACT,
        PRODUCT_CARD,
        ORDER_CARD,
        SYSTEM,
        EDITED,
        DELETED
    }
}

