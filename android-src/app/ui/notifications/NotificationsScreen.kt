package com.wisla.app.ui.notifications

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.wisla.app.AppGraph
import com.wisla.app.ui.components.Avatar
import com.wisla.app.ui.theme.Surface
import com.wisla.app.ui.theme.Teal
import com.wisla.app.ui.theme.TextMain
import com.wisla.app.ui.theme.TextMuted
import kotlinx.coroutines.launch
import org.json.JSONObject

private fun kindIcon(kind: String): String = when (kind) {
    "message" -> "💬"
    "follow" -> "➕"
    "like" -> "♥"
    "comment" -> "💭"
    "invite", "room" -> "🎙️"
    else -> "🔔"
}

private fun kindText(kind: String): String = when (kind) {
    "message" -> "رسالة جديدة"
    "follow" -> "متابع جديد"
    "like" -> "إعجاب"
    "comment" -> "تعليق"
    "invite", "room" -> "دعوة غرفة"
    else -> "إشعار"
}

@Composable
fun NotificationsScreen(onBack: () -> Unit) {
    val api = AppGraph.api
    val scope = rememberCoroutineScope()
    var items by remember { mutableStateOf(listOf<JSONObject>()) }
    var unread by remember { mutableStateOf(0) }
    var loading by remember { mutableStateOf(true) }
    var note by remember { mutableStateOf("") }

    fun load() {
        scope.launch {
            loading = true
            try {
                val res = api.notifications(40)
                val arr = res.optJSONArray("notifications")
                items = (0 until (arr?.length() ?: 0)).map { arr!!.getJSONObject(it) }
                unread = res.optInt("unread")
                note = ""
            } catch (e: Exception) {
                note = e.message ?: "حصل خطأ"
            }
            loading = false
        }
    }
    LaunchedEffect(Unit) { load() }

    LazyColumn(Modifier.fillMaxSize().padding(horizontal = 14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item {
            Column {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    TextButton(onClick = onBack) { Text("رجوع", color = TextMuted) }
                    Spacer(Modifier.weight(1f))
                    if (unread > 0) {
                        TextButton(onClick = {
                            scope.launch {
                                runCatching { api.markNotificationsRead() }
                                load()
                            }
                        }) { Text("علّم الكل مقروء", color = Teal, fontSize = 12.5.sp) }
                    }
                }
                Text("الإشعارات", color = TextMain, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                if (unread > 0) Text(unread.toString() + " جديد", color = Teal, fontSize = 12.5.sp)
                if (loading) Text("بتحمّل…", color = TextMuted, fontSize = 12.sp, modifier = Modifier.padding(top = 8.dp))
                if (note.isNotBlank()) Text(note, color = TextMuted, fontSize = 12.sp, modifier = Modifier.padding(top = 8.dp))
                if (!loading && items.isEmpty()) {
                    Text("مفيش إشعارات لسه.", color = TextMuted, fontSize = 13.sp, modifier = Modifier.padding(top = 12.dp))
                }
            }
        }
        items(items) { n ->
            val read = n.optBoolean("read")
            Row(
                Modifier.fillMaxWidth()
                    .background(if (read) Surface else Surface, RoundedCornerShape(14.dp))
                    .clickable {
                        if (!read) scope.launch { runCatching { api.markNotificationsRead(n.optString("id")) }; load() }
                    }
                    .padding(12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(kindIcon(n.optString("kind")), fontSize = 16.sp, modifier = Modifier.padding(end = 8.dp))
                Avatar(n.optString("actorAvatar").takeIf { it.isNotBlank() }, n.optString("actorName"), 34.dp)
                Column(Modifier.padding(start = 10.dp).weight(1f)) {
                    Text(
                        (n.optString("title").ifBlank { kindText(n.optString("kind")) }),
                        color = TextMain, fontSize = 13.5.sp, fontWeight = FontWeight.Bold, maxLines = 1
                    )
                    val body = n.optString("body")
                    if (body.isNotBlank()) Text(body, color = TextMuted, fontSize = 12.sp, maxLines = 2)
                }
                if (!read) Box(Modifier.size(9.dp).clip(CircleShape).background(Teal))
            }
        }
    }
}
