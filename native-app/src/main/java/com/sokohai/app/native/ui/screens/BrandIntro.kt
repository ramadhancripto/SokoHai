package com.sokohai.app.mobile.ui.screens

import android.animation.ValueAnimator
import android.os.Build
import android.provider.Settings
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.graphicsLayer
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
fun BrandIntro(
    startupProgress: Int,
    appReady: Boolean,
    onFinished: () -> Unit
) {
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
    var taglineVisible by remember { mutableStateOf(reducedMotion) }
    var loadingVisible by remember { mutableStateOf(reducedMotion) }
    var introSequenceComplete by remember { mutableStateOf(reducedMotion) }

    val logoProgress by animateFloatAsState(
        targetValue = if (logoVisible) 1f else 0f,
        animationSpec = tween(durationMillis = 680, easing = FastOutSlowInEasing),
        label = "brand-logo"
    )
    val nameProgress by animateFloatAsState(
        targetValue = if (nameVisible) 1f else 0f,
        animationSpec = tween(durationMillis = 480, easing = FastOutSlowInEasing),
        label = "brand-name"
    )
    val underlineProgress by animateFloatAsState(
        targetValue = if (underlineVisible) 1f else 0f,
        animationSpec = tween(durationMillis = 380, easing = FastOutSlowInEasing),
        label = "brand-underline"
    )
    val taglineProgress by animateFloatAsState(
        targetValue = if (taglineVisible) 1f else 0f,
        animationSpec = tween(durationMillis = 360, easing = FastOutSlowInEasing),
        label = "brand-tagline"
    )
    val loadingProgress by animateFloatAsState(
        targetValue = if (loadingVisible) 1f else 0f,
        animationSpec = tween(durationMillis = 260, easing = FastOutSlowInEasing),
        label = "brand-loading"
    )
    val exitAlpha = remember { Animatable(1f) }
    val actualProgress by animateFloatAsState(
        targetValue = startupProgress.coerceIn(0, if (appReady) 100 else 99) / 100f,
        animationSpec = tween(durationMillis = 180, easing = FastOutSlowInEasing),
        label = "webview-progress"
    )

    LaunchedEffect(reducedMotion) {
        if (reducedMotion) {
            logoVisible = true
            nameVisible = true
            underlineVisible = true
            taglineVisible = true
            loadingVisible = true
            introSequenceComplete = true
            return@LaunchedEffect
        }
        logoVisible = true
        delay(700)
        nameVisible = true
        delay(500)
        underlineVisible = true
        delay(400)
        taglineVisible = true
        delay(400)
        loadingVisible = true
        introSequenceComplete = true
    }

    LaunchedEffect(introSequenceComplete, appReady) {
        if (introSequenceComplete && appReady) {
            if (!reducedMotion) exitAlpha.animateTo(0f, tween(durationMillis = 180))
            onFinished()
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .zIndex(1f)
            .graphicsLayer { alpha = exitAlpha.value }
            .background(Color.White)
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            drawSplashBackground()
        }
        BoxWithConstraints(
            modifier = Modifier
                .fillMaxSize()
                .windowInsetsPadding(WindowInsets.safeDrawing),
            contentAlignment = Alignment.Center
        ) {
            val logoSize = minOf(360.dp, maxHeight * 0.44f)
            val wordmarkSize = (maxWidth.value * 0.118f).coerceIn(36f, 49f).sp

            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(0.dp),
                modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp)
            ) {
                Image(
                    painter = painterResource(id = com.sokohai.app.R.mipmap.ic_launcher_foreground),
                    contentDescription = "Nembo rasmi ya SokoHai yenye kikapu na fremu ya kijani",
                    modifier = Modifier
                        .size(logoSize)
                        .graphicsLayer {
                            alpha = logoProgress
                            val scale = 0.84f + logoProgress * 0.16f
                            scaleX = scale
                            scaleY = scale
                        }
                        .drawBehind {
                            drawCircle(
                                brush = Brush.radialGradient(
                                    colors = listOf(SokoHaiGreen.copy(alpha = 0.20f), Color.Transparent),
                                    radius = size.maxDimension * 0.62f
                                ),
                                radius = size.maxDimension * 0.62f
                            )
                        }
                )
                androidx.compose.material3.Text(
                    text = buildAnnotatedString {
                        withStyle(SpanStyle(color = SokoHaiBlue)) { append("Soko") }
                        withStyle(SpanStyle(color = SokoHaiGreen)) { append("Hai") }
                    },
                    fontSize = wordmarkSize,
                    fontWeight = FontWeight.ExtraBold,
                    modifier = Modifier
                        .graphicsLayer {
                            alpha = nameProgress
                            translationY = 14.dp.toPx() * (1f - nameProgress)
                        }
                )
                Canvas(
                    modifier = Modifier
                        .fillMaxWidth(0.60f)
                        .height(12.dp)
                        .padding(horizontal = 8.dp)
                ) {
                    val underline = Path().apply {
                        moveTo(size.width * 0.02f, size.height * 0.76f)
                        cubicTo(
                            size.width * 0.24f, size.height * 0.18f,
                            size.width * 0.70f, size.height * 0.20f,
                            size.width * 0.98f, size.height * 0.76f
                        )
                    }
                    clipRect(right = size.width * underlineProgress) {
                        drawPath(
                            path = underline,
                            color = SokoHaiYellow,
                            style = Stroke(
                                width = size.height * 0.52f,
                                cap = StrokeCap.Round,
                                join = StrokeJoin.Round
                            )
                        )
                    }
                }
                androidx.compose.material3.Text(
                    text = "Nunua • Okoa • Jishindie",
                    color = SokoHaiGreen,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier
                        .padding(top = 3.dp)
                        .graphicsLayer { alpha = taglineProgress }
                )
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier
                        .widthIn(max = 300.dp)
                        .fillMaxWidth()
                        .padding(top = 34.dp)
                        .graphicsLayer { alpha = if (appReady) 0f else loadingProgress }
                ) {
                    Canvas(
                        modifier = Modifier
                            .fillMaxWidth(0.72f)
                            .height(10.dp)
                    ) {
                        val cornerRadius = androidx.compose.ui.geometry.CornerRadius(size.height / 2f)
                        drawRoundRect(
                            color = Color(0xFFCBE5D5),
                            cornerRadius = cornerRadius
                        )
                        if (actualProgress > 0f) {
                            drawRoundRect(
                                color = SokoHaiGreen,
                                size = androidx.compose.ui.geometry.Size(size.width * actualProgress, size.height),
                                cornerRadius = cornerRadius
                            )
                        }
                    }
                    androidx.compose.material3.Text(
                        text = "Karibu SokoHai...",
                        color = Color(0xFF198647),
                        fontSize = 15.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(top = 10.dp)
                    )
                }
            }
        }
    }
}

private fun DrawScope.drawSplashBackground() {
    drawRect(Color.White)
    drawShoppingDecorations()

    val paleWave = Path().apply {
        moveTo(0f, size.height * 0.825f)
        cubicTo(
            size.width * 0.24f, size.height * 0.91f,
            size.width * 0.55f, size.height * 0.98f,
            size.width, size.height * 0.88f
        )
        lineTo(size.width, size.height)
        lineTo(0f, size.height)
        close()
    }
    val greenWave = Path().apply {
        moveTo(0f, size.height * 0.89f)
        cubicTo(
            size.width * 0.28f, size.height * 0.98f,
            size.width * 0.62f, size.height * 0.94f,
            size.width, size.height * 0.91f
        )
        lineTo(size.width, size.height)
        lineTo(0f, size.height)
        close()
    }
    val deepWave = Path().apply {
        moveTo(0f, size.height * 0.985f)
        cubicTo(
            size.width * 0.34f, size.height * 0.95f,
            size.width * 0.68f, size.height * 0.88f,
            size.width, size.height * 0.945f
        )
        lineTo(size.width, size.height)
        lineTo(0f, size.height)
        close()
    }
    drawPath(paleWave, Color(0xFFD7F5C9))
    drawPath(greenWave, Color(0xFF16BD4F))
    drawPath(deepWave, Color(0xFF008D43))

    val accent = Path().apply {
        moveTo(0f, size.height * 0.91f)
        cubicTo(
            size.width * 0.32f, size.height * 1.005f,
            size.width * 0.68f, size.height * 0.89f,
            size.width, size.height * 0.875f
        )
    }
    drawPath(
        path = accent,
        color = SokoHaiYellow,
        style = Stroke(width = size.width * 0.012f, cap = StrokeCap.Round)
    )
}

private fun DrawScope.drawShoppingDecorations() {
    val iconSize = size.width * 0.105f
    val iconColor = Color(0xFFA7EFC4).copy(alpha = 0.58f)
    val positions = listOf(
        Triple(Decoration.Bag, size.width * 0.15f, size.height * 0.14f),
        Triple(Decoration.Cart, size.width * 0.85f, size.height * 0.14f),
        Triple(Decoration.Tag, size.width * 0.86f, size.height * 0.34f),
        Triple(Decoration.Gift, size.width * 0.15f, size.height * 0.73f),
        Triple(Decoration.Shield, size.width * 0.85f, size.height * 0.73f)
    )
    positions.forEach { (decoration, centerX, centerY) ->
        drawDecoration(decoration, centerX, centerY, iconSize, iconColor)
    }
}

private enum class Decoration { Bag, Cart, Tag, Gift, Shield }

private fun DrawScope.drawDecoration(
    decoration: Decoration,
    centerX: Float,
    centerY: Float,
    iconSize: Float,
    color: Color
) {
    val left = centerX - iconSize / 2f
    val top = centerY - iconSize / 2f
    val stroke = Stroke(width = iconSize * 0.075f, cap = StrokeCap.Round, join = StrokeJoin.Round)
    val path = Path()
    when (decoration) {
        Decoration.Bag -> {
            path.moveTo(left + iconSize * 0.30f, top + iconSize * 0.34f)
            path.cubicTo(
                left + iconSize * 0.30f, top + iconSize * 0.04f,
                left + iconSize * 0.70f, top + iconSize * 0.04f,
                left + iconSize * 0.70f, top + iconSize * 0.34f
            )
            drawPath(path, color, style = stroke)
            drawRoundRect(
                color = color,
                topLeft = androidx.compose.ui.geometry.Offset(left + iconSize * 0.18f, top + iconSize * 0.30f),
                size = androidx.compose.ui.geometry.Size(iconSize * 0.64f, iconSize * 0.58f),
                cornerRadius = androidx.compose.ui.geometry.CornerRadius(iconSize * 0.10f),
                style = stroke
            )
            drawCircle(color, radius = iconSize * 0.035f, center = androidx.compose.ui.geometry.Offset(left + iconSize * 0.37f, top + iconSize * 0.48f))
            drawCircle(color, radius = iconSize * 0.035f, center = androidx.compose.ui.geometry.Offset(left + iconSize * 0.63f, top + iconSize * 0.48f))
        }
        Decoration.Cart -> {
            path.moveTo(left + iconSize * 0.12f, top + iconSize * 0.16f)
            path.lineTo(left + iconSize * 0.27f, top + iconSize * 0.16f)
            path.lineTo(left + iconSize * 0.39f, top + iconSize * 0.66f)
            path.lineTo(left + iconSize * 0.79f, top + iconSize * 0.66f)
            path.lineTo(left + iconSize * 0.89f, top + iconSize * 0.32f)
            path.lineTo(left + iconSize * 0.33f, top + iconSize * 0.32f)
            drawPath(path, color, style = stroke)
            drawLine(color, androidx.compose.ui.geometry.Offset(left + iconSize * 0.48f, top + iconSize * 0.34f), androidx.compose.ui.geometry.Offset(left + iconSize * 0.52f, top + iconSize * 0.62f), stroke.width)
            drawLine(color, androidx.compose.ui.geometry.Offset(left + iconSize * 0.67f, top + iconSize * 0.34f), androidx.compose.ui.geometry.Offset(left + iconSize * 0.66f, top + iconSize * 0.62f), stroke.width)
            drawCircle(color, radius = iconSize * 0.075f, center = androidx.compose.ui.geometry.Offset(left + iconSize * 0.45f, top + iconSize * 0.82f), style = stroke)
            drawCircle(color, radius = iconSize * 0.075f, center = androidx.compose.ui.geometry.Offset(left + iconSize * 0.77f, top + iconSize * 0.82f), style = stroke)
        }
        Decoration.Tag -> {
            path.moveTo(left + iconSize * 0.16f, top + iconSize * 0.48f)
            path.lineTo(left + iconSize * 0.52f, top + iconSize * 0.12f)
            path.quadraticTo(left + iconSize * 0.58f, top + iconSize * 0.08f, left + iconSize * 0.64f, top + iconSize * 0.14f)
            path.lineTo(left + iconSize * 0.88f, top + iconSize * 0.38f)
            path.quadraticTo(left + iconSize * 0.94f, top + iconSize * 0.44f, left + iconSize * 0.88f, top + iconSize * 0.50f)
            path.lineTo(left + iconSize * 0.52f, top + iconSize * 0.86f)
            path.quadraticTo(left + iconSize * 0.46f, top + iconSize * 0.92f, left + iconSize * 0.40f, top + iconSize * 0.86f)
            path.lineTo(left + iconSize * 0.16f, top + iconSize * 0.62f)
            path.close()
            drawPath(path, color, style = stroke)
            drawCircle(color, radius = iconSize * 0.045f, center = androidx.compose.ui.geometry.Offset(left + iconSize * 0.70f, top + iconSize * 0.32f), style = stroke)
        }
        Decoration.Gift -> {
            drawRoundRect(
                color = color,
                topLeft = androidx.compose.ui.geometry.Offset(left + iconSize * 0.20f, top + iconSize * 0.40f),
                size = androidx.compose.ui.geometry.Size(iconSize * 0.60f, iconSize * 0.46f),
                cornerRadius = androidx.compose.ui.geometry.CornerRadius(iconSize * 0.04f),
                style = stroke
            )
            drawRoundRect(
                color = color,
                topLeft = androidx.compose.ui.geometry.Offset(left + iconSize * 0.12f, top + iconSize * 0.34f),
                size = androidx.compose.ui.geometry.Size(iconSize * 0.76f, iconSize * 0.14f),
                cornerRadius = androidx.compose.ui.geometry.CornerRadius(iconSize * 0.03f),
                style = stroke
            )
            drawLine(color, androidx.compose.ui.geometry.Offset(centerX, top + iconSize * 0.35f), androidx.compose.ui.geometry.Offset(centerX, top + iconSize * 0.86f), stroke.width)
            path.moveTo(centerX, top + iconSize * 0.34f)
            path.cubicTo(left + iconSize * 0.16f, top + iconSize * 0.06f, left + iconSize * 0.26f, top + iconSize * 0.08f, centerX, top + iconSize * 0.34f)
            path.cubicTo(left + iconSize * 0.74f, top + iconSize * 0.08f, left + iconSize * 0.84f, top + iconSize * 0.06f, centerX, top + iconSize * 0.34f)
            drawPath(path, color, style = stroke)
        }
        Decoration.Shield -> {
            path.moveTo(centerX, top + iconSize * 0.08f)
            path.lineTo(left + iconSize * 0.84f, top + iconSize * 0.22f)
            path.lineTo(left + iconSize * 0.80f, top + iconSize * 0.56f)
            path.quadraticTo(centerX, top + iconSize * 0.92f, left + iconSize * 0.20f, top + iconSize * 0.56f)
            path.lineTo(left + iconSize * 0.16f, top + iconSize * 0.22f)
            path.close()
            drawPath(path, color, style = stroke)
            path.reset()
            path.moveTo(left + iconSize * 0.34f, top + iconSize * 0.48f)
            path.lineTo(left + iconSize * 0.46f, top + iconSize * 0.60f)
            path.lineTo(left + iconSize * 0.68f, top + iconSize * 0.36f)
            drawPath(path, color, style = stroke)
        }
    }
}
