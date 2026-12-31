package com.wisla.app.ui.games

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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.wisla.app.ui.theme.Background
import com.wisla.app.ui.theme.Danger
import com.wisla.app.ui.theme.Surface
import com.wisla.app.ui.theme.SurfaceHigh
import com.wisla.app.ui.theme.Teal
import com.wisla.app.ui.theme.TextMain
import com.wisla.app.ui.theme.TextMuted

private data class GameTile(val id: String, val title: String, val emoji: String, val color: Color, val ready: Boolean, val tag: String = "")

private val GAMES = listOf(
    GameTile("xo", "إكس-أو", "⭕", Color(0xFF2E7D6B), true, "جديد"),
    GameTile("ludo", "لودو", "🎲", Color(0xFF8A5A2B), true, "أونلاين"),
    GameTile("snake", "السلم والثعبان", "🐍", Color(0xFF2E6B3A), true, "أونلاين"),
    GameTile("candy", "تحدي الكاندي", "🍬", Color(0xFF7B2E6B), true, "جديد"),
    GameTile("pool", "البلياردو", "🎱", Color(0xFF2B4A6B), true, "أونلاين"),
    GameTile("domino", "دومينو", "🁣", Color(0xFF4A4A6B), true, "أونلاين")
)

@Composable
fun GamesScreen(myName: String = "لاعب") {
    var open by remember { mutableStateOf<String?>(null) }
    if (open == "xo") {
        XoScreen(onBack = { open = null }, myName = myName)
        return
    }
    if (open == "pool") {
        PoolScreen(myName = myName, onBack = { open = null })
        return
    }
    if (open == "domino") {
        DominoScreen(myName = myName, onBack = { open = null })
        return
    }
    if (open == "ludo") {
        LudoScreen(myName = myName, onBack = { open = null })
        return
    }
    if (open == "snake") {
        SnakeScreen(myName = myName, onBack = { open = null })
        return
    }
    if (open == "candy") {
        CandyScreen(myName = myName, onBack = { open = null })
        return
    }
    LazyColumn(Modifier.fillMaxSize().background(Background).padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        item {
            Text("ألعاب", color = TextMain, fontSize = 22.sp, fontWeight = FontWeight.Bold)
            Text("ألعاب شغالة دلوقتي — والباقي قريب.", color = TextMuted, fontSize = 12.5.sp)
            Spacer(Modifier.height(6.dp))
        }
        item {
            LazyVerticalGrid(
                columns = GridCells.Fixed(2),
                modifier = Modifier.fillMaxWidth().height(560.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(GAMES) { g ->
                    Box(
                        Modifier
                            .aspectRatio(1.25f)
                            .background(g.color, RoundedCornerShape(16.dp))
                            .border(1.dp, SurfaceHigh, RoundedCornerShape(16.dp))
                            .clickable { if (g.ready) open = g.id },
                        contentAlignment = Alignment.Center
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Text(g.emoji, fontSize = 34.sp)
                            Text(g.title, color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                            if (!g.ready) Text("قريبًا", color = Color(0xCCFFFFFF), fontSize = 11.sp)
                            else if (g.tag.isNotBlank()) Text(g.tag, color = Color(0xFFCFF7EA), fontSize = 11.sp)
                        }
                    }
                }
            }
        }
    }
}

/* ------------------------------------------------ تحدي الكاندي (match-3) */

private val CANDY_TILE_COLORS = listOf(
    Color(0xFFE0576A), Color(0xFFF2A03D), Color(0xFFF3D74A),
    Color(0xFF57B96A), Color(0xFF4A86E8), Color(0xFFA96BD6)
)

@Composable
private fun CandyScreen(myName: String, onBack: () -> Unit) {
    var board by remember { mutableStateOf(List(64) { 0 }) }
    var level by remember { mutableStateOf(1) }
    var score by remember { mutableStateOf(0) }
    var moves by remember { mutableStateOf(0) }
    var target by remember { mutableStateOf(700) }
    var won by remember { mutableStateOf(false) }
    var over by remember { mutableStateOf(false) }
    var msg by remember { mutableStateOf("") }
    var sel by remember { mutableStateOf(-1) }
    var connected by remember { mutableStateOf(false) }
    var ws by remember { mutableStateOf<okhttp3.WebSocket?>(null) }
    val client = remember { okhttp3.OkHttpClient.Builder().pingInterval(20, java.util.concurrent.TimeUnit.SECONDS).build() }

    fun applyState(m: org.json.JSONObject) {
        val arr = m.optJSONArray("board")
        if (arr != null) {
            val l = ArrayList<Int>()
            for (i in 0 until arr.length()) l.add(arr.optInt(i))
            board = l
        }
        level = m.optInt("level", level)
        score = m.optInt("score", score)
        moves = m.optInt("moves", moves)
        target = m.optInt("target", target)
        won = m.optBoolean("won", false)
        over = m.optBoolean("over", false)
        msg = m.optString("msg")
    }

    DisposableEffect(Unit) {
        val code = (100000..999999).random().toString()
        val url = "wss://wisla-rooms.amramr9112000.workers.dev/ws/candy?code=" + code +
            "&name=" + java.net.URLEncoder.encode(myName, "UTF-8")
        ws = client.newWebSocket(okhttp3.Request.Builder().url(url).build(), object : okhttp3.WebSocketListener() {
            override fun onMessage(webSocket: okhttp3.WebSocket, text: String) {
                val m = runCatching { org.json.JSONObject(text) }.getOrNull() ?: return
                when (m.optString("t")) {
                    "state" -> { applyState(m); connected = true }
                    "error" -> msg = m.optString("message")
                }
            }
            override fun onFailure(webSocket: okhttp3.WebSocket, t: Throwable, response: okhttp3.Response?) {
                msg = "انقطع الاتصال — اضغط إعادة المستوى."
            }
        })
        onDispose { ws?.close(1000, null) }
    }

    fun tap(i: Int) {
        if (!connected || won || over) return
        if (sel < 0) { sel = i; return }
        if (sel == i) { sel = -1; return }
        ws?.send(org.json.JSONObject().put("t", "swap").put("a", sel).put("b", i).toString())
        sel = -1
    }

    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState())) {
        TextButton(onClick = onBack) { Text("رجوع", color = TextMuted) }
        Text("تحدي الكاندي", color = TextMain, fontSize = 20.sp, fontWeight = FontWeight.Bold)
        Text("المستوى " + level + " — الهدف " + target + " نقطة", color = TextMuted, fontSize = 12.5.sp)
        Spacer(Modifier.height(8.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text("النقط: " + score, color = Teal, fontSize = 15.sp, fontWeight = FontWeight.Bold)
            Text("الحركات: " + moves, color = if (moves <= 5) Danger else TextMain, fontSize = 15.sp, fontWeight = FontWeight.Bold)
        }
        Spacer(Modifier.height(8.dp))
        for (r in 0 until 8) {
            Row(
                Modifier.fillMaxWidth().padding(vertical = 2.dp),
                horizontalArrangement = Arrangement.spacedBy(3.dp)
            ) {
                for (c in 0 until 8) {
                    val i = r * 8 + c
                    val v = board.getOrElse(i) { 0 } % CANDY_TILE_COLORS.size
                    Box(
                        Modifier
                            .weight(1f)
                            .height(38.dp)
                            .background(CANDY_TILE_COLORS[v], RoundedCornerShape(8.dp))
                            .then(if (sel == i) Modifier.border(2.dp, Color.White, RoundedCornerShape(8.dp)) else Modifier)
                            .clickable { tap(i) }
                    )
                }
            }
        }
        Spacer(Modifier.height(10.dp))
        Text(
            when {
                msg.isNotBlank() -> msg
                won -> "خلصت المستوى!"
                else -> "اضغط على قطعة وبدّلها مع اللي جنبها — ٣ في صف يفضوا."
            },
            color = if (won) Teal else TextMuted, fontSize = 13.sp
        )
        Spacer(Modifier.height(8.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (won) {
                Button(
                    onClick = { ws?.send("{\"t\":\"next\"}") },
                    modifier = Modifier.weight(1f).height(46.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = Teal),
                    shape = RoundedCornerShape(12.dp)
                ) { Text("المستوى التالي", color = Color(0xFF06231E), fontWeight = FontWeight.Bold) }
            }
            Button(
                onClick = { ws?.send("{\"t\":\"restart\"}") },
                modifier = Modifier.weight(1f).height(46.dp),
                colors = ButtonDefaults.buttonColors(containerColor = SurfaceHigh),
                shape = RoundedCornerShape(12.dp)
            ) { Text("إعادة المستوى", color = TextMain) }
        }
        if (over) {
            Spacer(Modifier.height(6.dp))
            Text("خلصت الحركات — محتاج " + target + " نقطة. جرّب تاني.", color = Danger, fontSize = 12.sp)
        }
        Spacer(Modifier.height(12.dp))
    }
}

/* ------------------------------------------------ إكس-أو (XO) */

private fun winnerOf(b: List<String>): String? {
    val lines = listOf(
        listOf(0, 1, 2), listOf(3, 4, 5), listOf(6, 7, 8),
        listOf(0, 3, 6), listOf(1, 4, 7), listOf(2, 5, 8),
        listOf(0, 4, 8), listOf(2, 4, 6)
    )
    for (l in lines) {
        val a = b[l[0]]
        if (a.isNotEmpty() && a == b[l[1]] && a == b[l[2]]) return a
    }
    return null
}

/** اختيار حركة للكمبيوتر: ياخد الفوز لو متاح، يسدّ الخصم، وإلا أول خانة فاضية. */
private fun aiMove(b: List<String>): Int {
    val empties = b.indices.filter { b[it].isEmpty() }
    for (i in empties) {
        val t = b.toMutableList(); t[i] = "O"
        if (winnerOf(t) == "O") return i
    }
    for (i in empties) {
        val t = b.toMutableList(); t[i] = "X"
        if (winnerOf(t) == "X") return i
    }
    if (4 in empties) return 4
    return empties.firstOrNull() ?: -1
}

@Composable
private fun XoScreen(onBack: () -> Unit, myName: String) {
    var board by remember { mutableStateOf(List(9) { "" }) }
    var xTurn by remember { mutableStateOf(true) }
    var vsAi by remember { mutableStateOf(true) }
    var scoreX by remember { mutableStateOf(0) }
    var scoreO by remember { mutableStateOf(0) }
    var online by remember { mutableStateOf(false) }

    val win = winnerOf(board)
    val full = board.all { it.isNotEmpty() }
    val status = when {
        win == "X" -> "كسبت! 🎉"
        win == "O" -> if (vsAi) "الكمبيوتر كسب" else "اللاعب التاني كسب"
        full -> "تعادل"
        else -> if (xTurn) "دور X" else "دور O"
    }

    fun reset() { board = List(9) { "" }; xTurn = true }

    fun play(i: Int) {
        if (board[i].isNotEmpty() || win != null) return
        val next = board.toMutableList()
        next[i] = if (xTurn) "X" else "O"
        board = next
        if (winnerOf(next) == null && next.any { it.isEmpty() }) {
            if (vsAi) {
                val m = aiMove(next)
                if (m >= 0) {
                    val after = next.toMutableList(); after[m] = "O"; board = after
                }
                xTurn = true
            } else xTurn = !xTurn
        } else {
            if (winnerOf(next) == "X") scoreX += 1
            if (winnerOf(next) == "O") scoreO += 1
        }
    }

    Column(Modifier.fillMaxSize().background(Background).padding(16.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = onBack) { Text("↩", color = TextMuted, fontSize = 20.sp) }
            Text("إكس-أو", color = TextMain, fontSize = 18.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            Text(scoreX.toString() + " - " + scoreO, color = Teal, fontSize = 15.sp, fontWeight = FontWeight.Bold)
        }
        if (online) {
            OnlineXoBoard(myName = myName, onExit = { online = false })
            return@Column
        }
        Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(
                onClick = { vsAi = true; reset() },
                modifier = Modifier.weight(1f),
                colors = ButtonDefaults.buttonColors(containerColor = if (vsAi) Teal else SurfaceHigh),
                shape = RoundedCornerShape(12.dp)
            ) { Text("ضد الكمبيوتر", color = if (vsAi) Color(0xFF06231E) else TextMain, fontSize = 13.sp) }
            Button(
                onClick = { vsAi = false; reset() },
                modifier = Modifier.weight(1f),
                colors = ButtonDefaults.buttonColors(containerColor = if (!vsAi) Teal else SurfaceHigh),
                shape = RoundedCornerShape(12.dp)
            ) { Text("لاعب ضد لاعب", color = if (!vsAi) Color(0xFF06231E) else TextMain, fontSize = 13.sp) }
        }
        Text(status, color = TextMain, fontSize = 16.sp, fontWeight = FontWeight.Bold, modifier = Modifier.fillMaxWidth().padding(vertical = 10.dp), textAlign = TextAlign.Center)

        Column(Modifier.fillMaxWidth().padding(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            for (r in 0 until 3) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    for (c in 0 until 3) {
                        val i = r * 3 + c
                        Box(
                            Modifier
                                .weight(1f)
                                .aspectRatio(1f)
                                .background(Surface, RoundedCornerShape(14.dp))
                                .border(1.dp, if (board[i].isEmpty()) SurfaceHigh else Teal, RoundedCornerShape(14.dp))
                                .clickable { play(i) },
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                board[i],
                                color = if (board[i] == "X") Teal else Danger,
                                fontSize = 40.sp,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                }
            }
        }

        Spacer(Modifier.height(10.dp))
        Button(
            onClick = { online = true },
            modifier = Modifier.fillMaxWidth().height(48.dp),
            colors = ButtonDefaults.buttonColors(containerColor = Teal),
            shape = RoundedCornerShape(12.dp)
        ) { Text("العب أونلاين مع صاحبك", color = Color(0xFF06231E), fontWeight = FontWeight.Bold) }

        Spacer(Modifier.height(10.dp))
        Button(
            onClick = { reset() },
            modifier = Modifier.fillMaxWidth().height(48.dp),
            colors = ButtonDefaults.buttonColors(containerColor = SurfaceHigh),
            shape = RoundedCornerShape(12.dp)
        ) { Text("لعبة جديدة", color = TextMain, fontWeight = FontWeight.Bold) }
    }
}

/* ------------------------------------------------ إكس-أو أونلاين */

@Composable
private fun OnlineXoBoard(myName: String, onExit: () -> Unit) {
    var code by remember { mutableStateOf("") }
    var joined by remember { mutableStateOf(false) }
    var board by remember { mutableStateOf(List(9) { "" }) }
    var turn by remember { mutableStateOf("X") }
    var winner by remember { mutableStateOf<String?>(null) }
    var mySide by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var scoreX by remember { mutableStateOf(0) }
    var scoreO by remember { mutableStateOf(0) }
    var ws by remember { mutableStateOf<okhttp3.WebSocket?>(null) }
    val client = remember { okhttp3.OkHttpClient.Builder().pingInterval(20, java.util.concurrent.TimeUnit.SECONDS).build() }

    fun connect(c: String) {
        val url = "wss://wisla-rooms.amramr9112000.workers.dev/ws/game?code=" + c + "&name=" + java.net.URLEncoder.encode(myName, "UTF-8")
        val sock = client.newWebSocket(okhttp3.Request.Builder().url(url).build(), object : okhttp3.WebSocketListener() {
            override fun onMessage(webSocket: okhttp3.WebSocket, text: String) {
                val m = runCatching { org.json.JSONObject(text) }.getOrNull() ?: return
                when (m.optString("t")) {
                    "state" -> {
                        val arr = m.optJSONArray("board")
                        val list = ArrayList<String>()
                        if (arr != null) for (i in 0 until arr.length()) list.add(arr.optString(i))
                        board = list
                        turn = m.optString("turn")
                        winner = m.optString("winner").takeIf { it.isNotBlank() && it != "null" }
                        mySide = m.optString("you")
                        val sc = m.optJSONObject("score")
                        scoreX = sc?.optInt("X") ?: 0
                        scoreO = sc?.optInt("O") ?: 0
                        joined = true
                    }
                    "full" -> note = m.optString("message")
                    "opponent-left" -> note = m.optString("message")
                    "error" -> note = m.optString("message")
                }
            }
            override fun onFailure(webSocket: okhttp3.WebSocket, t: Throwable, response: okhttp3.Response?) { note = "انقطع الاتصال." }
        })
        ws = sock
    }

    fun move(i: Int) {
        if (!joined || winner != null || board.getOrNull(i) != "" || turn != mySide) return
        ws?.send(org.json.JSONObject().put("t", "move").put("i", i).toString())
    }

    Column(Modifier.fillMaxWidth()) {
        if (!joined) {
            Text("العب مع صاحبك بكود", color = TextMain, fontSize = 15.sp, fontWeight = FontWeight.Bold)
            Text("اكتب كود (أي حروف وأرقام) وابعته لصاحبك يدخل بيه.", color = TextMuted, fontSize = 12.sp)
            Spacer(Modifier.height(8.dp))
            androidx.compose.material3.OutlinedTextField(
                value = code,
                onValueChange = { code = it.filter { c -> c.isLetterOrDigit() }.take(8) },
                label = { Text("كود اللعبة") },
                modifier = Modifier.fillMaxWidth()
            )
            Spacer(Modifier.height(8.dp))
            Button(
                onClick = { if (code.length >= 3) connect(code) else note = "الكود قصير — ٣ حروف على الأقل." },
                modifier = Modifier.fillMaxWidth().height(46.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Teal),
                shape = RoundedCornerShape(12.dp)
            ) { Text("دخول اللعبة", color = Color(0xFF06231E), fontWeight = FontWeight.Bold) }
            Spacer(Modifier.height(6.dp))
            Button(
                onClick = { code = (1000..9999).random().toString(); connect(code) },
                modifier = Modifier.fillMaxWidth().height(46.dp),
                colors = ButtonDefaults.buttonColors(containerColor = SurfaceHigh),
                shape = RoundedCornerShape(12.dp)
            ) { Text("اعمل لعبة جديدة", color = TextMain) }
            if (note.isNotBlank()) Text(note, color = Danger, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
            return
        }

        Text("أنت " + mySide + " · الكود: " + code, color = Teal, fontSize = 13.sp, fontWeight = FontWeight.Bold)
        Text(
            when {
                winner == "draw" -> "تعادل"
                winner == mySide -> "كسبت! 🎉"
                winner != null -> "خسرت — جرّب تاني"
                turn == mySide -> "دورك"
                else -> "مستني دور الطرف التاني..."
            },
            color = TextMain, fontSize = 15.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(vertical = 8.dp)
        )
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            for (r in 0 until 3) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    for (c in 0 until 3) {
                        val i = r * 3 + c
                        Box(
                            Modifier.weight(1f).aspectRatio(1f)
                                .background(Surface, RoundedCornerShape(14.dp))
                                .border(1.dp, if (board.getOrNull(i).isNullOrEmpty()) SurfaceHigh else Teal, RoundedCornerShape(14.dp))
                                .clickable { move(i) },
                            contentAlignment = Alignment.Center
                        ) {
                            Text(board.getOrNull(i) ?: "", color = if (board.getOrNull(i) == "X") Teal else Danger, fontSize = 38.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        }
        if (note.isNotBlank()) Text(note, color = TextMuted, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
        Row(Modifier.fillMaxWidth().padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(
                onClick = { ws?.send("{\"t\":\"restart\"}") },
                modifier = Modifier.weight(1f),
                colors = ButtonDefaults.buttonColors(containerColor = SurfaceHigh),
                shape = RoundedCornerShape(12.dp)
            ) { Text("لعبة جديدة", color = TextMain) }
            Button(
                onClick = { runCatching { ws?.close(1000, "bye") }; ws = null; joined = false; onExit() },
                modifier = Modifier.weight(1f),
                colors = ButtonDefaults.buttonColors(containerColor = Danger),
                shape = RoundedCornerShape(12.dp)
            ) { Text("خروج", color = Color.White) }
        }
    }
}

/* ------------------------------------------------ السلم والثعبان (أونلاين) */

private data class SnakePlayer(val name: String, val pos: Int)

@Composable
private fun SnakeScreen(myName: String, onBack: () -> Unit) {
    var code by remember { mutableStateOf("") }
    var joined by remember { mutableStateOf(false) }
    var players by remember { mutableStateOf<List<SnakePlayer>>(emptyList()) }
    var turn by remember { mutableStateOf(0) }
    var lastRoll by remember { mutableStateOf(0) }
    var winner by remember { mutableStateOf("") }
    var mySeat by remember { mutableStateOf(0) }
    var note by remember { mutableStateOf("") }
    var ws by remember { mutableStateOf<okhttp3.WebSocket?>(null) }
    val client = remember { okhttp3.OkHttpClient.Builder().pingInterval(20, java.util.concurrent.TimeUnit.SECONDS).build() }

    fun connect(c: String) {
        val url = "wss://wisla-rooms.amramr9112000.workers.dev/ws/snake?code=" + c + "&name=" + java.net.URLEncoder.encode(myName, "UTF-8")
        ws = client.newWebSocket(okhttp3.Request.Builder().url(url).build(), object : okhttp3.WebSocketListener() {
            override fun onMessage(webSocket: okhttp3.WebSocket, text: String) {
                val m = runCatching { org.json.JSONObject(text) }.getOrNull() ?: return
                when (m.optString("t")) {
                    "state" -> {
                        val arr = m.optJSONArray("players")
                        val list = ArrayList<SnakePlayer>()
                        if (arr != null) for (i in 0 until arr.length()) {
                            val o = arr.optJSONObject(i) ?: continue
                            list.add(SnakePlayer(o.optString("name"), o.optInt("pos")))
                        }
                        players = list
                        turn = m.optInt("turn")
                        lastRoll = m.optInt("lastRoll")
                        winner = m.optString("winner").takeIf { it.isNotBlank() && it != "null" } ?: ""
                        mySeat = m.optInt("you")
                        joined = true
                    }
                    "full", "error" -> note = m.optString("message")
                }
            }
            override fun onFailure(webSocket: okhttp3.WebSocket, t: Throwable, response: okhttp3.Response?) { note = "انقطع الاتصال." }
        })
    }

    Column(Modifier.fillMaxSize().background(Background).padding(14.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = { runCatching { ws?.close(1000, "bye") }; ws = null; onBack() }) { Text("↩", color = TextMuted, fontSize = 20.sp) }
            Text("السلم والثعبان", color = TextMain, fontSize = 18.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
        }
        if (!joined) {
            Text("العب مع أصحابك بكود (٢–٤ لاعبين)", color = TextMuted, fontSize = 12.5.sp)
            Spacer(Modifier.height(8.dp))
            androidx.compose.material3.OutlinedTextField(
                value = code,
                onValueChange = { code = it.filter { c -> c.isLetterOrDigit() }.take(8) },
                label = { Text("كود اللعبة") },
                modifier = Modifier.fillMaxWidth()
            )
            Spacer(Modifier.height(8.dp))
            Button(
                onClick = { if (code.length >= 3) connect(code) else note = "الكود قصير." },
                modifier = Modifier.fillMaxWidth().height(46.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Teal),
                shape = RoundedCornerShape(12.dp)
            ) { Text("دخول", color = Color(0xFF06231E), fontWeight = FontWeight.Bold) }
            Spacer(Modifier.height(6.dp))
            Button(
                onClick = { code = (1000..9999).random().toString(); connect(code) },
                modifier = Modifier.fillMaxWidth().height(46.dp),
                colors = ButtonDefaults.buttonColors(containerColor = SurfaceHigh),
                shape = RoundedCornerShape(12.dp)
            ) { Text("اعمل لعبة جديدة", color = TextMain) }
            if (note.isNotBlank()) Text(note, color = Danger, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
            return
        }

        Text("الكود: " + code + " · " + players.size + " لاعبين", color = Teal, fontSize = 12.5.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(6.dp))
        players.forEachIndexed { i, p ->
            Text(
                (i + 1).toString() + ". " + p.name + " — خانة " + p.pos + (if (i == turn && winner.isEmpty()) "  ◀ دوره" else ""),
                color = if (i == mySeat) Teal else TextMain,
                fontSize = 13.sp
            )
        }
        Spacer(Modifier.height(6.dp))
        Text(
            when {
                winner.isNotBlank() -> "الفايز: " + winner + " 🎉"
                players.size < 2 -> "مستنيين لاعب تاني..."
                turn == mySeat -> "دورك — ارمي النرد"
                else -> "مستني دور " + (players.getOrNull(turn)?.name ?: "")
            },
            color = TextMain, fontSize = 14.sp, fontWeight = FontWeight.Bold
        )
        if (lastRoll > 0) Text("آخر رمية: " + lastRoll, color = TextMuted, fontSize = 12.sp)
        Spacer(Modifier.height(8.dp))
        Button(
            onClick = { ws?.send("{\"t\":\"roll\"}") },
            modifier = Modifier.fillMaxWidth().height(50.dp),
            colors = ButtonDefaults.buttonColors(containerColor = if (turn == mySeat && winner.isBlank()) Teal else SurfaceHigh),
            shape = RoundedCornerShape(12.dp)
        ) { Text("🎲 ارمي النرد", color = if (turn == mySeat && winner.isBlank()) Color(0xFF06231E) else TextMuted, fontWeight = FontWeight.Bold) }

        Spacer(Modifier.height(10.dp))
        // لوحة ١٠×١٠ مصغّرة — كل خانة فيها مين واقف
        Column(Modifier.fillMaxWidth().weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            for (row in 0 until 10) {
                Row(Modifier.fillMaxWidth().weight(1f), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                    for (col in 0 until 10) {
                        val n = (9 - row) * 10 + (col + 1)
                        val here = players.filter { it.pos == n }
                        Box(
                            Modifier.weight(1f).fillMaxSize().background(
                                if (here.isNotEmpty()) Teal.copy(alpha = 0.25f) else Surface,
                                RoundedCornerShape(4.dp)
                            ),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                if (here.isEmpty()) n.toString() else here.joinToString("") { p -> (players.indexOf(p) + 1).toString() },
                                color = if (here.isEmpty()) TextMuted else TextMain,
                                fontSize = 9.sp
                            )
                        }
                    }
                }
            }
        }
        Spacer(Modifier.height(8.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(
                onClick = { ws?.send("{\"t\":\"restart\"}") },
                modifier = Modifier.weight(1f),
                colors = ButtonDefaults.buttonColors(containerColor = SurfaceHigh),
                shape = RoundedCornerShape(12.dp)
            ) { Text("لعبة جديدة", color = TextMain) }
            Button(
                onClick = { runCatching { ws?.close(1000, "bye") }; ws = null; joined = false; onBack() },
                modifier = Modifier.weight(1f),
                colors = ButtonDefaults.buttonColors(containerColor = Danger),
                shape = RoundedCornerShape(12.dp)
            ) { Text("خروج", color = Color.White) }
        }
    }
}

/* ------------------------------------------------ لودو (أونلاين ٢–٤) */

private data class LudoPlayer(val name: String, val tokens: List<Int>, val home: Int)

private val LUDO_PATH = listOf(
    6 to 13, 6 to 12, 6 to 11, 6 to 10, 6 to 9, 5 to 8, 4 to 8, 3 to 8, 2 to 8, 1 to 8, 0 to 8,
    0 to 7, 0 to 6, 1 to 6, 2 to 6, 3 to 6, 4 to 6, 5 to 6, 6 to 5, 6 to 4, 6 to 3, 6 to 2, 6 to 1, 6 to 0,
    7 to 0, 8 to 0, 8 to 1, 8 to 2, 8 to 3, 8 to 4, 8 to 5, 9 to 6, 10 to 6, 11 to 6, 12 to 6, 13 to 6, 14 to 6,
    14 to 7, 14 to 8, 13 to 8, 12 to 8, 11 to 8, 10 to 8, 9 to 8, 8 to 9, 8 to 10, 8 to 11, 8 to 12, 8 to 13, 8 to 14,
    7 to 14, 6 to 14
)

private val LUDO_HOME = listOf(
    listOf(7 to 13, 7 to 12, 7 to 11, 7 to 10, 7 to 9),
    listOf(1 to 7, 2 to 7, 3 to 7, 4 to 7, 5 to 7),
    listOf(7 to 1, 7 to 2, 7 to 3, 7 to 4, 7 to 5),
    listOf(13 to 7, 12 to 7, 11 to 7, 10 to 7, 9 to 7)
)

private val LUDO_YARD = listOf(0 to 9, 0 to 0, 9 to 0, 9 to 9)
private val LUDO_COLORS = listOf(Color(0xFFE5484D), Color(0xFF2ED3B7), Color(0xFFF5B942), Color(0xFF5B8CFF))

private fun tokenCell(seat: Int, steps: Int, idx: Int): Pair<Float, Float> {
    if (steps < 0) {
        val base = LUDO_YARD[seat % 4]
        val dx = if (idx % 2 == 0) 1.4f else 3.4f
        val dy = if (idx < 2) 1.6f else 3.6f
        return (base.first + dx) to (base.second + dy)
    }
    if (steps >= 56) {
        val spread = listOf(-0.28f to -0.28f, 0.28f to -0.28f, -0.28f to 0.28f, 0.28f to 0.28f)
        val o = spread[idx % 4]
        return (7.5f + o.first) to (7.5f + o.second)
    }
    if (steps >= 51) {
        val c = LUDO_HOME[seat % 4][steps - 51]
        return c.first.toFloat() to c.second.toFloat()
    }
    val c = LUDO_PATH[((seat % 4) * 13 + steps) % 52]
    return c.first.toFloat() to c.second.toFloat()
}

@Composable
private fun LudoBoard(players: List<LudoPlayer>) {
    androidx.compose.foundation.Canvas(Modifier.fillMaxWidth().aspectRatio(1f)) {
        val cell = size.width / 15f
        // بيوت اللاعبين
        for (seat in 0 until 4) {
            val b = LUDO_YARD[seat]
            drawRect(
                LUDO_COLORS[seat].copy(alpha = 0.30f),
                topLeft = androidx.compose.ui.geometry.Offset(b.first * cell, b.second * cell),
                size = androidx.compose.ui.geometry.Size(6 * cell, 6 * cell)
            )
        }
        // خانات المسار
        LUDO_PATH.forEachIndexed { i, c ->
            val safe = i == 0 || i == 13 || i == 26 || i == 39 || i == 8 || i == 21 || i == 34 || i == 47
            drawRect(
                if (safe) Color(0xFF3A4A5E) else Color(0xFF232B3A),
                topLeft = androidx.compose.ui.geometry.Offset(c.first * cell + 1f, c.second * cell + 1f),
                size = androidx.compose.ui.geometry.Size(cell - 2f, cell - 2f)
            )
        }
        // ممرات البيت
        for (seat in 0 until 4) {
            LUDO_HOME[seat].forEach { c ->
                drawRect(
                    LUDO_COLORS[seat].copy(alpha = 0.55f),
                    topLeft = androidx.compose.ui.geometry.Offset(c.first * cell + 1f, c.second * cell + 1f),
                    size = androidx.compose.ui.geometry.Size(cell - 2f, cell - 2f)
                )
            }
        }
        // المركز
        drawRect(
            Color(0xFF2ED3B7).copy(alpha = 0.35f),
            topLeft = androidx.compose.ui.geometry.Offset(6 * cell, 6 * cell),
            size = androidx.compose.ui.geometry.Size(3 * cell, 3 * cell)
        )
        // الأحجار
        players.forEachIndexed { seat, p ->
            p.tokens.forEachIndexed { idx, steps ->
                val (c, r) = tokenCell(seat, steps, idx)
                val center = androidx.compose.ui.geometry.Offset(c * cell + cell / 2f, r * cell + cell / 2f)
                drawCircle(Color.Black.copy(alpha = 0.5f), radius = cell * 0.42f, center = center)
                drawCircle(LUDO_COLORS[seat % 4], radius = cell * 0.34f, center = center)
                drawCircle(Color.White, radius = cell * 0.12f, center = center)
            }
        }
    }
}

@Composable
private fun LudoScreen(myName: String, onBack: () -> Unit) {
    var code by remember { mutableStateOf("") }
    var joined by remember { mutableStateOf(false) }
    var players by remember { mutableStateOf<List<LudoPlayer>>(emptyList()) }
    var turn by remember { mutableStateOf(0) }
    var dice by remember { mutableStateOf(0) }
    var rolled by remember { mutableStateOf(false) }
    var winner by remember { mutableStateOf("") }
    var mySeat by remember { mutableStateOf(0) }
    var note by remember { mutableStateOf("") }
    var ws by remember { mutableStateOf<okhttp3.WebSocket?>(null) }
    val client = remember { okhttp3.OkHttpClient.Builder().pingInterval(20, java.util.concurrent.TimeUnit.SECONDS).build() }

    fun connect(c: String) {
        val url = "wss://wisla-rooms.amramr9112000.workers.dev/ws/ludo?code=" + c + "&name=" + java.net.URLEncoder.encode(myName, "UTF-8")
        ws = client.newWebSocket(okhttp3.Request.Builder().url(url).build(), object : okhttp3.WebSocketListener() {
            override fun onMessage(webSocket: okhttp3.WebSocket, text: String) {
                val m = runCatching { org.json.JSONObject(text) }.getOrNull() ?: return
                when (m.optString("t")) {
                    "state" -> {
                        val arr = m.optJSONArray("players")
                        val list = ArrayList<LudoPlayer>()
                        if (arr != null) for (i in 0 until arr.length()) {
                            val o = arr.optJSONObject(i) ?: continue
                            val tArr = o.optJSONArray("tokens")
                            val toks = ArrayList<Int>()
                            if (tArr != null) for (j in 0 until tArr.length()) toks.add(tArr.optInt(j))
                            list.add(LudoPlayer(o.optString("name"), toks, o.optInt("home")))
                        }
                        players = list
                        turn = m.optInt("turn")
                        dice = m.optInt("dice")
                        rolled = m.optBoolean("rolled")
                        winner = m.optString("winner").takeIf { it.isNotBlank() && it != "null" } ?: ""
                        mySeat = m.optInt("you")
                        joined = true
                    }
                    "full", "error" -> note = m.optString("message")
                }
            }
            override fun onFailure(webSocket: okhttp3.WebSocket, t: Throwable, response: okhttp3.Response?) { note = "انقطع الاتصال." }
        })
    }

    Column(Modifier.fillMaxSize().background(Background).verticalScroll(rememberScrollState()).padding(12.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = { runCatching { ws?.close(1000, "bye") }; ws = null; onBack() }) { Text("↩", color = TextMuted, fontSize = 20.sp) }
            Text("لودو", color = TextMain, fontSize = 18.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            if (joined) Text("كود " + code, color = Teal, fontSize = 12.sp)
        }
        if (!joined) {
            Text("٢–٤ لاعبين. محتاج ٦ عشان الحجر يخرج من الملعب.", color = TextMuted, fontSize = 12.5.sp)
            Spacer(Modifier.height(8.dp))
            androidx.compose.material3.OutlinedTextField(
                value = code, onValueChange = { code = it.filter { c -> c.isLetterOrDigit() }.take(8) },
                label = { Text("كود اللعبة") }, modifier = Modifier.fillMaxWidth()
            )
            Spacer(Modifier.height(8.dp))
            Button(
                onClick = { if (code.length >= 3) connect(code) else note = "الكود قصير." },
                modifier = Modifier.fillMaxWidth().height(46.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Teal), shape = RoundedCornerShape(12.dp)
            ) { Text("دخول", color = Color(0xFF06231E), fontWeight = FontWeight.Bold) }
            Spacer(Modifier.height(6.dp))
            Button(
                onClick = { code = (1000..9999).random().toString(); connect(code) },
                modifier = Modifier.fillMaxWidth().height(46.dp),
                colors = ButtonDefaults.buttonColors(containerColor = SurfaceHigh), shape = RoundedCornerShape(12.dp)
            ) { Text("اعمل لعبة جديدة", color = TextMain) }
            if (note.isNotBlank()) Text(note, color = Danger, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
            return@Column
        }

        LudoBoard(players)
        Spacer(Modifier.height(8.dp))
        Text(
            when {
                winner.isNotBlank() -> "الفايز: " + winner + " 🎉"
                players.size < 2 -> "مستنيين لاعب تاني..."
                turn == mySeat -> if (rolled) "دورك — اختار حجر" else "دورك — ارمي الزهر"
                else -> "مستني " + (players.getOrNull(turn)?.name ?: "")
            },
            color = TextMain, fontSize = 14.sp, fontWeight = FontWeight.Bold
        )
        if (dice > 0) Text("الزهر: " + dice, color = Teal, fontSize = 14.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(6.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(
                onClick = { ws?.send("{\"t\":\"roll\"}") },
                modifier = Modifier.weight(1f).height(46.dp),
                colors = ButtonDefaults.buttonColors(containerColor = if (turn == mySeat && !rolled && winner.isBlank()) Teal else SurfaceHigh),
                shape = RoundedCornerShape(12.dp)
            ) { Text("🎲 ارمي", color = if (turn == mySeat && !rolled) Color(0xFF06231E) else TextMuted) }
            Button(
                onClick = { ws?.send("{\"t\":\"restart\"}") },
                modifier = Modifier.weight(1f).height(46.dp),
                colors = ButtonDefaults.buttonColors(containerColor = SurfaceHigh),
                shape = RoundedCornerShape(12.dp)
            ) { Text("لعبة جديدة", color = TextMain) }
        }
        Spacer(Modifier.height(6.dp))
        // اختيار الحجر اللي هتحركه
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            (0 until 4).forEach { i ->
                val p = players.getOrNull(mySeat)
                val steps = p?.tokens?.getOrNull(i) ?: -1
                Button(
                    onClick = { ws?.send("{\"t\":\"move\",\"token\":" + i + "}") },
                    modifier = Modifier.weight(1f).height(42.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = LUDO_COLORS[mySeat % 4].copy(alpha = 0.35f)),
                    shape = RoundedCornerShape(10.dp)
                ) { Text("حجر " + (i + 1) + (if (steps < 0) " 🏠" else ""), color = TextMain, fontSize = 11.sp) }
            }
        }
        Spacer(Modifier.height(8.dp))
        players.forEachIndexed { i, p ->
            Text(
                (i + 1).toString() + ". " + p.name + " — في البيت: " + p.home + "/4" + (if (i == turn && winner.isEmpty()) "  ◀ دوره" else ""),
                color = if (i == mySeat) LUDO_COLORS[i % 4] else TextMain,
                fontSize = 12.5.sp
            )
        }
        if (note.isNotBlank()) Text(note, color = Danger, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
    }
}

/* ------------------------------------------------ دومينو (أونلاين ٢–٤) */

private data class DominoTile(val a: Int, val b: Int)
private data class DominoPlayerInfo(val name: String, val count: Int)

@Composable
private fun DominoScreen(myName: String, onBack: () -> Unit) {
    var code by remember { mutableStateOf("") }
    var joined by remember { mutableStateOf(false) }
    var started by remember { mutableStateOf(false) }
    var hand by remember { mutableStateOf<List<DominoTile>>(emptyList()) }
    var board by remember { mutableStateOf<List<DominoTile>>(emptyList()) }
    var leftEnd by remember { mutableStateOf(-1) }
    var rightEnd by remember { mutableStateOf(-1) }
    var players by remember { mutableStateOf<List<DominoPlayerInfo>>(emptyList()) }
    var turn by remember { mutableStateOf(0) }
    var mySeat by remember { mutableStateOf(0) }
    var boneyard by remember { mutableStateOf(0) }
    var winner by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var ws by remember { mutableStateOf<okhttp3.WebSocket?>(null) }
    val client = remember { okhttp3.OkHttpClient.Builder().pingInterval(20, java.util.concurrent.TimeUnit.SECONDS).build() }

    fun connect(c: String) {
        val url = "wss://wisla-rooms.amramr9112000.workers.dev/ws/domino?code=" + c + "&name=" + java.net.URLEncoder.encode(myName, "UTF-8")
        ws = client.newWebSocket(okhttp3.Request.Builder().url(url).build(), object : okhttp3.WebSocketListener() {
            override fun onMessage(webSocket: okhttp3.WebSocket, text: String) {
                val m = runCatching { org.json.JSONObject(text) }.getOrNull() ?: return
                when (m.optString("t")) {
                    "state" -> {
                        started = m.optBoolean("started")
                        mySeat = m.optInt("you")
                        turn = m.optInt("turn")
                        boneyard = m.optInt("boneyard")
                        winner = m.optString("winner").takeIf { it.isNotBlank() && it != "null" } ?: ""
                        leftEnd = if (m.isNull("left")) -1 else m.optInt("left")
                        rightEnd = if (m.isNull("right")) -1 else m.optInt("right")
                        val hArr = m.optJSONArray("hand")
                        val h = ArrayList<DominoTile>()
                        if (hArr != null) for (i in 0 until hArr.length()) {
                            val o = hArr.optJSONObject(i) ?: continue
                            h.add(DominoTile(o.optInt("a"), o.optInt("b")))
                        }
                        hand = h
                        val bArr = m.optJSONArray("board")
                        val bList = ArrayList<DominoTile>()
                        if (bArr != null) for (i in 0 until bArr.length()) {
                            val o = bArr.optJSONObject(i) ?: continue
                            bList.add(DominoTile(o.optInt("a"), o.optInt("b")))
                        }
                        board = bList
                        val pArr = m.optJSONArray("players")
                        val pl = ArrayList<DominoPlayerInfo>()
                        if (pArr != null) for (i in 0 until pArr.length()) {
                            val o = pArr.optJSONObject(i) ?: continue
                            pl.add(DominoPlayerInfo(o.optString("name"), o.optInt("count")))
                        }
                        players = pl
                        joined = true
                    }
                    "full", "error" -> note = m.optString("message")
                }
            }
            override fun onFailure(webSocket: okhttp3.WebSocket, t: Throwable, response: okhttp3.Response?) { note = "انقطع الاتصال." }
        })
    }

    fun playTile(i: Int) {
        val t = hand.getOrNull(i) ?: return
        if (board.isEmpty()) { ws?.send("{\"t\":\"play\",\"tile\":" + i + ",\"end\":\"right\"}"); return }
        val fitsRight = t.a == rightEnd || t.b == rightEnd
        val fitsLeft = t.a == leftEnd || t.b == leftEnd
        val end = when {
            fitsRight && fitsLeft -> "right"
            fitsRight -> "right"
            fitsLeft -> "left"
            else -> null
        }
        if (end == null) { note = "الحجر ده مش راكب على أي طرف."; return }
        ws?.send("{\"t\":\"play\",\"tile\":" + i + ",\"end\":\"" + end + "\"}")
    }

    Column(Modifier.fillMaxSize().background(Background).verticalScroll(rememberScrollState()).padding(12.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = { runCatching { ws?.close(1000, "bye") }; ws = null; onBack() }) { Text("↩", color = TextMuted, fontSize = 20.sp) }
            Text("دومينو", color = TextMain, fontSize = 18.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            if (joined) Text("كود " + code, color = Teal, fontSize = 12.sp)
        }
        if (!joined) {
            Text("٢–٤ لاعبين. الحساب كله على السيرفر.", color = TextMuted, fontSize = 12.5.sp)
            Spacer(Modifier.height(8.dp))
            androidx.compose.material3.OutlinedTextField(
                value = code, onValueChange = { code = it.filter { c -> c.isLetterOrDigit() }.take(8) },
                label = { Text("كود اللعبة") }, modifier = Modifier.fillMaxWidth()
            )
            Spacer(Modifier.height(8.dp))
            Button(
                onClick = { if (code.length >= 3) connect(code) else note = "الكود قصير." },
                modifier = Modifier.fillMaxWidth().height(46.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Teal), shape = RoundedCornerShape(12.dp)
            ) { Text("دخول", color = Color(0xFF06231E), fontWeight = FontWeight.Bold) }
            Spacer(Modifier.height(6.dp))
            Button(
                onClick = { code = (1000..9999).random().toString(); connect(code) },
                modifier = Modifier.fillMaxWidth().height(46.dp),
                colors = ButtonDefaults.buttonColors(containerColor = SurfaceHigh), shape = RoundedCornerShape(12.dp)
            ) { Text("اعمل لعبة جديدة", color = TextMain) }
            if (note.isNotBlank()) Text(note, color = Danger, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
            return@Column
        }

        if (!started) {
            Text("اللاعبين: " + players.joinToString("، ") { it.name }, color = TextMain, fontSize = 13.sp)
            Spacer(Modifier.height(8.dp))
            Button(
                onClick = { ws?.send("{\"t\":\"start\"}") },
                modifier = Modifier.fillMaxWidth().height(46.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Teal), shape = RoundedCornerShape(12.dp)
            ) { Text("ابدأ اللعب", color = Color(0xFF06231E), fontWeight = FontWeight.Bold) }
            Text("محتاجين لاعب تاني على الأقل (٢–٤).", color = TextMuted, fontSize = 11.5.sp, modifier = Modifier.padding(top = 6.dp))
            return@Column
        }

        Text(
            when {
                winner.isNotBlank() -> "الفايز: " + winner + " 🎉"
                turn == mySeat -> "دورك"
                else -> "مستني " + (players.getOrNull(turn)?.name ?: "")
            },
            color = TextMain, fontSize = 14.sp, fontWeight = FontWeight.Bold
        )
        Text("المخزن: " + boneyard + " حجر · الطرفين: " + (if (leftEnd < 0) "-" else leftEnd.toString()) + " | " + (if (rightEnd < 0) "-" else rightEnd.toString()), color = TextMuted, fontSize = 11.5.sp)
        Spacer(Modifier.height(8.dp))

        // سلسلة الطاولة
        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            if (board.isEmpty()) Text("الطاولة فاضية — العب أول حجر.", color = TextMuted, fontSize = 12.sp)
            board.forEach { t ->
                Column(
                    Modifier.background(Surface, RoundedCornerShape(8.dp)).border(1.dp, SurfaceHigh, RoundedCornerShape(8.dp)).padding(6.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text(t.a.toString(), color = TextMain, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                    Text("—", color = TextMuted, fontSize = 10.sp)
                    Text(t.b.toString(), color = TextMain, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                }
            }
        }

        Spacer(Modifier.height(10.dp))
        Text("أحجارك (" + hand.size + "):", color = TextMain, fontSize = 13.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(4.dp))
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            hand.forEachIndexed { i, t ->
                Row(
                    Modifier.fillMaxWidth().background(Surface, RoundedCornerShape(10.dp))
                        .border(1.dp, SurfaceHigh, RoundedCornerShape(10.dp))
                        .clickable { playTile(i) }.padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("[" + t.a + " | " + t.b + "]", color = TextMain, fontSize = 16.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                    Text("العب", color = Teal, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                }
            }
        }

        Spacer(Modifier.height(8.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(
                onClick = { ws?.send("{\"t\":\"draw\"}") },
                modifier = Modifier.weight(1f).height(44.dp),
                colors = ButtonDefaults.buttonColors(containerColor = SurfaceHigh), shape = RoundedCornerShape(12.dp)
            ) { Text("اسحب حجر", color = TextMain) }
            Button(
                onClick = { ws?.send("{\"t\":\"restart\"}") },
                modifier = Modifier.weight(1f).height(44.dp),
                colors = ButtonDefaults.buttonColors(containerColor = SurfaceHigh), shape = RoundedCornerShape(12.dp)
            ) { Text("لعبة جديدة", color = TextMain) }
        }
        Spacer(Modifier.height(6.dp))
        players.forEachIndexed { i, p ->
            Text((i + 1).toString() + ". " + p.name + " — " + p.count + " حجر" + (if (i == turn && winner.isEmpty()) "  ◀ دوره" else ""),
                color = if (i == mySeat) Teal else TextMain, fontSize = 12.sp)
        }
        if (note.isNotBlank()) Text(note, color = Danger, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
    }
}
/* ------------------------------------------------ بلياردو (أونلاين ١ ضد ١) */

private data class PoolBall(val id: Int, val x: Float, val y: Float, val potted: Boolean)

@Composable
private fun PoolTable(balls: List<PoolBall>, angle: Float, power: Float) {
    androidx.compose.foundation.Canvas(Modifier.fillMaxWidth().aspectRatio(2f)) {
        val sx = size.width / 100f
        val sy = size.height / 50f
        drawRect(Color(0xFF1B5E3A))
        drawRect(Color(0xFF2E7D32).copy(alpha = 0.35f), topLeft = androidx.compose.ui.geometry.Offset(0f, 0f),
            size = androidx.compose.ui.geometry.Size(size.width, size.height), style = androidx.compose.ui.graphics.drawscope.Stroke(3f))
        // الجيوب
        listOf(0f to 0f, 50f to 0f, 100f to 0f, 0f to 50f, 50f to 50f, 100f to 50f).forEach { p ->
            drawCircle(Color.Black, radius = 3.6f * sx, center = androidx.compose.ui.geometry.Offset(p.first * sx, p.second * sy))
        }
        // خط التصويب
        val cue = balls.firstOrNull { it.id == 0 && !it.potted }
        if (cue != null) {
            val rad = Math.toRadians(angle.toDouble())
            val len = 10f + power / 4f
            val ex = (cue.x + Math.cos(rad).toFloat() * len).coerceIn(0f, 100f)
            val ey = (cue.y + Math.sin(rad).toFloat() * len).coerceIn(0f, 50f)
            drawLine(Color.White.copy(alpha = 0.5f), androidx.compose.ui.geometry.Offset(cue.x * sx, cue.y * sy),
                androidx.compose.ui.geometry.Offset(ex * sx, ey * sy), strokeWidth = 2f)
        }
        balls.forEach { b ->
            if (b.potted) return@forEach
            val color = when (b.id) {
                0 -> Color.White
                8 -> Color.Black
                else -> if (b.id % 2 == 0) Color(0xFF2E5BFF) else Color(0xFFE5A50A)
            }
            drawCircle(Color.Black.copy(alpha = 0.35f), radius = 2.5f * sx, center = androidx.compose.ui.geometry.Offset(b.x * sx + 1f, b.y * sy + 1f))
            drawCircle(color, radius = 2.3f * sx, center = androidx.compose.ui.geometry.Offset(b.x * sx, b.y * sy))
        }
    }
}

@Composable
private fun PoolScreen(myName: String, onBack: () -> Unit) {
    var code by remember { mutableStateOf("") }
    var joined by remember { mutableStateOf(false) }
    var started by remember { mutableStateOf(false) }
    var balls by remember { mutableStateOf<List<PoolBall>>(emptyList()) }
    var scores by remember { mutableStateOf(listOf(0, 0)) }
    var players by remember { mutableStateOf<List<String>>(emptyList()) }
    var turn by remember { mutableStateOf(0) }
    var mySeat by remember { mutableStateOf(0) }
    var winner by remember { mutableStateOf("") }
    var angle by remember { mutableStateOf(0f) }
    var power by remember { mutableStateOf(55f) }
    var note by remember { mutableStateOf("") }
    var ws by remember { mutableStateOf<okhttp3.WebSocket?>(null) }
    val client = remember { okhttp3.OkHttpClient.Builder().pingInterval(20, java.util.concurrent.TimeUnit.SECONDS).build() }

    fun connect(c: String) {
        val url = "wss://wisla-rooms.amramr9112000.workers.dev/ws/pool?code=" + c + "&name=" + java.net.URLEncoder.encode(myName, "UTF-8")
        ws = client.newWebSocket(okhttp3.Request.Builder().url(url).build(), object : okhttp3.WebSocketListener() {
            override fun onMessage(webSocket: okhttp3.WebSocket, text: String) {
                val m = runCatching { org.json.JSONObject(text) }.getOrNull() ?: return
                when (m.optString("t")) {
                    "state" -> {
                        started = m.optBoolean("started")
                        mySeat = m.optInt("you")
                        turn = m.optInt("turn")
                        winner = m.optString("winner").takeIf { it.isNotBlank() && it != "null" } ?: ""
                        val arr = m.optJSONArray("balls")
                        val list = ArrayList<PoolBall>()
                        if (arr != null) for (i in 0 until arr.length()) {
                            val o = arr.optJSONObject(i) ?: continue
                            list.add(PoolBall(o.optInt("id"), o.optDouble("x").toFloat(), o.optDouble("y").toFloat(), o.optBoolean("potted")))
                        }
                        balls = list
                        val sc = m.optJSONArray("scores")
                        if (sc != null) scores = listOf(sc.optInt(0), sc.optInt(1))
                        val pl = m.optJSONArray("players")
                        val names = ArrayList<String>()
                        if (pl != null) for (i in 0 until pl.length()) names.add(pl.optJSONObject(i)?.optString("name") ?: "")
                        players = names
                        joined = true
                    }
                    "full", "error" -> note = m.optString("message")
                }
            }
            override fun onFailure(webSocket: okhttp3.WebSocket, t: Throwable, response: okhttp3.Response?) { note = "انقطع الاتصال." }
        })
    }

    Column(Modifier.fillMaxSize().background(Background).verticalScroll(rememberScrollState()).padding(12.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = { runCatching { ws?.close(1000, "bye") }; ws = null; onBack() }) { Text("↩", color = TextMuted, fontSize = 20.sp) }
            Text("بلياردو", color = TextMain, fontSize = 18.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            if (joined) Text("كود " + code, color = Teal, fontSize = 12.sp)
        }
        if (!joined) {
            Text("ماتش ١ ضد ١. المحاكاة والنتيجة على السيرفر.", color = TextMuted, fontSize = 12.5.sp)
            Spacer(Modifier.height(8.dp))
            androidx.compose.material3.OutlinedTextField(
                value = code, onValueChange = { c -> code = c.filter { it.isLetterOrDigit() }.take(8) },
                label = { Text("كود الماتش") }, modifier = Modifier.fillMaxWidth()
            )
            Spacer(Modifier.height(8.dp))
            Button(
                onClick = { if (code.length >= 3) connect(code) else note = "الكود قصير." },
                modifier = Modifier.fillMaxWidth().height(46.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Teal), shape = RoundedCornerShape(12.dp)
            ) { Text("دخول", color = Color(0xFF06231E), fontWeight = FontWeight.Bold) }
            Spacer(Modifier.height(6.dp))
            Button(
                onClick = { code = (1000..9999).random().toString(); connect(code) },
                modifier = Modifier.fillMaxWidth().height(46.dp),
                colors = ButtonDefaults.buttonColors(containerColor = SurfaceHigh), shape = RoundedCornerShape(12.dp)
            ) { Text("اعمل ماتش جديد", color = TextMain) }
            if (note.isNotBlank()) Text(note, color = Danger, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
            return@Column
        }

        if (!started) {
            Text("اللاعبين: " + players.joinToString(" ضد "), color = TextMain, fontSize = 13.sp)
            Spacer(Modifier.height(8.dp))
            Button(
                onClick = { ws?.send("{\"t\":\"start\"}") },
                modifier = Modifier.fillMaxWidth().height(46.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Teal), shape = RoundedCornerShape(12.dp)
            ) { Text("ابدأ الماتش", color = Color(0xFF06231E), fontWeight = FontWeight.Bold) }
            return@Column
        }

        PoolTable(balls, angle, power)
        Spacer(Modifier.height(8.dp))
        Text(
            when {
                winner.isNotBlank() -> "النتيجة: " + winner
                turn == mySeat -> "دورك — ظبط الزاوية والقوة"
                else -> "مستني " + (players.getOrNull(turn) ?: "")
            },
            color = TextMain, fontSize = 14.sp, fontWeight = FontWeight.Bold
        )
        Text("النتيجة: " + scores.getOrElse(0) { 0 } + " — " + scores.getOrElse(1) { 0 }, color = Teal, fontSize = 13.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(6.dp))
        Text("الزاوية: " + angle.toInt() + "°", color = TextMuted, fontSize = 12.sp)
        androidx.compose.material3.Slider(
            value = angle, onValueChange = { angle = it }, valueRange = 0f..359f,
            modifier = Modifier.fillMaxWidth()
        )
        Text("القوة: " + power.toInt(), color = TextMuted, fontSize = 12.sp)
        androidx.compose.material3.Slider(
            value = power, onValueChange = { power = it }, valueRange = 10f..100f,
            modifier = Modifier.fillMaxWidth()
        )
        Button(
            onClick = { ws?.send("{\"t\":\"shoot\",\"angle\":" + angle + ",\"power\":" + power + "}") },
            modifier = Modifier.fillMaxWidth().height(48.dp),
            colors = ButtonDefaults.buttonColors(containerColor = if (turn == mySeat && winner.isBlank()) Teal else SurfaceHigh),
            shape = RoundedCornerShape(12.dp)
        ) { Text("اضرب", color = if (turn == mySeat && winner.isBlank()) Color(0xFF06231E) else TextMuted, fontWeight = FontWeight.Bold) }
        Spacer(Modifier.height(6.dp))
        Button(
            onClick = { ws?.send("{\"t\":\"restart\"}") },
            modifier = Modifier.fillMaxWidth().height(42.dp),
            colors = ButtonDefaults.buttonColors(containerColor = SurfaceHigh), shape = RoundedCornerShape(12.dp)
        ) { Text("ماتش جديد", color = TextMain) }
        if (note.isNotBlank()) Text(note, color = Danger, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
    }
}
