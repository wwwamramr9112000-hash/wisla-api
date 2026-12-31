package com.wisla.app.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.SportsEsports
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Public
import com.wisla.app.ui.games.GamesScreen
import androidx.compose.material.icons.filled.Explore
import androidx.compose.material.icons.filled.Person
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.sp
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewmodel.compose.viewModel
import com.wisla.app.AppGraph
import com.wisla.app.data.Me
import com.wisla.app.ui.auth.AuthScreen
import com.wisla.app.ui.auth.ConsentScreen
import com.wisla.app.ui.components.WislaBackground
import com.wisla.app.ui.call.CallScreen
import com.wisla.app.ui.call.IncomingCallScreen
import com.wisla.app.ui.chat.ChatThreadScreen
import com.wisla.app.ui.chat.ChatsListScreen
import com.wisla.app.ui.discover.DiscoverScreen
import com.wisla.app.ui.discover.PeopleScreen
import com.wisla.app.ui.feed.FeedScreen
import com.wisla.app.ui.notifications.NotificationsScreen
import com.wisla.app.ui.profile.ProfileScreen
import com.wisla.app.ui.rooms.RoomScreen
import com.wisla.app.ui.rooms.RoomsListScreen
import com.wisla.app.data.RoomsApi
import com.wisla.app.vm.RoomsViewModel
import com.wisla.app.vm.CallViewModel
import com.wisla.app.vm.ChatViewModel
import com.wisla.app.vm.DiscoverViewModel
import com.wisla.app.push.PushRegistrar
import com.wisla.app.vm.SessionViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private fun <T : ViewModel> factory(create: () -> T): ViewModelProvider.Factory =
    object : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <VM : ViewModel> create(modelClass: Class<VM>): VM = create() as VM
    }

@Composable
fun WislaRoot() {
    val sessionVm: SessionViewModel = viewModel(factory = factory { SessionViewModel(AppGraph.api, AppGraph.session) })
    val me = sessionVm.me

    WislaBackground {
    when {
        sessionVm.booting -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator()
        }
        me == null -> AuthScreen(sessionVm)
        else -> {
            var consent by remember { mutableStateOf(AppGraph.session.consentAccepted) }
            var busy by remember { mutableStateOf(false) }
            val scope = rememberCoroutineScope()
            if (!consent) {
                ConsentScreen(busy = busy, onAccept = {
                    if (!busy) {
                        busy = true
                        scope.launch {
                            runCatching { withContext(Dispatchers.IO) { AppGraph.api.acceptTerms() } }
                            AppGraph.session.consentAccepted = true
                            consent = true
                            busy = false
                        }
                    }
                })
            } else {
                MainTabs(sessionVm, me)
            }
        }
    }
    }
}

private enum class Tab(val label: String, val icon: ImageVector) {
    Games("ألعاب", Icons.Filled.SportsEsports),
    Discover("اكتشاف", Icons.Filled.Explore),
    Party("حفلة", Icons.Filled.Mic),
    Posts("المنشورات", Icons.Filled.Public),
    Chats("رسائل", Icons.Filled.Chat),
    Profile("أنت", Icons.Filled.Person)
}

@Composable
private fun MainTabs(sessionVm: SessionViewModel, me: Me) {
    var tab by remember { mutableStateOf(Tab.Games) }
    var openConversationId by remember { mutableStateOf<String?>(null) }
    var openPeerName by remember { mutableStateOf<String?>(null) }
    var openPeerId by remember { mutableStateOf<String?>(null) }

    val discoverVm: DiscoverViewModel = viewModel(factory = factory { DiscoverViewModel(AppGraph.api) })
    val chatVm: ChatViewModel = viewModel(factory = factory { ChatViewModel(AppGraph.api) })
    val callVm: CallViewModel = viewModel(factory = factory { CallViewModel(AppGraph.api) })
    val roomsVm: RoomsViewModel = viewModel(factory = factory { RoomsViewModel(RoomsApi(), me.user.id, me.user.name.ifBlank { "زائر" }) })
    var inRoom by remember { mutableStateOf(false) }
    var showNotifs by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        callVm.startWatching()
        discoverVm.search()
        withContext(Dispatchers.IO) { PushRegistrar.ensureRegistered(AppGraph.appContext) }
    }
    LaunchedEffect(tab) { if (tab == Tab.Chats) chatVm.loadConversations() }
    LaunchedEffect(openConversationId) {
        openConversationId?.let { chatVm.open(it, openPeerName, openPeerId) }
    }

    Scaffold(
        containerColor = androidx.compose.ui.graphics.Color.Transparent,
        bottomBar = {
            if (openConversationId == null) {
                NavigationBar(containerColor = com.wisla.app.ui.theme.NavBar) {
                    Tab.entries.forEach { entry ->
                        NavigationBarItem(
                            selected = tab == entry,
                            onClick = { tab = entry },
                            icon = { Icon(entry.icon, contentDescription = entry.label) },
                            label = { Text(entry.label) }
                        )
                    }
                }
            }
        }
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            if (callVm.active) {
                CallScreen(callVm) { }
            } else if (callVm.incoming != null) {
                IncomingCallScreen(callVm)
            }
            val routeKey = when {
                inRoom -> "room"
                openConversationId != null -> "chat"
                showNotifs -> "notifs"
                else -> "tab:" + tab.name
            }
            androidx.compose.animation.Crossfade(
                targetState = routeKey,
                animationSpec = androidx.compose.animation.core.tween(180),
                label = "route"
            ) { route ->
                when {
                    route == "room" -> RoomScreen(roomsVm) { inRoom = false }
                    route == "chat" -> ChatThreadScreen(chatVm, me.user.id) {
                        openConversationId = null
                        openPeerName = null
                    }
                    route == "notifs" -> NotificationsScreen(onBack = { showNotifs = false })
                    route == "tab:Games" -> GamesScreen(myName = me.user.name.ifBlank { "لاعب" })
                    route == "tab:Discover" -> PeopleScreen(onOpenChat = { convId, peerName, peerId ->
                        openPeerName = peerName
                        openPeerId = peerId
                        openConversationId = convId
                    })
                    route == "tab:Posts" -> FeedScreen(myName = me.user.name.ifBlank { "لاعب" }, myId = me.user.id)
                    route == "tab:Party" -> RoomsListScreen(roomsVm) { inRoom = true }
                    route == "tab:Chats" -> ChatsListScreen(
                        vm = chatVm,
                        onOpen = { conversation ->
                            openPeerName = conversation.peerName
                            openPeerId = conversation.peerId
                            openConversationId = conversation.id
                        },
                        onOpenNotifications = { showNotifs = true }
                    )
                    else -> ProfileScreen(sessionVm, me)
                }
            }
        }
    }
}

@Composable
private fun PostsPlaceholder() {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text("المنشورات", color = com.wisla.app.ui.theme.TextMain, fontSize = 20.sp, fontWeight = androidx.compose.ui.text.font.FontWeight.Bold)
            Text("قريبًا — فيدي وشير من المستخدمين", color = com.wisla.app.ui.theme.TextMuted, fontSize = 13.sp)
        }
    }
}
