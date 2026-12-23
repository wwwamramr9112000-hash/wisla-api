package com.wisla.app.push

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.wisla.app.AppGraph
import com.wisla.app.MainActivity
import com.wisla.app.R
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/** قناة الإشعارات وعرضها. */
object PushNotifications {
    const val CHANNEL_ID = "wisla_default"

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val mgr = context.getSystemService(NotificationManager::class.java) ?: return
            if (mgr.getNotificationChannel(CHANNEL_ID) == null) {
                mgr.createNotificationChannel(
                    NotificationChannel(CHANNEL_ID, "إشعارات وصلة", NotificationManager.IMPORTANCE_HIGH).apply {
                        description = "رسايل ومتابعين ومكالمات"
                    }
                )
            }
        }
    }

    fun show(context: Context, title: String, body: String, tag: String?) {
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return
        ensureChannel(context)
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pending = PendingIntent.getActivity(
            context, 0, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(pending)
            .build()
        runCatching {
            NotificationManagerCompat.from(context)
                .notify(tag ?: System.currentTimeMillis().toString(), 1001, notification)
        }
    }
}

/** تسجيل توكن FCM على السيرفر، واحترام مفتاح الإشعارات في الإعدادات. */
object PushRegistrar {
    @Volatile
    private var lastToken: String? = null

    fun onToken(context: Context, token: String) {
        lastToken = token
        val session = runCatching { AppGraph.session }.getOrNull() ?: return
        if (session.token == null || !session.pushEnabled) return
        CoroutineScope(Dispatchers.IO).launch {
            runCatching { AppGraph.api.registerPush(token) }
        }
    }

    fun ensureRegistered(context: Context) {
        val session = runCatching { AppGraph.session }.getOrNull() ?: return
        if (session.token == null) return
        if (!session.pushEnabled) {
            disable(context)
            return
        }
        runCatching {
            FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
                if (!task.isSuccessful) return@addOnCompleteListener
                val token = task.result
                if (token.isNullOrBlank()) return@addOnCompleteListener
                onToken(context, token)
            }
        }
    }

    fun disable(context: Context) {
        runCatching { AppGraph.session }.getOrNull() ?: return
        val token = lastToken
        CoroutineScope(Dispatchers.IO).launch {
            runCatching { AppGraph.api.unregisterPush(token) }
        }
    }
}

class PushService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        PushRegistrar.onToken(applicationContext, token)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        val title = message.notification?.title ?: message.data["title"] ?: "وصلة"
        val body = message.notification?.body ?: message.data["body"] ?: ""
        PushNotifications.show(
            applicationContext,
            title,
            body,
            message.data["conversationId"] ?: message.data["callId"]
        )
    }
}
