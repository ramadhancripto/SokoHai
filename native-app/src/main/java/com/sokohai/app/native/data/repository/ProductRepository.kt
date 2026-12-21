package com.sokohai.app.mobile.data.repository
import javax.inject.Singleton
import kotlinx.coroutines.tasks.await

import android.util.Log
import androidx.lifecycle.LiveData
import androidx.lifecycle.MutableLiveData
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Query
import com.google.firebase.firestore.Query.Direction
import com.sokohai.app.mobile.data.model.Product
import com.sokohai.app.mobile.util.FirebaseUtil
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * Repository for product operations.
 * Handles product listing, search, categories, and real-time updates.
 */
@Singleton
class ProductRepository @Inject constructor(
    private val firestore: FirebaseFirestore
) {

    private val _products = MutableLiveData<List<Product>>()
    val products: LiveData<List<Product>> = _products

    private val _categories = MutableLiveData<List<String>>()
    val categories: LiveData<List<String>> = _categories

    private val _isLoading = MutableLiveData(false)
    val isLoading: LiveData<Boolean> = _isLoading

    private val _error = MutableLiveData<String?>()
    val error: LiveData<String?> = _error

    /**
     * Get featured products for home screen.
     */
    suspend fun getFeaturedProducts(limit: Int = 10): Result<List<Product>> {
        _isLoading.postValue(true)
        return try {
            val query = firestore.collection("products")
                .whereEqualTo("status", "ACTIVE")
                .whereEqualTo("featured", true)
                .orderBy("createdAt", Direction.DESCENDING)
                .limit(limit.toLong())

            val snapshot = query.get().await()
            val products = snapshot.documents.map { Product.fromMap(it.data ?: emptyMap(), it.id) }

            _isLoading.postValue(false)
            _products.postValue(products)
            Result.success(products)
        } catch (e: Exception) {
            _isLoading.postValue(false)
            Log.e("ProductRepository", "Failed to get featured products", e)
            Result.failure(e)
        }
    }

    /**
     * Get products for marketplace with filters.
     */
    suspend fun getProducts(
        category: String = "",
        subCategory: String = "",
        minPrice: Long = 0,
        maxPrice: Long = Long.MAX_VALUE,
        condition: String = "",
        sortBy: ProductSort = ProductSort.NEWEST,
        startAfter: com.google.firebase.firestore.DocumentSnapshot? = null,
        limit: Int = 20
    ): Result<List<Product>> {
        _isLoading.postValue(true)
        return try {
            var query: Query = firestore.collection("products")
                .whereEqualTo("status", "ACTIVE")

            if (category.isNotBlank()) {
                query = query.whereEqualTo("category", category)
            }
            if (subCategory.isNotBlank()) {
                query = query.whereEqualTo("subCategory", subCategory)
            }
            if (minPrice > 0) {
                query = query.whereGreaterThanOrEqualTo("price", minPrice)
            }
            if (maxPrice < Long.MAX_VALUE) {
                query = query.whereLessThanOrEqualTo("price", maxPrice)
            }
            if (condition.isNotBlank()) {
                query = query.whereEqualTo("condition", condition)
            }

            // Apply sorting
            query = when (sortBy) {
                ProductSort.NEWEST -> query.orderBy("createdAt", Direction.DESCENDING)
                ProductSort.OLDEST -> query.orderBy("createdAt", Direction.ASCENDING)
                ProductSort.PRICE_LOW_HIGH -> query.orderBy("price", Direction.ASCENDING)
                ProductSort.PRICE_HIGH_LOW -> query.orderBy("price", Direction.DESCENDING)
                ProductSort.POPULAR -> query.orderBy("viewCount", Direction.DESCENDING)
            }

            startAfter?.let { query = query.startAfter(it) }
            query = query.limit(limit.toLong())

            val snapshot = query.get().await()
            val products = snapshot.documents.map { Product.fromMap(it.data ?: emptyMap(), it.id) }
            if (snapshot.metadata.isFromCache && products.isEmpty()) {
                throw OfflineProductCacheEmptyException()
            }

            _isLoading.postValue(false)
            Result.success(products)
        } catch (e: Exception) {
            _isLoading.postValue(false)
            Log.e("ProductRepository", "Failed to get products", e)
            Result.failure(e)
        }
    }

    /**
     * Search products by text query.
     */
    suspend fun searchProducts(
        query: String,
        category: String = "",
        limit: Int = 20
    ): Result<List<Product>> {
        _isLoading.postValue(true)
        val lowercaseQuery = query.lowercase()

        return try {
            // Use searchTokens array for full-text search
            val searchQuery = firestore.collection("products")
                .whereEqualTo("status", "ACTIVE")
                .whereArrayContains("searchTokens", lowercaseQuery)
                .orderBy("createdAt", Direction.DESCENDING)
                .limit(limit.toLong())

            val snapshot = searchQuery.get().await()
            val products = snapshot.documents.map { Product.fromMap(it.data ?: emptyMap(), it.id) }
            if (snapshot.metadata.isFromCache && products.isEmpty()) {
                throw OfflineProductCacheEmptyException()
            }

            _isLoading.postValue(false)
            Result.success(products)
        } catch (e: Exception) {
            _isLoading.postValue(false)
            Log.e("ProductRepository", "Product search failed", e)
            Result.failure(e)
        }
    }

    /**
     * Get product by ID.
     */
    suspend fun getProduct(productId: String): Result<Product> {
        return try {
            val document = firestore.collection("products").document(productId).get().await()
            if (document.exists()) {
                Result.success(Product.fromMap(document.data!!, productId))
            } else {
                Result.failure(IllegalStateException("Product not found"))
            }
        } catch (e: Exception) {
            Log.e("ProductRepository", "Failed to get product", e)
            Result.failure(e)
        }
    }

    /**
     * Get categories from Firestore.
     */
    suspend fun getCategories(): Result<List<String>> {
        return try {
            // Get categories from a dedicated collection or from products
            val snapshot = firestore.collection("categories")
                .whereEqualTo("active", true)
                .orderBy("order")
                .get()
                .await()

            val categories = snapshot.documents.map { it.getString("name") ?: it.id }

            _categories.postValue(categories)
            Result.success(categories)
        } catch (e: Exception) {
            // Fallback: get from products
            try {
                val snapshot = firestore.collection("products")
                    .whereEqualTo("status", "ACTIVE")
                    .limit(1000L)
                    .get()
                    .await()

                val categories = snapshot.documents
                    .map { it.getString("category") ?: "" }
                    .distinct()
                    .sorted()

                _categories.postValue(categories)
                Result.success(categories)
            } catch (e2: Exception) {
                Log.e("ProductRepository", "Failed to get categories", e2)
                Result.failure(e2)
            }
        }
    }

    /**
     * Get products by seller.
     */
    suspend fun getSellerProducts(sellerId: String, limit: Int = 50): Result<List<Product>> {
        return try {
            val snapshot = firestore.collection("products")
                .whereEqualTo("sellerId", sellerId)
                .orderBy("createdAt", Direction.DESCENDING)
                .limit(limit.toLong())
                .get()
                .await()

            val products = snapshot.documents.map { Product.fromMap(it.data ?: emptyMap(), it.id) }
            Result.success(products)
        } catch (e: Exception) {
            Log.e("ProductRepository", "Failed to get seller products", e)
            Result.failure(e)
        }
    }

    /**
     * Create new product.
     */
    suspend fun createProduct(product: Product): Result<String> {
        return try {
            val productId = firestore.collection("products").document().id
            val productWithId = product.copy(productId = productId)

            firestore.collection("products").document(productId)
                .set(productWithId)
                .await()

            Result.success(productId)
        } catch (e: Exception) {
            Log.e("ProductRepository", "Failed to create product", e)
            Result.failure(e)
        }
    }

    /**
     * Update product.
     */
    suspend fun updateProduct(productId: String, updates: Map<String, Any>): Result<Unit> {
        val mergedUpdates = updates.toMutableMap()
        mergedUpdates["updatedAt"] = com.google.firebase.firestore.FieldValue.serverTimestamp()

        return try {
            firestore.collection("products").document(productId)
                .update(mergedUpdates)
                .await()
            Result.success(Unit)
        } catch (e: Exception) {
            Log.e("ProductRepository", "Failed to update product", e)
            Result.failure(e)
        }
    }

    /**
     * Delete product.
     */
    suspend fun deleteProduct(productId: String): Result<Unit> {
        return try {
            firestore.collection("products").document(productId).delete().await()
            Result.success(Unit)
        } catch (e: Exception) {
            Log.e("ProductRepository", "Failed to delete product", e)
            Result.failure(e)
        }
    }

    /**
     * Increment product view count.
     */
    suspend fun incrementViewCount(productId: String): Result<Unit> {
        return try {
            firestore.collection("products").document(productId)
                .update(mapOf("viewCount" to com.google.firebase.firestore.FieldValue.increment(1L)))
                .await()
            Result.success(Unit)
        } catch (e: Exception) {
            Log.e("ProductRepository", "Failed to increment view count", e)
            Result.failure(e)
        }
    }

    /**
     * Toggle favorite.
     */
    suspend fun toggleFavorite(productId: String, userId: String, isFavorite: Boolean): Result<Unit> {
        return try {
            val productRef = firestore.collection("products").document(productId)
            val userRef = firestore.collection("users").document(userId)

            firestore.runTransaction { transaction ->
                val productDoc = transaction.get(productRef)
                val currentFavorites = productDoc.getLong("favoriteCount") ?: 0L

                if (isFavorite) {
                    transaction.update(productRef, mapOf("favoriteCount" to currentFavorites + 1))
                    transaction.update(userRef, mapOf("favorites" to com.google.firebase.firestore.FieldValue.arrayUnion(productId)))
                } else {
                    transaction.update(productRef, mapOf("favoriteCount" to maxOf(0, currentFavorites - 1)))
                    transaction.update(userRef, mapOf("favorites" to com.google.firebase.firestore.FieldValue.arrayRemove(productId)))
                }
                null
            }.await()

            Result.success(Unit)
        } catch (e: Exception) {
            Log.e("ProductRepository", "Failed to toggle favorite", e)
            Result.failure(e)
        }
    }
}

/**
 * Product sort options.
 */
enum class ProductSort {
    NEWEST,
    OLDEST,
    PRICE_LOW_HIGH,
    PRICE_HIGH_LOW,
    POPULAR
}

internal class OfflineProductCacheEmptyException : IllegalStateException(
    "Hakuna bidhaa zilizohifadhiwa kwenye kifaa. Unganisha intaneti kisha ujaribu tena."
)