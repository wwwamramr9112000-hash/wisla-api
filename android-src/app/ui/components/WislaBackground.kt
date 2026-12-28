package com.wisla.app.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import com.wisla.app.ui.theme.BgBottom
import com.wisla.app.ui.theme.BgMid
import com.wisla.app.ui.theme.BgTop
import com.wisla.app.ui.theme.GlowBlue
import com.wisla.app.ui.theme.GlowTeal

/**
 * خلفية وِصلة الموحدة: تدرج هادي من ألوان الأيقونة (أزرق → بنفسجي → تركواز)
 * بدرجات غامقة، مع هالتين خفيفين جدًا. بتتحط مرة واحدة في جذر التطبيق
 * فكل الشاشات بتشيل نفس الهوية.
 */
@Composable
fun WislaBackground(content: @Composable BoxScope.() -> Unit) {
    Box(
        Modifier
            .fillMaxSize()
            .background(
                Brush.linearGradient(
                    colors = listOf(BgTop, BgMid, BgBottom),
                    start = Offset.Zero,
                    end = Offset.Infinite
                )
            )
    ) {
        Canvas(Modifier.fillMaxSize()) {
            val blue = Offset(size.width * 0.12f, size.height * 0.04f)
            val teal = Offset(size.width * 0.95f, size.height * 0.9f)
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(GlowBlue, Color.Transparent),
                    center = blue,
                    radius = size.width * 0.95f
                ),
                radius = size.width * 0.95f,
                center = blue
            )
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(GlowTeal, Color.Transparent),
                    center = teal,
                    radius = size.width * 0.85f
                ),
                radius = size.width * 0.85f,
                center = teal
            )
        }
        content()
    }
}
