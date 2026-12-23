package com.wisla.app.vm

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.wisla.app.data.ApiClient
import com.wisla.app.data.ApiException
import com.wisla.app.data.ChatMessage
import com.wisla.app.data.Conversation
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

class ChatViewModel(private val api: ApiClient) : ViewModel() {

    var conversations by mutableStateOf<List<Conversation>>(emptyList())
        private set
    var messages by mutableStateOf<List<ChatMessage>>(emptyList())
        private set
    var openId by mutableStateOf<String?>(null)
        private set
    var openPeerName by mutableStateOf<String?>(null)
        private set
    var openPeerId by mutableStateOf<String?>(null)
        private set
    var notice by mutableStateOf<String?>(null)
        private set
    var loading by mutableStateOf(false)
        private set
    var sending by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    private var pollJob: Job? = null

    fun loadConversations() {
        loading = true
        viewModelScope.launch {
            try {
                conversations = api.conversations()
            } catch (e: ApiException) {
                error = e.message
            } catch (e: Exception) {
                error = "مش قادر أجيب المحادثات."
            } finally {
                loading = false
            }
        }
    }

    fun open(conversationId: String, peerName: String? = null, peerId: String? = null) {
        openId = conversationId
        openPeerName = peerName
        openPeerId = peerId
        messages = emptyList()
        loading = true
        viewModelScope.launch {
            try {
                messages = api.messages(conversationId)
            } catch (e: ApiException) {
                error = e.message
            } catch (e: Exception) {
                error = "مش قادر أجيب الرسايل."
            } finally {
                loading = false
            }
        }
        startPolling(conversationId)
    }

    /** تحديث الرسايل كل ٣ ثواني عشان الطرف التاني يشوف الجديد وهو فاتح الشاشة. */
    private fun startPolling(conversationId: String) {
        pollJob?.cancel()
        pollJob = viewModelScope.launch {
            while (isActive) {
                delay(3000)
                try {
                    val fresh = api.messages(conversationId)
                    if (fresh.size != messages.size || fresh.lastOrNull()?.id != messages.lastOrNull()?.id) {
                        messages = fresh
                    }
                } catch (_: Exception) {
                    // نت أو سيرفر: نسيب المحاولة الجاية
                }
            }
        }
    }

    fun close() {
        pollJob?.cancel()
        pollJob = null
        openId = null
        openPeerName = null
        messages = emptyList()
        loadConversations()
    }

    fun sendText(text: String) {
        val id = openId ?: return
        if (text.isBlank() || sending) return
        sending = true
        viewModelScope.launch {
            try {
                val msg = api.sendText(id, text)
                messages = messages + msg
            } catch (e: ApiException) {
                error = e.message
            } catch (e: Exception) {
                error = "الرسالة ما اتبعتتش."
            } finally {
                sending = false
            }
        }
    }

    fun sendMedia(bytes: ByteArray, mime: String, caption: String = "") {
        val id = openId ?: return
        if (sending) return
        sending = true
        viewModelScope.launch {
            try {
                val mediaId = api.uploadMedia(bytes, mime)
                val msg = api.sendMedia(id, mediaId, caption)
                messages = messages + msg
            } catch (e: ApiException) {
                error = e.message
            } catch (e: Exception) {
                error = "فشل رفع الملف."
            } finally {
                sending = false
            }
        }
    }

    fun reportPeer(reason: String = "spam") {
        val peer = openPeerId ?: return
        viewModelScope.launch {
            notice = try {
                api.reportUser(peer, reason)
                "تم إرسال البلاغ، شكرًا."
            } catch (e: Exception) {
                "مش قادر أبعت البلاغ دلوقتي."
            }
        }
    }

    fun blockPeer() {
        val peer = openPeerId ?: return
        viewModelScope.launch {
            notice = try {
                api.blockUser(peer)
                "تم حظر المستخدم - مش هتقدر تراسله تاني."
            } catch (e: Exception) {
                "مش قادر أحظر المستخدم دلوقتي."
            }
        }
    }

    fun clearNotice() { notice = null }

    fun clearError() {
        error = null
    }
}
