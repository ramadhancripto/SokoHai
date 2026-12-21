package com.sokohai.app.mobile.ui.screens.marketplace

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.sokohai.app.mobile.data.model.Product
import com.sokohai.app.mobile.data.repository.OfflineProductCacheEmptyException
import com.sokohai.app.mobile.data.repository.ProductRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class MarketplaceViewModel @Inject constructor(
    private val productRepository: ProductRepository
) : ViewModel() {

    private val _uiState = MutableStateFlow(MarketplaceUiState())
    val uiState = _uiState.asStateFlow()

    init {
        loadMarketplaceData()
    }

    fun loadMarketplaceData() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }

            val productsResult = productRepository.getProducts(
                category = "",
                minPrice = 0,
                maxPrice = Long.MAX_VALUE,
                limit = 20
            )

            _uiState.update { it.applyProductsResult(productsResult) }
        }
    }

    fun searchProducts(query: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }
            val result = productRepository.searchProducts(query, limit = 20)
            _uiState.update { it.applySearchResult(result) }
        }
    }

    fun refresh() {
        loadMarketplaceData()
    }
}

data class MarketplaceUiState(
    val isLoading: Boolean = false,
    val products: List<Product> = emptyList(),
    val searchResults: List<Product> = emptyList(),
    val error: String? = null
)

internal fun MarketplaceUiState.applyProductsResult(result: Result<List<Product>>): MarketplaceUiState =
    result.fold(
        onSuccess = { copy(isLoading = false, products = it, error = null) },
        onFailure = { copy(isLoading = false, error = marketplaceLoadError(it)) }
    )

internal fun MarketplaceUiState.applySearchResult(result: Result<List<Product>>): MarketplaceUiState =
    result.fold(
        onSuccess = { copy(isLoading = false, searchResults = it, error = null) },
        onFailure = { copy(isLoading = false, error = marketplaceLoadError(it)) }
    )

private fun marketplaceLoadError(error: Throwable): String =
    if (error is OfflineProductCacheEmptyException) {
        error.message ?: "Hakuna bidhaa zilizohifadhiwa kwenye kifaa. Unganisha intaneti kisha ujaribu tena."
    } else {
        "Imeshindikana kusasisha bidhaa. Jaribu tena baadaye; bidhaa zilizohifadhiwa hazitaondolewa."
    }
