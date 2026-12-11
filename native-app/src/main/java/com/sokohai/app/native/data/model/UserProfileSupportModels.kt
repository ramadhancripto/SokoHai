package com.sokohai.app.mobile.data.model

import kotlinx.serialization.Serializable

@Serializable
data class GeoPoint(
    val lat: Double = 0.0,
    val lng: Double = 0.0
) {
    fun toMap(): Map<String, Any> = mapOf("lat" to lat, "lng" to lng)

    companion object {
        fun fromMap(map: Map<String, Any>): GeoPoint {
            val latitude = (map["lat"] ?: map["latitude"] ?: map["_latitude"]) as? Number
            val longitude = (map["lng"] ?: map["lon"] ?: map["longitude"] ?: map["_longitude"]) as? Number
            return GeoPoint(latitude?.toDouble() ?: 0.0, longitude?.toDouble() ?: 0.0)
        }
    }
}

enum class UserRole {
    BUYER, SELLER, PROVIDER, SERVICE_PROVIDER, TRANSPORTER, DRIVER, BUSINESS, AGENT, ADMIN
}

enum class VerificationStatus {
    UNVERIFIED, PENDING, VERIFIED, REJECTED, UNDER_REVIEW
}

/*
 * Preferences are kept as flexible maps because the Web application stores
 * nested preference groups and may add keys independently of the Android app.
 */
data class NotificationPreferences(
    val values: Map<String, Any> = emptyMap()
) {
    fun toMap(): Map<String, Any> = values

    companion object {
        fun fromMap(map: Map<String, Any>): NotificationPreferences =
            NotificationPreferences(map.toMap())
    }
}

data class PrivacySettings(
    val values: Map<String, Any> = emptyMap()
) {
    fun toMap(): Map<String, Any> = values

    companion object {
        fun fromMap(map: Map<String, Any>): PrivacySettings =
            PrivacySettings(map.toMap())
    }
}
