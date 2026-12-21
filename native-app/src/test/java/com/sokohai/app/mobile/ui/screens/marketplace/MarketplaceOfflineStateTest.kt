package com.sokohai.app.mobile.ui.screens.marketplace

import com.sokohai.app.mobile.data.model.Product
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class MarketplaceOfflineStateTest {
    private val cachedProduct = Product(productId = "cached-1", title = "Cached product")

    @Test
    fun failedRefreshKeepsCachedProductsAndExposesError() {
        val state = MarketplaceUiState(isLoading = true, products = listOf(cachedProduct))

        val result = state.applyProductsResult(Result.failure(IllegalStateException("offline")))

        assertFalse(result.isLoading)
        assertEquals(listOf(cachedProduct), result.products)
        assertNotNull(result.error)
        assertTrue(result.error!!.isNotBlank())
    }

    @Test
    fun successfulEmptyRefreshClearsCachedProductsAndError() {
        val state = MarketplaceUiState(products = listOf(cachedProduct), error = "previous failure")

        val result = state.applyProductsResult(Result.success(emptyList()))

        assertTrue(result.products.isEmpty())
        assertNull(result.error)
    }

    @Test
    fun failedSearchKeepsCachedSearchResults() {
        val state = MarketplaceUiState(isLoading = true, searchResults = listOf(cachedProduct))

        val result = state.applySearchResult(Result.failure(IllegalStateException("offline")))

        assertFalse(result.isLoading)
        assertEquals(listOf(cachedProduct), result.searchResults)
        assertNotNull(result.error)
    }
}
