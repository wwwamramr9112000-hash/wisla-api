package com.wisla.app.ui.discover

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.wisla.app.data.User
import com.wisla.app.ui.components.Avatar
import com.wisla.app.ui.components.EmptyState
import com.wisla.app.ui.components.ErrorBanner
import com.wisla.app.ui.components.LoadingBox
import com.wisla.app.ui.theme.Surface
import com.wisla.app.ui.theme.TextMain
import com.wisla.app.ui.theme.TextMuted
import com.wisla.app.vm.DiscoverViewModel

private val INTERESTS = listOf("تقنية", "موسيقى", "سفر", "رياضة", "تصوير", "ألعاب", "قراءة", "طبخ")

@Composable
fun DiscoverScreen(vm: DiscoverViewModel, onStartChat: (String, String) -> Unit, onCall: (String, String) -> Unit = { _, _ -> }, onRandomCall: () -> Unit = {}) {
    Column(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            OutlinedTextField(
                value = vm.query,
                onValueChange = { vm.onQueryChange(it) },
                placeholder = { Text("دوّر على اسم أو اهتمام") },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.weight(1f)
            )
            IconButton(onClick = { vm.search() }) {
                Icon(Icons.Filled.Search, contentDescription = "بحث", tint = MaterialTheme.colorScheme.primary)
            }
        }

        LazyRow(
            contentPadding = PaddingValues(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            item {
                FilterChip(
                    selected = vm.interest == null,
                    onClick = { vm.onInterestChange(null) },
                    label = { Text("كل الاهتمامات") }
                )
            }
            items(INTERESTS) { interest ->
                FilterChip(
                    selected = vm.interest == interest,
                    onClick = { vm.onInterestChange(if (vm.interest == interest) null else interest) },
                    label = { Text(interest) }
                )
            }
        }

        Row(
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            OutlinedButton(onClick = { onRandomCall() }) { Text("مطابقة فيديو عشوائية", fontSize = 12.sp) }
        }
        Row(
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            FilterChip(selected = vm.language == null, onClick = { vm.onLanguageChange(null) }, label = { Text("الكل") })
            FilterChip(selected = vm.language == "ar", onClick = { vm.onLanguageChange("ar") }, label = { Text("عربي") })
            FilterChip(selected = vm.language == "en", onClick = { vm.onLanguageChange("en") }, label = { Text("English") })
        }

        ErrorBanner(vm.error)

        when {
            vm.loading -> LoadingBox()
            vm.users.isEmpty() -> EmptyState(
                "مفيش نتايج",
                "جرّب تدوّر باسم تاني أو تشيل الفلاتر. الغرف والبث المباشر هييجوا في المرحلة ٣."
            )
            else -> LazyColumn(
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(vm.users, key = { it.id }) { user ->
                    UserRow(user, onOpen = { vm.select(user) }, onFollow = { vm.toggleFollow(user) })
                }
                item {
                    Text(
                        "الغرف الصوتية والبث المباشر: المرحلة ٣ (مش جزء من النسخة دي).",
                        color = TextMuted,
                        fontSize = 12.sp,
                        modifier = Modifier.padding(top = 12.dp)
                    )
                }
            }
        }
    }

    vm.selected?.let { user ->
        AlertDialog(
            onDismissRequest = { vm.select(null) },
            title = { Text(user.name) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (user.bio.isNotBlank()) Text(user.bio, color = TextMain)
                    if (user.interests.isNotEmpty()) Text(user.interests.joinToString(" • "), color = TextMuted)
                    Text("${user.followers} متابع • ${user.following} بيتابع", color = TextMuted, fontSize = 13.sp)
                }
            },
            confirmButton = {
                Row {
                    TextButton(onClick = {
                        onStartChat(user.id, user.name)
                        vm.select(null)
                    }) { Text("محادثة") }
                    TextButton(onClick = {
                        onCall(user.id, user.name)
                        vm.select(null)
                    }) { Text("مكالمة فيديو") }
                }
            },
            dismissButton = {
                TextButton(onClick = { vm.toggleFollow(user) }) {
                    Text(if (user.isFollowing) "إلغاء المتابعة" else "متابعة")
                }
            }
        )
    }
}

@Composable
private fun UserRow(user: User, onOpen: () -> Unit, onFollow: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(Surface)
            .clickable { onOpen() }
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Avatar(user.avatarPath, user.name, 52.dp)
        Column(
            modifier = Modifier
                .weight(1f)
                .padding(horizontal = 12.dp)
        ) {
            Text(user.name, color = TextMain, style = MaterialTheme.typography.titleMedium)
            if (user.bio.isNotBlank()) {
                Text(user.bio, color = TextMuted, fontSize = 13.sp, maxLines = 2)
            }
            if (user.interests.isNotEmpty()) {
                Spacer(Modifier.height(4.dp))
                Text(user.interests.take(3).joinToString(" • "), color = MaterialTheme.colorScheme.primary, fontSize = 12.sp)
            }
        }
        if (user.isFollowing) {
            OutlinedButton(onClick = onFollow) { Text("متابع", fontSize = 13.sp) }
        } else {
            AssistChip(onClick = onFollow, label = { Text("متابعة") })
        }
    }
}
