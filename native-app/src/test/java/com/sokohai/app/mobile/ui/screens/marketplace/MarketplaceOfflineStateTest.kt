package com.sokohai.app.mobile.ui.screens.marketplace

import android.webkit.WebSettings
import com.sokohai.app.mobile.data.model.Product
import com.sokohai.app.mobile.ui.web.isTrustedMarketplaceUrl
import com.sokohai.app.mobile.ui.web.marketplaceShouldReserveNoticeSpace
import com.sokohai.app.mobile.ui.web.marketplaceWebCacheMode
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

    @Test
    fun webViewPrefersDiskCacheWhenOfflineAndDefaultNetworkBehaviorWhenOnline() {
        assertEquals(WebSettings.LOAD_CACHE_ELSE_NETWORK, marketplaceWebCacheMode(false))
        assertEquals(WebSettings.LOAD_DEFAULT, marketplaceWebCacheMode(true))
    }

    @Test
    fun previouslyLoadedMarketplaceReservesSpaceForNonBlockingNetworkNotice() {
        assertTrue(marketplaceShouldReserveNoticeSpace(hasSuccessfulPage = true, hasLoadError = true))
        assertFalse(marketplaceShouldReserveNoticeSpace(hasSuccessfulPage = false, hasLoadError = true))
        assertFalse(marketplaceShouldReserveNoticeSpace(hasSuccessfulPage = true, hasLoadError = false))
    }

    @Test
    fun debugMarketplaceTrustIsLimitedToConfiguredLocalhostOrigin() {
        val configured = "http://localhost:5055/index.html?source=android-hybrid"

        assertTrue(isTrustedMarketplaceUrl("http://localhost:5055/product/1", configured, true))
        assertFalse(isTrustedMarketplaceUrl("http://localhost:5056/product/1", configured, true))
        assertFalse(isTrustedMarketplaceUrl("http://127.0.0.1:5055/product/1", configured, true))
        assertFalse(isTrustedMarketplaceUrl("https://sokohai.com/product/1", configured, true))
        assertFalse(isTrustedMarketplaceUrl("http://user@localhost:5055/product/1", configured, true))
    }

    @Test
    fun releaseMarketplaceTrustRejectsLoopbackAndNonSokoHaiOrigins() {
        val configured = "https://sokohai.com/index.html?source=android-hybrid"

        assertTrue(isTrustedMarketplaceUrl("https://sokohai.com/product/1", configured, false))
        assertFalse(isTrustedMarketplaceUrl("http://localhost:5055/product/1", configured, false))
        assertFalse(isTrustedMarketplaceUrl("https://example.test/product/1", configured, false))
        assertFalse(isTrustedMarketplaceUrl("https://user@sokohai.com/product/1", configured, false))
    }

    @Test
    fun adminPortalHostMayBeEnteredFromMarketplaceWebViewButBridgeOriginsStayLocked() {
        // [ADMIN PORTAL 2026-12-24] Navigation may enter admin.sokohai.com from a
        // sokohai.com-configured WebView; SokoHaiWebBridge.ALLOWED_ORIGINS is unchanged
        // (bridge asserted separately in SokoHaiWebBridgeOriginTest).
        val configured = "https://sokohai.com/index.html?source=android-hybrid"

        assertTrue(isTrustedMarketplaceUrl("https://admin.sokohai.com/login", configured, false))
        assertTrue(isTrustedMarketplaceUrl("https://admin.sokohai.com/finance", configured, false))
        assertFalse(isTrustedMarketplaceUrl("http://admin.sokohai.com/login", configured, false))
        assertFalse(isTrustedMarketplaceUrl("https://admin.sokohai.com.evil.example/login", configured, false))
        assertFalse(isTrustedMarketplaceUrl("https://evil.admin.sokohai.com/login", configured, false))
        assertFalse(isTrustedMarketplaceUrl("https://admin.sokohai.com/login", "https://example.test/index.html", false))
    }

    @Test
    fun debugMarketplaceTrustAllowsOnlyConfiguredOfficialHttpsOrigins() {
        val configured = "https://www.sokohai.com/index.html"

        assertTrue(isTrustedMarketplaceUrl("https://www.sokohai.com/catalog", configured, true))
        assertFalse(isTrustedMarketplaceUrl("https://sokohai.com/catalog", configured, true))
        assertFalse(isTrustedMarketplaceUrl("https://preview.sokohai.test/catalog", "https://preview.sokohai.test/index.html", true))
        assertFalse(isTrustedMarketplaceUrl("http://www.sokohai.com/catalog", configured, true))
    }
}
