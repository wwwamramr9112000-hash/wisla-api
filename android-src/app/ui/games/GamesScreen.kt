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
    GameTile("ludo", "لودو", "🎲", Color(0xFF8A5A2B), false),
    GameTile("snake", "السلم والثعبان", "🐍", Color(0xFF2E6B3A), true, "أونلاين"),
    GameTile("candy", "تحدي الكاندي", "🍬", Color(0xFF7B2E6B), false),
    GameTile("pool", "البلياردو", "🎱", Color(0xFF2B4A6B), false),
    GameTile("domino", "دومينو", "🁣", Color(0xFF4A4A6B), false)
)

@Composable
fun GamesScreen(myName: String = "لاعب") {
    var open by remember { mutableStateOf<String?>(null) }
    if (open == "xo") {
        XoScreen(onBack = { open = null }, myName = myName)
        return
    }
    if (open == "snake") {
        SnakeScreen(myName = myName, onBack = { open = null })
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
