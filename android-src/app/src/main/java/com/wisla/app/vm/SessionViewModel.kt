package com.wisla.app.vm

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.wisla.app.data.ApiClient
import com.wisla.app.data.ApiException
import com.wisla.app.data.Me
import com.wisla.app.data.SessionStore
import kotlinx.coroutines.launch
import org.json.JSONObject

class SessionViewModel(
    private val api: ApiClient,
    private val session: SessionStore
) : ViewModel() {

    var booting by mutableStateOf(true)
        private set
    var me by mutableStateOf<Me?>(null)
        private set
    var busy by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    var testing by mutableStateOf(false)
        private set
    var testResult by mutableStateOf<String?>(null)
        private set
    var testOk by mutableStateOf(false)
        private set

    /** رسالة خطأ توضّح الفرق بين مشكلة نت/عنوان ومشكلة في السيرفر. */
    private fun networkMessage(e: Exception): String {
        val url = api.currentBaseUrl
        return when (e) {
            is java.net.UnknownHostException -> "مش لاقي السيرفر على العنوان: " + url
            is java.net.ConnectException -> "مفيش سيرفر شغال على: " + url
            is java.net.SocketTimeoutException -> "السيرفر مش بيرد (مهلة انتهت): " + url
            is java.net.NoRouteToHostException -> "مفيش طريق للسيرفر: " + url
            else -> "تعذّر الاتصال بالسيرفر: " + url + " — اتأكد من النت ومن عنوان السيرفر."
        }
    }

    fun testConnection() {
        if (testing) return
        testing = true
        testResult = null
        viewModelScope.launch {
            try {
                api.health()
                testOk = true
                testResult = "السيرفر شغال ✓ (" + api.currentBaseUrl + ")"
            } catch (e: Exception) {
                testOk = false
                testResult = networkMessage(e)
            } finally {
                testing = false
            }
        }
    }

    fun clearTestResult() {
        testResult = null
    }

    init {
        restore()
    }

    private fun restore() {
        if (session.token == null) {
            booting = false
            return
        }
        viewModelScope.launch {
            try {
                me = api.me()
            } catch (e: ApiException) {
                if (e.status == 401) session.token = null else error = e.message
            } catch (e: Exception) {
                error = networkMessage(e)
            } finally {
                booting = false
            }
        }
    }

    fun clearError() {
        error = null
    }

    fun login(email: String, password: String) {
        if (busy) return
        busy = true
        error = null
        viewModelScope.launch {
            try {
                me = api.login(email.trim(), password)
            } catch (e: ApiException) {
                error = e.message
            } catch (e: Exception) {
                error = networkMessage(e)
            } finally {
                busy = false
            }
        }
    }

    fun register(name: String, email: String, password: String, birthYear: Int, interests: List<String>, birthDate: String = "") {
        if (busy) return
        busy = true
        error = null
        viewModelScope.launch {
            try {
                me = api.register(name.trim(), email.trim(), password, birthYear, interests, birthDate)
            } catch (e: ApiException) {
                error = e.message
            } catch (e: Exception) {
                error = networkMessage(e)
            } finally {
                busy = false
            }
        }
    }

    fun showError(message: String) {
        error = message
    }

    fun loginWithGoogle(idToken: String, birthYear: Int?) {
        if (busy) return
        busy = true
        error = null
        viewModelScope.launch {
            try {
                me = api.loginWithGoogle(idToken, birthYear)
            } catch (e: ApiException) {
                error = e.message
            } catch (e: Exception) {
                error = networkMessage(e)
            } finally {
                busy = false
            }
        }
    }

    fun refresh() {
        viewModelScope.launch {
            try {
                me = api.me()
            } catch (e: ApiException) {
                if (e.status == 401) {
                    session.token = null
                    me = null
                } else error = e.message
            } catch (e: Exception) {
                error = networkMessage(e)
            }
        }
    }

    fun saveProfile(patch: JSONObject, onSaved: () -> Unit = {}) {
        if (busy) return
        busy = true
        error = null
        viewModelScope.launch {
            try {
                api.updateProfile(patch)
                me = api.me()
                onSaved()
            } catch (e: ApiException) {
                error = e.message
            } catch (e: Exception) {
                error = "مش قادر أحفظ التعديلات."
            } finally {
                busy = false
            }
        }
    }

    fun uploadAvatar(bytes: ByteArray, mime: String) {
        if (busy) return
        busy = true
        error = null
        viewModelScope.launch {
            try {
                val id = api.uploadMedia(bytes, mime)
                api.updateProfile(JSONObject().put("avatarMediaId", id))
                me = api.me()
            } catch (e: ApiException) {
                error = e.message
            } catch (e: Exception) {
                error = "فشل رفع الصورة."
            } finally {
                busy = false
            }
        }
    }

    fun deleteAccount() {
        if (busy) return
        busy = true
        error = null
        viewModelScope.launch {
            try {
                api.deleteAccount()
                me = null
            } catch (e: ApiException) {
                error = e.message
            } catch (e: Exception) {
                error = "فشل حذف الحساب."
            } finally {
                busy = false
            }
        }
    }

    fun logout() {
        session.token = null
        me = null
    }
}
