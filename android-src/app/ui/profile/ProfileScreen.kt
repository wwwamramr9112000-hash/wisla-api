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
    var adminOpen by remember { mutableStateOf(false) }
    var adminRole by remember { mutableStateOf("") }

    LaunchedEffect(Unit) {
        adminRole = runCatching { AppGraph.api.adminMe().optString("role") }.getOrDefault("")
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

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Avatar(me.user.avatarPath, me.user.name, 72.dp)
            Column(modifier = Modifier.padding(start = 14.dp)) {
                Text(me.user.name, style = MaterialTheme.typography.titleLarge, color = TextMain)
                Text(me.email, color = TextMuted, fontSize = 13.sp)
                Text("${me.user.followers} متابع • ${me.user.following} بيتابع", color = TextMuted, fontSize = 13.sp)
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
