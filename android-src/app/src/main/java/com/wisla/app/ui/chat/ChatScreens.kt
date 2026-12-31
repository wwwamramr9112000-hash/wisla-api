package com.wisla.app.ui.chat

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Send
import androidx.compose.material3.Icon
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.IconButton
import androidx.compose.material3.TextButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.wisla.app.AppGraph
import com.wisla.app.data.ChatMessage
import com.wisla.app.data.Conversation
import com.wisla.app.ui.components.Avatar
import com.wisla.app.ui.components.EmptyState
import com.wisla.app.ui.components.ErrorBanner
import com.wisla.app.ui.components.LoadingBox
import com.wisla.app.ui.theme.Surface
import com.wisla.app.ui.theme.SurfaceHigh
import com.wisla.app.ui.theme.TextMain
import com.wisla.app.ui.theme.TextMuted
import com.wisla.app.vm.ChatViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun ChatsListScreen(vm: ChatViewModel, onOpen: (Conversation) -> Unit, onOpenNotifications: () -> Unit = {}) {
    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                "المحادثات",
                style = MaterialTheme.typography.titleLarge,
                color = TextMain,
                modifier = Modifier.weight(1f)
            )
            TextButton(onClick = onOpenNotifications) { Text("🔔", fontSize = 18.sp) }
        }
        ErrorBanner(vm.error)
        when {
            vm.loading && vm.conversations.isEmpty() -> LoadingBox()
            vm.conversations.isEmpty() -> EmptyState(
                "مفيش محادثات لسه",
                "افتح بروفايل أي حد من صفحة الاكتشاف واضغط «محادثة»."
            )
            else -> LazyColumn(
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                items(vm.conversations, key = { it.id }) { conversation ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(Surface)
                            .clickable { onOpen(conversation) }
                            .padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Avatar(conversation.peerAvatarPath, conversation.peerName ?: "?", 48.dp)
                        Column(modifier = Modifier.padding(horizontal = 12.dp)) {
                            Text(conversation.peerName ?: "مستخدم", color = TextMain, style = MaterialTheme.typography.titleMedium)
                            conversation.lastText?.let {
                                Text(it, color = TextMuted, fontSize = 13.sp, maxLines = 1)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ChatThreadScreen(vm: ChatViewModel, myId: String, onBack: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var draft by remember { mutableStateOf("") }
    var menuOpen by remember { mutableStateOf(false) }
    var confirmBlock by remember { mutableStateOf(false) }
    val listState = rememberLazyListState()

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri: Uri? ->
        if (uri != null) {
            scope.launch {
                val bytes = withContext(Dispatchers.IO) {
                    context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                }
                val mime = context.contentResolver.getType(uri) ?: "image/jpeg"
                if (bytes != null) vm.sendMedia(bytes, mime, draft.trim()) else vm.clearError()
                draft = ""
            }
        }
    }

    LaunchedEffect(vm.messages.size) {
        if (vm.messages.isNotEmpty()) listState.animateScrollToItem(vm.messages.size - 1)
    }

    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(Surface)
                .padding(horizontal = 6.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "رجوع", tint = TextMain)
            }
            Text(
                vm.openPeerName ?: "محادثة",
                color = TextMain,
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.padding(start = 4.dp)
            )
            Spacer(Modifier.weight(1f))
            Box {
                IconButton(onClick = { menuOpen = true }) {
                    Icon(Icons.Filled.MoreVert, contentDescription = "خيارات", tint = TextMain)
                }
                DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                    DropdownMenuItem(
                        text = { Text("إبلاغ عن المستخدم") },
                        onClick = {
                            menuOpen = false
                            vm.reportPeer("spam")
                        }
                    )
                    DropdownMenuItem(
                        text = { Text("حظر المستخدم") },
                        onClick = {
                            menuOpen = false
                            confirmBlock = true
                        }
                    )
                }
            }
        }

        if (confirmBlock) {
            AlertDialog(
                onDismissRequest = { confirmBlock = false },
                title = { Text("حظر المستخدم؟") },
                text = { Text("مش هتقدر تراسله أو تكلمه تاني، ومش هيظهرلك في الاكتشاف.") },
                confirmButton = {
                    TextButton(onClick = {
                        confirmBlock = false
                        vm.blockPeer()
                    }) { Text("احظر") }
                },
                dismissButton = {
                    TextButton(onClick = { confirmBlock = false }) { Text("إلغاء") }
                }
            )
        }

        ErrorBanner(vm.error)
        vm.notice?.let {
            Text(
                it,
                color = TextMain,
                fontSize = 13.sp,
                modifier = Modifier
                    .fillMaxWidth()
                    .background(SurfaceHigh)
                    .padding(horizontal = 16.dp, vertical = 8.dp)
            )
        }

        Box(modifier = Modifier.weight(1f)) {
            if (vm.loading && vm.messages.isEmpty()) {
                LoadingBox()
            } else {
                LazyColumn(
                    state = listState,
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxSize()
                ) {
                    items(vm.messages, key = { it.id }) { message ->
                        MessageBubble(message, myId)
                    }
                }
            }
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(Surface)
                .padding(8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = {
                picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo))
            }) {
                Icon(Icons.Filled.Image, contentDescription = "صورة أو فيديو", tint = MaterialTheme.colorScheme.primary)
            }
            OutlinedTextField(
                value = draft,
                onValueChange = { draft = it },
                placeholder = { Text("اكتب رسالة") },
                maxLines = 4,
                shape = RoundedCornerShape(18.dp),
                modifier = Modifier.weight(1f)
            )
            IconButton(
                onClick = {
                    val text = draft.trim()
                    if (text.isNotEmpty()) {
                        vm.sendText(text)
                        draft = ""
                    }
                },
                enabled = draft.isNotBlank() && !vm.sending
            ) {
                Icon(Icons.Filled.Send, contentDescription = "إرسال", tint = MaterialTheme.colorScheme.primary)
            }
        }
    }
}

@Composable
private fun MessageBubble(message: ChatMessage, myId: String) {
    val token = AppGraph.session.token
    val url = AppGraph.api.absolute(message.mediaPath)
    val isMine = message.senderId == myId
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = if (isMine) Arrangement.Start else Arrangement.End
    ) {
        Column(
            modifier = Modifier
                .clip(RoundedCornerShape(14.dp))
                .background(if (isMine) MaterialTheme.colorScheme.primaryContainer else SurfaceHigh)
                .padding(10.dp)
        ) {
            if (url != null) {
                AsyncImage(
                    model = ImageRequest.Builder(LocalContext.current)
                        .data(url)
                        .addHeader("Authorization", "Bearer " + token.orEmpty())
                        .crossfade(true)
                        .build(),
                    contentDescription = "مرفق",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .size(200.dp)
                        .clip(RoundedCornerShape(10.dp))
                )
            }
            if (message.text.isNotBlank()) {
                Text(message.text, color = TextMain, fontSize = 15.sp, modifier = Modifier.padding(top = if (url != null) 6.dp else 0.dp))
            }
        }
    }
}
