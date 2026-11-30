import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  const authHeader = request.headers.get('Authorization')
  if (!authHeader) return Response.json({ error: 'Authentication required' }, { status: 401 })
  const url = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } })
  const { data: isAdmin, error: authError } = await userClient.rpc('is_platform_admin')
  if (authError || isAdmin !== true) return Response.json({ error: 'Admin access required' }, { status: 403 })
  const apiKey = Deno.env.get('RESEND_API_KEY')
  const from = Deno.env.get('ALERT_FROM_EMAIL')
  if (!apiKey || !from) return Response.json({ error: 'Email provider secrets are not configured' }, { status: 503 })
  let payload: { incident_id?: string }
  try { payload = await request.json() } catch { return Response.json({ error: 'Invalid JSON' }, { status: 400 }) }
  if (!payload.incident_id) return Response.json({ error: 'incident_id is required' }, { status: 400 })
  const adminClient = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const [{ data: incident, error: incidentError }, { data: admins, error: adminsError }] = await Promise.all([
    adminClient.from('system_incidents').select('component,details,created_at').eq('id', payload.incident_id).eq('status', 'open').maybeSingle(),
    adminClient.from('platform_admins').select('alert_email').not('alert_email', 'is', null),
  ])
  if (incidentError || adminsError) return Response.json({ error: 'Unable to load incident or recipients' }, { status: 500 })
  if (!incident) return Response.json({ skipped: true, reason: 'Incident is not open' })
  const recipients = [...new Set((admins || []).map(row => row.alert_email?.trim()).filter(Boolean))]
  if (!recipients.length) return Response.json({ error: 'No administrator alert email is configured' }, { status: 409 })
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: recipients, subject: `Konekt+ — panne détectée : ${incident.component}`,
      text: `Une panne a été détectée sur Konekt+.\n\nService : ${incident.component}\nDétail : ${incident.details}\nDétectée le : ${incident.created_at}\n\nOuvre le centre de gestion pour suivre l'incident.` }),
  })
  if (!response.ok) return Response.json({ error: 'Email provider rejected the alert' }, { status: 502 })
  return Response.json({ sent: true, recipients: recipients.length })
})
