package com.sokohai.app.mobile.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.material3.Typography
import androidx.compose.material3.Shapes
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

private val Green = Color(0xFF0F7A5C)
private val GreenLight = Color(0xFF1B9C7C)
private val GreenDark = Color(0xFF0A5D45)

private val LightColors = lightColorScheme(
    primary = Green,
    primaryContainer = GreenLight.copy(alpha = 0.1f),
    secondary = GreenDark,
    surface = Color.White,
    background = Color(0xFFF8FAFC),
    error = Color(0xFFEF4444),
    onPrimary = Color.White,
    onSurface = Color(0xFF1E293B),
    onBackground = Color(0xFF1E293B)
)

private val DarkColors = darkColorScheme(
    primary = Color(0xFF2DD4A3),
    secondary = Color(0xFF5EEAD4),
    surface = Color(0xFF1E293B),
    background = Color(0xFF0F172A)
)

private val AppTypography = Typography()

private val AppShapes = Shapes(
    extraSmall = androidx.compose.foundation.shape.RoundedCornerShape(4.dp),
    small = androidx.compose.foundation.shape.RoundedCornerShape(8.dp),
    medium = androidx.compose.foundation.shape.RoundedCornerShape(12.dp),
    large = androidx.compose.foundation.shape.RoundedCornerShape(16.dp),
    extraLarge = androidx.compose.foundation.shape.RoundedCornerShape(24.dp)
)

@Composable
fun SokoHaiTheme(
    darkTheme: Boolean = false,
    content: @Composable () -> Unit
) {
    MaterialTheme(
        colorScheme = if (darkTheme) DarkColors else LightColors,
        typography = AppTypography,
        shapes = AppShapes,
        content = content
    )
}
