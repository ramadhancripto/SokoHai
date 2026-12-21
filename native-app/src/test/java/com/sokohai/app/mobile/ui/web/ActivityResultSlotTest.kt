package com.sokohai.app.mobile.ui.web

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ActivityResultSlotTest {
    private val slot = ActivityResultSlot<String>()
    private val received = mutableListOf<String?>()

    @Test fun rejectsOverlappingLaunchWithoutReplacingRecipient() {
        assertTrue(slot.begin { received.add(it) })
        assertFalse(slot.begin { error("Overlapping recipient ran") })
        slot.complete("first")
        assertEquals(listOf("first"), received)
    }

    @Test fun cancelsRecipientExactlyOnce() {
        assertTrue(slot.begin { received.add(it) })
        slot.cancelRecipient()
        slot.cancelRecipient()
        assertEquals(listOf<String?>(null), received)
    }

    @Test fun drainsLateResultWithoutDeliveringIt() {
        assertTrue(slot.begin { received.add(it) })
        slot.cancelRecipient()
        assertFalse(slot.begin { error("Late result could reach a new recipient") })
        slot.complete("stale")
        assertEquals(listOf<String?>(null), received)
    }

    @Test fun rendererLossDropsCallbackButKeepsPlatformLaunchReserved() {
        assertTrue(slot.begin { error("A dead renderer must not be called") })
        slot.cancelRecipient(notify = false)
        assertFalse(slot.hasRecipient)
        assertFalse(slot.begin { error("Replacement page must wait for the old result") })
        slot.complete("old")
        assertTrue(slot.begin { received.add(it) })
        slot.complete("replacement")
        assertEquals(listOf("replacement"), received)
    }

    @Test fun restoredPlatformLaunchDrainsWithoutAWebRecipient() {
        val restored = ActivityResultSlot<String>(platformResultOutstanding = true)
        assertFalse(restored.hasRecipient)
        assertFalse(restored.begin { error("A recreated page must not receive the old result") })
        restored.complete("stale")
        assertTrue(restored.begin { received.add(it) })
        restored.complete("fresh")
        assertEquals(listOf("fresh"), received)
    }

    @Test fun acceptsNewLaunchAfterOldPlatformResultReturns() {
        assertTrue(slot.begin { received.add(it) })
        slot.cancelRecipient()
        slot.complete("stale")
        assertTrue(slot.begin { received.add(it) })
        slot.complete("new")
        assertEquals(listOf(null, "new"), received)
    }
}
