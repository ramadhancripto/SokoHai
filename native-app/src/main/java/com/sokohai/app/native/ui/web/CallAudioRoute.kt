package com.sokohai.app.mobile.ui.web

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build

/** Applies a communication route only after an in-call user action. No Bluetooth scan or pairing. */
internal class CallAudioRoute(context: Context) {
    private val audio = context.getSystemService(AudioManager::class.java)
    private var changedModeFrom: Int? = null
    private var ownsDevice = false
    private var legacySpeakerBefore: Boolean? = null

    @Suppress("DEPRECATION")
    @SuppressLint("MissingPermission") // Only AudioManager communication APIs; reject if the OS denies access.
    fun select(route: String): Boolean {
        val manager = audio ?: return false
        return try {
            if (route == "auto") {
                clear()
                true
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val devices = manager.availableCommunicationDevices
                val device = devices.firstOrNull { routeFor(it.type) == route } ?: return false
                enterCommunicationMode(manager)
                val accepted = manager.setCommunicationDevice(device)
                if (accepted) ownsDevice = true else if (!ownsDevice) clear()
                accepted
            } else if (route == "speaker") {
                // Before API 31 there is no equivalent endpoint-selection API. Let Android
                // handle paired Bluetooth/wired and earpiece automatically in default mode.
                if (legacySpeakerBefore == null) legacySpeakerBefore = manager.isSpeakerphoneOn
                enterCommunicationMode(manager)
                manager.isSpeakerphoneOn = true
                manager.isSpeakerphoneOn.also { if (!it) clear() }
            } else false
        } catch (_: RuntimeException) {
            clear()
            false
        }
    }

    fun options(): List<String> = try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val routes = audio?.availableCommunicationDevices.orEmpty().mapNotNull { routeFor(it.type) }
            listOf("auto") + listOf("speaker", "earpiece", "bluetooth", "wired").filter { it in routes }
        } else if (audio != null) listOf("auto", "speaker") else listOf("auto")
    } catch (_: RuntimeException) {
        listOf("auto")
    }

    @Suppress("DEPRECATION")
    fun clear() {
        val manager = audio ?: return
        if (ownsDevice && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            runCatching { manager.clearCommunicationDevice() }
        }
        ownsDevice = false
        legacySpeakerBefore?.let { original ->
            runCatching { if (manager.isSpeakerphoneOn) manager.isSpeakerphoneOn = original }
        }
        legacySpeakerBefore = null
        changedModeFrom?.let { original ->
            runCatching { if (manager.mode == AudioManager.MODE_IN_COMMUNICATION) manager.mode = original }
        }
        changedModeFrom = null
    }

    private fun enterCommunicationMode(manager: AudioManager) {
        val mode = manager.mode
        if (mode == AudioManager.MODE_NORMAL) {
            changedModeFrom = mode
            manager.mode = AudioManager.MODE_IN_COMMUNICATION
        }
    }

    private fun routeFor(type: Int) = when (type) {
        AudioDeviceInfo.TYPE_BUILTIN_SPEAKER -> "speaker"
        AudioDeviceInfo.TYPE_BUILTIN_EARPIECE -> "earpiece"
        AudioDeviceInfo.TYPE_BLUETOOTH_SCO, AudioDeviceInfo.TYPE_BLE_HEADSET,
        AudioDeviceInfo.TYPE_BLE_SPEAKER, AudioDeviceInfo.TYPE_HEARING_AID -> "bluetooth"
        AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
        AudioDeviceInfo.TYPE_USB_HEADSET -> "wired"
        else -> null
    }
}
