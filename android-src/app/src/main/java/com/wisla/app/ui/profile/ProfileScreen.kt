package com.wisla.app.ui.profile

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.wisla.app.data.Me
import com.wisla.app.ui.admin.AdminScreen
import com.wisla.app.ui.components.Avatar
import com.wisla.app.ui.components.ErrorBanner
import com.wisla.app.ui.components.PrimaryButton
import com.wisla.app.ui.theme.Danger
import com.wisla.app.ui.theme.TextMain
import com.wisla.app.ui.theme.TextMuted
import com.wisla.app.AppGraph
import com.wisla.app.push.PushRegistrar
import com.wisla.app.vm.SessionViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.wisla.app.ui.theme.SurfaceHigh
import com.wisla.app.ui.theme.Teal

@Composable
fun ProfileScreen(vm: SessionViewModel, me: Me) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var name by remember(me.user.id) { mutableStateOf(me.user.name) }
    var bio by remember(me.user.id) { mutableStateOf(me.user.bio) }
    var interests by remember(me.user.id) { mutableStateOf(me.user.interests.joinToString("، ")) }
    var showInterests by remember(me.user.id) { mutableStateOf(me.privacy.showInterests) }
    var followersOnly by remember(me.user.id) { mutableStateOf(me.privacy.allowMessagesFrom == "followers") }
    var confirmDelete by remember { mutableStateOf(false) }
    var pushOn by remember { mutableStateOf(AppGraph.session.pushEnabled) }
    var notifyMessages by remember { mutableStateOf(true) }
    var notifyFollows by remember { mutableStateOf(true) }
    var notifyPosts by remember { mutableStateOf(true) }
    var notifyRooms by remember { mutableStateOf(true) }
    var gender by remember(me.user.id) { mutableStateOf("") }
    var country by remember(me.user.id) { mutableStateOf("") }
    var myPhotos by remember(me.user.id) { mutableStateOf(listOf<String>()) }
    var adminOpen by remember { mutableStateOf(false) }
    var adminRole by remember { mutableStateOf("") }

    LaunchedEffect(Unit) {
        adminRole = runCatching { AppGraph.api.adminMe().optString("role") }.getOrDefault("")
        runCatching {
            val j = AppGraph.api.rawMe()
            gender = j.optString("gender")
            country = j.optString("country")
            val arr = j.optJSONArray("photos")
            if (arr != null) myPhotos = (0 until arr.length()).map { arr.optString(it) }
        }
    }

    if (adminOpen) {
        AdminScreen(onBack = { adminOpen = false })
        return
    }

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri: Uri? ->
        if (uri != null) {
            scope.launch {
                val bytes = withContext(Dispatchers.IO) {
                    context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                }
                val mime = context.contentResolver.getType(uri) ?: "image/jpeg"
                if (bytes != null) vm.uploadAvatar(bytes, mime)
            }
        }
    }

    val photoPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri: Uri? ->
        if (uri != null) {
            scope.launch {
                val bytes = withContext(Dispatchers.IO) { context.contentResolver.openInputStream(uri)?.use { it.readBytes() } }
                val mime = context.contentResolver.getType(uri) ?: "image/jpeg"
                if (bytes != null) {
                    runCatching {
                        val mediaId = AppGraph.api.uploadMedia(bytes, mime)
                        val arr = AppGraph.api.addMyPhoto(mediaId)
                        myPhotos = (0 until arr.length()).map { arr.optString(it) }
                    }
                }
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        val tier = vipTierOf(me.vip)
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(modifier = Modifier.size(84.dp), contentAlignment = Alignment.Center) {
                if (tier.color != null) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .clip(CircleShape)
                            .border(3.dp, tier.color, CircleShape)
                    )
                }
                Avatar(me.user.avatarPath, me.user.name, if (tier.color != null) 68.dp else 72.dp)
            }
            Column(modifier = Modifier.padding(start = 14.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(me.user.name, style = MaterialTheme.typography.titleLarge, color = TextMain)
                    if (me.user.verified) Text("  ✔️", color = Teal, fontSize = 13.sp)
                }
                Text("ID: ${me.displayId}", color = TextMuted, fontSize = 12.5.sp)
                Row(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.padding(top = 4.dp)
                ) {
                    if (tier.color != null) BadgePill("${tier.label} VIP", tier.color)
                    BadgePill("🪙 ${me.coins}", Teal)
                }
                Text("${me.user.followers} متابع • ${me.user.following} بيتابع", color = TextMuted, fontSize = 13.sp, modifier = Modifier.padding(top = 4.dp))
                Text(me.email, color = TextMuted, fontSize = 12.sp)
            }
        }

        OutlinedButton(onClick = {
            picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
        }) { Text("تغيير الصورة") }

        ErrorBanner(vm.error)

        OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("الاسم") }, singleLine = true, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(value = bio, onValueChange = { bio = it }, label = { Text("نبذة قصيرة") }, maxLines = 4, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(
            value = interests,
            onValueChange = { interests = it },
            label = { Text("الاهتمامات (بفاصلة)") },
            modifier = Modifier.fillMaxWidth()
        )

        Text("للظهور في الاكتشاف", style = MaterialTheme.typography.titleMedium, color = TextMain)
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf("" to "بدون", "male" to "شاب", "female" to "بنت").forEach { (v, label) ->
                OutlinedButton(
                    onClick = { gender = v },
                    modifier = Modifier.weight(1f)
                ) { Text(label, color = if (gender == v) Teal else TextMain, fontSize = 12.sp) }
            }
        }
        OutlinedTextField(
            value = country, onValueChange = { country = it.take(3).uppercase() },
            label = { Text("كود البلد (EG, SA, AE…)") }, singleLine = true,
            modifier = Modifier.fillMaxWidth()
        )
        Text("صورك (لحد ٣)", style = MaterialTheme.typography.titleMedium, color = TextMain)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            myPhotos.forEach { path ->
                Box(Modifier.size(72.dp).clip(RoundedCornerShape(10.dp)).background(SurfaceHigh).clickable {
                    scope.launch {
                        runCatching {
                            val arr = AppGraph.api.removeMyPhoto(path.removePrefix("/media/"))
                            myPhotos = (0 until arr.length()).map { arr.optString(it) }
                        }
                    }
                }) {
                    val url = AppGraph.api.absolute(path)
                    if (url != null) {
                        AsyncImage(
                            model = ImageRequest.Builder(LocalContext.current).data(url)
                                .addHeader("Authorization", "Bearer " + AppGraph.session.token.orEmpty())
                                .build(),
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize()
                        )
                    }
                }
            }
            if (myPhotos.size < 3) {
                OutlinedButton(onClick = { photoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }) {
                    Text("+ صورة", color = Teal, fontSize = 12.5.sp)
                }
            }
        }

        Text("الخصوصية", style = MaterialTheme.typography.titleMedium, color = TextMain)
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text("إظهار اهتماماتي للناس", color = TextMain, fontSize = 14.sp)
            Switch(checked = showInterests, onCheckedChange = { showInterests = it })
        }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text("الرسايل من المتابَعين بس", color = TextMain, fontSize = 14.sp)
            Switch(checked = followersOnly, onCheckedChange = { followersOnly = it })
        }

        Text("الإشعارات", style = MaterialTheme.typography.titleMedium, color = TextMain)
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text("رسايل جديدة", color = TextMain, fontSize = 14.sp)
            Switch(checked = notifyMessages, onCheckedChange = { notifyMessages = it })
        }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text("متابعين جدد", color = TextMain, fontSize = 14.sp)
            Switch(checked = notifyFollows, onCheckedChange = { notifyFollows = it })
        }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text("تفاعل على منشوراتي", color = TextMain, fontSize = 14.sp)
            Switch(checked = notifyPosts, onCheckedChange = { notifyPosts = it })
        }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text("دعوات الغرف", color = TextMain, fontSize = 14.sp)
            Switch(checked = notifyRooms, onCheckedChange = { notifyRooms = it })
        }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text("إشعارات الرسايل والمتابعين والمكالمات", color = TextMain, fontSize = 14.sp)
            Switch(checked = pushOn, onCheckedChange = { on ->
                pushOn = on
                AppGraph.session.pushEnabled = on
                if (on) PushRegistrar.ensureRegistered(context) else PushRegistrar.disable(context)
            })
        }

        PrimaryButton(text = "حفظ التعديلات", loading = vm.busy, onClick = {
            val list = interests.split(",", "،").map { it.trim() }.filter { it.isNotBlank() }
            val patch = JSONObject()
                .put("name", name.trim())
                .put("bio", bio.trim())
                .put("gender", gender)
                .put("country", country.trim())
                .put(
                    "notify",
                    JSONObject()
                        .put("messages", notifyMessages)
                        .put("follows", notifyFollows)
                        .put("posts", notifyPosts)
                        .put("rooms", notifyRooms)
                )
                .put("interests", org.json.JSONArray(list))
                .put(
                    "privacy",
                    JSONObject()
                        .put("showInterests", showInterests)
                        .put("allowMessagesFrom", if (followersOnly) "followers" else "everyone")
                )
            vm.saveProfile(patch)
        })

        Text("الحساب", style = MaterialTheme.typography.titleMedium, color = TextMain, modifier = Modifier.padding(top = 8.dp))
        if (adminRole == "admin" || adminRole == "moderator") {
            OutlinedButton(onClick = { adminOpen = true }, modifier = Modifier.fillMaxWidth()) {
                Text(if (adminRole == "admin") "الإدارة" else "الإشراف")
            }
        }

        OutlinedButton(onClick = { vm.logout() }, modifier = Modifier.fillMaxWidth()) { Text("تسجيل الخروج") }
        OutlinedButton(onClick = { confirmDelete = true }, modifier = Modifier.fillMaxWidth()) {
            Text("حذف حسابي", color = Danger)
        }
        Text(
            "حذف الحساب بيمسح البروفايل والصور والرسايل اللي بعتها. تقدر كمان تحذفه من صفحة الويب: /delete-account على السيرفر.",
            color = TextMuted,
            fontSize = 12.sp
        )
    }

    if (confirmDelete) {
        AlertDialog(
            onDismissRequest = { confirmDelete = false },
            title = { Text("حذف الحساب؟") },
            text = { Text("ده نهائي ومش ممكن الرجوع فيه. كل بياناتك هتتمسح.") },
            confirmButton = {
                TextButton(onClick = {
                    confirmDelete = false
                    vm.deleteAccount()
                }) { Text("احذف نهائيًا", color = Danger) }
            },
            dismissButton = { TextButton(onClick = { confirmDelete = false }) { Text("إلغاء") } }
        )
    }
}

private data class VipTier(val label: String, val color: androidx.compose.ui.graphics.Color?)

private fun vipTierOf(level: Int): VipTier = when (level) {
    4 -> VipTier("ماسي", androidx.compose.ui.graphics.Color(0xFF7FE7FF))
    3 -> VipTier("ذهبي", androidx.compose.ui.graphics.Color(0xFFFFD24A))
    2 -> VipTier("فضي", androidx.compose.ui.graphics.Color(0xFFCFD8E3))
    1 -> VipTier("برونزي", androidx.compose.ui.graphics.Color(0xFFD08A4A))
    else -> VipTier("", null)
}

@Composable
private fun BadgePill(text: String, color: androidx.compose.ui.graphics.Color) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(color.copy(alpha = 0.16f))
            .padding(horizontal = 9.dp, vertical = 3.dp)
    ) {
        Text(text, color = color, fontSize = 11.5.sp)
    }
}
