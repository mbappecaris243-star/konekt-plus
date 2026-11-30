package com.konekt.plus

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.telecom.Connection
import android.telecom.ConnectionRequest
import android.telecom.ConnectionService
import android.telecom.DisconnectCause
import android.telecom.PhoneAccount
import android.telecom.PhoneAccountHandle
import android.telecom.TelecomManager

class KonektConnectionService : ConnectionService() {
    override fun onCreateIncomingConnection(accountHandle: PhoneAccountHandle, request: ConnectionRequest): Connection {
        val extras = request.extras ?: Bundle.EMPTY
        val callId = extras.getString("call_id") ?: return Connection.createFailedConnection(DisconnectCause(DisconnectCause.ERROR))
        return KonektConnection(this, callId, extras.getString("ticket").orEmpty(), extras.getString("caller_name").orEmpty()).apply {
            setAddress(Uri.parse("konekt:$callId"), TelecomManager.PRESENTATION_ALLOWED)
            callerDisplayName = extras.getString("caller_name") ?: "Konekt+"
            setAudioModeIsVoip(true)
            setRinging()
        }
    }

    companion object {
        fun registerPhoneAccount(context: Context) {
            if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.O) return
            val telecom = context.getSystemService(TelecomManager::class.java) ?: return
            val handle = PhoneAccountHandle(ComponentName(context, KonektConnectionService::class.java), "konekt-plus")
            val account = PhoneAccount.builder(handle, "Konekt+ appels")
                .setCapabilities(PhoneAccount.CAPABILITY_SELF_MANAGED)
                .setSupportedUriSchemes(listOf("konekt"))
                .build()
            telecom.registerPhoneAccount(account)
        }

        fun registerIncoming(context: Context, callId: String, ticket: String, caller: String) {
            if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.O) return
            val telecom = context.getSystemService(TelecomManager::class.java) ?: return
            val handle = PhoneAccountHandle(ComponentName(context, KonektConnectionService::class.java), "konekt-plus")
            val extras = Bundle().apply {
                putParcelable(TelecomManager.EXTRA_INCOMING_CALL_ADDRESS, Uri.parse("konekt:$callId"))
                putString("call_id", callId)
                putString("ticket", ticket)
                putString("caller_name", caller)
            }
            try { telecom.addNewIncomingCall(handle, extras) } catch (error: SecurityException) {
                android.util.Log.w("KonektCalls", "Telecom self-managed incoming call unavailable", error)
            }
        }
    }
}

private class KonektConnection(private val appContext: Context, private val callId: String, private val ticket: String, caller: String) : Connection() {
    init {
        setCallerDisplayName(caller.ifBlank { "Konekt+" }, TelecomManager.PRESENTATION_ALLOWED)
        connectionProperties = PROPERTY_SELF_MANAGED
        connectionCapabilities = CAPABILITY_MUTE or CAPABILITY_SUPPORT_HOLD
    }
    override fun onAnswer() = answer(false)
    override fun onAnswer(videoState: Int) = answer(videoState != 0)
    private fun answer(video: Boolean) {
        val action = Intent("com.konekt.plus.ACCEPT_CALL").setClass(appContext, IncomingCallActionReceiver::class.java)
            .putExtra("call_id", callId).putExtra("ticket", ticket).putExtra("call_action", "accept").putExtra("call_video", video)
        appContext.sendBroadcast(action)
        setActive()
    }
    override fun onReject() {
        appContext.sendBroadcast(Intent("com.konekt.plus.DECLINE_CALL").setClass(appContext, IncomingCallActionReceiver::class.java).putExtra("call_id", callId).putExtra("ticket", ticket).putExtra("call_action", "decline"))
        setDisconnected(DisconnectCause(DisconnectCause.REJECTED)); destroy()
    }
    override fun onDisconnect() {
        setDisconnected(DisconnectCause(DisconnectCause.LOCAL)); destroy()
    }
}
