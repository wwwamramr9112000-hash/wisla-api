package com.wisla.app.ui.rooms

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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import kotlinx.coroutines.delay
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import org.webrtc.SurfaceViewRenderer
import androidx.compose.ui.unit.sp
import com.wisla.app.ui.theme.Danger
import com.wisla.app.ui.theme.Surface
import com.wisla.app.ui.theme.SurfaceHigh
import com.wisla.app.ui.theme.Teal
import com.wisla.app.ui.theme.TextMain
import com.wisla.app.ui.theme.TextMuted
import com.wisla.app.vm.RoomPeer
import com.wisla.app.vm.RoomsViewModel

@Composable
fun RoomsListScreen(vm: RoomsViewModel, onOpen: () -> Unit) {
    val rooms by vm.rooms.collectAsState()
    val notice by vm.notice.collectAsState()
    var creating by remember { mutableStateOf(false) }
    var title by remember { mutableStateOf("") }

    LaunchedEffect(Unit) { vm.refresh() }

    Column(Modifier.fillMaxSize().background(com.wisla.app.ui.theme.Background).padding(16.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text("الغرف الصوتية", color = TextMain, fontSize = 20.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            TextButton(onClick = { vm.refresh() }) { Text("تحديث", color = Teal) }
        }
        notice?.let {
            Text(it, color = TextMuted, fontSize = 13.sp, modifier = Modifier.padding(bottom = 8.dp))
        }
        Button(
            onClick = { creating = true },
            modifier = Modifier.fillMaxWidth().height(46.dp),
            shape = RoundedCornerShape(12.dp),
            colors = ButtonDefaults.buttonColors(containerColor = Teal)
        ) { Text("اعمل غرفة جديدة", color = Color(0xFF06231E), fontWeight = FontWeight.Bold) }

        Spacer(Modifier.height(12.dp))
        if (rooms.isEmpty()) {
            Text("مفيش غرف مفتوحة دلوقتي — اعمل أول غرفة.", color = TextMuted, fontSize = 14.sp)
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(rooms, key = { it.id }) { r ->
                    Row(
                        Modifier.fillMaxWidth()
                            .background(Surface, RoundedCornerShape(14.dp))
                            .border(1.dp, SurfaceHigh, RoundedCornerShape(14.dp))
                            .clickable { vm.join(r.id, r.title); onOpen() }
                            .padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(r.title, color = TextMain, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(r.peers.toString() + " موجود · " + r.mic + " على المايك", color = TextMuted, fontSize = 12.sp)
                        }
                        Text("دخول", color = Teal, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }

    if (creating) {
        AlertDialog(
            onDismissRequest = { creating = false },
            title = { Text("غرفة جديدة") },
            text = {
                OutlinedTextField(value = title, onValueChange = { title = it.take(40) }, label = { Text("عنوان الغرفة (اختياري)") })
            },
            confirmButton = {
                TextButton(onClick = { creating = false; vm.createRoom(title); title = ""; onOpen() }) { Text("ابدأ") }
            },
            dismissButton = { TextButton(onClick = { creating = false }) { Text("إلغاء") } }
        )
    }
}

@Composable
fun RoomScreen(vm: RoomsViewModel, onBack: () -> Unit) {
    val peers by vm.peers.collectAsState()
    val lines by vm.lines.collectAsState()
    val room by vm.room.collectAsState()
    val myId by vm.myId.collectAsState()
    val hostId by vm.hostId.collectAsState()
    val micOn by vm.micOn.collectAsState()
    val handOn by vm.handOn.collectAsState()
    val notice by vm.notice.collectAsState()
    val coins by vm.coins.collectAsState()
    val videoOn by vm.videoOn.collectAsState()
    val videoPeers by vm.videoPeers.collectAsState()
    val mesh by vm.meshRef.collectAsState()
    val pk by vm.pk.collectAsState()
    val rooms by vm.rooms.collectAsState()
    val gifts by vm.gifts.collectAsState()
    val hands by vm.hands.collectAsState()
    val reconnecting by vm.reconnecting.collectAsState()
    val offline by vm.offline.collectAsState()
    val lockedSeats by vm.lockedSeats.collectAsState()
    val event by vm.event.collectAsState()

    var pickingOpp by remember { mutableStateOf(false) }
    var managePeer by remember { mutableStateOf<RoomPeer?>(null) }
    var chatOpen by remember { mutableStateOf(true) }
    var hostToolsOpen by remember { mutableStateOf(false) }
    var draft by remember { mutableStateOf("") }
    var tick by remember { mutableStateOf(0L) }
    val listState = rememberLazyListState()
    val context = LocalContext.current
    val lifecycle = androidx.lifecycle.compose.LocalLifecycleOwner.current
    androidx.compose.runtime.DisposableEffect(lifecycle) {
        val obs = androidx.lifecycle.LifecycleEventObserver { _, event ->
            if (event == androidx.lifecycle.Lifecycle.Event.ON_RESUME) vm.onAppResumed()
        }
        lifecycle.lifecycle.addObserver(obs)
        onDispose { lifecycle.lifecycle.removeObserver(obs) }
    }

    LaunchedEffect(pk) {
        while (pk != null) { tick = System.currentTimeMillis(); delay(1000) }
    }
    LaunchedEffect(lines.size) {
        if (lines.isNotEmpty()) listState.animateScrollToItem(lines.size - 1)
    }
    LaunchedEffect(event?.key) {
        if (event != null) {
            kotlinx.coroutines.delay(2600)
            vm.clearEvent()
        }
    }

    val seated = peers.filter { it.seat >= 0 }.sortedBy { it.seat }
    val iAmHost = myId.isNotBlank() && myId == hostId

    Column(Modifier.fillMaxSize().background(com.wisla.app.ui.theme.Background).padding(horizontal = 12.dp, vertical = 10.dp)) {

        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(room?.title ?: "غرفة", color = TextMain, fontSize = 17.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(
                    peers.size.toString() + " في الغرفة · " + seated.size + " على المايك" + (if (iAmHost) " · انت المضيف" else ""),
                    color = TextMuted, fontSize = 12.sp
                )
            }
            TextButton(onClick = { vm.leave(); onBack() }) { Text("خروج", color = Danger, fontWeight = FontWeight.Bold) }
        }

        androidx.compose.animation.AnimatedVisibility(
            visible = event != null,
            enter = androidx.compose.animation.slideInVertically(initialOffsetY = { -it }) + androidx.compose.animation.fadeIn(),
            exit = androidx.compose.animation.fadeOut() + androidx.compose.animation.slideOutVertically(targetOffsetY = { -it })
        ) {
            val e = event
            if (e != null) {
                Row(
                    Modifier.fillMaxWidth().padding(top = 6.dp)
                        .background(
                            if (e.gift) Color(0x242ED3B7) else Color(0x2A5B8CFF),
                            RoundedCornerShape(999.dp)
                        )
                        .padding(horizontal = 14.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(if (e.gift) "🎁 " else "✨ ", fontSize = 13.sp)
                    Text(e.text, color = TextMain, fontSize = 12.5.sp, maxLines = 1)
                }
            }
        }

        if (reconnecting) {
            Row(
                Modifier.fillMaxWidth().padding(top = 4.dp).background(Color(0x332ED3B7), RoundedCornerShape(10.dp)).padding(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("بنحاول نرجّعك للغرفة…", color = Teal, fontSize = 12.sp)
            }
        }
        if (offline) {
            Row(
                Modifier.fillMaxWidth().padding(top = 4.dp).background(SurfaceHigh, RoundedCornerShape(10.dp)).padding(horizontal = 8.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("الاتصال واقع", color = Danger, fontSize = 12.sp)
                Spacer(Modifier.weight(1f))
                TextButton(onClick = { vm.retryConnect() }) { Text("جرّب تاني", color = Teal, fontSize = 12.5.sp, fontWeight = FontWeight.Bold) }
            }
        }

        if (peers.size <= 1) {
            Column(
                Modifier.fillMaxWidth().padding(top = 8.dp)
                    .background(Surface, RoundedCornerShape(14.dp))
                    .border(1.dp, Teal.copy(alpha = 0.35f), RoundedCornerShape(14.dp))
                    .padding(12.dp)
            ) {
                Text(if (iAmHost) "انت المضيف — الغرفة لسه فاضية" else "الغرفة فاضية لسه", color = TextMain, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                Text(
                    if (iAmHost) "ابعت كود الغرفة لصاحبك، وأول ما يدخل هتلاقيه في المقاعد. تقدر تفتح المايك وتتكلم."
                    else "استنى المضيف أو ابعت الكود لحد.",
                    color = TextMuted, fontSize = 12.sp, modifier = Modifier.padding(top = 4.dp)
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 8.dp)) {
                    TextButton(onClick = {
                        val cm = context.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
                        cm.setPrimaryClip(android.content.ClipData.newPlainText("wisla-room", room?.id ?: ""))
                        vm.showNotice("اتنسخ كود الغرفة: " + (room?.id ?: ""))
                    }) { Text("انسخ كود الغرفة", color = Teal, fontSize = 12.5.sp) }
                    TextButton(onClick = {
                        val send = android.content.Intent(android.content.Intent.ACTION_SEND).apply {
                            type = "text/plain"
                            putExtra(android.content.Intent.EXTRA_TEXT, "تعالى الغرفة بتاعتي على وِصلة — الكود: " + (room?.id ?: ""))
                        }
                        context.startActivity(android.content.Intent.createChooser(send, "شارك كود الغرفة"))
                    }) { Text("شارك مع صاحبك", color = Teal, fontSize = 12.5.sp) }
                }
            }
        }

        pk?.let { p ->
            val left = ((p.endsAt - tick) / 1000).coerceAtLeast(0)
            Row(
                Modifier.fillMaxWidth().padding(top = 6.dp)
                    .background(SurfaceHigh, RoundedCornerShape(12.dp)).padding(10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(p.aScore.toString(), color = TextMain, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                    Text(p.aName, color = TextMuted, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("PK", color = Danger, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                    Text(
                        if (left > 0) (left / 60).toString() + ":" + (left % 60).toString().padStart(2, '0') else "خلص الوقت",
                        color = TextMuted, fontSize = 11.sp
                    )
                }
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.End) {
                    Text(p.bScore.toString(), color = TextMain, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                    Text(p.bName, color = TextMuted, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }

        Column(Modifier.fillMaxWidth().padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            for (rowStart in 0 until 6 step 3) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    for (i in rowStart until rowStart + 3) {
                        val occupant = peers.firstOrNull { it.seat == i }
                        val speaking = occupant != null && occupant.mic
                        val raised = occupant != null && hands.contains(occupant.id)
                        val locked = lockedSeats.contains(i)
                        Box(
                            Modifier.weight(1f).height(62.dp)
                                .background(Surface, RoundedCornerShape(12.dp))
                                .border(1.dp, if (speaking) Teal else SurfaceHigh, RoundedCornerShape(12.dp))
                                .clickable { if (occupant != null) managePeer = occupant },
                            contentAlignment = Alignment.Center
                        ) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Text(
                                    occupant?.name ?: if (locked) "مقعد مقفول" else "مقعد فاضي",
                                    color = if (occupant != null) TextMain else TextMuted,
                                    fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis
                                )
                                if (occupant != null) {
                                    Text(
                                        (if (speaking) "🎤 بيتكلم" else "🎙️ ساكت") + (if (occupant.vip > 0) " · VIP " + occupant.vip else ""),
                                        color = if (speaking) Teal else TextMuted, fontSize = 10.sp
                                    )
                                } else if (raised) {
                                    Text("✋ إيد مرفوعة", color = Teal, fontSize = 10.sp)
                                }
                            }
                        }
                    }
                }
            }
        }

        if (videoOn) {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth().padding(top = 6.dp)) {
                item { VideoTile(mesh, "me", "إنت") }
                items(videoPeers, key = { it }) { pid ->
                    val nm = peers.firstOrNull { it.id == pid }?.name ?: "مشارك"
                    VideoTile(mesh, pid, nm)
                }
            }
        }

        notice?.let {
            Text(
                it, color = if (reconnecting) Teal else TextMuted, fontSize = 12.sp,
                modifier = Modifier.padding(vertical = 6.dp).clickable { vm.clearNotice() }
            )
        }

        Row(
            Modifier.fillMaxWidth().padding(top = 4.dp).clickable { chatOpen = !chatOpen }.padding(vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("الشات", color = TextMain, fontSize = 13.sp, fontWeight = FontWeight.Bold)
            Text("  (" + lines.size + ")", color = TextMuted, fontSize = 11.sp)
            Spacer(Modifier.weight(1f))
            Text(if (chatOpen) "اطوِ ▾" else "افتح ▴", color = Teal, fontSize = 12.sp)
        }
        if (chatOpen) {
            Box(
                Modifier.fillMaxWidth().weight(1f).heightIn(min = 120.dp)
                    .background(Surface, RoundedCornerShape(12.dp))
            ) {
                if (lines.isEmpty()) {
                    Text("مفيش رسايل لسه — ابدأ الكلام.", color = TextMuted, fontSize = 12.sp, modifier = Modifier.padding(10.dp))
                } else {
                    LazyColumn(state = listState, modifier = Modifier.fillMaxSize().padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        items(lines, key = { it.key }) { l ->
                            Text(l.from + ": " + l.text, color = TextMain, fontSize = 13.sp)
                        }
                    }
                }
            }
            Row(Modifier.fillMaxWidth().padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(
                    value = draft,
                    onValueChange = { draft = it.take(300) },
                    modifier = Modifier.weight(1f),
                    placeholder = { Text("اكتب رسالة...", color = TextMuted, fontSize = 13.sp) },
                    maxLines = 2
                )
                Spacer(Modifier.width(6.dp))
                TextButton(onClick = { vm.sendChat(draft); draft = "" }) { Text("إرسال", color = Teal, fontWeight = FontWeight.Bold) }
            }
        }

        if (!chatOpen) Spacer(Modifier.weight(1f))

        Row(Modifier.fillMaxWidth().padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(
                onClick = { vm.toggleMic() },
                modifier = Modifier.weight(1f).height(46.dp),
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(containerColor = if (micOn) Teal else SurfaceHigh)
            ) { Text(if (micOn) "🎤 المايك شغال" else "🎤 شغّل المايك", color = if (micOn) Color(0xFF06231E) else TextMain, fontSize = 12.sp) }
            Button(
                onClick = { vm.toggleVideo() },
                modifier = Modifier.weight(1f).height(46.dp),
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(containerColor = if (videoOn) Teal else SurfaceHigh)
            ) { Text(if (videoOn) "📷 الكاميرا شغالة" else "📷 الكاميرا", color = if (videoOn) Color(0xFF06231E) else TextMain, fontSize = 12.sp) }
            Button(
                onClick = { vm.toggleHand() },
                modifier = Modifier.weight(1f).height(46.dp),
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(containerColor = if (handOn) Teal else SurfaceHigh)
            ) { Text(if (handOn) "✋ إيدك مرفوعة" else "✋ ارفع إيدك", color = if (handOn) Color(0xFF06231E) else TextMain, fontSize = 12.sp) }
        }

        Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("💰 " + coins, color = TextMain, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            if (coins <= 0) TextButton(onClick = { vm.claimDaily() }) { Text("خد مكافأة اليوم", color = Teal, fontSize = 12.sp) }
            Spacer(Modifier.weight(1f))
            if (iAmHost && pk == null) TextButton(onClick = { vm.refresh(); pickingOpp = true }) { Text("⚔️ PK", color = Teal, fontSize = 12.sp) }
        }
        LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
            items(gifts, key = { it.id }) { g ->
                Column(
                    Modifier.background(SurfaceHigh, RoundedCornerShape(10.dp)).padding(horizontal = 10.dp, vertical = 5.dp)
                        .clickable {
                            vm.showNotice("اختار مين تهديه: اضغط على أي حد في المقاعد الأول.")
                        },
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text(g.e, fontSize = 16.sp)
                    Text(g.p.toString(), color = TextMuted, fontSize = 10.sp)
                }
            }
        }

        if (iAmHost) {
            TextButton(onClick = { hostToolsOpen = !hostToolsOpen }, modifier = Modifier.padding(top = 2.dp)) {
                Text((if (hostToolsOpen) "▾ " else "▴ ") + "أدوات المضيف", color = TextMuted, fontSize = 12.sp)
            }
            if (hostToolsOpen) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = { vm.lockRoom(true) },
                        modifier = Modifier.weight(1f).height(40.dp),
                        shape = RoundedCornerShape(10.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = SurfaceHigh)
                    ) { Text("اقفل الغرفة", color = TextMain, fontSize = 12.sp) }
                    Button(
                        onClick = { vm.lockRoom(false) },
                        modifier = Modifier.weight(1f).height(40.dp),
                        shape = RoundedCornerShape(10.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = SurfaceHigh)
                    ) { Text("افتح الغرفة", color = TextMain, fontSize = 12.sp) }
                }
                Text("اضغط على أي حد في المقاعد عشان تكتمه أو تطرده.", color = TextMuted, fontSize = 11.sp, modifier = Modifier.padding(top = 6.dp))
            }
        }
    }

    managePeer?.let { p ->
        AlertDialog(
            onDismissRequest = { managePeer = null },
            title = { Text(p.name) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(if (p.mic) "على المايك" else "في الغرفة", color = TextMuted, fontSize = 12.sp)
                    if (iAmHost && p.id != myId) {
                        TextButton(onClick = { vm.mutePeer(p.id); managePeer = null }) { Text("اكتم المايك", color = Danger) }
                        TextButton(onClick = { vm.kickPeer(p.id); managePeer = null }) { Text("اطرده من الغرفة", color = Danger) }
                    }
                    if (p.id != myId && seated.isNotEmpty()) {
                        TextButton(onClick = { vm.sendGift(p.id, "rose"); managePeer = null }) { Text("ابعتله وردة 🌹", color = Teal) }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { managePeer = null }) { Text("قفل") } }
        )
    }

    if (pickingOpp) {
        AlertDialog(
            onDismissRequest = { pickingOpp = false },
            title = { Text("اختار غرفة للـPK") },
            text = {
                Column {
                    val others = rooms.filter { it.id != room?.id }
                    if (others.isEmpty()) Text("مفيش غرف تانية مفتوحة دلوقتي.", color = TextMuted, fontSize = 13.sp)
                    others.take(6).forEach { r ->
                        Text(
                            r.title + " — " + r.peers + " مشارك",
                            color = TextMain, fontSize = 14.sp,
                            modifier = Modifier.fillMaxWidth().clickable { vm.startPk(r.id, r.title); pickingOpp = false }.padding(vertical = 8.dp)
                        )
                    }
                }
            },
            confirmButton = { TextButton(onClick = { pickingOpp = false }) { Text("إلغاء") } }
        )
    }
}

@Composable
private fun VideoTile(mesh: com.wisla.app.rooms.RoomMesh?, peerId: String, label: String) {
    Box(
        Modifier.size(120.dp, 90.dp).clip(RoundedCornerShape(10.dp)).background(Color(0xFF0F141D)),
        contentAlignment = Alignment.BottomStart
    ) {
        AndroidView(
            factory = { ctx ->
                SurfaceViewRenderer(ctx).also { view ->
                    if (peerId == "me") mesh?.attachLocal(view) else mesh?.attachRemote(peerId, view)
                }
            },
            modifier = Modifier.fillMaxSize()
        )
        Text(label, color = TextMain, fontSize = 10.sp, modifier = Modifier.padding(4.dp))
    }
}
