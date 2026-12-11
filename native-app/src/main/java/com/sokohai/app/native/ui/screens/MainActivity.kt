package com.sokohai.app.mobile.ui.screens

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.lifecycle.lifecycleScope
import androidx.navigation.NavHostController
import androidx.navigation.compose.rememberNavController
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.google.firebase.auth.FirebaseAuth
import com.sokohai.app.mobile.data.repository.AuthRepository
import com.sokohai.app.mobile.data.repository.UserRepository
import com.sokohai.app.mobile.ui.navigation.SokoHaiNavHost
import com.sokohai.app.mobile.ui.theme.SokoHaiTheme
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.launch
import javax.inject.Inject

@AndroidEntryPoint
class MainActivity : ComponentActivity() {

    @Inject lateinit var authRepository: AuthRepository
    @Inject lateinit var userRepository: UserRepository

    private var authListener: FirebaseAuth.IdTokenListener? = null
    private var pendingDeepLink by mutableStateOf<android.net.Uri?>(null)
    private var pendingNotificationRoute by mutableStateOf<android.os.Bundle?>(null)
    private var pendingNotificationRouteVersion by mutableStateOf(0)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        pendingDeepLink = intent?.data
        pendingNotificationRoute = intent?.extras?.let { android.os.Bundle(it) }
        pendingNotificationRouteVersion = if (pendingNotificationRoute == null) 0 else 1
        enableEdgeToEdge()

        setContent {
            val navController = rememberNavController()
            SokoHaiTheme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    MainNavHost(
                        navController = navController,
                        authRepository = authRepository,
                        userRepository = userRepository,
                        initialDeepLink = pendingDeepLink,
                        notificationRoute = pendingNotificationRoute,
                        notificationRouteVersion = pendingNotificationRouteVersion,
                        onDeepLinkConsumed = { pendingDeepLink = null; pendingNotificationRoute = null }
                    )
                }
            }
        }
        observeAuthState()
    }

    private fun observeAuthState() {
        val auth = FirebaseAuth.getInstance()
        val listener = FirebaseAuth.IdTokenListener { firebaseAuth ->
            firebaseAuth.currentUser?.let { user ->
                lifecycleScope.launch {
                    userRepository.ensureUserProfileLoaded(user.uid)
                }
            }
        }
        authListener = listener
        auth.addIdTokenListener(listener)
    }

    override fun onNewIntent(intent: android.content.Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        pendingDeepLink = intent.data
        pendingNotificationRoute = intent.extras?.let { android.os.Bundle(it) }
        pendingNotificationRouteVersion += 1
    }

    override fun onDestroy() {
        authListener?.let {
            FirebaseAuth.getInstance().removeIdTokenListener(it)
        }
        authListener = null
        super.onDestroy()
    }

    private fun enableEdgeToEdge() {
        androidx.core.view.WindowCompat.setDecorFitsSystemWindows(window, false)
    }
}

@Composable
fun MainNavHost(
    navController: NavHostController,
    authRepository: AuthRepository,
    userRepository: UserRepository,
    initialDeepLink: android.net.Uri? = null,
    notificationRoute: Bundle? = null,
    notificationRouteVersion: Int = 0,
    onDeepLinkConsumed: () -> Unit = {}
) {
    SokoHaiNavHost(
        navController = navController,
        authRepository = authRepository,
        userRepository = userRepository,
        initialDeepLink = initialDeepLink,
        notificationRoute = notificationRoute,
        notificationRouteVersion = notificationRouteVersion,
        onDeepLinkConsumed = onDeepLinkConsumed
    )
}
