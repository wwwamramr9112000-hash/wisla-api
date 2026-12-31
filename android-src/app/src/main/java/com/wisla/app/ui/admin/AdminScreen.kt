package com.wisla.app.ui.admin

import androidx.compose.foundation.background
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
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.wisla.app.AppGraph
import com.wisla.app.ui.theme.Background
import com.wisla.app.ui.theme.Danger
import com.wisla.app.ui.theme.Surface
import com.wisla.app.ui.theme.SurfaceHigh
import com.wisla.app.ui.theme.Teal
import com.wisla.app.ui.theme.TextMain
import com.wisla.app.ui.theme.TextMuted
import kotlinx.coroutines.launch
import org.json.JSONObject

private fun roleLabel(r: String): String = when (r) {
    "admin" -> "أدمن"
    "moderator" -> "مشرف"
    else -> "مستخدم"
}

private fun shortTime(iso: String): String =
    if (iso.length >= 16) iso.substring(0, 16).replace('T', ' ') else iso

private fun actionLabel(a: String): String = when {
    a.startsWith("role:") -> "غيّر الدور لـ" + roleLabel(a.removePrefix("role:"))
    a == "mute" -> "كتم"
    a == "unmute" -> "فك كتم"
    a == "ban" -> "حظر"
    a == "unban" -> "فك حظر"
    a == "kick" -> "طرد من الغرف"
    a == "warn" -> "إنذار"
    a == "delete_message" -> "حذف رسالة"
    a == "report:resolved" -> "قفل بلاغ"
    a == "report:dismissed" -> "رفض بلاغ"
    else -> a
}

@Composable
fun AdminScreen(onBack: () -> Unit) {
    val api = AppGraph.api
    val scope = rememberCoroutineScope()
    var role by remember { mutableStateOf("user") }
    var canAdmin by remember { mutableStateOf(false) }
    var tab by remember { mutableStateOf(0) }
    var users by remember { mutableStateOf(listOf<JSONObject>()) }
    var reports by remember { mutableStateOf(listOf<JSONObject>()) }
    var actions by remember { mutableStateOf(listOf<JSONObject>()) }
    var note by remember { mutableStateOf("") }
    var query by remember { mutableStateOf("") }
    var picked by remember { mutableStateOf<JSONObject?>(null) }
    var loading by remember { mutableStateOf(true) }

    fun refresh() {
        scope.launch {
            loading = true
            try {
                val me = api.adminMe()
                role = me.optString("role", "user")
                canAdmin = me.optBoolean("canAdmin", false)
                if (canAdmin) {
                    val arr = api.adminUsers(query)
                    users = (0 until arr.length()).map { arr.getJSONObject(it) }
                }
                val rep = api.adminReports()
                reports = (0 until rep.length()).map { rep.getJSONObject(it) }
                val au = api.adminAudit()
                actions = (0 until au.length()).map { au.getJSONObject(it) }
            } catch (e: Exception) {
                note = e.message ?: "حصل خطأ"
            }
            loading = false
        }
    }
    LaunchedEffect(Unit) { refresh() }

    fun moderate(action: String, userId: String, minutes: Int = 0, reason: String = "") {
        scope.launch {
            try {
                val res = api.adminModerate(action, userId, minutes, reason)
                note = res.optString("note", "تم")
                picked = null
                refresh()
            } catch (e: Exception) {
                note = e.message ?: "حصل خطأ"
            }
        }
    }

    fun setRole(userId: String, newRole: String) {
        scope.launch {
            try {
                api.adminSetRole(userId, newRole)
                note = "الدور بقى " + roleLabel(newRole)
                picked = null
                refresh()
            } catch (e: Exception) {
                note = e.message ?: "حصل خطأ"
            }
        }
    }

    fun resolveReport(id: String, status: String) {
        scope.launch {
            try {
                api.adminResolveReport(id, status)
                note = if (status == "resolved") "البلاغ اتقفل" else "البلاغ اترفض"
                refresh()
            } catch (e: Exception) {
                note = e.message ?: "حصل خطأ"
            }
        }
    }

    Column(Modifier.fillMaxSize().background(Background).padding(14.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = onBack) { Text("رجوع", color = TextMuted) }
            Spacer(Modifier.weight(1f))
            Text(if (role == "admin") "الإدارة" else "الإشراف", color = TextMain, fontSize = 18.sp, fontWeight = FontWeight.Bold)
        }
        Text("دورك: " + roleLabel(role) + (if (loading) " • بتحمّل..." else ""), color = TextMuted, fontSize = 12.sp)
        Spacer(Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            TabChip("المستخدمون", tab == 0 && canAdmin) { tab = 0 }
            TabChip("البلاغات (" + reports.size + ")", tab == 1) { tab = 1 }
            TabChip("السجل", tab == 2) { tab = 2 }
        }
        if (note.isNotBlank()) {
            Text(note, color = Teal, fontSize = 12.sp, modifier = Modifier.padding(vertical = 6.dp))
        }
        Spacer(Modifier.height(6.dp))

        when (tab) {
            0 -> {
                if (!canAdmin) {
                    Text("قايمة المستخدمين للأدمن بس.", color = TextMuted, fontSize = 13.sp)
                } else {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        OutlinedTextField(
                            value = query,
                            onValueChange = { query = it },
                            label = { Text("دوّر بالاسم أو الإيميل") },
                            singleLine = true,
                            modifier = Modifier.weight(1f)
                        )
                        Spacer(Modifier.height(0.dp))
                        TextButton(onClick = { refresh() }) { Text("بحث", color = Teal) }
                    }
                    LazyColumn(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(users) { u ->
                            val name = u.optString("name")
                            val email = u.optString("email")
                            val r = u.optString("role", "user")
                            val banned = u.optBoolean("banned")
                            val muted = u.optBoolean("muted")
                            Column(
                                Modifier.fillMaxWidth()
                                    .background(Surface, RoundedCornerShape(12.dp))
                                    .clickable { picked = u }
                                    .padding(12.dp)
                            ) {
                                Text(name, color = TextMain, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                                Text(email, color = TextMuted, fontSize = 12.sp)
                                Text(
                                    roleLabel(r) + (if (banned) " • محظور" else "") + (if (muted) " • مكتوم" else ""),
                                    color = if (banned) Danger else TextMuted, fontSize = 12.sp
                                )
                            }
                        }
                    }
                }
            }
            1 -> LazyColumn(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(reports) { r ->
                    Column(
                        Modifier.fillMaxWidth().background(Surface, RoundedCornerShape(12.dp)).padding(12.dp)
                    ) {
                        Text("بلاغ: " + r.optString("reason"), color = TextMain, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                        val tName = r.optString("targetName").ifBlank { r.optString("targetId") }
                        Text("على: " + tName + " (" + r.optString("targetType") + ")", color = TextMuted, fontSize = 12.sp)
                        val details = r.optString("details")
                        if (details.isNotBlank()) Text(details, color = TextMuted, fontSize = 12.sp)
                        Text(shortTime(r.optString("createdAt")), color = TextMuted, fontSize = 11.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 6.dp)) {
                            Button(
                                onClick = { resolveReport(r.optString("id"), "resolved") },
                                colors = ButtonDefaults.buttonColors(containerColor = Teal),
                                shape = RoundedCornerShape(10.dp)
                            ) { Text("اتعامل", color = Color(0xFF06231E), fontWeight = FontWeight.Bold, fontSize = 12.sp) }
                            OutlinedButton(onClick = { resolveReport(r.optString("id"), "dismissed") }, shape = RoundedCornerShape(10.dp)) {
                                Text("مفيش مخالفة", color = TextMuted, fontSize = 12.sp)
                            }
                        }
                    }
                }
            }
            else -> LazyColumn(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                items(actions) { a ->
                    Column(Modifier.fillMaxWidth().background(Surface, RoundedCornerShape(10.dp)).padding(10.dp)) {
                        Text(
                            a.optString("actorName").ifBlank { a.optString("actorId") } + " — " + actionLabel(a.optString("action")),
                            color = TextMain, fontSize = 13.sp, fontWeight = FontWeight.Bold
                        )
                        val tl = a.optString("targetLabel")
                        if (tl.isNotBlank()) Text("على: " + tl, color = TextMuted, fontSize = 12.sp)
                        val nt = a.optString("note")
                        if (nt.isNotBlank()) Text(nt, color = TextMuted, fontSize = 11.sp)
                        Text(shortTime(a.optString("createdAt")), color = TextMuted, fontSize = 11.sp)
                    }
                }
            }
        }
    }

    val target = picked
    if (target != null) {
        AlertDialog(
            onDismissRequest = { picked = null },
            title = { Text(target.optString("name")) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (canAdmin) {
                        Text("الدور", color = TextMuted, fontSize = 12.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            OutlinedButton(onClick = { setRole(target.optString("id"), "user") }) { Text("مستخدم", fontSize = 12.sp) }
                            OutlinedButton(onClick = { setRole(target.optString("id"), "moderator") }) { Text("مشرف", fontSize = 12.sp) }
                            OutlinedButton(onClick = { setRole(target.optString("id"), "admin") }) { Text("أدمن", fontSize = 12.sp) }
                        }
                    }
                    Text("إشراف", color = TextMuted, fontSize = 12.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        OutlinedButton(onClick = { moderate("mute", target.optString("id"), 10, "كتم من التطبيق") }) { Text("كتم ١٠ د", fontSize = 12.sp) }
                        OutlinedButton(onClick = { moderate("mute", target.optString("id"), 1440, "كتم يوم") }) { Text("كتم يوم", fontSize = 12.sp) }
                        OutlinedButton(onClick = { moderate("unmute", target.optString("id")) }) { Text("فك الكتم", fontSize = 12.sp) }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        OutlinedButton(onClick = {
                            scope.launch {
                                runCatching { api.adminVerify(target.optString("id"), !target.optBoolean("verified")) }
                                note = if (target.optBoolean("verified")) "اتشال التوثيق" else "اتوثّق ✔️"
                                picked = null
                                refresh()
                            }
                        }) { Text(if (target.optBoolean("verified")) "شيل التوثيق" else "وثّق ✔️", color = Teal, fontSize = 12.sp) }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        OutlinedButton(onClick = { moderate("kick", target.optString("id")) }) { Text("اطرده من الغرف", fontSize = 12.sp) }
                        OutlinedButton(onClick = { moderate("ban", target.optString("id"), 0, "حظر من التطبيق") }) { Text("حظر", color = Danger, fontSize = 12.sp) }
                        OutlinedButton(onClick = { moderate("unban", target.optString("id")) }) { Text("فك الحظر", fontSize = 12.sp) }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { picked = null }) { Text("قفل") } }
        )
    }
}

@Composable
private fun TabChip(label: String, active: Boolean, onClick: () -> Unit) {
    Box(
        Modifier
            .background(if (active) Teal else SurfaceHigh, RoundedCornerShape(10.dp))
            .clickable { onClick() }
            .padding(horizontal = 12.dp, vertical = 8.dp)
    ) {
        Text(label, color = if (active) Color(0xFF06231E) else TextMain, fontSize = 12.5.sp, fontWeight = FontWeight.Bold)
    }
}
