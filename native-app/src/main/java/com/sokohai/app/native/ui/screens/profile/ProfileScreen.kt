@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
package com.sokohai.app.mobile.ui.screens.profile

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material.icons.filled.Folder
import androidx.compose.material.icons.filled.Logout
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.NotificationsOff
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import com.sokohai.app.mobile.notifications.SokoHaiNotificationPermissionPrompt
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle

@Composable
fun ProfileScreen(
    viewModel: ProfileViewModel,
    onLogout: () -> Unit,
    onNavigateToAuth: () -> Unit
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    var requestNotificationPermission by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        viewModel.loadUserProfile()
        viewModel.refreshPushStatus()
    }

    if (requestNotificationPermission) {
        SokoHaiNotificationPermissionPrompt { granted ->
            requestNotificationPermission = false
            if (granted) viewModel.enablePush()
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        text = uiState.userProfile?.displayName ?: "Wasifu",
                        fontWeight = FontWeight.SemiBold
                    )
                },
                actions = {
                    IconButton(
                        onClick = {
                            if (uiState.userProfile != null) viewModel.logout(onSignedOut = onLogout)
                            else onNavigateToAuth()
                        }
                    ) {
                        Icon(
                            imageVector = if (uiState.userProfile != null) Icons.Default.Logout else Icons.Default.PersonAdd,
                            contentDescription = "Akaunti"
                        )
                    }
                }
            )
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Top
        ) {
            Icon(
                imageVector = Icons.Default.AccountCircle,
                contentDescription = "Picha ya wasifu",
                modifier = Modifier
                    .padding(top = 24.dp, bottom = 12.dp)
                    .size(88.dp),
                tint = MaterialTheme.colorScheme.primary
            )

            Text(
                text = uiState.userProfile?.displayName ?: "Karibu SokoHai",
                fontSize = 24.sp,
                fontWeight = FontWeight.SemiBold
            )

            Text(
                text = uiState.userProfile?.email ?: "Ingia ili kuona wasifu wako",
                fontSize = 14.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 24.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                ProfileStat(Icons.Default.Person, "Maagizo", uiState.userProfile?.ordersCount?.toString() ?: "0", Modifier.weight(1f))
                ProfileStat(Icons.Default.Star, "Alama", uiState.userProfile?.rating?.toString() ?: "0", Modifier.weight(1f))
                ProfileStat(Icons.Default.Folder, "Bidhaa", uiState.userProfile?.productsCount?.toString() ?: "0", Modifier.weight(1f))
            }

            if (uiState.error != null) {
                Text(
                    text = uiState.error ?: "",
                    color = MaterialTheme.colorScheme.error,
                    modifier = Modifier.padding(top = 16.dp)
                )
            }

            Button(
                onClick = {
                    if (uiState.pushEnabled) viewModel.disablePush()
                    else requestNotificationPermission = true
                },
                modifier = Modifier.fillMaxWidth().padding(top = 24.dp),
                enabled = !uiState.isPushLoading && uiState.userProfile != null,
                shape = RoundedCornerShape(24.dp)
            ) {
                if (uiState.isPushLoading) {
                    CircularProgressIndicator(modifier = Modifier.size(18.dp), color = MaterialTheme.colorScheme.onPrimary)
                } else {
                    Icon(
                        imageVector = if (uiState.pushEnabled) Icons.Default.NotificationsOff else Icons.Default.Notifications,
                        contentDescription = null
                    )
                    Text(if (uiState.pushEnabled) " Zima arifa za SokoHai" else " Washa arifa za SokoHai")
                }
            }
            uiState.pushError?.let { error ->
                Text(error, color = MaterialTheme.colorScheme.error, modifier = Modifier.padding(top = 8.dp))
            }

            Button(
                onClick = {
                    if (uiState.userProfile != null) viewModel.logout(onSignedOut = onLogout)
                    else onNavigateToAuth()
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 28.dp),
                enabled = !uiState.isLoading,
                shape = RoundedCornerShape(24.dp)
            ) {
                if (uiState.isLoading) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(20.dp),
                        color = MaterialTheme.colorScheme.onPrimary
                    )
                } else {
                    Text(if (uiState.userProfile != null) "Toka kwenye akaunti" else "Ingia / Jisajili")
                }
            }
        }
    }
}

@Composable
private fun ProfileStat(
    icon: ImageVector,
    label: String,
    count: String,
    modifier: Modifier = Modifier
) {
    Card(modifier = modifier) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 14.dp, horizontal = 4.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary
            )
            Text(label, fontSize = 11.sp)
            Text(
                count,
                fontSize = 16.sp,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.primary
            )
        }
    }
}
