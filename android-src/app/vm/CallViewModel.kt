package com.wisla.app.vm

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.wisla.app.AppGraph
import com.wisla.app.call.WebRtcCall
import com.wisla.app.data.ApiClient
import com.wisla.app.data.ApiException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import org.json.JSONObject
import org.webrtc.SurfaceViewRenderer

/** مكالمة فيديو ١:١: إدارة الإشارات + الوسائط + حالة الشاشة. */
class CallViewModel(private val api: ApiClient) : ViewModel() {

    var active by mutableStateOf(false)
        private set
    var status by mutableStateOf("")
        private set
    var peerName by mutableStateOf<String?>(null)
        private set
    var role by mutableStateOf("caller")
        private set
    var muted by mutableStateOf(false)
        private set
    var cameraOn by mutableStateOf(true)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    var callId by mutableStateOf<String?>(null)
    var peerId by mutableStateOf<String?>(null)
    var notice by mutableStateOf<String?>(null)
        private set

    private var rtc: WebRtcCall? = null
    private var poll: Job? = null
    private var lastSignalAt = ""

    fun clearError() {
        error = null
    }

    fun startInvite(peer: String, name: String) {
        if (active) return
        peerId = peer
        error = null
        viewModelScope.launch {
            try {
                begin(api.inviteCall(peer), name, "caller")
            } catch (e: ApiException) {
                error = e.message
            } catch (e: Exception) {
                error = "مش قادر أبدأ المكالمة دلوقتي."
            }
        }
    }

    fun startRandom() {
        if (active) return
        error = null
        viewModelScope.launch {
            try {
                val result = api.randomCall()
                begin(result.first, null, if (result.second) "callee" else "caller")
                if (!result.second) status = "بندور على حد زيك..."
            } catch (e: ApiException) {
                error = e.message
            } catch (e: Exception) {
                error = "مش قادر أبدأ المطابقة دلوقتي."
            }
        }
    }

    private fun begin(id: String, name: String?, r: String) {
        callId = id
        peerName = name
        role = r
        active = true
        status = if (r == "caller") "بيرن عند الطرف التاني..." else "متصل"
        startPolling(id)
    }

    fun reportPeer() {
        val peer = peerId
        if (peer == null) { notice = "مفيش طرف تاني في المكالمة دي."; return }
        viewModelScope.launch {
            notice = try {
                api.reportUser(peer, "call")
                "تم إرسال البلاغ، شكرًا."
            } catch (e: Exception) {
                "مش قادر أبعت البلاغ دلوقتي."
            }
        }
    }

    fun blockPeer() {
        val peer = peerId
        if (peer == null) { notice = "مفيش طرف تاني في المكالمة دي."; return }
        viewModelScope.launch {
            notice = try {
                api.blockUser(peer)
                "تم حظر المستخدم وإنهاء المكالمة."
            } catch (e: Exception) {
                "مش قادر أحظر المستخدم دلوقتي."
            }
            hangUp()
        }
    }

    fun onPermissionDenied() {
        error = "من غير إذن الكاميرا والمايك المكالمة مش هتشتغل"
        hangUp()
    }

    fun attachViews(local: SurfaceViewRenderer, remote: SurfaceViewRenderer) {
        rtc?.attachLocal(local)
        rtc?.attachRemote(remote)
    }

    /** بيتنادى بعد ما المستخدم يوافق على الأذونات. */
    fun startMedia(local: SurfaceViewRenderer, remote: SurfaceViewRenderer) {
        if (rtc != null) {
            attachViews(local, remote)
            return
        }
        viewModelScope.launch {
            try {
                val ice = api.iceServers()
                val call = WebRtcCall(AppGraph.appContext)
                call.onIce = { candidate ->
                    val id = callId
                    if (id != null) viewModelScope.launch { runCatching { api.postSignal(id, "ice", candidate) } }
                }
                call.onConnectionState = { state ->
                    status = when (state) {
                        "CONNECTED" -> "متصل"
                        "DISCONNECTED" -> "الاتصال ضعيف..."
                        "FAILED" -> "فشل الاتصال"
                        "CLOSED" -> "انتهت المكالمة"
                        else -> status
                    }
                }
                rtc = call
                call.start(ice)
                call.attachLocal(local)
                call.attachRemote(remote)
                if (role == "caller") sendOffer()
            } catch (e: Exception) {
                error = "مش قادر أشغّل الكاميرا والمايك: " + (e.message ?: "")
            }
        }
    }

    private fun sendOffer() {
        val id = callId ?: return
        rtc?.createOffer { sdp ->
            viewModelScope.launch { runCatching { api.postSignal(id, "offer", sdp) } }
        }
    }

    private fun startPolling(id: String) {
        poll?.cancel()
        poll = viewModelScope.launch {
            while (isActive) {
                delay(1500)
                try {
                    val state = api.callState(id, lastSignalAt)
                    val statusText = state.first
                    if (statusText == "ended") {
                        status = "انتهت المكالمة"
                        closeLocal()
                        return@launch
                    }
                    if (statusText == "declined") {
                        error = "الطرف التاني رفض المكالمة"
                        closeLocal()
                        return@launch
                    }
                    if (statusText == "active" && role == "caller" && status.contains("بيرن")) status = "متصل"
                    for (signal in state.second) {
                        lastSignalAt = signal.optString("createdAt")
                        val payload = runCatching { JSONObject(signal.optString("payload")) }.getOrElse { JSONObject() }
                        when (signal.optString("kind")) {
                            "offer" -> {
                                if (role != "caller") {
                                    rtc?.acceptOffer(payload) { answer ->
                                        viewModelScope.launch { runCatching { api.postSignal(id, "answer", answer) } }
                                    }
                                }
                            }
                            "answer" -> rtc?.setRemoteAnswer(payload)
                            "ice" -> rtc?.addIce(payload)
                            "hangup" -> {
                                status = "انتهت المكالمة"
                                closeLocal()
                                return@launch
                            }
                        }
                    }
                } catch (_: Exception) {
                    // نحاول تاني في الدورة الجاية
                }
            }
        }
    }

    fun toggleMic() {
        muted = !muted
        rtc?.setMicEnabled(!muted)
    }

    fun toggleCamera() {
        cameraOn = !cameraOn
        rtc?.setCameraEnabled(cameraOn)
    }

    fun hangUp() {
        val id = callId
        viewModelScope.launch {
            if (id != null) {
                runCatching { api.postSignal(id, "hangup", JSONObject()) }
                runCatching { api.endCall(id) }
            }
            closeLocal()
        }
    }

    fun next() {
        val id = callId
        viewModelScope.launch {
            if (id != null) {
                runCatching { api.postSignal(id, "hangup", JSONObject()) }
                runCatching { api.endCall(id) }
            }
            closeLocal()
            startRandom()
        }
    }

    private fun closeLocal() {
        poll?.cancel()
        poll = null
        rtc?.close()
        rtc = null
        active = false
        callId = null
        lastSignalAt = ""
        peerName = null
        muted = false
        cameraOn = true
    }

    override fun onCleared() {
        rtc?.close()
        super.onCleared()
    }
}
