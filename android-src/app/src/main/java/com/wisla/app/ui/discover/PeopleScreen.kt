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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import coil.request.ImageRequest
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
fun PeopleScreen(onOpenChat: (String, String, String) -> Unit) {
    val api = AppGraph.api
    val scope = rememberCoroutineScope()
    var mode by remember { mutableStateOf("recommend") }
    var gender by remember { mutableStateOf("") }
    var country by remember { mutableStateOf("") }
    var interest by remember { mutableStateOf("") }
    var people by remember { mutableStateOf(listOf<JSONObject>()) }
    var loading by remember { mutableStateOf(true) }
    var note by remember { mutableStateOf("") }
    var filtersOpen by remember { mutableStateOf(false) }
    var showBoard by remember { mutableStateOf(false) }

    if (showBoard) {
        LeaderboardScreen(onBack = { showBoard = false })
        return
    }

    fun load() {
        scope.launch {
            loading = true
            try {
                val arr = api.discoverPeople(mode, gender, country, interest)
                people = (0 until arr.length()).map { arr.getJSONObject(it) }
                note = ""
            } catch (e: Exception) {
                note = e.message ?: "حصل خطأ"
            }
            loading = false
        }
    }
    LaunchedEffect(mode, gender, country, interest) { load() }

    fun hi(p: JSONObject) {
        val id = p.optString("id")
        val name = p.optString("name")
        scope.launch {
            try {
                val convId = api.openConversation(id)
                api.sendText(convId, "هاي 👋")
                onOpenChat(convId, name, id)
            } catch (e: Exception) {
                note = e.message ?: "مش قادر أفتح الشات"
            }
        }
    }

    fun openChat(p: JSONObject) {
        val id = p.optString("id")
        val name = p.optString("name")
        scope.launch {
            try {
                val convId = api.openConversation(id)
                onOpenChat(convId, name, id)
            } catch (e: Exception) {
                note = e.message ?: "مش قادر أفتح الشات"
            }
        }
    }

    LazyColumn(Modifier.fillMaxSize().padding(horizontal = 14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        item {
            Column {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("اكتشاف", color = TextMain, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                        Text("ناس جديدة تتكلم معاهم", color = TextMuted, fontSize = 12.5.sp)
                    }
                    TextButton(onClick = { showBoard = true }) { Text("🏆 الصدارة", color = Teal, fontSize = 12.5.sp, fontWeight = FontWeight.Bold) }
                }
                Spacer(Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Chip("مقترح ليك", mode == "recommend") { mode = "recommend" }
                    Chip("متصل دلوقتي", mode == "online") { mode = "online" }
                    Chip("فلتر", filtersOpen || gender.isNotBlank() || country.isNotBlank() || interest.isNotBlank()) { filtersOpen = true }
                }
                if (note.isNotBlank()) Text(note, color = TextMuted, fontSize = 12.sp, modifier = Modifier.padding(top = 8.dp))
                if (loading) Text("بتحمّل…", color = TextMuted, fontSize = 12.sp, modifier = Modifier.padding(top = 8.dp))
                if (!loading && people.isEmpty()) {
                    Text("مفيش ناس بالفلتر ده — جرّب تشيل الفلتر.", color = TextMuted, fontSize = 13.sp, modifier = Modifier.padding(top = 12.dp))
                }
            }
        }
        items(people) { p ->
            PersonCard(
                p = p,
                onHi = { hi(p) },
                onChat = { openChat(p) }
            )
        }
    }

    if (filtersOpen) {
        AlertDialog(
            onDismissRequest = { filtersOpen = false },
            title = { Text("فلتر") },
            text = {
                Column {
                    Text("الجنس", color = TextMuted, fontSize = 12.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 4.dp)) {
                        Chip("الكل", gender.isBlank()) { gender = "" }
                        Chip("شباب", gender == "male") { gender = "male" }
                        Chip("بنات", gender == "female") { gender = "female" }
                    }
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = country, onValueChange = { country = it.take(3).uppercase() },
                        label = { Text("كود البلد (EG, SA, AE…)") }, singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = interest, onValueChange = { interest = it.take(30) },
                        label = { Text("اهتمام (موسيقى، ألعاب…)") }, singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = { TextButton(onClick = { filtersOpen = false }) { Text("تم", color = Teal, fontWeight = FontWeight.Bold) } },
            dismissButton = {
                TextButton(onClick = { gender = ""; country = ""; interest = ""; filtersOpen = false }) {
                    Text("امسح الفلتر", color = TextMuted)
                }
            }
        )
    }
}

@Composable
private fun Chip(label: String, active: Boolean, onClick: () -> Unit) {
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

@Composable
private fun PersonCard(p: JSONObject, onHi: () -> Unit, onChat: () -> Unit) {
    val name = p.optString("name")
    val avatar = p.optString("avatar").takeIf { it.isNotBlank() }
    val age = p.optInt("age", 0)
    val country = p.optString("country")
    val online = p.optBoolean("online")
    val bio = p.optString("bio")
    val interArr = p.optJSONArray("interests")
    val interests = (0 until (interArr?.length() ?: 0)).map { interArr!!.optString(it) }
    val phArr = p.optJSONArray("photos")
    val photos = (0 until (phArr?.length() ?: 0)).map { phArr!!.optString(it) }

    Column(Modifier.fillMaxWidth().background(Surface, RoundedCornerShape(16.dp)).padding(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box {
                Avatar(avatar, name, 46.dp)
                if (online) {
                    Box(
                        Modifier.size(11.dp).clip(CircleShape).background(Teal)
                            .align(Alignment.BottomEnd)
                    )
                }
            }
            Column(Modifier.padding(start = 10.dp).weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(name, color = TextMain, fontSize = 15.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                    if (p.optBoolean("verified")) Text("  ✔️", color = Teal, fontSize = 12.sp)
                }
                Text(
                    listOfNotNull(
                        if (age > 0) age.toString() + " سنة" else null,
                        country.ifBlank { null },
                        if (online) "متصل دلوقتي" else null
                    ).joinToString(" · "),
                    color = TextMuted, fontSize = 11.5.sp
                )
            }
            TextButton(onClick = onHi) { Text("هاي 👋", color = Teal, fontWeight = FontWeight.Bold, fontSize = 12.5.sp) }
            TextButton(onClick = onChat) { Text("شات", color = TextMain, fontSize = 12.5.sp) }
        }
        if (bio.isNotBlank()) Text(bio, color = TextMuted, fontSize = 12.5.sp, modifier = Modifier.padding(top = 6.dp), maxLines = 2)
        if (interests.isNotEmpty()) {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 6.dp)) {
                items(interests) { i ->
                    Text(
                        i, color = Teal, fontSize = 11.sp,
                        modifier = Modifier.background(Teal.copy(alpha = 0.10f), RoundedCornerShape(999.dp))
                            .padding(horizontal = 8.dp, vertical = 2.dp)
                    )
                }
            }
        }
        if (photos.isNotEmpty()) {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 8.dp)) {
                items(photos) { path ->
                    val url = AppGraph.api.absolute(path)
                    if (url != null) {
                        AsyncImage(
                            model = ImageRequest.Builder(LocalContext.current).data(url)
                                .addHeader("Authorization", "Bearer " + AppGraph.session.token.orEmpty())
                                .crossfade(true).build(),
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.size(92.dp, 92.dp).clip(RoundedCornerShape(10.dp))
                        )
                    }
                }
            }
        }
    }
}
