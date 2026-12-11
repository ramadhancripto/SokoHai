package com.sokohai.app.mobile.ui.screens.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.sokohai.app.mobile.data.model.Product
import com.sokohai.app.mobile.data.repository.ProductRepository
import com.sokohai.app.mobile.data.repository.UserRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class HomeViewModel @Inject constructor(
    private val userRepository: UserRepository,
    private val productRepository: ProductRepository
) : ViewModel() {

    private val _uiState = MutableStateFlow(HomeUiState())
    val uiState = _uiState.asStateFlow()

    init {
        loadHomeData()
    }

    fun loadHomeData() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }

            val featuredResult = productRepository.getFeaturedProducts(limit = 10)
            val categoriesResult = productRepository.getCategories()

            _uiState.update {
                it.copy(
                    isLoading = false,
                    featuredProducts = featuredResult.getOrNull() ?: emptyList(),
                    categories = categoriesResult.getOrNull() ?: emptyList(),
                    error = if (featuredResult.isFailure && categoriesResult.isFailure) {
                        featuredResult.exceptionOrNull()?.message
                            ?: categoriesResult.exceptionOrNull()?.message
                    } else null
                )
            }
        }
    }

    fun refresh() = loadHomeData()
}

data class HomeUiState(
    val isLoading: Boolean = false,
    val featuredProducts: List<Product> = emptyList(),
    val categories: List<String> = emptyList(),
    val error: String? = null
)