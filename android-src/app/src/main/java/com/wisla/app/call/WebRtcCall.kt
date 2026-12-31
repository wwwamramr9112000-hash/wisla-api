package com.wisla.app.call

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import org.webrtc.AudioSource
import org.webrtc.AudioTrack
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

/** غلاف WebRTC لمكالمة ١:١ (كاميرا + مايك). الإشارات برة الكلاس. */
class WebRtcCall(private val context: Context) {

    private val eglBase: EglBase = EglBase.create()
    private var factory: PeerConnectionFactory? = null
    private var pc: PeerConnection? = null
    private var capturer: CameraVideoCapturer? = null
    private var videoSource: VideoSource? = null
    private var audioSource: AudioSource? = null
    private var localVideoTrack: VideoTrack? = null
    private var localAudioTrack: AudioTrack? = null
    private var remoteVideoTrack: VideoTrack? = null
    private var localSink: SurfaceViewRenderer? = null
    private var remoteSink: SurfaceViewRenderer? = null

    var onIce: ((JSONObject) -> Unit)? = null
    var onConnectionState: ((String) -> Unit)? = null
    var onRemoteVideoReady: (() -> Unit)? = null

    fun attachLocal(view: SurfaceViewRenderer) {
        view.init(eglBase.eglBaseContext, null)
        view.setEnableHardwareScaler(true)
        localSink = view
        localVideoTrack?.addSink(view)
    }

    fun attachRemote(view: SurfaceViewRenderer) {
        view.init(eglBase.eglBaseContext, null)
        view.setEnableHardwareScaler(true)
        remoteSink = view
        remoteVideoTrack?.addSink(view)
    }

    fun start(iceServers: JSONArray) {
        val servers = ArrayList<PeerConnection.IceServer>()
        for (i in 0 until iceServers.length()) {
            val o = iceServers.getJSONObject(i)
            val urls = ArrayList<String>()
            val arr = o.optJSONArray("urls")
            if (arr != null) {
                for (j in 0 until arr.length()) urls.add(arr.getString(j))
            } else {
                urls.add(o.optString("urls"))
            }
            val builder = PeerConnection.IceServer.builder(urls)
            if (o.has("username")) builder.setUsername(o.optString("username"))
            if (o.has("credential")) builder.setPassword(o.optString("credential"))
            servers.add(builder.createIceServer())
        }

        PeerConnectionFactory.initialize(
            PeerConnectionFactory.InitializationOptions.builder(context).createInitializationOptions()
        )
        val encoder = DefaultVideoEncoderFactory(eglBase.eglBaseContext, true, true)
        val decoder = DefaultVideoDecoderFactory(eglBase.eglBaseContext)
        val f = PeerConnectionFactory.builder()
            .setVideoEncoderFactory(encoder)
            .setVideoDecoderFactory(decoder)
            .createPeerConnectionFactory()
        factory = f

        val config = PeerConnection.RTCConfiguration(servers).apply {
            sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
            bundlePolicy = PeerConnection.BundlePolicy.MAXBUNDLE
            iceTransportsType = PeerConnection.IceTransportsType.ALL
        }

        pc = f.createPeerConnection(config, object : PeerConnection.Observer {
            override fun onIceCandidate(candidate: IceCandidate) {
                onIce?.invoke(
                    JSONObject()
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
                val track = stream?.videoTracks?.firstOrNull()
                if (track != null) {
                    remoteVideoTrack = track
                    remoteSink?.let { track.addSink(it) }
                    onRemoteVideoReady?.invoke()
                }
            }

            override fun onRemoveStream(stream: MediaStream?) {}
            override fun onDataChannel(channel: DataChannel?) {}
            override fun onRenegotiationNeeded() {}
            override fun onIceConnectionChange(state: PeerConnection.IceConnectionState?) {
                onConnectionState?.invoke(state?.name ?: "")
            }

            override fun onAddTrack(receiver: RtpReceiver?, streams: Array<out MediaStream>?) {
                val track = receiver?.track()
                if (track is VideoTrack) {
                    remoteVideoTrack = track
                    remoteSink?.let { track.addSink(it) }
                    onRemoteVideoReady?.invoke()
                }
            }
        })

        audioSource = f.createAudioSource(MediaConstraints())
        localAudioTrack = f.createAudioTrack("audio0", audioSource)
        pc?.addTrack(localAudioTrack, listOf("stream0"))

        val helper = SurfaceTextureHelper.create("wisla-capture", eglBase.eglBaseContext)
        val cam = createCapturer()
        if (cam != null) {
            capturer = cam
            val source = f.createVideoSource(false)
            videoSource = source
            cam.initialize(helper, context, source.capturerObserver)
            cam.startCapture(640, 480, 24)
            localVideoTrack = f.createVideoTrack("video0", source)
            pc?.addTrack(localVideoTrack, listOf("stream0"))
            localSink?.let { localVideoTrack?.addSink(it) }
        }
    }

    private fun createCapturer(): CameraVideoCapturer? {
        val enumerator = if (Camera2Enumerator.isSupported(context)) Camera2Enumerator(context) else Camera1Enumerator(true)
        val names = enumerator.deviceNames
        for (name in names) {
            if (enumerator.isFrontFacing(name)) return enumerator.createCapturer(name, null)
        }
        if (names.isNotEmpty()) return enumerator.createCapturer(names.first(), null)
        return null
    }

    private val noop = object : SdpObserver {
        override fun onCreateSuccess(p0: SessionDescription?) {}
        override fun onSetSuccess() {}
        override fun onCreateFailure(p0: String?) {}
        override fun onSetFailure(p0: String?) {}
    }

    fun createOffer(onSdp: (JSONObject) -> Unit) {
        pc?.createOffer(object : SdpObserver {
            override fun onCreateSuccess(sdp: SessionDescription) {
                pc?.setLocalDescription(noop, sdp)
                onSdp(JSONObject().put("type", sdp.type.canonicalForm()).put("sdp", sdp.description))
            }

            override fun onSetSuccess() {}
            override fun onCreateFailure(p0: String?) {}
            override fun onSetFailure(p0: String?) {}
        }, MediaConstraints())
    }

    fun acceptOffer(remote: JSONObject, onAnswer: (JSONObject) -> Unit) {
        val desc = SessionDescription(SessionDescription.Type.OFFER, remote.optString("sdp"))
        pc?.setRemoteDescription(noop, desc)
        pc?.createAnswer(object : SdpObserver {
            override fun onCreateSuccess(sdp: SessionDescription) {
                pc?.setLocalDescription(noop, sdp)
                onAnswer(JSONObject().put("type", sdp.type.canonicalForm()).put("sdp", sdp.description))
            }

            override fun onSetSuccess() {}
            override fun onCreateFailure(p0: String?) {}
            override fun onSetFailure(p0: String?) {}
        }, MediaConstraints())
    }

    fun setRemoteAnswer(remote: JSONObject) {
        val desc = SessionDescription(SessionDescription.Type.ANSWER, remote.optString("sdp"))
        pc?.setRemoteDescription(noop, desc)
    }

    fun addIce(obj: JSONObject) {
        pc?.addIceCandidate(
            IceCandidate(obj.optString("sdpMid"), obj.optInt("sdpMLineIndex"), obj.optString("candidate"))
        )
    }

    fun setMicEnabled(enabled: Boolean) {
        localAudioTrack?.setEnabled(enabled)
    }

    fun setCameraEnabled(enabled: Boolean) {
        localVideoTrack?.setEnabled(enabled)
    }

    fun close() {
        try {
            capturer?.stopCapture()
        } catch (_: Exception) {
        }
        try {
            capturer?.dispose()
        } catch (_: Exception) {
        }
        try {
            pc?.close()
        } catch (_: Exception) {
        }
        try {
            factory?.dispose()
        } catch (_: Exception) {
        }
        try {
            eglBase.release()
        } catch (_: Exception) {
        }
        pc = null
        factory = null
    }

    /** تبديل الكاميرا الأمامية/الخلفية. */
    fun switchCamera(onDone: (Boolean) -> Unit) {
        val cam = capturer ?: return onDone(false)
        cam.switchCamera(object : CameraVideoCapturer.CameraSwitchHandler {
            override fun onCameraSwitchDone(isFrontFacing: Boolean) = onDone(true)
            override fun onCameraSwitchError(errorDescription: String?) = onDone(false)
        })
    }

    /** إعادة تشغيل ICE لو الاتصال ضعف — بيبعت offer جديد. */
    fun restartIce(onSdp: (JSONObject) -> Unit) {
        val pc = pc ?: return
        val constraints = MediaConstraints().apply {
            mandatory.add(MediaConstraints.KeyValuePair("IceRestart", "true"))
        }
        pc.createOffer(object : SdpObserver {
            override fun onCreateSuccess(sdp: SessionDescription) {
                pc.setLocalDescription(noop, sdp)
                onSdp(JSONObject().put("type", sdp.type.canonicalForm()).put("sdp", sdp.description).put("iceRestart", true))
            }
            override fun onSetSuccess() {}
            override fun onCreateFailure(p0: String?) {}
            override fun onSetFailure(p0: String?) {}
        }, constraints)
    }

}
