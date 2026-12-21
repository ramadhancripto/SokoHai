package com.sokohai.app.mobile.data.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ConversationWebSchemaTest {
    @Test
    fun parsesLowercaseWebConversationStatusWithoutThrowing() {
        val conversation = Conversation.fromMap(
            mapOf("participants" to listOf("buyer", "seller"), "status" to "active", "type" to "direct"),
            "conv_buyer_seller"
        )
        assertEquals(ConversationStatus.ACTIVE, conversation.status)
        assertEquals("direct", conversation.type)
    }

    @Test
    fun parsesGroupIdentityAndLowercaseArchivedStatus() {
        val conversation = Conversation.fromMap(
            mapOf(
                "participants" to listOf("owner", "member"),
                "status" to "archived",
                "type" to "group",
                "groupId" to "g_test_123",
                "name" to "Test group",
                "avatar" to "🌿"
            ),
            "conv_group_g_test_123"
        )
        assertEquals(ConversationStatus.ARCHIVED, conversation.status)
        assertEquals("group", conversation.type)
        assertEquals("g_test_123", conversation.groupId)
        assertEquals("Test group", conversation.name)
        assertEquals("🌿", conversation.avatar)
    }

    @Test
    fun infersGroupIdFromCanonicalConversationIdWhenFieldIsAbsent() {
        val conversation = Conversation.fromMap(mapOf("status" to "ACTIVE"), "conv_group_g_abc")
        assertEquals("group", conversation.type)
        assertEquals("g_abc", conversation.groupId)
    }

    @Test
    fun unknownStatusDefaultsSafelyToActive() {
        val conversation = Conversation.fromMap(mapOf("status" to "future-status"), "conv_a_b")
        assertEquals(ConversationStatus.ACTIVE, conversation.status)
    }

    @Test
    fun preservesKnownLowercaseDeletedStatus() {
        val conversation = Conversation.fromMap(mapOf("status" to "deleted"), "conv_a_b")
        assertEquals(ConversationStatus.DELETED, conversation.status)
    }

    @Test
    fun parsesHostedGroupMessageSenderPhotoAndAtTimestamp() {
        val message = Message.fromMap(
            mapOf(
                "senderUid" to "group-sender",
                "senderName" to "Group member",
                "senderPhoto" to "https://example.test/avatar.png",
                "text" to "group hello",
                "at" to "2026-12-14T10:15:30.000Z"
            ),
            "group-message"
        )
        assertEquals("group-sender", message.senderId)
        assertEquals("https://example.test/avatar.png", message.senderPhotoUrl)
        assertEquals("group hello", message.content)
        assertEquals(java.time.Instant.parse("2026-12-14T10:15:30.000Z").toEpochMilli(), message.createdAt)
    }

    @Test
    fun messageReactionMapNormalizesLegacyAndPerUserShapes() {
        val message = Message.fromMap(
            mapOf(
                "senderId" to "sender",
                "text" to "hello",
                "reactions" to mapOf("👍" to listOf("legacy-user")),
                "reactionByUser" to mapOf("new-user" to listOf("❤️", "😂"))
            ),
            "m1"
        )
        assertEquals(listOf("legacy-user"), message.normalizedReactions()["👍"])
        assertEquals(listOf("new-user"), message.normalizedReactions()["❤️"])
        assertEquals(listOf("new-user"), message.normalizedReactions()["😂"])
        assertNull(message.normalizedReactions()["🙏"])
    }
}
