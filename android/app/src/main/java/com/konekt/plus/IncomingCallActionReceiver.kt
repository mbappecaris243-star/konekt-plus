package com.konekt.plus

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.app.NotificationManager
import android.util.Log

/** Actions are handed to the authenticated app on launch; a signed backend action endpoint is still required. */
class IncomingCallActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val callId = intent.getStringExtra("call_id") ?: return
        val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return
        launch.action = "com.konekt.plus.CALL_ACTION"
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        launch.putExtra("call_id", callId)
        launch.putExtra("ticket", intent.getStringExtra("ticket"))
        launch.putExtra("call_action", if (intent.action == "com.konekt.plus.ACCEPT_CALL") "accept" else "decline")
        (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(callId.hashCode())
        try { context.startActivity(launch) } catch (error: Exception) { Log.w("KonektCalls", "Could not open app for call action", error) }
    }
}
