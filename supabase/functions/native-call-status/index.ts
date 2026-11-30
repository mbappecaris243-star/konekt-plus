import { createClient } from 'npm:@supabase/supabase-js@2.49.4'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const encoder = new TextEncoder()
function decodeUrl(value: string) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')), c => c.charCodeAt(0))
}
function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } })
}

// Called by the native FCM service before showing an incoming call. Its signed ticket
// grants only a short-lived yes/no check for one recipient and one call.
Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (request.method !== 'POST') return json({ valid: false }, 405)
  try {
    const secret = Deno.env.get('NATIVE_CALL_TICKET_SECRET')?.trim()
    if (!secret) return json({ valid: false, code: 'ticket_service_unavailable' }, 503)
    const ticket = String((await request.json())?.ticket || '')
    const [payload, signature, extra] = ticket.split('.')
    if (!payload || !signature || extra) return json({ valid: false }, 401)
    const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
    if (!await crypto.subtle.verify('HMAC', key, decodeUrl(signature), encoder.encode(payload))) return json({ valid: false }, 401)
    const claims = JSON.parse(new TextDecoder().decode(decodeUrl(payload))) as { call_id?: string; recipient?: string; exp?: number }
    if (!claims.call_id || !claims.recipient || !claims.exp || claims.exp < Math.floor(Date.now() / 1000)) return json({ valid: false }, 200)
    const url = Deno.env.get('SUPABASE_URL')!
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } })
    const [{ data: session }, { data: participant }] = await Promise.all([
      admin.from('call_sessions').select('status').eq('id', claims.call_id).maybeSingle(),
      admin.from('call_session_participants').select('status').eq('call_id', claims.call_id).eq('user_id', claims.recipient).maybeSingle()
    ])
    const valid = session?.status === 'active' && participant?.status === 'invited'
    if (valid) {
      const hash = await crypto.subtle.digest('SHA-256', encoder.encode(ticket))
      const ticketHash = btoa(String.fromCharCode(...new Uint8Array(hash))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
      const requestUrl = new URL(request.url)
      const platform = requestUrl.searchParams.get('platform') === 'ios' ? 'ios' : 'android'
      const tokenType = platform === 'ios' ? 'apns_voip' : 'fcm'
      const eventType = requestUrl.searchParams.get('phase') === 'ui_shown' ? 'call_ui_shown' : 'device_received'
      const { error } = await admin.from('native_call_delivery_events').insert({ call_id: claims.call_id, recipient_id: claims.recipient, device_token_hash: ticketHash, platform, token_type: tokenType, event_type: eventType })
      if (error) console.error('Native call receipt audit write failed', error.code)
    }
    return json({ valid })
  } catch (error) {
    console.error('Native call status check failed', error instanceof Error ? error.message : 'status_error')
    return json({ valid: false, code: 'status_check_failed' }, 500)
  }
})
