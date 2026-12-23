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

    private val _loading = MutableStateFlow(false)
    val loading: StateFlow<Boolean> = _loading

    private val client = OkHttpClient.Builder()
        .pingInterval(20, TimeUnit.SECONDS)
        .build()

    private var ws: WebSocket? = null
    private var counter = 0L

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

    fun join(roomId: String, title: String) {
        leave()
        _room.value = RoomInfo(roomId, title.ifBlank { "غرفة" }, 0, 0)
        _lines.value = emptyList()
        _peers.value = emptyList()
        val url = api.wsBase + "/ws?room=" + roomId + "&name=" + enc(myName) + "&owner=" + enc(owner)
        val req = Request.Builder().url(url).build()
        ws = client.newWebSocket(req, object : WebSocketListener() {
            override fun onMessage(webSocket: WebSocket, text: String) = handle(text)
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: okhttp3.Response?) {
                _notice.value = "انقطع الاتصال بالغرفة. جرّب تدخل تاني."
            }
            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                _notice.value = "قفلت الغرفة."
            }
        })
    }

    fun leave() {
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
        _notice.value = null
    }

    fun sendChat(text: String) {
        val t = text.trim()
        if (t.isEmpty()) return
        send(JSONObject().put("t", "chat").put("text", t))
    }

    fun toggleMic() {
        val next = !_micOn.value
        send(JSONObject().put("t", "mic").put("on", next))
        _micOn.value = next
    }

    fun toggleHand() {
        val next = !_handOn.value
        send(JSONObject().put("t", "hand").put("on", next))
        _handOn.value = next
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

    private fun send(obj: JSONObject) {
        val sock = ws ?: return
        runCatching { sock.send(obj.toString()) }
    }

    private fun handle(text: String) {
        val m = runCatching { JSONObject(text) }.getOrNull() ?: return
        when (m.optString("t")) {
            "welcome" -> {
                _myId.value = m.optString("you")
                _hostId.value = m.optString("hostId")
                _room.value = _room.value?.copy(title = m.optString("title").ifBlank { "غرفة" })
                val arr = m.optJSONArray("peers")
                val list = ArrayList<RoomPeer>()
                if (arr != null) for (i in 0 until arr.length()) {
                    val p = arr.optJSONObject(i) ?: continue
                    list.add(RoomPeer(p.optString("id"), p.optString("name"), p.optBoolean("mic"), -1, p.optInt("vip")))
                }
                _peers.value = list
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
                val peer = RoomPeer(p.optString("id"), p.optString("name"), false, -1, p.optInt("vip"))
                if (_peers.value.none { it.id == peer.id }) _peers.value = _peers.value + peer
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
                if (id == _myId.value) _micOn.value = on
            }
            "pk" -> applyPk(m.optJSONObject("pk"))
            "gift" -> {
                counter += 1
                val line = RoomLine(counter, "هدية", (m.optString("gift")) + " من " + m.optString("fromName") + " لـ " + m.optString("giftName"))
                _lines.value = (_lines.value + line).takeLast(200)
                loadCoins()
            }
            "force-mute" -> {
                _micOn.value = false
                _notice.value = "المضيف كتم المايك بتاعك."
            }
            "kicked" -> {
                _notice.value = "المضيف طلّعك من الغرفة."
                leave()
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
