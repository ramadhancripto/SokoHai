package com.sokohai.app.mobile.ui.screens

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.navigation.NavHostController
import androidx.navigation.compose.rememberNavController
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.sokohai.app.mobile.ui.navigation.SokoHaiNavHost
import com.sokohai.app.mobile.ui.theme.SokoHaiTheme
import dagger.hilt.android.AndroidEntryPoint

@AndroidEntryPoint
class MainActivity : ComponentActivity() {

    private var authListener: FirebaseAuth.IdTokenListener? = null
    private var pendingDeepLink by mutableStateOf<android.net.Uri?>(null)
    private var pendingNotificationRoute by mutableStateOf<android.os.Bundle?>(null)
    private var pendingNotificationRouteVersion by mutableIntStateOf(0)
    private var showBrandIntro by mutableStateOf(false)
    private var startupProgress by mutableIntStateOf(0)
    private var startupReady by mutableStateOf(false)

    override fun onCreate(savedInstanceState: Bundle?) {
        setTheme(com.sokohai.app.R.style.Theme_SokoHai_NoActionBar)
        super.onCreate(savedInstanceState)
        showBrandIntro = savedInstanceState == null
        startupReady = savedInstanceState != null
        pendingDeepLink = intent?.data
        pendingNotificationRoute = intent?.extras?.let { android.os.Bundle(it) }
        pendingNotificationRouteVersion = if (pendingNotificationRoute == null) 0 else 1
        applyCallWindowFlags(intent)
        enableEdgeToEdge()

        setContent {
            val navController = rememberNavController()
            SokoHaiTheme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    Box(modifier = Modifier.fillMaxSize()) {
                        MainNavHost(
                            navController = navController,
                            initialDeepLink = pendingDeepLink,
                            notificationRoute = pendingNotificationRoute,
                            notificationRouteVersion = pendingNotificationRouteVersion,
                            onDeepLinkConsumed = { pendingDeepLink = null; pendingNotificationRoute = null },
                            onStartupProgress = { startupProgress = it },
                            onStartupReady = { startupReady = true }
                        )
                        if (showBrandIntro) {
                            BrandIntro(
                                startupProgress = startupProgress,
                                appReady = startupReady,
                                onFinished = { showBrandIntro = false }
                            )
                        }
                    }
                }
            }
        }
        observeAuthState()
    }

    private fun observeAuthState() {
        if (FirebaseApp.getApps(this).isEmpty()) return
        val auth = FirebaseAuth.getInstance()
        val listener = FirebaseAuth.IdTokenListener { firebaseAuth ->
            firebaseAuth.currentUser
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
        applyCallWindowFlags(intent)
    }

    override fun onDestroy() {
        authListener?.let { listener ->
            if (FirebaseApp.getApps(this).isNotEmpty()) {
                FirebaseAuth.getInstance().removeIdTokenListener(listener)
            }
        }
        authListener = null
        super.onDestroy()
    }

    /**
     * [CALLS 2026-12-12] An incoming-call notification (full-screen intent or Accept) must show the call over
     * the lock screen and wake the display; every other launch keeps the normal secure behaviour.
     */
    private fun applyCallWindowFlags(intent: android.content.Intent?) {
        val isCall = intent?.getStringExtra("callId") != null && intent.getStringExtra("type") == "incoming_call"
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(isCall)
            setTurnScreenOn(isCall)
        }
    }

    private fun enableEdgeToEdge() {
        androidx.core.view.WindowCompat.setDecorFitsSystemWindows(window, false)
    }
}

@Composable
fun MainNavHost(
    navController: NavHostController,
    initialDeepLink: android.net.Uri? = null,
    notificationRoute: Bundle? = null,
    notificationRouteVersion: Int = 0,
    onDeepLinkConsumed: () -> Unit = {},
    onStartupProgress: (Int) -> Unit = {},
    onStartupReady: () -> Unit = {}
) {
    SokoHaiNavHost(
        navController = navController,
        initialDeepLink = initialDeepLink,
        notificationRoute = notificationRoute,
        notificationRouteVersion = notificationRouteVersion,
        onDeepLinkConsumed = onDeepLinkConsumed,
        onStartupProgress = onStartupProgress,
        onStartupReady = onStartupReady
    )
}
