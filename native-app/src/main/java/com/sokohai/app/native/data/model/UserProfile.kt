package com.sokohai.app.mobile.data.model

import com.google.firebase.Timestamp
import com.google.firebase.firestore.Exclude
import com.google.firebase.firestore.ServerTimestamp
/**
 * User profile data model matching Firestore 'users' collection structure.
 * Aligns with existing SokoHai web app user data structure.
 */
data class UserProfile(
    @Exclude
    var uid: String = "",

    var email: String = "",
    var fullName: String = "",
    var displayName: String = "",
    var phoneNumber: String = "",
    var photoUrl: String? = null,
    var coverPhotoUrl: String? = null,

    // Role and identity
    var role: UserRole = UserRole.BUYER,
    var businessName: String? = null,
    var businessDescription: String? = null,
    var businessCategory: String? = null,
    var businessAddress: String? = null,
    var businessLocation: GeoPoint? = null,
    var verified: Boolean = false,
    var verificationStatus: VerificationStatus = VerificationStatus.UNVERIFIED,

    // SokoPay wallet
    var walletBalance: Long = 0L,
    var walletCurrency: String = "TZS",

    // Settings and preferences
    var language: String = "sw",
    var notificationPreferences: NotificationPreferences = NotificationPreferences(),
    var privacySettings: PrivacySettings = PrivacySettings(),

    // Stats
    var rating: Double = 0.0,
    var reviewCount: Int = 0,
    var productsCount: Int = 0,
    var ordersCount: Int = 0,
    var salesCount: Int = 0,

    // Timestamps
    var createdAt: Long? = null,

    var updatedAt: Long? = null,

    var lastSeenAt: Long? = null,

    // Device and session
    var deviceTokens: MutableList<String> = mutableListOf(),
    var fcmToken: String? = null
) {
    @get:Exclude
    val displayNameOrEmail: String
        get() = if (displayName.isNotBlank()) displayName else email.split("@").first()

    @get:Exclude
    val initials: String
        get() {
            val parts = displayNameOrEmail.split(" ")
            return if (parts.size >= 2) {
                "${parts[0].first()}${parts[1].first()}".uppercase()
            } else {
                displayNameOrEmail.first().toString().uppercase()
            }
        }

    @Exclude
    fun toMap(): Map<String, Any> {
        return mapOf(
            "uid" to uid,
            "email" to email,
            "fullName" to fullName,
            "displayName" to displayName,
            "phoneNumber" to phoneNumber,
            "photoUrl" to photoUrl,
            "coverPhotoUrl" to coverPhotoUrl,
            "role" to role.name,
            "businessName" to businessName,
            "businessDescription" to businessDescription,
            "businessCategory" to businessCategory,
            "businessAddress" to businessAddress,
            "businessLocation" to businessLocation?.toMap(),
            "verified" to verified,
            "verificationStatus" to verificationStatus.name,
            "walletBalance" to walletBalance,
            "walletCurrency" to walletCurrency,
            "language" to language,
            "notificationPreferences" to notificationPreferences.toMap(),
            "privacySettings" to privacySettings.toMap(),
            "rating" to rating,
            "reviewCount" to reviewCount,
            "productsCount" to productsCount,
            "ordersCount" to ordersCount,
            "salesCount" to salesCount,
            "createdAt" to createdAt,
            "updatedAt" to updatedAt,
            "lastSeenAt" to lastSeenAt,
            "deviceTokens" to deviceTokens,
            "fcmToken" to fcmToken
        ) as Map<String, Any>
    }

    companion object {
        /**
         * Safely converts various timestamp formats to Long (epoch milliseconds).
         * Handles Firestore Timestamp, Long, String (ISO-8601 or epoch), Number, Date, null.
         */
        private fun parseTimestamp(value: Any?): Long? {
            if (value == null) return null
            return when (value) {
                is Timestamp -> value.toDate().time
                is Number -> value.toLong()
                is String -> {
                    try {
                        // Try parsing as epoch milliseconds first
                        value.toLong()
                    } catch (e: NumberFormatException) {
                        try {
                            // Try parsing as ISO-8601 date string
                            java.time.Instant.parse(value).toEpochMilli()
                        } catch (e: Exception) {
                            null
                        }
                    }
                }
                is java.util.Date -> value.time
                is com.google.firebase.Timestamp -> value.toDate().time
                else -> null
            }
        }

        fun fromMap(map: Map<String, Any>, uid: String): UserProfile {
            return UserProfile(
                uid = uid,
                email = map["email"] as? String ?: "",
                fullName = map["fullName"] as? String ?: "",
                displayName = map["displayName"] as? String ?: "",
                phoneNumber = map["phoneNumber"] as? String ?: "",
                photoUrl = map["photoUrl"] as? String,
                coverPhotoUrl = map["coverPhotoUrl"] as? String,
                role = UserRole.valueOf(map["role"] as? String ?: "BUYER"),
                businessName = map["businessName"] as? String,
                businessDescription = map["businessDescription"] as? String,
                businessCategory = map["businessCategory"] as? String,
                businessAddress = map["businessAddress"] as? String,
                businessLocation = (map["businessLocation"] as? Map<String, Any>)?.let { GeoPoint.fromMap(it) },
                verified = map["verified"] as? Boolean ?: false,
                verificationStatus = VerificationStatus.valueOf(map["verificationStatus"] as? String ?: "UNVERIFIED"),
                walletBalance = map["walletBalance"] as? Long ?: 0L,
                walletCurrency = map["walletCurrency"] as? String ?: "TZS",
                language = map["language"] as? String ?: "sw",
                notificationPreferences = (map["notificationPreferences"] as? Map<String, Any>)?.let { NotificationPreferences.fromMap(it) } ?: NotificationPreferences(),
                privacySettings = (map["privacySettings"] as? Map<String, Any>)?.let { PrivacySettings.fromMap(it) } ?: PrivacySettings(),
                rating = map["rating"] as? Double ?: 0.0,
                reviewCount = map["reviewCount"] as? Int ?: 0,
                productsCount = map["productsCount"] as? Int ?: 0,
                ordersCount = map["ordersCount"] as? Int ?: 0,
                salesCount = map["salesCount"] as? Int ?: 0,
                createdAt = parseTimestamp(map["createdAt"]),
                updatedAt = parseTimestamp(map["updatedAt"]),
                lastSeenAt = parseTimestamp(map["lastSeenAt"]),
                deviceTokens = (map["deviceTokens"] as? List<Any>)?.map { it.toString() }?.toMutableList() ?: mutableListOf(),
                fcmToken = map["fcmToken"] as? String
            )
        }
    }
}
