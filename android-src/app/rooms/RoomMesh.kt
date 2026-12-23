package com.wisla.app.rooms

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import org.webrtc.Camera1Enumerator
import org.webrtc.Camera2Enumerator
import org.webrtc.CameraVideoCapturer
import org.webrtc.DataChannel
import org.webrtc.DefaultVideoDecoderFactory
import org.webrtc.DefaultVideoEncoderFactory
import org.webrtc.EglBase
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.MediaStream
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RtpReceiver
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import org.webrtc.SurfaceTextureHelper
import org.webrtc.SurfaceViewRenderer
import org.webrtc.VideoSource
import org.webrtc.VideoTrack

/**
 * شبكة فيديو بسيطة (mesh) لغرفة صوتية: اتصال واحد لكل مشارك، حتى ٤ كاميرات.
 * الإشارات بتمشي على نفس WebSocket الغرفة برسالة {t:'signal', to, data}.
 */
class RoomMesh(
    private val context: Context,
    private val sendSignal: (to: String, data: JSONObject) -> Unit,
    private val onRemoteTrack: (peerId: String) -> Unit
) {
    private val eglBase: EglBase = EglBase.create()
    val eglContext: EglBase.Context get() = eglBase.eglBaseContext

    private var factory: PeerConnectionFactory? = null
    private var capturer: CameraVideoCapturer? = null
    private var videoSource: VideoSource? = null
    private var localTrack: VideoTrack? = null
    private var iceServers: List<PeerConnection.IceServer> = emptyList()

    private val pcs = HashMap<String, PeerConnection>()
    private val remoteTracks = HashMap<String, VideoTrack>()
    private val renderers = HashMap<String, SurfaceViewRenderer>()
    private var localRenderer: SurfaceViewRenderer? = null

    var running = false
        private set

    fun start(ice: JSONArray?) {
        if (running) return
        iceServers = parseIce(ice)
        PeerConnectionFactory.initialize(
            PeerConnectionFactory.InitializationOptions.builder(context).createInitializationOptions()
        )
        val f = PeerConnectionFactory.builder()
            .setVideoEncoderFactory(DefaultVideoEncoderFactory(eglBase.eglBaseContext, true, true))
            .setVideoDecoderFactory(DefaultVideoDecoderFactory(eglBase.eglBaseContext))
            .createPeerConnectionFactory()
        factory = f

        val helper = SurfaceTextureHelper.create("wisla-room-capture", eglBase.eglBaseContext)
        val cam = createCapturer()
        if (cam != null) {
            capturer = cam
            val src = f.createVideoSource(false)
            videoSource = src
            cam.initialize(helper, context, src.capturerObserver)
            cam.startCapture(640, 480, 24)
            localTrack = f.createVideoTrack("room-video", src)
            localRenderer?.let { localTrack?.addSink(it) }
        }
        running = true
    }

    fun stop() {
        for (id in pcs.keys.toList()) closePeer(id)
        pcs.clear()
        remoteTracks.clear()
        renderers.clear()
        runCatching { capturer?.stopCapture() }
        runCatching { capturer?.dispose() }
        capturer = null
        runCatching { videoSource?.dispose() }
        videoSource = null
        runCatching { localTrack?.dispose() }
        localTrack = null
        localRenderer = null
        running = false
    }

    fun attachLocal(view: SurfaceViewRenderer) {
        if (view.tag != "init") {
            view.init(eglBase.eglBaseContext, null)
            view.setEnableHardwareScaler(true)
            view.tag = "init"
        }
        localRenderer = view
        localTrack?.addSink(view)
    }

    fun attachRemote(peerId: String, view: SurfaceViewRenderer) {
        if (view.tag != "init") {
            view.init(eglBase.eglBaseContext, null)
            view.setEnableHardwareScaler(true)
            view.tag = "init"
        }
        renderers[peerId] = view
        remoteTracks[peerId]?.addSink(view)
    }

    fun detach(peerId: String) {
        renderers.remove(peerId)
    }

    /** ابعت offer لكل الموجودين (لما أشغّل الكاميرا أو حد جديد يدخل). */
    fun offerTo(peerId: String) {
        val pc = ensurePeer(peerId) ?: return
        pc.createOffer(object : SdpObserver {
            override fun onCreateSuccess(sdp: SessionDescription) {
                pc.setLocalDescription(noop, sdp)
                sendSignal(peerId, JSONObject().put("type", "offer").put("sdp", sdp.description))
            }
            override fun onSetSuccess() {}
            override fun onCreateFailure(p0: String?) {}
            override fun onSetFailure(p0: String?) {}
        }, MediaConstraints())
    }

    fun onSignal(from: String, data: JSONObject) {
        val type = data.optString("type")
        when (type) {
            "offer" -> {
                // لو فيه اتصال قديم بنفس الشخص، نقفله ونبدأ كمستقبل عشان نتجنب التعارض
                if (pcs.containsKey(from)) closePeer(from)
                val pc = ensurePeer(from) ?: return
                val desc = SessionDescription(SessionDescription.Type.OFFER, data.optString("sdp"))
                pc.setRemoteDescription(object : SdpObserver {
                    override fun onSetSuccess() {
                        pc.createAnswer(object : SdpObserver {
                            override fun onCreateSuccess(sdp: SessionDescription) {
                                pc.setLocalDescription(noop, sdp)
                                sendSignal(from, JSONObject().put("type", "answer").put("sdp", sdp.description))
                            }
                            override fun onSetSuccess() {}
                            override fun onCreateFailure(p0: String?) {}
                            override fun onSetFailure(p0: String?) {}
                        }, MediaConstraints())
                    }
                    override fun onCreateSuccess(p0: SessionDescription?) {}
                    override fun onCreateFailure(p0: String?) {}
                    override fun onSetFailure(p0: String?) {}
                }, desc)
            }
            "answer" -> {
                val pc = pcs[from] ?: return
                pc.setRemoteDescription(noop, SessionDescription(SessionDescription.Type.ANSWER, data.optString("sdp")))
            }
            "candidate" -> {
                val pc = pcs[from] ?: return
                val mid = data.optString("sdpMid")
                val idx = data.optInt("sdpMLineIndex", 0)
                pc.addIceCandidate(IceCandidate(mid, idx, data.optString("candidate")))
            }
        }
    }

    fun closePeer(peerId: String) {
        pcs.remove(peerId)?.let { pc ->
            runCatching { pc.close() }
            runCatching { pc.dispose() }
        }
        remoteTracks.remove(peerId)
        renderers.remove(peerId)
    }

    private fun ensurePeer(peerId: String): PeerConnection? {
        pcs[peerId]?.let { return it }
        val f = factory ?: return null
        val config = PeerConnection.RTCConfiguration(iceServers).apply {
            sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
            bundlePolicy = PeerConnection.BundlePolicy.MAXBUNDLE
            iceTransportsType = PeerConnection.IceTransportsType.ALL
        }
        val pc = f.createPeerConnection(config, object : PeerConnection.Observer {
            override fun onIceCandidate(candidate: IceCandidate) {
                sendSignal(
                    peerId,
                    JSONObject()
                        .put("type", "candidate")
                        .put("sdpMid", candidate.sdpMid ?: "")
                        .put("sdpMLineIndex", candidate.sdpMLineIndex)
                        .put("candidate", candidate.sdp)
                )
            }
            override fun onIceCandidatesRemoved(candidates: Array<out IceCandidate>?) {}
            override fun onSignalingChange(state: PeerConnection.SignalingState?) {}
            override fun onIceConnectionReceivingChange(receiving: Boolean) {}
            override fun onIceGatheringChange(state: PeerConnection.IceGatheringState?) {}
            override fun onAddStream(stream: MediaStream?) {
                val t = stream?.videoTracks?.firstOrNull() ?: return
                remoteTracks[peerId] = t
                renderers[peerId]?.let { t.addSink(it) }
                onRemoteTrack(peerId)
            }
            override fun onRemoveStream(stream: MediaStream?) {}
            override fun onDataChannel(channel: DataChannel?) {}
            override fun onRenegotiationNeeded() {}
            override fun onIceConnectionChange(state: PeerConnection.IceConnectionState?) {}
            override fun onAddTrack(receiver: RtpReceiver?, streams: Array<out MediaStream>?) {
                val t = receiver?.track()
                if (t is VideoTrack) {
                    remoteTracks[peerId] = t
                    renderers[peerId]?.let { t.addSink(it) }
                    onRemoteTrack(peerId)
                }
            }
        }) ?: return null
        pcs[peerId] = pc
        localTrack?.let { pc.addTrack(it, listOf("room-stream")) }
        return pc
    }

    private fun parseIce(ice: JSONArray?): List<PeerConnection.IceServer> {
        val out = ArrayList<PeerConnection.IceServer>()
        if (ice == null) {
            out.add(PeerConnection.IceServer.builder(listOf("stun:stun.l.google.com:19302")).createIceServer())
            return out
        }
        for (i in 0 until ice.length()) {
            val o = ice.optJSONObject(i) ?: continue
            val urls = ArrayList<String>()
            val arr = o.optJSONArray("urls")
            if (arr != null) for (j in 0 until arr.length()) urls.add(arr.getString(j)) else urls.add(o.optString("urls"))
            if (urls.isEmpty()) continue
            val b = PeerConnection.IceServer.builder(urls)
            if (o.has("username")) b.setUsername(o.optString("username"))
            if (o.has("credential")) b.setPassword(o.optString("credential"))
            out.add(b.createIceServer())
        }
        return out
    }

    private fun createCapturer(): CameraVideoCapturer? {
        val e = if (Camera2Enumerator.isSupported(context)) Camera2Enumerator(context) else Camera1Enumerator(true)
        val names = e.deviceNames
        for (n in names) if (e.isFrontFacing(n)) return e.createCapturer(n, null)
        if (names.isNotEmpty()) return e.createCapturer(names.first(), null)
        return null
    }

    private val noop = object : SdpObserver {
        override fun onCreateSuccess(p0: SessionDescription?) {}
        override fun onSetSuccess() {}
        override fun onCreateFailure(p0: String?) {}
        override fun onSetFailure(p0: String?) {}
    }
}
