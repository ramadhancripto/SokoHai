package com.sokohai.app.mobile.ui.web

/** One platform launch at a time. Abandoning its recipient does not free the slot
 * until Android returns that launch's result. All calls are on the UI thread. */
internal class ActivityResultSlot<T>(platformResultOutstanding: Boolean = false) {
    private var busy = platformResultOutstanding
    val hasRecipient: Boolean get() = receive != null
    private var receive: ((T?) -> Unit)? = null

    fun begin(callback: (T?) -> Unit): Boolean {
        if (busy) return false
        busy = true
        receive = callback
        return true
    }

    fun cancelRecipient(notify: Boolean = true) {
        val callback = receive
        receive = null
        if (notify) callback?.invoke(null)
    }

    fun complete(result: T?) {
        val callback = receive
        receive = null
        busy = false
        callback?.invoke(result)
    }
}
