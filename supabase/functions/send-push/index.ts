import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import webpush from 'npm:web-push@3.6.7'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
class PushConfigurationError extends Error {
  code = 'vapid_config_invalid'
}
function readVapidSecret(name: 'VAPID_PUBLIC_KEY' | 'VAPID_PRIVATE_KEY', expectedLength: number) {
  const value = Deno.env.get(name)?.trim() || ''
  if (value.length !== expectedLength || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new PushConfigurationError(`${name} must be the ${expectedLength}-character URL-safe Base64 key from the generated VAPID pair.`)
  }
  return value
}
function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}
const b64url = (value: Uint8Array) => btoa(String.fromCharCode(...value)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
const utf8 = new TextEncoder()
function pemBytes(pem: string) {
  const clean = pem.replace(/-----BEGIN [^-]+-----|-----END [^-]+-----|\s/g, '')
  return Uint8Array.from(atob(clean), c => c.charCodeAt(0))
}
async function signJwt(header: Record<string, unknown>, claims: Record<string, unknown>, key: CryptoKey, algorithm: 'RSASSA-PKCS1-v1_5' | 'ECDSA') {
  const input = `${b64url(utf8.encode(JSON.stringify(header)))}.${b64url(utf8.encode(JSON.stringify(claims)))}`
  const signature = await crypto.subtle.sign(algorithm === 'ECDSA' ? { name: 'ECDSA', hash: 'SHA-256' } : 'RSASSA-PKCS1-v1_5', key, utf8.encode(input))
  return `${input}.${b64url(new Uint8Array(signature))}`
}
async function createCallTicket(callId: string, recipient: string) {
  const secret = Deno.env.get('NATIVE_CALL_TICKET_SECRET')?.trim()
  if (!secret) throw new Error('NATIVE_CALL_TICKET_SECRET is not configured')
  const statusUrl = `${Deno.env.get('SUPABASE_URL')?.replace(/\/$/, '')}/functions/v1/native-call-status`
  const payload = b64url(utf8.encode(JSON.stringify({ call_id: callId, recipient, exp: Math.floor(Date.now() / 1000) + 90, status_url: statusUrl })))
  const key = await crypto.subtle.importKey('raw', utf8.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const signature = await crypto.subtle.sign('HMAC', key, utf8.encode(payload))
  return `${payload}.${b64url(new Uint8Array(signature))}`
}
async function firebaseAccessToken(account: Record<string, string>) {
  const key = await crypto.subtle.importKey('pkcs8', pemBytes(account.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const now = Math.floor(Date.now() / 1000)
  const assertion = await signJwt({ alg: 'RS256', typ: 'JWT' }, { iss: account.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }, key, 'RSASSA-PKCS1-v1_5')
  const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) })
  const value = await response.json()
  if (!response.ok || !value.access_token) throw new Error(`fcm_oauth_${response.status}`)
  return value.access_token as string
}
async function sendNativeCalls(admin: ReturnType<typeof createClient>, recipients: string[], callId: string, title: string, kind: string) {
  const { data: devices, error } = await admin.from('native_push_devices').select('token,user_id,platform,token_type').in('user_id', recipients).in('token_type', ['fcm', 'apns_voip'])
  if (error) throw error
  if (!devices?.length) return { accepted: 0, rejected: 0, stale_removed: 0 }
  const serviceJson = Deno.env.get('FIREBASE_SERVICE_ACCOUNT_JSON')?.trim()
  const apnsKey = Deno.env.get('APNS_AUTH_KEY_P8')?.trim()
  const apnsKeyId = Deno.env.get('APNS_KEY_ID')?.trim()
  const apnsTeamId = Deno.env.get('APNS_TEAM_ID')?.trim()
  const bundleId = (Deno.env.get('APNS_BUNDLE_ID') || 'com.konekt.plus').trim()
  const apnsHost = Deno.env.get('APNS_ENV')?.trim() === 'development' ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com'
  let fcmToken = ''
  let apnsBearer = ''
  if (devices.some((d: { token_type: string }) => d.token_type === 'fcm') && serviceJson) {
    try { fcmToken = await firebaseAccessToken(JSON.parse(serviceJson)) }
    catch (e) { console.error('FCM credentials invalid', e instanceof Error ? e.message : 'credential_error') }
  }
  if (devices.some((d: { token_type: string }) => d.token_type === 'apns_voip') && apnsKey && apnsKeyId && apnsTeamId) {
    try {
      const key = await crypto.subtle.importKey('pkcs8', pemBytes(apnsKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
      const now = Math.floor(Date.now() / 1000)
      apnsBearer = await signJwt({ alg: 'ES256', kid: apnsKeyId }, { iss: apnsTeamId, iat: now }, key, 'ECDSA')
    } catch (e) { console.error('APNs credentials invalid', e instanceof Error ? e.message : 'credential_error') }
  }
  const { data: profile } = await admin.from('profiles').select('display_name,handle').eq('id', (await admin.from('call_sessions').select('host_id').eq('id', callId).maybeSingle()).data?.host_id || '').maybeSingle()
  const caller = String(profile?.display_name || profile?.handle || title || 'Konekt+').slice(0, 80)
  let accepted = 0, rejected = 0, staleRemoved = 0
  for (const device of devices as Array<{ token: string; user_id: string; platform: string; token_type: string }>) {
    let response: Response | null = null
    let providerCode = 'credentials_missing'
    try {
      const ticket = await createCallTicket(callId, device.user_id)
      if (device.token_type === 'fcm' && fcmToken && serviceJson) {
        const account = JSON.parse(serviceJson)
        response = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.project_id)}/messages:send`, {
          method: 'POST', headers: { authorization: `Bearer ${fcmToken}`, 'content-type': 'application/json' },
          body: JSON.stringify({ message: { token: device.token, data: { kind: 'call', call_id: callId, ticket, caller_name: caller, call_type: kind }, android: { priority: 'HIGH', ttl: '90s' } } })
        })
      } else if (device.token_type === 'apns_voip' && apnsBearer) {
        response = await fetch(`${apnsHost}/3/device/${device.token}`, {
          method: 'POST', headers: { authorization: `bearer ${apnsBearer}`, 'apns-topic': `${bundleId}.voip`, 'apns-push-type': 'voip', 'apns-priority': '10', 'apns-expiration': String(Math.floor(Date.now() / 1000) + 90), 'content-type': 'application/json' },
          body: JSON.stringify({ aps: { 'content-available': 1 }, kind: 'call', call_id: callId, ticket, caller_name: caller, call_type: kind })
        })
      }
      if (!response) { rejected++; providerCode = 'provider_credentials_missing' }
      else if (response.ok) { accepted++; providerCode = `http_${response.status}` }
      else {
        const body = await response.text()
        providerCode = `http_${response.status}:${body.slice(0, 140)}`
        rejected++
        if (device.token_type === 'fcm' && /UNREGISTERED|registration-token-not-registered/i.test(body) || response.status === 410 || /Unregistered|BadDeviceToken/i.test(body)) {
          const { error: deleteError } = await admin.from('native_push_devices').delete().eq('token', device.token)
          if (!deleteError) staleRemoved++
        }
      }
    } catch (e) { rejected++; providerCode = e instanceof Error ? e.message.slice(0, 140) : 'provider_error' }
    const hash = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(device.token))))
    await admin.from('native_call_delivery_events').insert({ call_id: callId, recipient_id: device.user_id, device_token_hash: hash, platform: device.platform, token_type: device.token_type, event_type: response?.ok ? 'provider_accepted' : 'provider_rejected', provider_code: providerCode })
  }
  return { accepted, rejected, stale_removed: staleRemoved }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: cors })
  try {
    const url = Deno.env.get('SUPABASE_URL')!
    const anon = Deno.env.get('SUPABASE_ANON_KEY')!
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const publicKeyRaw = Deno.env.get('VAPID_PUBLIC_KEY')?.trim() || ''
    const privateKeyRaw = Deno.env.get('VAPID_PRIVATE_KEY')?.trim() || ''
    if (!url || !anon || !service) throw new Error('Supabase service configuration is missing')
    const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
    if (!token) return new Response('Unauthorized', { status: 401, headers: cors })
    const authClient = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } })
    const { data: { user }, error: authError } = await authClient.auth.getUser(token)
    if (authError || !user) return new Response('Unauthorized', { status: 401, headers: cors })

    const input = await request.json()
    const roomId = typeof input.room_id === 'string' ? input.room_id : ''
    const kind = input.kind === 'call' ? 'call' : input.kind === 'message' ? 'message' : null
    const title = typeof input.title === 'string' ? input.title.slice(0, 100) : ''
    const body = typeof input.body === 'string' ? input.body.slice(0, 220) : ''
    const callId = typeof input.call_id === 'string' ? input.call_id : null
    const targetUserId = typeof input.target_user_id === 'string' ? input.target_user_id : null
    if (!roomId || !kind || !title || !body) return new Response('Invalid notification', { status: 400, headers: cors })

    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } })
    let recipients: string[] = []
    if (callId) {
      const { data: session, error: sessionError } = await admin.from('call_sessions').select('conversation_id,status').eq('id', callId).single()
      if (sessionError || session?.conversation_id !== roomId || session.status !== 'active') return new Response('Forbidden', { status: 403, headers: cors })
      const { data: participants, error: participantError } = await admin.from('call_session_participants').select('user_id,invited_by,status').eq('call_id', callId)
      if (participantError) throw participantError
      const caller = (participants || []).find((row: { user_id: string, status: string }) => row.user_id === user.id && row.status === 'joined')
      if (!caller) return new Response('Forbidden', { status: 403, headers: cors })
      const pending = (participants || []).filter((row: { user_id: string, invited_by: string, status: string }) => row.status === 'invited' && row.user_id !== user.id && (!targetUserId || row.user_id === targetUserId) && (!targetUserId || row.invited_by === user.id))
      recipients = pending.map((row: { user_id: string }) => row.user_id)
    } else {
      const { data: membership, error: membershipError } = await admin.from('members').select('user_id').eq('conversation_id', roomId)
      if (membershipError) throw membershipError
      const memberIds = (membership || []).map((row: { user_id: string }) => row.user_id)
      if (!memberIds.includes(user.id)) return new Response('Forbidden', { status: 403, headers: cors })
      recipients = memberIds.filter((id: string) => id !== user.id)
      if (kind === 'message' && recipients.length) {
        const { data: profiles, error: profileError } = await admin.from('profiles').select('id,preferences').in('id', recipients)
        if (profileError) throw profileError
        const now = Date.now()
        const mutedUsers = new Set((profiles || []).filter((profile: { id: string, preferences?: Record<string, unknown> }) => {
          const options = (profile.preferences?.roomOptions || {}) as Record<string, { muteUntil?: string | null }>
          const until = options[roomId]?.muteUntil
          return until === 'forever' || (typeof until === 'string' && Number.isFinite(Date.parse(until)) && Date.parse(until) > now)
        }).map((profile: { id: string }) => profile.id))
        recipients = recipients.filter(id => !mutedUsers.has(id))
      }
    }
    if (!recipients.length) return jsonResponse({ sent: 0, registered: 0, registered_users: 0, recipients: 0, stale_removed: 0, push_error: null })
    const { data: subscriptions, error: subscriptionError } = await admin.from('push_subscriptions').select('user_id,endpoint,subscription').in('user_id', recipients)
    if (subscriptionError) throw subscriptionError
    const registeredUsers = new Set((subscriptions || []).map((row: { user_id: string }) => row.user_id)).size

    let native = { accepted: 0, rejected: 0, stale_removed: 0 }
    if (kind === 'call' && callId) native = await sendNativeCalls(admin, recipients, callId, title, String((await admin.from('call_sessions').select('kind').eq('id', callId).maybeSingle()).data?.kind || 'voice'))
    let vapidReady = false
    let vapidInvalid = false
    if (publicKeyRaw && privateKeyRaw) {
      try {
        const publicKey = readVapidSecret('VAPID_PUBLIC_KEY', 87)
        const privateKey = readVapidSecret('VAPID_PRIVATE_KEY', 43)
        webpush.setVapidDetails('mailto:support@konekt.plus', publicKey, privateKey)
        vapidReady = true
      } catch {
        vapidInvalid = true
        console.error('Web Push VAPID configuration is invalid; native delivery continues')
      }
    }
    const payload = JSON.stringify({ kind, title, body, room_id: roomId })
    let staleRemoved = 0
    let vapidRejected = false
    let providerRejected = false
    const outcomes = vapidReady ? await Promise.all((subscriptions || []).map(async (row: { endpoint: string, subscription: unknown }) => {
      try { await webpush.sendNotification(row.subscription as Parameters<typeof webpush.sendNotification>[0], payload, { TTL: kind === 'call' ? 90 : 3600, urgency: kind === 'call' ? 'high' : 'normal' }); return { sent: true } }
      catch (error) {
        const status = (error as { statusCode?: number }).statusCode
        if (status === 404 || status === 410) {
          const { error: cleanupError } = await admin.from('push_subscriptions').delete().eq('endpoint', row.endpoint)
          if (cleanupError) console.error('Expired push subscription cleanup failed', cleanupError.code || 'database_error')
          else staleRemoved++
          return { sent: false, status, stale: !cleanupError }
        }
        if (status === 401 || status === 403) vapidRejected = true
        if (status === 400) providerRejected = true
        console.warn('Push provider rejected delivery; subscription retained for diagnosis', status || 'network_error')
        return { sent: false, status }
      }
    })) : []
    const webPushMisconfigured = (subscriptions || []).length > 0 && !vapidReady
    return jsonResponse({
      sent: outcomes.filter(outcome => outcome.sent).length + native.accepted,
      registered: (subscriptions || []).length,
      registered_users: registeredUsers,
      recipients: recipients.length,
      stale_removed: staleRemoved + native.stale_removed,
      native_accepted: native.accepted,
      native_rejected: native.rejected,
      push_error: vapidInvalid || webPushMisconfigured ? 'vapid_config_invalid' : vapidRejected ? 'vapid_provider_rejected' : providerRejected ? 'provider_rejected' : null,
    })
  } catch (error) {
    const raw = error as { code?: string, message?: string }
    const code = error instanceof PushConfigurationError ? error.code : raw?.code === '42501' ? 'database_permission_denied' : 'send_push_failed'
    const message = error instanceof Error ? error.message : 'Unexpected push delivery failure.'
    console.error('send-push failed', code, message)
    return jsonResponse({ code, message }, code === 'vapid_config_invalid' ? 503 : 500)
  }
})
