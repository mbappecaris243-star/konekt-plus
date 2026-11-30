package com.konekt.plus;

import com.getcapacitor.BridgeActivity;
import android.content.Intent;
import android.os.Bundle;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle state) {
        registerPlugin(KonektCallsPlugin.class);
        super.onCreate(state);
        KonektConnectionService.registerPhoneAccount(this);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        KonektCallsPlugin.storeAction(this, intent);
        if (bridge != null && intent.getStringExtra("call_id") != null) {
            try {
                JSONObject event = new JSONObject();
                event.put("callId", intent.getStringExtra("call_id"));
                event.put("ticket", intent.getStringExtra("ticket"));
                event.put("action", intent.getStringExtra("call_action") == null ? "open" : intent.getStringExtra("call_action"));
                bridge.triggerWindowJSEvent("konekt-native-call-action", event.toString());
            } catch (Exception ignored) { }
        }
    }
}
