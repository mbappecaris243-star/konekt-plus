package com.konekt.plus

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import com.capacitorjs.plugins.pushnotifications.PushNotificationsPlugin
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/** Handles data-only FCM call invitations. Provider acceptance is not treated as device receipt. */
class KonektMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        super.onNewToken(token)
        PushNotificationsPlugin.onNewToken(token)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)
        val data = message.data
        if (data["kind"] != "call" || data["call_id"].isNullOrBlank()) {
            PushNotificationsPlugin.sendRemoteMessage(message)
            return
        }
        if (!isCurrentCall(data["ticket"].orEmpty(), "device_received")) {
            getSystemService(NotificationManager::class.java).cancel(data["call_id"]!!.hashCode())
            return
        }
        postIncomingCall(data)
        isCurrentCall(data["ticket"].orEmpty(), "ui_shown")
        KonektConnectionService.registerIncoming(this, data["call_id"]!!, data["ticket"].orEmpty(), data["caller_name"].orEmpty())
        PushNotificationsPlugin.sendRemoteMessage(message)
    }

    private fun isCurrentCall(ticket: String, phase: String): Boolean {
        if (ticket.isBlank() || BuildConfig.SUPABASE_URL.isBlank()) return false
        var connection: HttpURLConnection? = null
        return try {
            connection = (URL(BuildConfig.SUPABASE_URL.trimEnd('/') + "/functions/v1/native-call-status?platform=android&phase=" + phase).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 2200
                readTimeout = 2200
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
            }
            connection.outputStream.use { it.write(JSONObject().put("ticket", ticket).toString().toByteArray()) }
            connection.responseCode == 200 && JSONObject(connection.inputStream.bufferedReader().use { it.readText() }).optBoolean("valid", false)
        } catch (error: Exception) {
            android.util.Log.w("KonektCalls", "Call status could not be verified; incoming UI suppressed", error)
            false
        } finally { connection?.disconnect() }
    }

    private fun postIncomingCall(data: Map<String, String>) {
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channelId = "konekt_incoming_calls_v1"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(NotificationChannel(channelId, "Appels entrants", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Appels audio et vidéo Konekt+"
                setSound(android.provider.Settings.System.DEFAULT_RINGTONE_URI, null)
                enableVibration(true)
                lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
            })
        }
        val id = data["call_id"]!!.hashCode()
        val caller = data["caller_name"]?.take(80)?.ifBlank { "Konekt+" } ?: "Konekt+"
        fun action(action: String, request: Int): PendingIntent = PendingIntent.getActivity(
            this, request, Intent(this, MainActivity::class.java).apply {
                this.action = "com.konekt.plus.CALL_ACTION"
                putExtra("call_id", data["call_id"])
                putExtra("ticket", data["ticket"])
                putExtra("call_action", if (action == "com.konekt.plus.ACCEPT_CALL") "accept" else "decline")
                addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            }, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val openIntent = PendingIntent.getActivity(this, id, Intent(this, MainActivity::class.java).apply {
            action = "com.konekt.plus.CALL_ACTION"
            putExtra("call_id", data["call_id"])
            putExtra("ticket", data["ticket"])
            addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val callerPerson = Person.Builder().setName(caller).setImportant(true).build()
        val builder = NotificationCompat.Builder(this, channelId)
            .setSmallIcon(applicationInfo.icon)
            .setContentTitle(caller)
            .setContentText(if (data["call_type"] == "video") "Appel vidéo Konekt+" else "Appel vocal Konekt+")
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setFullScreenIntent(openIntent, true)
            .setContentIntent(openIntent)
            .addAction(0, "Refuser", action("com.konekt.plus.DECLINE_CALL", id xor 0x1100))
            .addAction(0, "Accepter", action("com.konekt.plus.ACCEPT_CALL", id xor 0x2200))
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            builder.setStyle(NotificationCompat.CallStyle.forIncomingCall(callerPerson, action("com.konekt.plus.DECLINE_CALL", id xor 0x1100), action("com.konekt.plus.ACCEPT_CALL", id xor 0x2200)))
        }
        manager.notify(id, builder.build())
    }
}
