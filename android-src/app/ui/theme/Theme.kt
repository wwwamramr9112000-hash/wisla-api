package com.wisla.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

val Teal = Color(0xFF2ED3B7)
val TealDark = Color(0xFF0F8A78)
val Background = Color(0xFF0B0F14)
val Surface = Color(0xFF141A22)
val SurfaceHigh = Color(0xFF1C2430)
val TextMain = Color(0xFFE8EAED)
val TextMuted = Color(0xFF9AA4B2)
val Danger = Color(0xFFE5484D)

private val WislaColors = darkColorScheme(
    primary = Teal,
    onPrimary = Color(0xFF04120F),
    primaryContainer = TealDark,
    onPrimaryContainer = TextMain,
    secondary = Color(0xFF7C9CFF),
    onSecondary = Color(0xFF0A1020),
    background = Background,
    onBackground = TextMain,
    surface = Surface,
    onSurface = TextMain,
    surfaceVariant = SurfaceHigh,
    onSurfaceVariant = TextMuted,
    error = Danger,
    onError = Color.White
)

private val WislaTypography = Typography(
    headlineSmall = TextStyle(fontSize = 22.sp, fontWeight = FontWeight.Bold),
    titleLarge = TextStyle(fontSize = 19.sp, fontWeight = FontWeight.Bold),
    titleMedium = TextStyle(fontSize = 16.sp, fontWeight = FontWeight.SemiBold),
    bodyLarge = TextStyle(fontSize = 15.sp),
    bodyMedium = TextStyle(fontSize = 14.sp),
    labelLarge = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
)

@Composable
fun WislaTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = WislaColors, typography = WislaTypography, content = content)
}
