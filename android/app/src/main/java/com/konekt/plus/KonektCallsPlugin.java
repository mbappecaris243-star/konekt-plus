package com.konekt.plus;

import android.content.Context;
import android.content.Intent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "KonektCalls")
public class KonektCallsPlugin extends Plugin {
    private static final String PREFS = "konekt_native_call";

    @PluginMethod
    public void consumePendingAction(PluginCall call) {
        var prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String callId = prefs.getString("call_id", null);
        if (callId == null) { call.resolve(new JSObject()); return; }
        JSObject result = new JSObject();
        result.put("callId", callId);
        result.put("ticket", prefs.getString("ticket", ""));
        result.put("action", prefs.getString("action", "open"));
        prefs.edit().clear().apply();
        call.resolve(result);
    }

    static void storeAction(Context context, Intent intent) {
        String callId = intent.getStringExtra("call_id");
        if (callId == null || callId.isBlank()) return;
        String action = intent.getStringExtra("call_action");
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("call_id", callId)
            .putString("ticket", intent.getStringExtra("ticket"))
            .putString("action", action == null ? "open" : action)
            .apply();
    }
}
