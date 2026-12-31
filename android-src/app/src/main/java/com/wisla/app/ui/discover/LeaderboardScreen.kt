package com.wisla.app.ui.discover

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.wisla.app.AppGraph
import com.wisla.app.ui.components.Avatar
import com.wisla.app.ui.theme.Surface
import com.wisla.app.ui.theme.SurfaceHigh
import com.wisla.app.ui.theme.Teal
import com.wisla.app.ui.theme.TextMain
import com.wisla.app.ui.theme.TextMuted
import kotlinx.coroutines.launch
import org.json.JSONObject

@Composable
fun LeaderboardScreen(onBack: () -> Unit) {
    val api = AppGraph.api
    val scope = rememberCoroutineScope()
    var kind by remember { mutableStateOf("gifts") }
    var entries by remember { mutableStateOf(listOf<JSONObject>()) }
    var loading by remember { mutableStateOf(true) }
    var note by remember { mutableStateOf("") }

    fun load() {
        scope.launch {
            loading = true
            try {
                val arr = api.leaderboard(kind, 7)
                entries = (0 until arr.length()).map { arr.getJSONObject(it) }
                note = ""
            } catch (e: Exception) {
                note = e.message ?: "حصل خطأ"
            }
            loading = false
        }
    }
    LaunchedEffect(kind) { load() }

    val unit = when (kind) {
        "gifts" -> "عملة مبعتة"
        "received" -> "عملة مستلمة"
        else -> "نشاط"
    }

    LazyColumn(Modifier.fillMaxSize().padding(horizontal = 14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item {
            Column {
                TextButton(onClick = onBack) { Text("رجوع", color = TextMuted) }
                Text("الصدارة", color = TextMain, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                Text("آخر ٧ أيام", color = TextMuted, fontSize = 12.5.sp)
                Spacer(Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Chip2("أكتر هدايا", kind == "gifts") { kind = "gifts" }
                    Chip2("أكتر استلام", kind == "received") { kind = "received" }
                    Chip2("أنشط", kind == "active") { kind = "active" }
                }
                if (loading) Text("بتحمّل…", color = TextMuted, fontSize = 12.sp, modifier = Modifier.padding(top = 8.dp))
                if (note.isNotBlank()) Text(note, color = TextMuted, fontSize = 12.sp, modifier = Modifier.padding(top = 8.dp))
                if (!loading && entries.isEmpty()) {
                    Text("لسه مفيش نشاط الأسبوع ده — ابعت هدية أو اتكلم عشان تدخل القايمة.", color = TextMuted, fontSize = 13.sp, modifier = Modifier.padding(top = 12.dp))
                }
            }
        }
        items(entries) { e ->
            val rank = e.optInt("rank")
            val medal = when (rank) { 1 -> "🥇"; 2 -> "🥈"; 3 -> "🥉"; else -> rank.toString() }
            Row(
                Modifier.fillMaxWidth().background(Surface, RoundedCornerShape(14.dp)).padding(12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(medal, fontSize = 16.sp, color = TextMain, modifier = Modifier.padding(end = 8.dp))
                Avatar(e.optString("avatar").takeIf { it.isNotBlank() }, e.optString("name"), 38.dp)
                Column(Modifier.padding(start = 10.dp).weight(1f)) {
                    Text(e.optString("name"), color = TextMain, fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                    Text(unit, color = TextMuted, fontSize = 11.sp)
                }
                Text(e.optInt("score").toString(), color = Teal, fontSize = 15.sp, fontWeight = FontWeight.Bold)
            }
        }
    }
}

@Composable
private fun Chip2(label: String, active: Boolean, onClick: () -> Unit) {
    Box(
        Modifier
            .background(if (active) Teal.copy(alpha = 0.16f) else SurfaceHigh, RoundedCornerShape(10.dp))
            .border(1.dp, if (active) Teal.copy(alpha = 0.5f) else Color.Transparent, RoundedCornerShape(10.dp))
            .clickable { onClick() }
            .padding(horizontal = 12.dp, vertical = 8.dp)
    ) {
        Text(label, color = if (active) Teal else TextMuted, fontSize = 12.5.sp, fontWeight = FontWeight.Bold)
    }
}
