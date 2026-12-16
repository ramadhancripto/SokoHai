package com.sokohai.app.mobile.data.model

import com.google.firebase.firestore.Exclude
import com.google.firebase.firestore.ServerTimestamp
import kotlinx.serialization.Serializable

/**
 * Conversation data model matching Firestore 'conversations' collection structure.
 * Aligns with existing SokoHai web app conversation data structure.
 */
@Serializable
data class Conversation(
    @Exclude
    var conversationId: String = "",

    // Participants
    var participants: List<String> = emptyList(),
    var participantMeta: Map<String, ParticipantMeta> = emptyMap(),

    // Last message info
    var lastMessage: String? = null,
    var lastMessageTime: Long = 0L,
    var lastMessageSenderId: String? = null,
    var lastMessageType: Message.Type? = null,

    // Unread counts per participant
    var unreadCounts: Map<String, Int> = emptyMap(),

    // Read receipts
    var lastReadAt: Map<String, Long> = emptyMap(),

    // Typing indicators
    var typing: Map<String, Boolean> = emptyMap(),

    // Related entities (product, order, etc.)
    var related: RelatedEntity? = null,

    // Status and Web schema identity (direct + chatGroups-backed group conversation)
    var status: ConversationStatus = ConversationStatus.ACTIVE,
    var type: String = "direct",
    var groupId: String? = null,
    var name: String? = null,
    var avatar: String? = null,

    // Timestamps
    var createdAt: Long? = null,

    var updatedAt: Long? = null
) {
    @Exclude
    fun getOtherParticipant(currentUserId: String): String? {
        return participants.find { it != currentUserId }
    }

    @Exclude
    fun getUnreadCount(currentUserId: String): Int {
        return unreadCounts[currentUserId] ?: 0
    }

    @Exclude
    fun toMap(): Map<String, Any> {
        return mapOf(
            "conversationId" to conversationId,
            "participants" to participants,
            "participantMeta" to participantMeta.mapValues { it.value.toMap() },
            "lastMessage" to lastMessage,
            "lastMessageTime" to lastMessageTime,
            "lastMessageSenderId" to lastMessageSenderId,
            "lastMessageType" to lastMessageType?.name,
            "unreadCounts" to unreadCounts,
            "lastReadAt" to lastReadAt,
            "typing" to typing,
            "related" to related?.toMap(),
            "status" to status.name.lowercase(),
            "type" to type,
            "groupId" to groupId,
            "name" to name,
            "avatar" to avatar,
            "createdAt" to createdAt,
            "updatedAt" to updatedAt
        ) as Map<String, Any>
    }

    companion object {
        private fun parseMillis(value: Any?): Long = when (value) {
            is Number -> value.toLong()
            is com.google.firebase.Timestamp -> value.toDate().time
            is java.util.Date -> value.time
            is String -> try { java.time.Instant.parse(value).toEpochMilli() } catch (_: Exception) {
                value.toLongOrNull() ?: 0L
            }
            else -> 0L
        }

        fun fromMap(map: Map<String, Any>, conversationId: String): Conversation {
            return Conversation(
                conversationId = conversationId,
                participants = (map["participants"] as? List<Any>)?.map { it.toString() } ?: emptyList(),
                participantMeta = (map["participantMeta"] as? Map<String, Any>)?.mapValues { (k, v) ->
                    ParticipantMeta.fromMap(v as Map<String, Any>)
                } ?: emptyMap(),
                lastMessage = when (val last = map["lastMessage"]) {
                    is String -> last
                    is Map<*, *> -> last["text"] as? String
                    else -> null
                },
                lastMessageTime = parseMillis(map["lastMessageAt"] ?: map["lastMessageTime"] ?: map["updatedAt"]),
                lastMessageSenderId = (map["lastMessage"] as? Map<*, *>)?.get("senderId") as? String
                    ?: map["lastMessageSenderId"] as? String,
                lastMessageType = ((map["lastMessage"] as? Map<*, *>)?.get("type") as? String
                    ?: map["lastMessageType"] as? String)?.let { raw ->
                    Message.Type.values().firstOrNull { it.name.equals(raw, ignoreCase = true) }
                },
                unreadCounts = ((map["unread"] ?: map["unreadCounts"]) as? Map<String, Any>)
                    ?.mapValues { (_, v) -> (v as? Number)?.toInt() ?: 0 } ?: emptyMap(),
                lastReadAt = (map["lastReadAt"] as? Map<String, Any>)?.mapValues { (_, v) -> parseMillis(v) } ?: emptyMap(),
                typing = (map["typing"] as? Map<String, Any>)?.mapValues { (_, v) -> (v as? Boolean) ?: false } ?: emptyMap(),
                related = (map["related"] as? Map<String, Any>)?.let { RelatedEntity.fromMap(it) },
                // Firestore Web clients persist lowercase states ("active", "archived"); older
                // native enum parsing used valueOf() case-sensitively and crashed the entire
                // snapshot map on the first ordinary Web-created conversation.
                status = (map["status"] as? String)?.let { raw ->
                    ConversationStatus.values().firstOrNull { it.name.equals(raw, ignoreCase = true) }
                } ?: ConversationStatus.ACTIVE,
                type = (map["type"] as? String)?.lowercase() ?: if (conversationId.startsWith("conv_group_")) "group" else "direct",
                groupId = map["groupId"] as? String ?: conversationId.takeIf { it.startsWith("conv_group_") }?.removePrefix("conv_group_"),
                name = (map["name"] as? String)?.takeIf { it.isNotBlank() },
                avatar = map["avatar"] as? String,
                createdAt = parseMillis(map["createdAt"]),
                updatedAt = parseMillis(map["updatedAt"])
            )
        }
    }
}

/**
 * Participant metadata for conversation.
 */
@Serializable
data class ParticipantMeta(
    var name: String = "",
    var photoUrl: String? = null,
    var role: String = "user",
    var verified: Boolean = false
) {
    fun toMap(): Map<String, Any> = mapOf(
        "name" to name,
        "photoUrl" to photoUrl,
        "role" to role,
        "verified" to verified
    ) as Map<String, Any>

    companion object {
        fun fromMap(map: Map<String, Any>): ParticipantMeta {
            return ParticipantMeta(
                name = map["name"] as? String ?: "",
                photoUrl = map["photoUrl"] as? String,
                role = map["role"] as? String ?: "user",
                verified = map["verified"] as? Boolean ?: false
            )
        }
    }
}

/**
 * Related entity (product, order, etc.) for conversation context.
 */
@Serializable
data class RelatedEntity(
    var type: RelatedType = RelatedType.PRODUCT,
    var id: String = "",
    var title: String = "",
    var imageUrl: String? = null
) {
    fun toMap(): Map<String, Any> = mapOf(
        "type" to type.name,
        "id" to id,
        "title" to title,
        "imageUrl" to imageUrl
    ) as Map<String, Any>

    companion object {
        fun fromMap(map: Map<String, Any>): RelatedEntity {
            return RelatedEntity(
                type = RelatedType.valueOf(map["type"] as? String ?: "PRODUCT"),
                id = map["id"] as? String ?: "",
                title = map["title"] as? String ?: "",
                imageUrl = map["imageUrl"] as? String
            )
        }
    }
}

@Serializable
enum class RelatedType {
    PRODUCT,
    ORDER,
    SERVICE,
    GROUP
}

@Serializable
enum class ConversationStatus {
    ACTIVE,
    ARCHIVED,
    BLOCKED,
    DELETED
}
