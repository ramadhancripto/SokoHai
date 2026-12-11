package com.sokohai.app.mobile.ui.screens.marketplace

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.sokohai.app.mobile.data.model.Product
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
            _uiState.update { it.copy(isLoading = true) }

            // Get products from repository
            val productsResult = productRepository.getProducts(
                category = "",
                minPrice = 0,
                maxPrice = Long.MAX_VALUE,
                limit = 20
            )

            _uiState.update { it.copy(
                isLoading = false,
                products = productsResult.getOrNull() ?: emptyList()
            )}
        }
    }

    fun searchProducts(query: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true) }
            val result = productRepository.searchProducts(query, limit = 20)
            _uiState.update { it.copy(
                isLoading = false,
                searchResults = result.getOrNull() ?: emptyList()
            )}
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
