package com.sokohai.app.mobile.notifications

import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow

/**
 * Native -> web events for the hybrid WebView (delivered by SokoHaiWebBridge).
 * [CALLS/PUSH 2026-12-12]
 */
sealed class NativeBridgeEvent {
    /** FCM rotated this device's token; the signed-in web session must re-register it. */
    data class PushToken(val token: String) : NativeBridgeEvent()

    /** The user pressed "Kata simu" on the ongoing-call notification. */
    data object HangUpCall : NativeBridgeEvent()
}

object NativeBridgeEvents {
    private val events = MutableSharedFlow<NativeBridgeEvent>(
        replay = 0,
        extraBufferCapacity = 8,
        onBufferOverflow = BufferOverflow.DROP_OLDEST
    )
    val flow: SharedFlow<NativeBridgeEvent> = events.asSharedFlow()

    fun emit(event: NativeBridgeEvent) {
        events.tryEmit(event)
    }
}
