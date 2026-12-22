package com.sokohai.app.mobile.ui.screens

import android.animation.ValueAnimator
import android.os.Build
import android.provider.Settings
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import kotlinx.coroutines.delay

private val SokoHaiGreen = Color(0xFF0DAA50)
private val SokoHaiBlue = Color(0xFF1592B4)
private val SokoHaiYellow = Color(0xFFF2B51C)

@Composable
fun BrandIntro(onFinished: () -> Unit) {
    val context = LocalContext.current
    val reducedMotion = remember(context) {
        (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ValueAnimator.areAnimatorsEnabled()) ||
            Settings.Global.getFloat(
                context.contentResolver,
                Settings.Global.ANIMATOR_DURATION_SCALE,
                1f
            ) <= 0f
    }
    var logoVisible by remember { mutableStateOf(reducedMotion) }
    var nameVisible by remember { mutableStateOf(reducedMotion) }
    var underlineVisible by remember { mutableStateOf(reducedMotion) }
    val logoProgress by animateFloatAsState(
        targetValue = if (logoVisible) 1f else 0f,
        animationSpec = tween(durationMillis = 560, easing = FastOutSlowInEasing),
        label = "brand-logo"
    )
    val nameProgress by animateFloatAsState(
        targetValue = if (nameVisible) 1f else 0f,
        animationSpec = tween(durationMillis = 480, easing = FastOutSlowInEasing),
        label = "brand-name"
    )
    val underlineProgress by animateFloatAsState(
        targetValue = if (underlineVisible) 1f else 0f,
        animationSpec = tween(durationMillis = 650, easing = FastOutSlowInEasing),
        label = "brand-underline"
    )

    LaunchedEffect(reducedMotion) {
        if (reducedMotion) {
            delay(550)
            onFinished()
            return@LaunchedEffect
        }
        logoVisible = true
        delay(540)
        nameVisible = true
        delay(380)
        underlineVisible = true
        delay(1150)
        onFinished()
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .zIndex(1f)
            .background(Color.White)
            .pointerInput(Unit) {
                awaitPointerEventScope {
                    while (true) {
                        awaitPointerEvent().changes.forEach { it.consume() }
                    }
                }
            },
        contentAlignment = Alignment.Center
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            val logoShape = RoundedCornerShape(34.dp)
            Box(
                modifier = Modifier
                    .size(158.dp)
                    .scale(0.84f + logoProgress * 0.16f)
                    .graphicsLayer { alpha = logoProgress }
                    .clip(logoShape)
                    .background(Color.White)
                    .border(4.dp, SokoHaiGreen, logoShape)
                    .padding(14.dp),
                contentAlignment = Alignment.Center
            ) {
                Image(
                    painter = painterResource(id = com.sokohai.app.R.drawable.sokohai_cart_logo),
                    contentDescription = "Nembo ya kikapu cha SokoHai",
                    modifier = Modifier.fillMaxSize()
                )
            }
            Text(
                text = buildAnnotatedString {
                    withStyle(SpanStyle(color = SokoHaiBlue)) { append("Soko") }
                    withStyle(SpanStyle(color = SokoHaiGreen)) { append("Hai") }
                },
                fontSize = 40.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier
                    .graphicsLayer { alpha = nameProgress }
                    .graphicsLayer { translationY = 14.dp.toPx() * (1f - nameProgress) }
            )
            androidx.compose.foundation.Canvas(
                modifier = Modifier
                    .width(176.dp)
                    .height(6.dp)
                    .graphicsLayer { alpha = underlineProgress }
            ) {
                drawRoundRect(
                    color = SokoHaiYellow,
                    size = androidx.compose.ui.geometry.Size(size.width * underlineProgress, size.height),
                    cornerRadius = androidx.compose.ui.geometry.CornerRadius(size.height / 2f)
                )
            }
        }
    }
}
