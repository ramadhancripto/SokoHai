package com.sokohai.app.mobile.ui.navigation

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.setValue
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavHostController
import androidx.navigation.navArgument
import androidx.navigation.navigation
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavDestination.Companion.hierarchy
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBars
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.ui.Modifier
import com.sokohai.app.mobile.ui.web.WebMarketplaceScreen
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.sokohai.app.mobile.data.repository.ChatRepository
import com.sokohai.app.mobile.ui.screens.auth.AuthScreen
import com.sokohai.app.mobile.ui.screens.auth.AuthViewModel
import com.sokohai.app.mobile.ui.screens.chat.ChatListScreen
import com.sokohai.app.mobile.ui.screens.chat.ChatListViewModel
import com.sokohai.app.mobile.ui.screens.chat.ConversationScreen
import com.sokohai.app.mobile.ui.screens.chat.ConversationViewModel
import com.sokohai.app.mobile.ui.screens.home.HomeScreen
import com.sokohai.app.mobile.ui.screens.home.HomeViewModel
import com.sokohai.app.mobile.ui.screens.marketplace.MarketplaceScreen
import com.sokohai.app.mobile.ui.screens.marketplace.MarketplaceViewModel
import com.sokohai.app.mobile.ui.screens.profile.ProfileScreen
import com.sokohai.app.mobile.ui.screens.profile.ProfileViewModel
import dagger.hilt.android.EntryPointAccessors

@Composable
fun SokoHaiNavHost(
    navController: NavHostController = rememberNavController(),
    initialDeepLink: android.net.Uri? = null,
    notificationRoute: android.os.Bundle? = null,
    notificationRouteVersion: Int = 0,
    onDeepLinkConsumed: () -> Unit = {},
    onStartupProgress: (Int) -> Unit = {},
    onStartupReady: () -> Unit = {}
) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val appContext = context.applicationContext
    val firebaseReady = FirebaseApp.getApps(appContext).isNotEmpty()

    // Observe auth state to determine initial destination
    var authState by remember { mutableStateOf(firebaseReady && FirebaseAuth.getInstance().currentUser != null) }
    var processedNotificationKey by remember { mutableStateOf<String?>(null) }

    DisposableEffect(firebaseReady) {
        if (!firebaseReady) return@DisposableEffect onDispose { }
        val auth = FirebaseAuth.getInstance()
        val listener = FirebaseAuth.IdTokenListener { firebaseAuth ->
            authState = firebaseAuth.currentUser != null
        }
        auth.addIdTokenListener(listener)
        onDispose { auth.removeIdTokenListener(listener) }
    }
    LaunchedEffect(initialDeepLink, notificationRouteVersion) {
        val notificationKey = notificationRoute?.let {
            it.getString("callId") ?: it.getString("conversationId") ?: it.getString("notifId")
        }
        if (notificationKey != null && notificationKey == processedNotificationKey && notificationRouteVersion == 0) return@LaunchedEffect
        if (notificationKey != null) processedNotificationKey = notificationKey
        val uri = initialDeepLink
        val trusted = uri != null && uri.scheme == "https" &&
            // admin.sokohai.com included [ADMIN PORTAL 2026-12-24]: admin deep links enter the
            // WebView; the native bridge stays locked to sokohai.com (see WebMarketplaceScreen).
            uri.host?.lowercase() in setOf("sokohai.com", "www.sokohai.com", "admin.sokohai.com") &&
            (uri.port == -1 || uri.port == 443) && uri.userInfo == null
        if (trusted) {
            navController.navigate("webLink/${android.net.Uri.encode(uri.toString())}") {
                launchSingleTop = true
            }
        } else if (notificationRoute != null) {
            val callId = notificationRoute.getString("callId")
            val conversationId = notificationRoute.getString("conversationId")
            val otherUserId = notificationRoute.getString("otherUserId")
            val notifId = notificationRoute.getString("notifId")
            val query = buildList {
                add("source=android-hybrid")
                callId?.takeIf(String::isNotBlank)?.let { add("callId=${android.net.Uri.encode(it)}") }
                // [CALLS 2026-12-12] Accept/Decline pressed on the incoming-call notification.
                notificationRoute.getString("callAction")?.takeIf { it in setOf("accept", "decline", "open") }?.let { add("callAction=$it") }
                conversationId?.takeIf(String::isNotBlank)?.let { add("conversationId=${android.net.Uri.encode(it)}") }
                otherUserId?.takeIf(String::isNotBlank)?.let { add("otherUserId=${android.net.Uri.encode(it)}") }
                notifId?.takeIf(String::isNotBlank)?.let { add("notif=${android.net.Uri.encode(it)}") }
            }.joinToString("&")
            if (callId != null || conversationId != null || notifId != null) {
                val target = "https://sokohai.com/index.html?$query"
                navController.navigate("webLink/${android.net.Uri.encode(target)}") { launchSingleTop = true }
            }
        }
        onDeepLinkConsumed()
    }

    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentDestination = backStackEntry?.destination
    val currentRoute = currentDestination?.route
    // The website owns marketplace navigation on WebView routes. Compose navigation appears
    // only on native tabs; this prevents the legacy Compose bar from stacking over the web footer.
    val showNativeBar = currentDestination?.route in setOf(
        "auth", "home", "marketplace", "chat", "profile", "conversation/{conversationId}/{otherUserId}/{otherUserName}?otherUserPhoto={otherUserPhoto}",
        "product/{productId}", "store/{storeId}"
    )

    Scaffold(
        contentWindowInsets = WindowInsets.systemBars,
        bottomBar = {
            if (showNativeBar) {
                NavigationBar {
                    listOf(
                        Triple("web", "SokoHai", "Web"),
                        Triple("home", "Nyumbani", "Nyumbani"),
                        Triple("marketplace", "Soko", "Soko"),
                        Triple("chat", "Ujumbe", "Ujumbe"),
                        Triple("profile", "Wasifu", "Wasifu")
                    ).forEach { (route, label, description) ->
                        NavigationBarItem(
                            selected = currentDestination?.hierarchy?.any {
                                it.route == route || (route == "web" && it.route == "webLink/{url}")
                            } == true,
                            onClick = {
                                if (route != "web" && !authState) {
                                    navController.navigate("auth") { launchSingleTop = true }
                                } else {
                                    navController.navigate(route) {
                                        popUpTo("main") { saveState = true }
                                        launchSingleTop = true
                                        restoreState = true
                                    }
                                }
                            },
                            icon = { Text(if (route == "web") "S" else label.take(1)) },
                            label = { Text(label) }
                        )
                    }
                }
            }
        }
    ) { innerPadding ->
    NavHost(
        navController = navController,
        // The live web marketplace is the guest entry point; account-only native tabs gate themselves.
        startDestination = "main",
        modifier = Modifier.padding(innerPadding)
    ) {
        composable(route = "auth") {
            AuthScreen(
                viewModel = androidx.hilt.navigation.compose.hiltViewModel<AuthViewModel>(),
                onAuthSuccess = { navController.navigate("main") { popUpTo("auth") { inclusive = true } } }
            )
        }

        navigation(startDestination = "web", route = "main") {
            composable(route = "web") {
                WebMarketplaceScreen(
                    requestedUrl = null,
                    onStartupProgress = onStartupProgress,
                    onStartupReady = onStartupReady
                )
            }
            composable(
                route = "webLink/{url}",
                arguments = listOf(navArgument("url") { type = androidx.navigation.NavType.StringType })
            ) { entry ->
                val url = android.net.Uri.decode(entry.arguments?.getString("url").orEmpty())
                WebMarketplaceScreen(
                    requestedUrl = url,
                    onStartupProgress = onStartupProgress,
                    onStartupReady = onStartupReady
                )
            }
            composable(route = "home") {
                HomeScreen(
                    viewModel = androidx.hilt.navigation.compose.hiltViewModel<HomeViewModel>(),
                    onNavigateToProduct = { productId ->
                        navController.navigate("product/$productId")
                    },
                    onNavigateToStore = { storeId ->
                        navController.navigate("store/$storeId")
                    }
                )
            }

            composable(route = "marketplace") {
                MarketplaceScreen(
                    viewModel = androidx.hilt.navigation.compose.hiltViewModel<MarketplaceViewModel>(),
                    onNavigateToProduct = { productId ->
                        navController.navigate("product/$productId")
                    }
                )
            }

            composable(route = "chat") {
                val chatRepository = EntryPointAccessors.fromApplication(
                    appContext,
                    ChatRepositoryEntryPoint::class.java
                ).chatRepository()
                ChatListScreen(
                    viewModel = androidx.hilt.navigation.compose.hiltViewModel<ChatListViewModel>(),
                    chatRepository = chatRepository,
                    onConversationClick = { conversationId, otherUserId, otherUserName, otherUserPhoto ->
                        navController.navigate("conversation/${android.net.Uri.encode(conversationId)}/${android.net.Uri.encode(otherUserId)}/${android.net.Uri.encode(otherUserName)}?otherUserPhoto=${android.net.Uri.encode(otherUserPhoto.orEmpty())}")
                    },
                    onNavigateToAuth = {
                        navController.navigate("auth") {
                            popUpTo("main") { inclusive = true }
                        }
                    }
                )
            }

            composable(
                route = "conversation/{conversationId}/{otherUserId}/{otherUserName}?otherUserPhoto={otherUserPhoto}",
                arguments = listOf(
                    navArgument("conversationId") { type = androidx.navigation.NavType.StringType },
                    navArgument("otherUserId") { type = androidx.navigation.NavType.StringType },
                    navArgument("otherUserName") { type = androidx.navigation.NavType.StringType },
                    navArgument("otherUserPhoto") { type = androidx.navigation.NavType.StringType; nullable = true; defaultValue = null }
                )
            ) { backStackEntry ->
                val conversationId = backStackEntry.arguments?.getString("conversationId")!!
                val otherUserId = backStackEntry.arguments?.getString("otherUserId")!!
                val otherUserName = backStackEntry.arguments?.getString("otherUserName")!!
                val otherUserPhoto = backStackEntry.arguments?.getString("otherUserPhoto")
                val chatRepository = EntryPointAccessors.fromApplication(
                    appContext,
                    ChatRepositoryEntryPoint::class.java
                ).chatRepository()
                ConversationScreen(
                    viewModel = androidx.hilt.navigation.compose.hiltViewModel<ConversationViewModel>(backStackEntry),
                    onBack = { navController.popBackStack() },
                    chatRepository = chatRepository,
                    userPhoto = otherUserPhoto
                )
            }

            composable(route = "profile") {
                ProfileScreen(
                    viewModel = androidx.hilt.navigation.compose.hiltViewModel<ProfileViewModel>(),
                    onLogout = { FirebaseAuth.getInstance().signOut() },
                    onNavigateToAuth = { navController.navigate("auth") { popUpTo("main") { inclusive = true } } }
                )
            }

            // Product detail screen
            composable(
                route = "product/{productId}",
                arguments = listOf(navArgument("productId") { type = androidx.navigation.NavType.StringType })
            ) { backStackEntry ->
                val productId = backStackEntry.arguments?.getString("productId")!!
                // ProductDetailScreen(productId = productId)
            }

            // Store detail screen
            composable(
                route = "store/{storeId}",
                arguments = listOf(navArgument("storeId") { type = androidx.navigation.NavType.StringType })
            ) { backStackEntry ->
                val storeId = backStackEntry.arguments?.getString("storeId")!!
                // StoreDetailScreen(storeId = storeId)
            }
        }
    }
    }
}

@dagger.hilt.EntryPoint
@dagger.hilt.InstallIn(dagger.hilt.components.SingletonComponent::class)
interface ChatRepositoryEntryPoint {
    fun chatRepository(): ChatRepository
}
