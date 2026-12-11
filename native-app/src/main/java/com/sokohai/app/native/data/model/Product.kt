package com.sokohai.app.mobile.data.model

import com.google.firebase.firestore.Exclude
import com.google.firebase.firestore.ServerTimestamp
import kotlinx.serialization.Serializable

/**
 * Product data model matching Firestore 'products' collection structure.
 * Aligns with existing SokoHai web app product data structure.
 */
@Serializable
data class Product(
    @Exclude
    var productId: String = "",

    // Basic info
    var title: String = "",
    var description: String = "",
    var category: String = "",
    var subCategory: String? = null,
    var condition: ProductCondition = ProductCondition.NEW,

    // Pricing
    var price: Long = 0L,
    var currency: String = "TZS",
    var negotiable: Boolean = true,
    var wholesalePrice: Long? = null,
    var minWholesaleQuantity: Int = 1,

    // Media
    var images: List<String> = emptyList(),
    var thumbnailUrl: String? = null,
    var videoUrl: String? = null,

    // Seller info
    var sellerId: String = "",
    var sellerName: String = "",
    var sellerPhotoUrl: String? = null,
    var sellerRating: Double = 0.0,
    var sellerVerified: Boolean = false,

    // Location
    var location: String = "",
    var geoLocation: GeoPoint? = null,
    var deliveryAvailable: Boolean = true,
    var deliveryFee: Long = 0L,

    // Inventory
    var quantity: Int = 1,
    var reservedQuantity: Int = 0,
    var unit: String = "pcs",
    var sku: String? = null,

    // Variants
    var hasVariants: Boolean = false,
    var variants: List<ProductVariant> = emptyList(),

    // Status
    var status: ProductStatus = ProductStatus.ACTIVE,
    var featured: Boolean = false,
    var boosted: Boolean = false,
    var boostExpiry: Long? = null,

    // Stats
    var viewCount: Int = 0,
    var favoriteCount: Int = 0,
    var shareCount: Int = 0,
    var inquiryCount: Int = 0,

    // Timestamps
    var createdAt: Long? = null,

    var updatedAt: Long? = null,

    var expiresAt: Long? = null,

    // SEO and search
    var tags: List<String> = emptyList(),
    var searchTokens: List<String> = emptyList()
) {
    @get:Exclude
    val availableQuantity: Int
        get() = quantity - reservedQuantity

    @get:Exclude
    val isAvailable: Boolean
        get() = status == ProductStatus.ACTIVE && availableQuantity > 0

    @get:Exclude
    val primaryImage: String?
        get() = images.firstOrNull() ?: thumbnailUrl

    @Exclude
    fun toMap(): Map<String, Any> {
        return mapOf(
            "productId" to productId,
            "title" to title,
            "description" to description,
            "category" to category,
            "subCategory" to subCategory,
            "condition" to condition.name,
            "price" to price,
            "currency" to currency,
            "negotiable" to negotiable,
            "wholesalePrice" to wholesalePrice,
            "minWholesaleQuantity" to minWholesaleQuantity,
            "images" to images,
            "thumbnailUrl" to thumbnailUrl,
            "videoUrl" to videoUrl,
            "sellerId" to sellerId,
            "sellerName" to sellerName,
            "sellerPhotoUrl" to sellerPhotoUrl,
            "sellerRating" to sellerRating,
            "sellerVerified" to sellerVerified,
            "location" to location,
            "geoLocation" to geoLocation?.toMap(),
            "deliveryAvailable" to deliveryAvailable,
            "deliveryFee" to deliveryFee,
            "quantity" to quantity,
            "reservedQuantity" to reservedQuantity,
            "unit" to unit,
            "sku" to sku,
            "hasVariants" to hasVariants,
            "variants" to variants.map { it.toMap() },
            "status" to status.name,
            "featured" to featured,
            "boosted" to boosted,
            "boostExpiry" to boostExpiry,
            "viewCount" to viewCount,
            "favoriteCount" to favoriteCount,
            "shareCount" to shareCount,
            "inquiryCount" to inquiryCount,
            "createdAt" to createdAt,
            "updatedAt" to updatedAt,
            "expiresAt" to expiresAt,
            "tags" to tags,
            "searchTokens" to searchTokens
        ) as Map<String, Any>
    }

    companion object {
        fun fromMap(map: Map<String, Any>, productId: String): Product {
            return Product(
                productId = productId,
                title = map["title"] as? String ?: "",
                description = map["description"] as? String ?: "",
                category = map["category"] as? String ?: "",
                subCategory = map["subCategory"] as? String,
                condition = ProductCondition.valueOf(map["condition"] as? String ?: "NEW"),
                price = map["price"] as? Long ?: 0L,
                currency = map["currency"] as? String ?: "TZS",
                negotiable = map["negotiable"] as? Boolean ?: true,
                wholesalePrice = map["wholesalePrice"] as? Long,
                minWholesaleQuantity = map["minWholesaleQuantity"] as? Int ?: 1,
                images = (map["images"] as? List<Any>)?.map { it.toString() } ?: emptyList(),
                thumbnailUrl = map["thumbnailUrl"] as? String,
                videoUrl = map["videoUrl"] as? String,
                sellerId = map["sellerId"] as? String ?: "",
                sellerName = map["sellerName"] as? String ?: "",
                sellerPhotoUrl = map["sellerPhotoUrl"] as? String,
                sellerRating = map["sellerRating"] as? Double ?: 0.0,
                sellerVerified = map["sellerVerified"] as? Boolean ?: false,
                location = map["location"] as? String ?: "",
                geoLocation = (map["geoLocation"] as? Map<String, Any>)?.let { GeoPoint.fromMap(it) },
                deliveryAvailable = map["deliveryAvailable"] as? Boolean ?: true,
                deliveryFee = map["deliveryFee"] as? Long ?: 0L,
                quantity = map["quantity"] as? Int ?: 1,
                reservedQuantity = map["reservedQuantity"] as? Int ?: 0,
                unit = map["unit"] as? String ?: "pcs",
                sku = map["sku"] as? String,
                hasVariants = map["hasVariants"] as? Boolean ?: false,
                variants = (map["variants"] as? List<Map<String, Any>>)?.map { ProductVariant.fromMap(it) } ?: emptyList(),
                status = ProductStatus.valueOf(map["status"] as? String ?: "ACTIVE"),
                featured = map["featured"] as? Boolean ?: false,
                boosted = map["boosted"] as? Boolean ?: false,
                boostExpiry = map["boostExpiry"] as? Long,
                viewCount = map["viewCount"] as? Int ?: 0,
                favoriteCount = map["favoriteCount"] as? Int ?: 0,
                shareCount = map["shareCount"] as? Int ?: 0,
                inquiryCount = map["inquiryCount"] as? Int ?: 0,
                createdAt = map["createdAt"] as? Long,
                updatedAt = map["updatedAt"] as? Long,
                expiresAt = map["expiresAt"] as? Long,
                tags = (map["tags"] as? List<Any>)?.map { it.toString() } ?: emptyList(),
                searchTokens = (map["searchTokens"] as? List<Any>)?.map { it.toString() } ?: emptyList()
            )
        }
    }
}

/**
 * Product condition.
 */
enum class ProductCondition {
    NEW,
    USED_LIKE_NEW,
    USED_GOOD,
    USED_FAIR,
    REFURBISHED,
    FOR_PARTS
}

/**
 * Product status.
 */
enum class ProductStatus {
    DRAFT,
    ACTIVE,
    PAUSED,
    SOLD_OUT,
    EXPIRED,
    REJECTED,
    PENDING_REVIEW
}

/**
 * Product variant (size, color, etc.).
 */
@Serializable
data class ProductVariant(
    var variantId: String = "",
    var name: String = "",
    var sku: String? = null,
    var price: Long = 0L,
    var quantity: Int = 0,
    var attributes: Map<String, String> = emptyMap(),
    var images: List<String> = emptyList()
) {
    fun toMap(): Map<String, Any> = mapOf(
        "variantId" to variantId,
        "name" to name,
        "sku" to sku,
        "price" to price,
        "quantity" to quantity,
        "attributes" to attributes,
        "images" to images
    ) as Map<String, Any>

    companion object {
        fun fromMap(map: Map<String, Any>): ProductVariant {
            return ProductVariant(
                variantId = map["variantId"] as? String ?: "",
                name = map["name"] as? String ?: "",
                sku = map["sku"] as? String,
                price = map["price"] as? Long ?: 0L,
                quantity = map["quantity"] as? Int ?: 0,
                attributes = (map["attributes"] as? Map<String, Any>)?.mapValues { it.value.toString() } ?: emptyMap(),
                images = (map["images"] as? List<Any>)?.map { it.toString() } ?: emptyList()
            )
        }
    }
}
