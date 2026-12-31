package com.wisla.app.vm

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.wisla.app.AppGraph
import com.wisla.app.data.RoomInfo
import com.wisla.app.rooms.RoomMesh
import org.json.JSONArray
import com.wisla.app.data.RoomsApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.util.concurrent.TimeUnit

data class RoomPeer(val id: String, val name: String, val mic: Boolean, val seat: Int, val vip: Int)
data class RoomLine(val key: Long, val from: String, val text: String)
data class PkState(val aName: String, val bName: String, val aScore: Int, val bScore: Int, val endsAt: Long)
data class Gift(val id: String, val e: String, val n: String, val p: Int)
data class RoomEvent(val key: Long, val text: String, val gift: Boolean = false)

/**
 * حالة الغرفة الصوتية على الموبايل — نفس بروتوكول الويب (WebSocket على Worker الغرف).
 */
class RoomsViewModel(
    private val api: RoomsApi,
    private val owner: String,
    private val myName: String
) : ViewModel() {

    private val _rooms = MutableStateFlow<List<RoomInfo>>(emptyList())
    val rooms: StateFlow<List<RoomInfo>> = _rooms

    private val _room = MutableStateFlow<RoomInfo?>(null)
    val room: StateFlow<RoomInfo?> = _room

    private val _peers = MutableStateFlow<List<RoomPeer>>(emptyList())
    val peers: StateFlow<List<RoomPeer>> = _peers

    private val _lines = MutableStateFlow<List<RoomLine>>(emptyList())
    val lines: StateFlow<List<RoomLine>> = _lines

    private val _myId = MutableStateFlow("")
    val myId: StateFlow<String> = _myId

    private val _hostId = MutableStateFlow("")
    val hostId: StateFlow<String> = _hostId

    private val _micOn = MutableStateFlow(false)
    val micOn: StateFlow<Boolean> = _micOn

    private val _handOn = MutableStateFlow(false)
    val handOn: StateFlow<Boolean> = _handOn

    private val _coins = MutableStateFlow(0)
    val coins: StateFlow<Int> = _coins

    private val _gifts = MutableStateFlow<List<Gift>>(emptyList())
    val gifts: StateFlow<List<Gift>> = _gifts

    private val _pk = MutableStateFlow<PkState?>(null)
    val pk: StateFlow<PkState?> = _pk

    private val _videoOn = MutableStateFlow(false)
    val videoOn: StateFlow<Boolean> = _videoOn

    private val _videoPeers = MutableStateFlow<List<String>>(emptyList())
    val videoPeers: StateFlow<List<String>> = _videoPeers

    private val _meshRef = MutableStateFlow<RoomMesh?>(null)
    val meshRef: StateFlow<RoomMesh?> = _meshRef

    private var iceJson: JSONArray? = null

    private val _notice = MutableStateFlow<String?>(null)
    val notice: StateFlow<String?> = _notice

    private val _reconnecting = MutableStateFlow(false)
    val reconnecting: StateFlow<Boolean> = _reconnecting

    private val _offline = MutableStateFlow(false)
    val offline: StateFlow<Boolean> = _offline

    private val _event = MutableStateFlow<RoomEvent?>(null)
    val event: StateFlow<RoomEvent?> = _event

    fun clearEvent() { _event.value = null }

    private val _hands = MutableStateFlow<Set<String>>(emptySet())
    val hands: StateFlow<Set<String>> = _hands

    private val _lockedSeats = MutableStateFlow<Set<Int>>(emptySet())
    val lockedSeats: StateFlow<Set<Int>> = _lockedSeats

    private val _mods = MutableStateFlow<List<String>>(emptyList())
    val mods: StateFlow<List<String>> = _mods

    private val _loading = MutableStateFlow(false)
    val loading: StateFlow<Boolean> = _loading

    private val client = OkHttpClient.Builder()
        .pingInterval(20, TimeUnit.SECONDS)
        .build()

    private var ws: WebSocket? = null
    private var counter = 0L
    private var roomId: String = ""
    private var roomTitle: String = ""
    private var retries = 0
    private var reconnectJob: Job? = null
    private var wantedMic = false
    private var wantedHand = false
    private var manualLeave = false

    fun refresh() {
        viewModelScope.launch {
            _loading.value = true
            runCatching { api.listRooms() }
                .onSuccess { _rooms.value = it; _notice.value = null }
                .onFailure { _notice.value = it.message ?: "مش قادر أجيب الغرف." }
            _loading.value = false
        }
    }

    fun createRoom(title: String) {
        viewModelScope.launch {
            runCatching { api.createRoom(title.ifBlank { "غرفة " + myName }) }
                .onSuccess { id -> if (id.isNotBlank()) join(id, title) }
                .onFailure { _notice.value = it.message ?: "مش قادر أعمل غرفة." }
        }
    }

    fun join(roomIdIn: String, title: String) {
        leave()
        manualLeave = false
        roomId = roomIdIn
        roomTitle = title.ifBlank { "غرفة" }
        retries = 0
        _room.value = RoomInfo(roomIdIn, roomTitle, 0, 0)
        _lines.value = emptyList()
        _peers.value = emptyList()
        connect()
    }

    private fun connect() {
        if (roomId.isBlank() || manualLeave) return
        val url = api.wsBase + "/ws?room=" + roomId + "&name=" + enc(myName) + "&owner=" + enc(owner)
        val req = Request.Builder().url(url).build()
        ws = client.newWebSocket(req, object : WebSocketListener() {
            override fun onMessage(webSocket: WebSocket, text: String) = handle(text)
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: okhttp3.Response?) {
                if (webSocket === ws) scheduleReconnect()
            }
            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                if (webSocket === ws) scheduleReconnect()
            }
        })
    }

    /** إعادة اتصال تلقائي بنفس الغرفة — من غير ما المستخدم يعمل حاجة. */
    private fun scheduleReconnect() {
        if (manualLeave || roomId.isBlank()) return
        ws = null
        if (retries >= 6) {
            _reconnecting.value = false
            _offline.value = true
            _notice.value = "مش قادر أرجع للغرفة — اتأكد من النت واضغط «جرّب تاني»."
            return
        }
        _reconnecting.value = true
        val waits = longArrayOf(1000L, 2000L, 3000L, 5000L, 8000L, 12000L)
        val wait = waits[retries.coerceAtMost(waits.size - 1)]
        retries += 1
        reconnectJob?.cancel()
        reconnectJob = viewModelScope.launch {
            delay(wait)
            if (!manualLeave && roomId.isNotBlank()) connect()
        }
    }

    /** زرار «جرّب تاني» بعد ما المحاولات التلقائية تخلص. */
    fun retryConnect() {
        if (roomId.isBlank()) return
        retries = 0
        _offline.value = false
        _reconnecting.value = true
        _notice.value = null
        connect()
    }

    /** لما التطبيق يرجع من الخلفية. */
    fun onAppResumed() {
        if (manualLeave || roomId.isBlank()) return
        if (ws == null) { retries = 0; connect() }
    }

    fun leave(preserveNotice: Boolean = false) {
        manualLeave = true
        reconnectJob?.cancel()
        reconnectJob = null
        roomId = ""
        roomTitle = ""
        retries = 0
        _reconnecting.value = false
        _offline.value = false
        wantedMic = false
        wantedHand = false
        _hands.value = emptySet()
        _lockedSeats.value = emptySet()
        _mods.value = emptyList()
        _meshRef.value?.stop()
        _meshRef.value = null
        _videoOn.value = false
        _videoPeers.value = emptyList()
        _pk.value = null
        runCatching { ws?.close(1000, "bye") }
        ws = null
        _room.value = null
        _peers.value = emptyList()
        _lines.value = emptyList()
        _micOn.value = false
        _handOn.value = false
        _myId.value = ""
        if (!preserveNotice) _notice.value = null
    }

    fun sendChat(text: String) {
        val t = text.trim()
        if (t.isEmpty()) return
        send(JSONObject().put("t", "chat").put("text", t))
    }

    fun toggleMic() {
        val next = !_micOn.value
        if (ws == null) { _notice.value = "مش متصل — بنحاول نرجع للغرفة…"; return }
        wantedMic = next
        send(JSONObject().put("t", "mic").put("on", next))
    }

    fun toggleHand() {
        val next = !_handOn.value
        if (ws == null) { _notice.value = "مش متصل — بنحاول نرجع للغرفة…"; return }
        wantedHand = next
        _handOn.value = next
        send(JSONObject().put("t", "hand").put("on", next))
    }

    fun mutePeer(id: String) = send(JSONObject().put("t", "mute").put("id", id))
    fun kickPeer(id: String) = send(JSONObject().put("t", "kick").put("id", id))
    fun invitePeer(id: String) = send(JSONObject().put("t", "invite").put("to", id))
    fun lockRoom(on: Boolean) = send(JSONObject().put("t", "lock").put("on", on))

    fun loadCoins() {
        viewModelScope.launch { _coins.value = runCatching { api.coins(owner) }.getOrDefault(0) }
    }

    fun claimDaily() {
        viewModelScope.launch {
            runCatching { api.claimDaily(owner) }
                .onSuccess { _coins.value = runCatching { api.coins(owner) }.getOrDefault(_coins.value); _notice.value = "خدت مكافأة اليوم 🎁" }
                .onFailure { _notice.value = it.message ?: "مش قادر أخد المكافأة دلوقتي." }
        }
    }

    fun sendGift(toId: String, giftId: String) {
        if (toId.isBlank()) { _notice.value = "اختار حد على المايك الأول."; return }
        send(JSONObject().put("t", "gift").put("to", toId).put("gift", giftId).put("owner", owner))
    }

    fun startPk(oppId: String, oppName: String) {
        if (oppId.isBlank()) return
        send(JSONObject().put("t", "pk_start").put("opp", oppId).put("oppName", oppName).put("seconds", 180))
    }

    private fun applyPk(o: JSONObject?) {
        if (o == null || o == JSONObject.NULL) { _pk.value = null; return }
        _pk.value = PkState(
            aName = o.optString("aName").ifBlank { "غرفة" },
            bName = o.optString("bName").ifBlank { "الغرفة التانية" },
            aScore = o.optInt("aScore"),
            bScore = o.optInt("bScore"),
            endsAt = o.optLong("endsAt")
        )
    }

    fun toggleVideo() {
        if (_videoOn.value) {
            _meshRef.value?.stop()
            _meshRef.value = null
            _videoOn.value = false
            _videoPeers.value = emptyList()
            return
        }
        val m = RoomMesh(
            context = AppGraph.appContext,
            sendSignal = { to, data -> send(JSONObject().put("t", "signal").put("to", to).put("data", data)) },
            onRemoteTrack = { peerId ->
                if (!_videoPeers.value.contains(peerId)) _videoPeers.value = _videoPeers.value + peerId
            }
        )
        m.start(iceJson)
        _meshRef.value = m
        _videoOn.value = true
        for (p in _peers.value) if (p.id != _myId.value) m.offerTo(p.id)
        _notice.value = "الكاميرا شغالة — لحد ٤ كاميرات في الغرفة."
    }

    fun clearNotice() { _notice.value = null }

    fun showNotice(message: String) { _notice.value = message }

    private fun send(obj: JSONObject) {
        val sock = ws ?: return
        runCatching { sock.send(obj.toString()) }
    }

    private fun handle(text: String) {
        val m = runCatching { JSONObject(text) }.getOrNull() ?: return
        when (m.optString("t")) {
            "welcome" -> {
                retries = 0
                _reconnecting.value = false
                _offline.value = false
                val meId = m.optString("you")
                _myId.value = meId
                _hostId.value = m.optString("hostId")
                _room.value = _room.value?.copy(title = m.optString("title").ifBlank { "غرفة" })
                val arr = m.optJSONArray("peers")
                val list = ArrayList<RoomPeer>()
                if (arr != null) for (i in 0 until arr.length()) {
                    val p = arr.optJSONObject(i) ?: continue
                    list.add(RoomPeer(p.optString("id"), p.optString("name"), p.optBoolean("mic"), p.optInt("seat", -1), p.optInt("vip")))
                }
                if (list.none { it.id == meId }) list.add(RoomPeer(meId, myName, false, -1, 0))
                _peers.value = list
                if (wantedMic) send(JSONObject().put("t", "mic").put("on", true))
                if (wantedHand) send(JSONObject().put("t", "hand").put("on", true))
                iceJson = m.optJSONArray("ice")
                applyPk(m.optJSONObject("pk"))
                val gArr = m.optJSONArray("gifts")
                if (gArr != null) {
                    val gl = ArrayList<Gift>()
                    for (i in 0 until gArr.length()) {
                        val g = gArr.optJSONObject(i) ?: continue
                        gl.add(Gift(g.optString("id"), g.optString("e"), g.optString("n"), g.optInt("p")))
                    }
                    _gifts.value = gl
                }
                loadCoins()
            }
            "peer-join" -> {
                val p = m.optJSONObject("peer") ?: return
                val peer = RoomPeer(p.optString("id"), p.optString("name"), p.optBoolean("mic"), p.optInt("seat", -1), p.optInt("vip"))
                if (_peers.value.none { it.id == peer.id }) {
                    _peers.value = _peers.value + peer
                    counter += 1
                    _event.value = RoomEvent(counter, peer.name + " دخلت الغرفة")
                }
                if (_videoOn.value) _meshRef.value?.offerTo(peer.id)
            }
            "peer-leave" -> {
                val id = m.optString("id")
                _peers.value = _peers.value.filter { it.id != id }
                _meshRef.value?.closePeer(id)
                _videoPeers.value = _videoPeers.value.filter { it != id }
            }
            "signal" -> {
                val from = m.optString("from")
                val data = m.optJSONObject("data")
                if (from.isNotBlank() && data != null) _meshRef.value?.onSignal(from, data)
            }
            "chat" -> {
                counter += 1
                val line = RoomLine(counter, m.optString("name"), m.optString("text"))
                _lines.value = (_lines.value + line).takeLast(200)
            }
            "mic" -> {
                val id = m.optString("id")
                val on = m.optBoolean("on")
                val seat = m.optInt("seat", -1)
                _peers.value = _peers.value.map { if (it.id == id) it.copy(mic = on, seat = seat) else it }
                if (id == _myId.value) { _micOn.value = on; wantedMic = on }
            }
            "hand" -> {
                val id = m.optString("id")
                val on = m.optBoolean("on")
                _hands.value = if (on) _hands.value + id else _hands.value - id
            }
            "seatlock" -> {
                val arr = m.optJSONArray("lockedSeats")
                val set = HashSet<Int>()
                if (arr != null) for (i in 0 until arr.length()) set.add(arr.optInt(i))
                _lockedSeats.value = set
            }
            "mods" -> {
                val arr = m.optJSONArray("mods")
                val l = ArrayList<String>()
                if (arr != null) for (i in 0 until arr.length()) l.add(arr.optString(i))
                _mods.value = l
            }
            "pk" -> applyPk(m.optJSONObject("pk"))
            "gift" -> {
                counter += 1
                val line = RoomLine(counter, "هدية", (m.optString("gift")) + " من " + m.optString("fromName") + " لـ " + m.optString("giftName"))
                _lines.value = (_lines.value + line).takeLast(200)
                counter += 1
                _event.value = RoomEvent(counter, (m.optString("gift")) + " " + m.optString("fromName") + " بعت هدية لـ " + m.optString("giftName"), gift = true)
                loadCoins()
            }
            "force-mute" -> {
                _micOn.value = false
                _notice.value = "المضيف كتم المايك بتاعك."
            }
            "kicked" -> {
                leave(preserveNotice = true)
                _notice.value = "المضيف طلّعك من الغرفة."
            }
            "invited" -> _notice.value = m.optString("by") + " بيدعوك للمايك."
            "locked" -> _notice.value = if (m.optBoolean("on")) "المضيف قفل الغرفة." else "الغرفة اتفتحت."
            "error" -> _notice.value = m.optString("message")
        }
    }

    private fun enc(s: String): String = java.net.URLEncoder.encode(s, "UTF-8")

    override fun onCleared() {
        leave()
        super.onCleared()
    }
}
