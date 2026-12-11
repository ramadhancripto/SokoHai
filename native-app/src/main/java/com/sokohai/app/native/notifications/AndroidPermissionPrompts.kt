package com.sokohai.app.mobile.notifications

import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember

@Composable
fun SokoHaiNotificationPermissionPrompt(onPermissionResult: (Boolean) -> Unit) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
        LaunchedEffect(Unit) { onPermissionResult(true) }
        return
    }
    val shouldExplain = remember { mutableStateOf(true) }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        shouldExplain.value = false
        onPermissionResult(granted)
    }
    if (shouldExplain.value) {
        AlertDialog(
            onDismissRequest = { shouldExplain.value = false; onPermissionResult(false) },
            title = { Text("Washa arifa za SokoHai") },
            text = { Text("Arifa zitakusaidia kuona ujumbe na taarifa muhimu hata ukiwa kwenye programu nyingine. Unaweza kubadilisha ruhusa hii kwenye mipangilio ya simu.") },
            confirmButton = {
                TextButton(onClick = { launcher.launch(Manifest.permission.POST_NOTIFICATIONS) }) { Text("Endelea") }
            },
            dismissButton = {
                TextButton(onClick = { shouldExplain.value = false; onPermissionResult(false) }) { Text("Sio sasa") }
            }
        )
    }
}
