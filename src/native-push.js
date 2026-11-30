import {Capacitor,registerPlugin} from '@capacitor/core'
import {PushNotifications} from '@capacitor/push-notifications'
import {supabase} from './data.js'

const pendingRegistrations=new Set()
let listenersReady=false
let callListenersReady=false
const NativeCalls=Capacitor.isNativePlatform()?registerPlugin('KonektCalls'):null
function deliverCallAction(detail){
  if(['accept','decline'].includes(detail?.action))window.__KONEKT_PENDING_NATIVE_CALL_ACTION=detail
  window.dispatchEvent(new CustomEvent('konekt-native-call-action',{detail:detail||{}}))
}

export function isNativeApp(){return Capacitor.isNativePlatform()}

async function setupCallListeners(){
  if(callListenersReady||!NativeCalls)return
  callListenersReady=true
  await NativeCalls.addListener('voipToken',async event=>{if(event?.token)await saveNativeToken(event.token,'apns_voip')})
  await NativeCalls.addListener('callAction',deliverCallAction)
}

export async function enableNativePush(){
  if(!isNativeApp())return false
  const permission=await PushNotifications.requestPermissions()
  if(permission.receive!=='granted')throw new Error('Autorise les notifications Konekt+ dans les réglages de ton téléphone.')
  if(!listenersReady){
    listenersReady=true
    await PushNotifications.addListener('registration',async({value:token})=>{
      try{
        const {data:{user},error}=await supabase.auth.getUser()
        if(error||!user)throw error||new Error('Reconnecte-toi pour enregistrer cet appareil.')
        const platform=Capacitor.getPlatform()
        const result=await supabase.rpc('register_native_push_device',{p_token:token,p_platform:platform,p_device_label:navigator.userAgent.slice(0,180),p_token_type:platform==='android'?'fcm':'apns'})
        if(result.error)throw result.error
        for(const resolve of pendingRegistrations)resolve(true)
        pendingRegistrations.clear()
      }catch(error){
        console.warn('Enregistrement push natif impossible',error)
        for(const reject of pendingRegistrations)reject(error)
        pendingRegistrations.clear()
      }
    })
    await PushNotifications.addListener('registrationError',error=>{
      console.warn('Enregistrement push natif refusé par la plateforme',error)
      for(const reject of pendingRegistrations)reject(new Error('Le service push du téléphone ne répond pas. Vérifie la configuration Android/iOS de Konekt+.'))
      pendingRegistrations.clear()
    })
    await PushNotifications.addListener('pushNotificationActionPerformed',action=>{
      window.dispatchEvent(new CustomEvent('konekt-native-push-open',{detail:action.notification.data||{}}))
    })
    await setupCallListeners()
  }
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{pendingRegistrations.delete(done);reject(new Error('Le téléphone n’a pas fourni de jeton push. Vérifie la configuration native Firebase/APNs.'))},20000)
    const done=value=>{clearTimeout(timer);resolve(value)}
    pendingRegistrations.add(done)
    PushNotifications.register().catch(error=>{clearTimeout(timer);pendingRegistrations.delete(done);reject(error)})
  })
  return true
}

async function saveNativeToken(token,tokenType){
  const {data:{user},error}=await supabase.auth.getUser()
  if(error||!user)throw error||new Error('Reconnecte-toi pour enregistrer cet appareil.')
  const result=await supabase.rpc('register_native_push_device',{p_token:token,p_platform:'ios',p_device_label:navigator.userAgent.slice(0,180),p_token_type:tokenType})
  if(result.error)throw result.error
}

export async function initializeNativePush(){
  if(!isNativeApp())return
  if(NativeCalls){
    try{
      await setupCallListeners()
      await NativeCalls.startVoipRegistration?.()
      const token=await NativeCalls.consumePendingVoipToken?.()
      if(token?.token)await saveNativeToken(token.token,'apns_voip')
      const pending=await NativeCalls.consumePendingAction?.()
      if(pending?.callId)deliverCallAction(pending)
    }catch(error){console.warn('Préparation des appels natifs iOS impossible',error)}
  }
  try{
    const permission=await PushNotifications.checkPermissions()
    if(permission.receive==='granted')await enableNativePush()
  }catch(error){console.warn('Synchronisation push native différée',error)}
}
