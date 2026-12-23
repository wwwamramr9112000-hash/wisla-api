package com.wisla.app.vm

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.wisla.app.data.ApiClient
import com.wisla.app.data.ApiException
import com.wisla.app.data.User
import kotlinx.coroutines.launch

class DiscoverViewModel(private val api: ApiClient) : ViewModel() {

    var users by mutableStateOf<List<User>>(emptyList())
        private set
    var loading by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    var query by mutableStateOf("")
        private set
    var interest by mutableStateOf<String?>(null)
        private set
    var language by mutableStateOf<String?>(null)
        private set
    var selected by mutableStateOf<User?>(null)

    fun onQueryChange(value: String) {
        query = value
    }

    fun onInterestChange(value: String?) {
        interest = value
        search()
    }

    fun onLanguageChange(value: String?) {
        language = value
        search()
    }

    fun select(user: User?) {
        selected = user
    }

    fun search() {
        loading = true
        error = null
        viewModelScope.launch {
            try {
                users = api.discover(query, interest, language)
            } catch (e: ApiException) {
                error = e.message
            } catch (e: Exception) {
                error = "مش قادر أجيب الناس. اتأكد من الاتصال."
            } finally {
                loading = false
            }
        }
    }

    fun toggleFollow(user: User) {
        val target = !user.isFollowing
        users = users.map { if (it.id == user.id) it.copy(isFollowing = target) else it }
        if (selected?.id == user.id) selected = selected?.copy(isFollowing = target)
        viewModelScope.launch {
            try {
                api.setFollowing(user.id, target)
            } catch (e: Exception) {
                users = users.map { if (it.id == user.id) it.copy(isFollowing = !target) else it }
                if (selected?.id == user.id) selected = selected?.copy(isFollowing = !target)
                error = "مش عارف أعدّل المتابعة دلوقتي."
            }
        }
    }

    fun startConversation(userId: String, onReady: (String) -> Unit) {
        viewModelScope.launch {
            try {
                onReady(api.openConversation(userId))
            } catch (e: ApiException) {
                error = e.message
            } catch (e: Exception) {
                error = "مش قادر أفتح محادثة."
            }
        }
    }
}
