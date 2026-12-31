package com.wisla.app.ui.feed

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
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
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.wisla.app.AppGraph
import com.wisla.app.ui.components.Avatar
import com.wisla.app.ui.theme.Danger
import com.wisla.app.ui.theme.Surface
import com.wisla.app.ui.theme.SurfaceHigh
import com.wisla.app.ui.theme.Teal
import com.wisla.app.ui.theme.TextMain
import com.wisla.app.ui.theme.TextMuted
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

private fun visLabel(v: String): String = when (v) {
    "followers" -> "للمتابعين"
    "friends" -> "أصدقاء بس"
    else -> "الكل"
}

private fun whenLabel(iso: String): String {
    if (iso.length < 16) return ""
    return iso.substring(5, 16).replace('T', ' ')
}

@Composable
fun FeedScreen(myName: String, myId: String) {
    val api = AppGraph.api
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var mode by remember { mutableStateOf("latest") }
    var posts by remember { mutableStateOf(listOf<JSONObject>()) }
    var loading by remember { mutableStateOf(true) }
    var note by remember { mutableStateOf("") }
    var composing by remember { mutableStateOf(false) }
    var openComments by remember { mutableStateOf<JSONObject?>(null) }

    fun load() {
        scope.launch {
            loading = true
            try {
                val res = api.feed(mode)
                val arr = res.optJSONArray("posts")
                posts = (0 until (arr?.length() ?: 0)).map { arr!!.getJSONObject(it) }
                note = ""
            } catch (e: Exception) {
                note = e.message ?: "حصل خطأ"
            }
            loading = false
        }
    }
    LaunchedEffect(mode) { load() }

    fun toggleLike(p: JSONObject) {
        val id = p.optString("id")
        val liked = p.optBoolean("liked")
        scope.launch {
            try {
                val res = api.likePost(id, !liked)
                posts = posts.map {
                    if (it.optString("id") == id) {
                        JSONObject(it.toString()).put("liked", !liked).put("likes", res.optInt("likes"))
                    } else it
                }
            } catch (e: Exception) { note = e.message ?: "حصل خطأ" }
        }
    }

    fun share(p: JSONObject) {
        val id = p.optString("id")
        scope.launch {
            try {
                val res = api.sharePost(id)
                posts = posts.map {
                    if (it.optString("id") == id) JSONObject(it.toString()).put("shares", res.optInt("shares")) else it
                }
                note = "اتسجلت المشاركة"
            } catch (e: Exception) { note = e.message ?: "حصل خطأ" }
        }
    }

    fun remove(p: JSONObject) {
        val id = p.optString("id")
        scope.launch {
            try {
                api.deletePost(id)
                posts = posts.filter { it.optString("id") != id }
                note = "المنشور اتحذف"
            } catch (e: Exception) { note = e.message ?: "حصل خطأ" }
        }
    }

    LazyColumn(
        Modifier.fillMaxSize().padding(horizontal = 14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            Column {
                Text("المنشورات", color = TextMain, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                Text("أحدث المنشورات واللي بتتابعهم", color = TextMuted, fontSize = 12.5.sp)
                Spacer(Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Chip("بتتابعهم", mode == "following") { mode = "following" }
                    Chip("الأحدث", mode == "latest") { mode = "latest" }
                }
                Spacer(Modifier.height(10.dp))
                Row(
                    Modifier.fillMaxWidth()
                        .background(Surface, RoundedCornerShape(14.dp))
                        .border(1.dp, SurfaceHigh, RoundedCornerShape(14.dp))
                        .clickable { composing = true }
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Box(
                        Modifier.clip(CircleShape).background(SurfaceHigh).padding(horizontal = 11.dp, vertical = 6.dp)
                    ) { Text("+", color = Teal, fontWeight = FontWeight.Bold) }
                    Spacer(Modifier.height(0.dp))
                    Text("  اكتب حاجة للي بتتابعهم…", color = TextMuted, fontSize = 13.5.sp)
                }
                if (note.isNotBlank()) Text(note, color = Teal, fontSize = 12.sp, modifier = Modifier.padding(top = 8.dp))
                if (loading) Text("بتحمّل…", color = TextMuted, fontSize = 12.sp, modifier = Modifier.padding(top = 8.dp))
                if (!loading && posts.isEmpty()) Text("مفيش منشورات لسه — ابدأ انت.", color = TextMuted, fontSize = 13.sp, modifier = Modifier.padding(top = 12.dp))
            }
        }
        items(posts) { p ->
            PostCard(
                post = p,
                isMine = p.optString("authorId") == myId,
                onLike = { toggleLike(p) },
                onComment = { openComments = p },
                onShare = { share(p) },
                onDelete = { remove(p) }
            )
        }
    }

    if (composing) {
        Composer(
            onClose = { composing = false },
            onPosted = { composing = false; mode = "latest"; load() }
        )
    }

    val target = openComments
    if (target != null) {
        CommentsDialog(postId = target.optString("id"), onClose = { openComments = null; load() })
    }
}

@Composable
private fun Chip(label: String, active: Boolean, onClick: () -> Unit) {
    Box(
        Modifier
            .background(if (active) Teal.copy(alpha = 0.16f) else SurfaceHigh, RoundedCornerShape(10.dp))
            .border(1.dp, if (active) Teal.copy(alpha = 0.5f) else Color.Transparent, RoundedCornerShape(10.dp))
            .clickable { onClick() }
            .padding(horizontal = 14.dp, vertical = 8.dp)
    ) {
        Text(label, color = if (active) Teal else TextMuted, fontSize = 12.5.sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun PostCard(
    post: JSONObject,
    isMine: Boolean,
    onLike: () -> Unit,
    onComment: () -> Unit,
    onShare: () -> Unit,
    onDelete: () -> Unit
) {
    val name = post.optString("authorName")
    val avatar = post.optString("authorAvatar").takeIf { it.isNotBlank() }
    val body = post.optString("body")
    val liked = post.optBoolean("liked")
    val mediaArr = post.optJSONArray("media")
    val media = (0 until (mediaArr?.length() ?: 0)).map { mediaArr!!.optString(it) }
    var confirmDelete by remember { mutableStateOf(false) }
    var appeared by remember { mutableStateOf(false) }
    androidx.compose.runtime.LaunchedEffect(Unit) { appeared = true }
    val enterAlpha by androidx.compose.animation.core.animateFloatAsState(
        targetValue = if (appeared) 1f else 0f,
        animationSpec = androidx.compose.animation.core.tween(220), label = "enterAlpha"
    )
    val enterShift by androidx.compose.animation.core.animateFloatAsState(
        targetValue = if (appeared) 0f else 26f,
        animationSpec = androidx.compose.animation.core.tween(220), label = "enterShift"
    )
    val heartScale by androidx.compose.animation.core.animateFloatAsState(
        targetValue = if (liked) 1.18f else 1f,
        animationSpec = androidx.compose.animation.core.spring(dampingRatio = 0.35f, stiffness = 500f), label = "heart"
    )

    Column(
        Modifier.fillMaxWidth()
            .graphicsLayer(alpha = enterAlpha, translationY = enterShift)
            .background(Surface, RoundedCornerShape(16.dp)).padding(12.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Avatar(avatar, name, 38.dp)
            Column(Modifier.padding(start = 10.dp).weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(name, color = TextMain, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                    if (post.optBoolean("authorVerified")) Text("  ✔️", color = Teal, fontSize = 11.sp)
                }
                Text(whenLabel(post.optString("createdAt")), color = TextMuted, fontSize = 11.5.sp)
            }
            Text(
                visLabel(post.optString("visibility")),
                color = Teal, fontSize = 10.5.sp,
                modifier = Modifier
                    .background(Teal.copy(alpha = 0.12f), RoundedCornerShape(999.dp))
                    .padding(horizontal = 8.dp, vertical = 2.dp)
            )
        }
        if (body.isNotBlank()) Text(body, color = TextMain, fontSize = 14.sp, modifier = Modifier.padding(top = 9.dp))
        if (media.isNotEmpty()) {
            Spacer(Modifier.height(9.dp))
            media.take(4).forEach { path ->
                val url = AppGraph.api.absolute(path)
                if (url != null) {
                    AsyncImage(
                        model = ImageRequest.Builder(LocalContext.current).data(url)
                            .addHeader("Authorization", "Bearer " + AppGraph.session.token.orEmpty())
                            .crossfade(true).build(),
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxWidth().aspectRatio(1.6f).padding(vertical = 3.dp)
                            .clip(RoundedCornerShape(12.dp))
                    )
                }
            }
        }
        Row(
            Modifier.fillMaxWidth().padding(top = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(18.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                (if (liked) "♥ " else "♡ ") + post.optInt("likes"),
                color = if (liked) Teal else TextMuted, fontSize = 13.sp,
                modifier = Modifier.graphicsLayer(scaleX = heartScale, scaleY = heartScale).clickable { onLike() }
            )
            Text("💬 " + post.optInt("comments"), color = TextMuted, fontSize = 13.sp, modifier = Modifier.clickable { onComment() })
            Text("↗ " + post.optInt("shares"), color = TextMuted, fontSize = 13.sp, modifier = Modifier.clickable { onShare() })
            Spacer(Modifier.weight(1f))
            if (isMine) Text("حذف", color = Danger, fontSize = 12.sp, modifier = Modifier.clickable { confirmDelete = true })
        }
    }

    if (confirmDelete) {
        AlertDialog(
            onDismissRequest = { confirmDelete = false },
            title = { Text("حذف المنشور؟") },
            text = { Text("المنشور هيختفي من الموجز نهائيًا.") },
            confirmButton = { TextButton(onClick = { confirmDelete = false; onDelete() }) { Text("احذف", color = Danger) } },
            dismissButton = { TextButton(onClick = { confirmDelete = false }) { Text("إلغاء") } }
        )
    }
}

@Composable
private fun Composer(onClose: () -> Unit, onPosted: () -> Unit) {
    val api = AppGraph.api
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var text by remember { mutableStateOf("") }
    var visibility by remember { mutableStateOf("everyone") }
    var mediaIds by remember { mutableStateOf(listOf<String>()) }
    var busy by remember { mutableStateOf(false) }
    var note by remember { mutableStateOf("") }

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(4)) { uris: List<Uri> ->
        scope.launch {
            busy = true
            try {
                val ids = ArrayList(mediaIds)
                for (uri in uris.take(4 - mediaIds.size)) {
                    val bytes = withContext(Dispatchers.IO) { context.contentResolver.openInputStream(uri)?.use { it.readBytes() } }
                    if (bytes != null) {
                        val mime = context.contentResolver.getType(uri) ?: "image/jpeg"
                        ids.add(api.uploadMedia(bytes, mime))
                    }
                }
                mediaIds = ids
            } catch (e: Exception) {
                note = e.message ?: "مش قادر أرفع الصورة"
            }
            busy = false
        }
    }

    AlertDialog(
        onDismissRequest = { if (!busy) onClose() },
        title = { Text("منشور جديد") },
        text = {
            Column {
                OutlinedTextField(
                    value = text,
                    onValueChange = { text = it },
                    label = { Text("اكتب حاجة…") },
                    maxLines = 6,
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(Modifier.height(8.dp))
                Text("مين يشوف المنشور؟", color = TextMuted, fontSize = 12.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 4.dp)) {
                    Chip("الكل", visibility == "everyone") { visibility = "everyone" }
                    Chip("المتابعين", visibility == "followers") { visibility = "followers" }
                    Chip("أصدقاء", visibility == "friends") { visibility = "friends" }
                }
                Spacer(Modifier.height(8.dp))
                TextButton(onClick = { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }) {
                    Text("+ صور (" + mediaIds.size + "/4)", color = Teal)
                }
                if (note.isNotBlank()) Text(note, color = Danger, fontSize = 12.sp)
            }
        },
        confirmButton = {
            TextButton(onClick = {
                if (busy) return@TextButton
                if (text.isBlank() && mediaIds.isEmpty()) { note = "اكتب حاجة أو ضيف صورة"; return@TextButton }
                busy = true
                scope.launch {
                    try {
                        api.createPost(text.trim(), mediaIds, visibility)
                        onPosted()
                    } catch (e: Exception) {
                        note = e.message ?: "حصل خطأ"
                    }
                    busy = false
                }
            }) { Text(if (busy) "بيتنشر…" else "نشر", color = Teal, fontWeight = FontWeight.Bold) }
        },
        dismissButton = { TextButton(onClick = onClose) { Text("إلغاء", color = TextMuted) } }
    )
}

@Composable
private fun CommentsDialog(postId: String, onClose: () -> Unit) {
    val api = AppGraph.api
    val scope = rememberCoroutineScope()
    var comments by remember { mutableStateOf(listOf<JSONObject>()) }
    var draft by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }

    fun reload() {
        scope.launch {
            try {
                val arr = api.postComments(postId)
                comments = (0 until arr.length()).map { arr.getJSONObject(it) }
            } catch (e: Exception) { note = e.message ?: "حصل خطأ" }
        }
    }
    LaunchedEffect(postId) { reload() }

    AlertDialog(
        onDismissRequest = onClose,
        title = { Text("التعليقات") },
        text = {
            Column {
                if (comments.isEmpty()) Text("مفيش تعليقات لسه.", color = TextMuted, fontSize = 12.5.sp)
                comments.take(20).forEach { c ->
                    Column(Modifier.padding(vertical = 5.dp)) {
                        Text(c.optString("authorName"), color = TextMain, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                        Text(c.optString("body"), color = TextMain, fontSize = 13.sp)
                    }
                }
                OutlinedTextField(
                    value = draft,
                    onValueChange = { draft = it },
                    label = { Text("اكتب تعليق…") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth().padding(top = 8.dp)
                )
                if (note.isNotBlank()) Text(note, color = Danger, fontSize = 12.sp)
            }
        },
        confirmButton = {
            TextButton(onClick = {
                if (draft.isBlank()) return@TextButton
                scope.launch {
                    try {
                        api.addComment(postId, draft.trim())
                        draft = ""
                        reload()
                    } catch (e: Exception) { note = e.message ?: "حصل خطأ" }
                }
            }) { Text("ابعت", color = Teal, fontWeight = FontWeight.Bold) }
        },
        dismissButton = { TextButton(onClick = onClose) { Text("قفل", color = TextMuted) } }
    )
}
