package com.wisla.app.ui.call

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CallEnd
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MicOff
import androidx.compose.material.icons.filled.Cameraswitch
import androidx.compose.material.icons.filled.SkipNext
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material.icons.filled.VideocamOff
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import com.wisla.app.ui.theme.Danger
import com.wisla.app.ui.theme.TextMain
import com.wisla.app.vm.CallViewModel
import org.webrtc.SurfaceViewRenderer

private fun hasCallPermissions(context: Context): Boolean {
    val camera = ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
    val mic = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
    return camera && mic
}

@Composable
fun CallScreen(vm: CallViewModel, onClose: () -> Unit) {
    val context = LocalContext.current
    var granted by remember { mutableStateOf(hasCallPermissions(context)) }

    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { result ->
        val ok = result[Manifest.permission.CAMERA] == true && result[Manifest.permission.RECORD_AUDIO] == true
        granted = ok
        if (!ok) {
            vm.onPermissionDenied()
            onClose()
        }
    }

    LaunchedEffect(Unit) {
        if (!granted) launcher.launch(arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO))
    }

    val localRenderer = remember { SurfaceViewRenderer(context) }
    val remoteRenderer = remember { SurfaceViewRenderer(context) }

    DisposableEffect(Unit) {
        onDispose {
            runCatching { localRenderer.release() }
            runCatching { remoteRenderer.release() }
        }
    }

    LaunchedEffect(granted) {
        if (granted) vm.startMedia(localRenderer, remoteRenderer)
    }

    Box(modifier = Modifier.fillMaxSize().background(Color(0xFF05070A))) {
        AndroidView(factory = { remoteRenderer }, modifier = Modifier.fillMaxSize())
        Column(
            modifier = Modifier.align(Alignment.TopCenter).padding(top = 28.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(vm.peerName ?: "مكالمة", color = TextMain, style = MaterialTheme.typography.titleLarge)
            Text(vm.status, color = Color(0xFF9AA4B2), fontSize = 13.sp)
        }
        AndroidView(
            factory = { localRenderer },
            modifier = Modifier
                .align(Alignment.TopEnd)
                .padding(16.dp)
                .size(width = 96.dp, height = 128.dp)
                .clip(RoundedCornerShape(12.dp))
        )
        vm.error?.let { message ->
            Text(
                message,
                color = Danger,
                fontSize = 13.sp,
                modifier = Modifier.align(Alignment.Center).padding(24.dp)
            )
        }
        vm.notice?.let { message ->
            Text(
                message,
                color = TextMain,
                fontSize = 13.sp,
                modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 200.dp)
            )
        }
        Row(
            modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 108.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            TextButton(onClick = { vm.reportPeer() }) { Text("إبلاغ", color = TextMain) }
            TextButton(onClick = { vm.blockPeer() }) { Text("حظر", color = Danger) }
        }
        Row(
            modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 40.dp),
            horizontalArrangement = Arrangement.spacedBy(18.dp)
        ) {
            IconButton(
                onClick = { vm.toggleMic() },
                modifier = Modifier.size(56.dp).clip(CircleShape).background(Color(0xFF1C2430))
            ) {
                Icon(if (vm.muted) Icons.Filled.MicOff else Icons.Filled.Mic, contentDescription = "كتم المايك", tint = TextMain)
            }
            IconButton(
                onClick = { vm.toggleCamera() },
                modifier = Modifier.size(56.dp).clip(CircleShape).background(Color(0xFF1C2430))
            ) {
                Icon(if (vm.cameraOn) Icons.Filled.Videocam else Icons.Filled.VideocamOff, contentDescription = "الكاميرا", tint = TextMain)
            }
            IconButton(
                onClick = { vm.switchCamera() },
                modifier = Modifier.size(56.dp).clip(CircleShape).background(Color(0xFF1C2430))
            ) {
                Icon(Icons.Filled.Cameraswitch, contentDescription = "تبديل الكاميرا", tint = TextMain)
            }
            IconButton(
                onClick = { vm.next() },
                modifier = Modifier.size(56.dp).clip(CircleShape).background(Color(0xFF1C2430))
            ) {
                Icon(Icons.Filled.SkipNext, contentDescription = "التالي", tint = TextMain)
            }
            IconButton(
                onClick = {
                    vm.hangUp()
                    onClose()
                },
                modifier = Modifier.size(56.dp).clip(CircleShape).background(Danger)
            ) {
                Icon(Icons.Filled.CallEnd, contentDescription = "إنهاء", tint = Color.White)
            }
        }
    }
}

@Composable
fun IncomingCallScreen(vm: CallViewModel) {
    val inc = vm.incoming ?: return
    Box(
        Modifier.fillMaxSize().background(Color(0xFF0B0F14)),
        contentAlignment = Alignment.Center
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("مكالمة فيديو واردة", color = TextMain, fontSize = 15.sp)
            Text(inc.fromName, color = TextMain, fontSize = 26.sp, fontWeight = androidx.compose.ui.text.font.FontWeight.Bold)
            Text("لما تقبل، الكاميرا والمايك هيشتغلوا", color = Color(0xFF9AA4B2), fontSize = 13.sp)
            Row(
                Modifier.padding(top = 18.dp),
                horizontalArrangement = Arrangement.spacedBy(22.dp)
            ) {
                IconButton(
                    onClick = { vm.declineIncoming() },
                    modifier = Modifier.size(66.dp).clip(CircleShape),
                    colors = IconButtonDefaults.iconButtonColors(containerColor = Danger)
                ) { Icon(Icons.Filled.CallEnd, contentDescription = "رفض", tint = Color.White) }
                IconButton(
                    onClick = { vm.acceptIncoming() },
                    modifier = Modifier.size(66.dp).clip(CircleShape),
                    colors = IconButtonDefaults.iconButtonColors(containerColor = Color(0xFF2ED3B7))
                ) { Icon(Icons.Filled.Videocam, contentDescription = "قبول", tint = Color(0xFF06231E)) }
            }
        }
    }
}
