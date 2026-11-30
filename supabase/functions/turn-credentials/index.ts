import { createClient } from 'npm:@supabase/supabase-js@2.49.4'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (body: unknown, status=200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

Deno.serve(async request => {
  if(request.method==='OPTIONS')return new Response('ok',{headers:cors})
  if(request.method!=='POST')return json({error:'method_not_allowed'},405)
  try{
    const url=Deno.env.get('SUPABASE_URL')
    const anon=Deno.env.get('SUPABASE_ANON_KEY')
    const token=request.headers.get('Authorization')?.replace(/^Bearer\s+/i,'')
    if(!url||!anon||!token)return json({error:'unauthorized'},401)
    const authClient=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}})
    const {data:{user},error}=await authClient.auth.getUser(token)
    if(error||!user)return json({error:'unauthorized'},401)

    // Metered credential-scoped API keys are kept server-side here. Coturn REST
    // remains available for self-hosted relays using a shared auth secret.
    const meteredApp=Deno.env.get('METERED_APP_NAME')||''
    const meteredKey=Deno.env.get('METERED_TURN_API_KEY')||''
    if(meteredApp&&meteredKey){
      if(!/^[a-z0-9-]+$/i.test(meteredApp))return json({error:'invalid_metered_app'},500)
      const response=await fetch(`https://${meteredApp}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(meteredKey)}`,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(8000)})
      if(!response.ok)return json({error:'turn_provider_unavailable'},502)
      const result=await response.json()
      if(!Array.isArray(result)||!result.length||result.some((server: any)=>!server||!(typeof server.urls==='string'||Array.isArray(server.urls))||!String(Array.isArray(server.urls)?server.urls.join(' '):server.urls).match(/\b(turn|stun):/i)))return json({error:'invalid_turn_response'},502)
      return json({configured:true,ice_servers:result})
    }

    const urls=(Deno.env.get('TURN_URLS')||'').split(',').map(value=>value.trim()).filter(Boolean)
    const sharedSecret=Deno.env.get('TURN_SHARED_SECRET')||''
    if(!urls.length||!sharedSecret)return json({configured:false,ice_servers:[]})
    if(urls.some(value=>!/^turns?:/i.test(value)))return json({error:'invalid_turn_urls'},500)

    const ttlValue=Number(Deno.env.get('TURN_TTL_SECONDS')||3600)
    const ttl=Math.max(300,Math.min(86400,Number.isFinite(ttlValue)?Math.floor(ttlValue):3600))
    const expiresAt=Math.floor(Date.now()/1000)+ttl
    const username=expiresAt+':'+user.id
    const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(sharedSecret),{name:'HMAC',hash:'SHA-1'},false,['sign'])
    const signature=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(username))
    const credential=btoa(String.fromCharCode(...new Uint8Array(signature)))
    return json({configured:true,expires_at:expiresAt,ice_servers:[{urls,username,credential,credentialType:'password'}]})
  }catch(error){
    console.error('turn-credentials failed',error)
    return json({error:'turn_credentials_unavailable'},500)
  }
})
