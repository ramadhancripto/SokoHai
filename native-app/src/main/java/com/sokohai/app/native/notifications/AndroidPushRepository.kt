package com.sokohai.app.mobile.notifications

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.functions.FirebaseFunctions
import com.google.firebase.messaging.FirebaseMessaging
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.tasks.await
import javax.inject.Inject
import javax.inject.Singleton

/** Token registration uses existing server-owned push_tokens callables; never writes tokens to users docs. */
@Singleton
class AndroidPushRepository @Inject constructor(
    @ApplicationContext private val context: Context,
    private val auth: FirebaseAuth,
    private val functions: FirebaseFunctions
) {
    private val preferences = context.getSharedPreferences("sokohai_push_state", Context.MODE_PRIVATE)
    private val tokenKey = "registered_fcm_token"

    fun isEnabledForCurrentUser(): Boolean {
        val uid = auth.currentUser?.uid ?: return false
        return preferences.getString("owner_uid", null) == uid &&
            !preferences.getString(tokenKey, null).isNullOrBlank()
    }

    suspend fun enableForCurrentUser(): Result<Unit> = runCatching {
        val uid = auth.currentUser?.uid ?: error("Ingia kwenye akaunti yako ili kuwasha arifa za SokoHai.")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) error("Ruhusu arifa za SokoHai kwenye ruhusa za Android, kisha ujaribu tena.")

        val token = FirebaseMessaging.getInstance().token.await()
        require(token.isNotBlank()) { "Imeshindikana kupata kitambulisho cha kifaa." }
        functions.getHttpsCallable("pushRegisterToken").call(
            mapOf("token" to token, "platform" to "android", "ua" to (Build.MODEL ?: "Android").take(160))
        ).await()
        functions.getHttpsCallable("pushSetPrefs").call(
            mapOf("enabled" to true, "categories" to mapOf("chat" to true))
        ).await()
        preferences.edit {
            putString("owner_uid", uid)
            putString(tokenKey, token)
        }
        Unit
    }

    suspend fun disableForCurrentUser(): Result<Unit> = runCatching {
        val token = preferences.getString(tokenKey, null)
        val ownerUid = preferences.getString("owner_uid", null)
        if (!token.isNullOrBlank() && auth.currentUser?.uid == ownerUid) {
            functions.getHttpsCallable("pushUnregisterToken").call(mapOf("token" to token)).await()
            preferences.edit {
                remove(tokenKey)
                remove("owner_uid")
            }
        } else if (token.isNullOrBlank()) {
            preferences.edit {
                remove(tokenKey)
                remove("owner_uid")
            }
        }
        Unit
    }

    suspend fun unregisterStaleToken(token: String) {
        val ownerUid = preferences.getString("owner_uid", null)
        if (token == preferences.getString(tokenKey, null) && ownerUid == auth.currentUser?.uid) {
            functions.getHttpsCallable("pushUnregisterToken").call(mapOf("token" to token)).await()
            preferences.edit {
                remove(tokenKey)
                remove("owner_uid")
            }
        }
    }
}
