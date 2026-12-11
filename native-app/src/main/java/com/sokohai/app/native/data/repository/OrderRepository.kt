package com.sokohai.app.mobile.data.repository
import javax.inject.Singleton
import kotlinx.coroutines.tasks.await
import kotlinx.serialization.Serializable
import com.google.firebase.firestore.Exclude
import com.google.firebase.firestore.ServerTimestamp

import android.util.Log
import androidx.lifecycle.LiveData
import androidx.lifecycle.MutableLiveData
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Query
import com.sokohai.app.mobile.util.FirebaseUtil
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Repository for order operations.
 * Handles order creation, tracking, and escrow management.
 */
@Singleton
class OrderRepository @Inject constructor(
    private val firestore: FirebaseFirestore = FirebaseFirestore.getInstance(),
    private val productRepository: ProductRepository
) {

    private val _orders = MutableLiveData<List<Order>>()
    val orders: LiveData<List<Order>> = _orders

    private val _isLoading = MutableLiveData(false)
    val isLoading: LiveData<Boolean> = _isLoading

    private val _error = MutableLiveData<String?>()
    val error: LiveData<String?> = _error

    /**
     * Get orders for the current user.
     */
    suspend fun getOrders(
        status: String = "",
        limit: Int = 50
    ): Result<List<Order>> {
        _isLoading.postValue(true)
        val currentUserId = FirebaseUtil.getCurrentUserId() ?: return Result.failure(IllegalStateException("No user signed in"))
        return try {
            var query = firestore.collection("orders")
                .whereArrayContains("participants", currentUserId)

            if (status.isNotBlank()) {
                query = query.whereEqualTo("status", status)
            }

            query = query.orderBy("createdAt", Query.Direction.DESCENDING).limit(limit.toLong())

            val snapshot = query.get().await()
            val orderList = snapshot.documents.map { Order.fromMap(it.data!!, it.id) }

            _orders.postValue(orderList)
            _isLoading.postValue(false)
            Result.success(orderList)
        } catch (e: Exception) {
            _isLoading.postValue(false)
            Log.e("OrderRepository", "Failed to get orders", e)
            Result.failure(e)
        }
    }

    /**
     * Create new order.
     */
    suspend fun createOrder(
        productId: String,
        sellerId: String,
        buyerId: String,
        quantity: Int,
        deliveryAddress: String?,
        deliveryFee: Long
    ): Result<String> {
        return try {
            val orderId = firestore.collection("orders").document().id

            // Get product price
            val productResult = productRepository.getProduct(productId)
            val price = productResult.getOrNull()?.price ?: 0L

            // Calculate total (price + delivery fee)
            val totalPrice = price + deliveryFee

            val order = Order(
                orderId = orderId,
                productId = productId,
                sellerId = sellerId,
                buyerId = buyerId,
                quantity = quantity,
                productPrice = price.toLong(),
                totalPrice = totalPrice,
                deliveryFee = deliveryFee,
                deliveryAddress = deliveryAddress ?: "",
                status = OrderStatus.PENDING,
                createdAt = System.currentTimeMillis(),
                updatedAt = System.currentTimeMillis()
            )

            firestore.collection("orders").document(orderId).set(order)
                .await()

            Result.success(orderId)
        } catch (e: Exception) {
            Log.e("OrderRepository", "Failed to create order", e)
            Result.failure(e)
        }
    }

    /**
     * Update order status.
     */
    suspend fun updateOrderStatus(
        orderId: String,
        status: OrderStatus
    ): Result<Unit> {
        return try {
            firestore.collection("orders").document(orderId)
                .update(mapOf("status" to status.name, "updatedAt" to com.google.firebase.firestore.FieldValue.serverTimestamp()))
                .await()
            Result.success(Unit)
        } catch (e: Exception) {
            Log.e("OrderRepository", "Failed to update order status", e)
            Result.failure(e)
        }
    }

    /**
     * Get order by ID.
     */
    suspend fun getOrder(orderId: String): Result<Order> {
        return try {
            val document = firestore.collection("orders").document(orderId).get().await()
            if (document.exists()) {
                Result.success(Order.fromMap(document.data!!, orderId))
            } else {
                Result.failure(IllegalStateException("Order not found"))
            }
        } catch (e: Exception) {
            Log.e("OrderRepository", "Failed to get order", e)
            Result.failure(e)
        }
    }

    /**
     * Get seller's orders.
     */
    suspend fun getSellerOrders(sellerId: String, status: String = "", limit: Int = 50): Result<List<Order>> {
        val currentUserId = FirebaseUtil.getCurrentUserId() ?: return Result.failure(IllegalStateException("No user signed in"))
        return try {
            var query = firestore.collection("orders").whereEqualTo("sellerId", sellerId)

            if (status.isNotBlank()) {
                query = query.whereEqualTo("status", status)
            }

            query = query.orderBy("createdAt", Query.Direction.DESCENDING).limit(limit.toLong())

            val snapshot = query.get().await()
            val orders = snapshot.documents.map { Order.fromMap(it.data!!, it.id) }
            Result.success(orders)
        } catch (e: Exception) {
            Log.e("OrderRepository", "Failed to get seller orders", e)
            Result.failure(e)
        }
    }
}

/**
 * Order status.
 */
enum class OrderStatus {
    PENDING,
    CONFIRMED,
    PAYING,
    ESCROW_HELD,
    ESCROW_RELEASED,
    SHIPPED,
    DELIVERED,
    COMPLETED,
    CANCELLED,
    REFUNDED
}

/**
 * Order model matching Firestore 'orders' collection structure.
 */
@Serializable
data class Order(
    @Exclude
    var orderId: String = "",

    // Parties
    var productId: String = "",
    var sellerId: String = "",
    var buyerId: String = "",
    var orderOwner: String = "", // for group orders

    // Item details
    var productTitle: String = "",
    var productPrice: Long = 0L,
    var productCurrency: String = "TZS",

    // Pricing
    var deliveryFee: Long = 0L,
    var totalPrice: Long = 0L,
    var depositAmount: Long = 0L, // escrow deposit
    var finalPrice: Long = 0L, // after escrow resolution

    // Status lifecycle
    var status: OrderStatus = OrderStatus.PENDING,
    var paymentStatus: OrderPaymentStatus = OrderPaymentStatus.PENDING,

    // Details
    var quantity: Int = 1,
    var deliveryAddress: String = "",
    var deliveryNotes: String = "",
    var deliveryEstimate: Long = 0L, // estimated delivery timestamp

    // Parties info
    var sellerName: String = "",
    var sellerPhotoUrl: String? = null,
    var buyerName: String = "",
    var buyerPhotoUrl: String? = null,

    // Escrow references
    var escrowTransactionId: String? = null,
    var escrowContractId: String? = null,

    // Timestamps
    var createdAt: Long? = null,

    var updatedAt: Long? = null,

    var resolvedAt: Long? = null,

    // Feedback
    var rating: Int? = null,
    var review: String? = null
) {
    @get:Exclude
    val isEscrowActive: Boolean
        get() = status in listOf(OrderStatus.ESCROW_HELD, OrderStatus.PAYING)

    @get:Exclude
    val canCancel: Boolean
        get() = status in listOf(OrderStatus.PENDING, OrderStatus.CONFIRMED)

    @get:Exclude
    val canReview: Boolean
        get() = status == OrderStatus.DELIVERED

    @Exclude
    fun toMap(): Map<String, Any> {
        return mapOf(
            "orderId" to orderId,
            "productId" to productId,
            "sellerId" to sellerId,
            "buyerId" to buyerId,
            "orderOwner" to orderOwner,
            "productTitle" to productTitle,
            "productPrice" to productPrice,
            "productCurrency" to productCurrency,
            "deliveryFee" to deliveryFee,
            "totalPrice" to totalPrice,
            "depositAmount" to depositAmount,
            "finalPrice" to finalPrice,
            "status" to status.name,
            "paymentStatus" to paymentStatus.name,
            "quantity" to quantity,
            "deliveryAddress" to deliveryAddress,
            "deliveryNotes" to deliveryNotes,
            "deliveryEstimate" to deliveryEstimate,
            "sellerName" to sellerName,
            "sellerPhotoUrl" to sellerPhotoUrl,
            "buyerName" to buyerName,
            "buyerPhotoUrl" to buyerPhotoUrl,
            "escrowTransactionId" to escrowTransactionId,
            "escrowContractId" to escrowContractId,
            "createdAt" to createdAt,
            "updatedAt" to updatedAt,
            "resolvedAt" to resolvedAt,
            "rating" to rating,
            "review" to review
        ) as Map<String, Any>
    }

    companion object {
        fun fromMap(map: Map<String, Any>, orderId: String): Order {
            return Order(
                orderId = orderId,
                productId = map["productId"] as? String ?: "",
                sellerId = map["sellerId"] as? String ?: "",
                buyerId = map["buyerId"] as? String ?: "",
                orderOwner = map["orderOwner"] as? String ?: "",
                productTitle = map["productTitle"] as? String ?: "",
                productPrice = map["productPrice"] as? Long ?: 0L,
                productCurrency = map["productCurrency"] as? String ?: "TZS",
                deliveryFee = map["deliveryFee"] as? Long ?: 0L,
                totalPrice = map["totalPrice"] as? Long ?: 0L,
                depositAmount = map["depositAmount"] as? Long ?: 0L,
                finalPrice = map["finalPrice"] as? Long ?: 0L,
                status = OrderStatus.valueOf(map["status"] as? String ?: "PENDING"),
                paymentStatus = OrderPaymentStatus.valueOf(map["paymentStatus"] as? String ?: "PENDING"),
                quantity = map["quantity"] as? Int ?: 1,
                deliveryAddress = map["deliveryAddress"] as? String ?: "",
                deliveryNotes = map["deliveryNotes"] as? String ?: "",
                deliveryEstimate = map["deliveryEstimate"] as? Long ?: 0L,
                sellerName = map["sellerName"] as? String ?: "",
                sellerPhotoUrl = map["sellerPhotoUrl"] as? String,
                buyerName = map["buyerName"] as? String ?: "",
                buyerPhotoUrl = map["buyerPhotoUrl"] as? String,
                escrowTransactionId = map["escrowTransactionId"] as? String,
                escrowContractId = map["escrowContractId"] as? String,
                createdAt = map["createdAt"] as? Long,
                updatedAt = map["updatedAt"] as? Long,
                resolvedAt = map["resolvedAt"] as? Long,
                rating = map["rating"] as? Int,
                review = map["review"] as? String
            )
        }
    }
}

/**
 * Order payment status.
 */
enum class OrderPaymentStatus {
    PENDING,
    PAID,
    ESCROW_DEPOSITED,
    REFUNDED,
    FAILED
}
