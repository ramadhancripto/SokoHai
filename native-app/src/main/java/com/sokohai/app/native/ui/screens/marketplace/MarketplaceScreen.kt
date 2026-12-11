package com.sokohai.app.mobile.ui.screens.marketplace

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.sokohai.app.mobile.data.model.Product

@Composable
fun MarketplaceScreen(
    viewModel: MarketplaceViewModel,
    onNavigateToProduct: (String) -> Unit
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    var searchText by remember { mutableStateOf("") }
    var selectedCategory by remember { mutableStateOf("Zote") }

    LaunchedEffect(Unit) {
        viewModel.loadMarketplaceData()
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp)
    ) {
        Text(
            text = "SokoHai Marketplace",
            style = MaterialTheme.typography.headlineSmall,
            fontWeight = FontWeight.Bold
        )

        Spacer(Modifier.height(12.dp))

        OutlinedTextField(
            value = searchText,
            onValueChange = {
                searchText = it
                if (it.isBlank()) viewModel.loadMarketplaceData()
                else viewModel.searchProducts(it)
            },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            label = { Text("Tafuta bidhaa au huduma") }
        )

        Spacer(Modifier.height(12.dp))

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("Zote", "Bidhaa", "Huduma").forEach { category ->
                Button(
                    onClick = {
                        selectedCategory = category
                        if (category == "Zote") viewModel.loadMarketplaceData()
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (selectedCategory == category)
                            MaterialTheme.colorScheme.primary
                        else MaterialTheme.colorScheme.surfaceVariant,
                        contentColor = if (selectedCategory == category)
                            MaterialTheme.colorScheme.onPrimary
                        else MaterialTheme.colorScheme.onSurfaceVariant
                    )
                ) {
                    Text(category)
                }
            }
        }

        Spacer(Modifier.height(12.dp))

        when {
            uiState.isLoading -> {
                Text("Inapakia bidhaa...")
            }

            uiState.error != null -> {
                Text(
                    text = uiState.error ?: "Imeshindikana kupakia bidhaa.",
                    color = MaterialTheme.colorScheme.error
                )
                Button(onClick = { viewModel.loadMarketplaceData() }) {
                    Text("Jaribu tena")
                }
            }

            else -> {
                val products = if (searchText.isBlank()) {
                    uiState.products
                } else {
                    uiState.searchResults
                }

                if (products.isEmpty()) {
                    Text(
                        text = if (searchText.isBlank())
                            "Hakuna bidhaa zilizopatikana kwa sasa."
                        else "Hakuna matokeo ya utafutaji."
                    )
                } else {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        items(products, key = { it.productId }) { product ->
                            MarketplaceProductCard(
                                product = product,
                                onClick = { onNavigateToProduct(product.productId) }
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun MarketplaceProductCard(
    product: Product,
    onClick: () -> Unit
) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(12.dp)
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Text(
                text = product.title,
                fontSize = 16.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
            Spacer(Modifier.height(6.dp))
            Text(
                text = "${product.price} ${product.currency}",
                color = MaterialTheme.colorScheme.primary,
                fontWeight = FontWeight.Bold
            )
            Spacer(Modifier.height(4.dp))
            Text(
                text = "Gusa kuona maelezo",
                fontSize = 12.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}
