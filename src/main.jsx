import React, {Component,useEffect, useRef, useState} from 'react'
import {createRoot} from 'react-dom/client'
import {createPortal} from 'react-dom'
import {Activity, ArrowDownToLine, Settings, UserRound, UsersRound, CalendarDays, Check, CheckCheck, ChevronLeft, ChevronRight, CircleHelp, ClipboardList, Coins, Copy, Ellipsis, Eye, Fingerprint, Forward, Heart, ImagePlus, LogOut, MessageCircle, Mic, MicOff, Paperclip, Phone, PhoneMissed, PhoneOff, Pin, Plus, Search, Send, ShieldCheck, Star, Trash2, Video, VideoOff, Wallet, Wifi, WifiOff, X} from 'lucide-react'
import {demoMode,demoUser,hydrateDemoStories,labels,lock,messageTime,newId,packs,read,saveDemoStoryMedia,sendRemote,snapshot,supabase,unwrap,uploadFile,write} from './data'
import {balance,enqueue,settleDemo} from './credits.js'
import {Appearance,Directory,Face,Lounge,appThemes,applicationWallpaper,colors,defaults,display,samples} from './social.jsx'
import './style.css'
import './diagnostics.js'
import './glass.css'
import './world.css'
import {AvatarEditor,avatarDefault,isColor} from './avatar.jsx'
import {AmbiencePlayer,focusAmbience} from './ambience.jsx'
import {callRingtones,notificationSounds,playNotificationSound} from './notification-sounds.js'
import {CallInviteInbox,CallManager,VoiceCallLauncher} from './calls.jsx'
import {enableNativePush,initializeNativePush,isNativeApp} from './native-push.js'

const insufficient = 'Crédits insuffisants. Rechargez votre compte pour continuer à discuter hors ligne.'
const errors = { unknown_handle:'Vérifiez les identifiants des participants.', task_unavailable:'Cette tâche est indisponible.' }
const errorText = error => /stories_check1|stories_story_content_check/i.test(error?.message||'') ? 'La base Supabase doit être mise à jour pour accepter les médias de statut. Applique la dernière migration SQL puis réessaie.' : /signal timed out|timed out|timeout/i.test(error?.message||'') ? 'La connexion au serveur prend trop de temps. Vérifie Internet et réessaie.' : error instanceof TypeError && /fetch/i.test(error.message||'') ? 'Impossible de joindre le serveur. Vérifie ta connexion Internet et réessaie.' : errors[error?.message] || error?.message || 'L’opération a échoué.'
const currency = new Intl.NumberFormat('fr-FR')
const day = new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'short',year:'numeric'})
const roomColors = ['mint','purple','blue','amber']
async function hydrateRemoteStories(rows){
  const result=await supabase.rpc('story_view_counts'),counts=new Map((result.error?[]:result.data||[]).map(row=>[row.story_id,Number(row.views)||0]))
  const stateResult=rows.length?await supabase.rpc('story_interaction_state',{target_stories:rows.map(row=>row.id)}):{data:[],error:null}
  const states=new Map((stateResult.error?[]:stateResult.data||[]).map(row=>[row.story_id,row]))
  return Promise.all(rows.map(async row=>{let media_url=row.media_url;if(row.media_path){const signed=unwrap(await supabase.storage.from('story-files').createSignedUrl(row.media_path,3600));media_url=signed.signedUrl}const state=states.get(row.id);return {...row,media_url,view_count:counts.get(row.id)||0,viewed_by_me:state?.viewed_by_me||false,liked_by_me:state?.liked_by_me||false}}))
}
const STORY_MAX_BYTES=48*1024*1024
const STORY_STYLE_FILTER={midnight:'none',sunset:'saturate(1.18) sepia(.12)',lagoon:'saturate(1.08) hue-rotate(12deg)',rose:'saturate(1.12) sepia(.08) hue-rotate(-12deg)',paper:'grayscale(.82) contrast(1.08)'}
async function optimizeStoryImage(file,styleKey='midnight'){
  if(file.size<=STORY_MAX_BYTES&&styleKey==='midnight')return file
  if(!('createImageBitmap'in window))throw new Error('Cette photo ne peut pas être optimisée sur ce navigateur. Choisis une image plus légère.')
  let bitmap
  try{bitmap=await createImageBitmap(file)}catch{throw new Error('Cette photo n’est pas lisible ici. Convertis-la en JPG ou PNG puis réessaie.')}
  try{
    const maxSide=1920,scale=Math.min(1,maxSide/Math.max(bitmap.width,bitmap.height));let width=Math.max(1,Math.round(bitmap.width*scale)),height=Math.max(1,Math.round(bitmap.height*scale))
    for(let attempt=0;attempt<5;attempt++){
      const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height
      const ctx=canvas.getContext('2d',{alpha:true});if(!ctx)throw new Error('Optimisation photo indisponible sur cet appareil.')
      ctx.filter=STORY_STYLE_FILTER[styleKey]||'none';ctx.drawImage(bitmap,0,0,width,height)
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',Math.max(.58,.9-attempt*.08)))
      if(blob&&blob.size<=STORY_MAX_BYTES)return new File([blob],file.name.replace(/\.[^.]+$/,'')+'.webp',{type:'image/webp',lastModified:Date.now()})
      width=Math.max(1,Math.round(width*.82));height=Math.max(1,Math.round(height*.82))
    }
    throw new Error('La photo reste trop volumineuse après optimisation. Choisis une image plus légère.')
  }finally{bitmap.close?.()}
}

function Root() {
  const [user,setUser] = useState(demoMode ? demoUser : undefined)
  const [authError,setAuthError] = useState('')
  const notificationContext=useRef(null)
  useEffect(()=>{
    const unlock=()=>{try{const AudioContext=window.AudioContext||window.webkitAudioContext;if(!AudioContext)return;if(!notificationContext.current||notificationContext.current.state==='closed')notificationContext.current=new AudioContext();if(notificationContext.current.state==='suspended')notificationContext.current.resume().catch(()=>{})}catch{}}
    window.addEventListener('pointerdown',unlock);window.addEventListener('keydown',unlock)
    return()=>{window.removeEventListener('pointerdown',unlock);window.removeEventListener('keydown',unlock);notificationContext.current?.close?.();notificationContext.current=null}
  },[])
  useEffect(() => {
    if (demoMode) return
    const cachedAccount = 'konekt-plus:last-account'
    const {data:{subscription}} = supabase.auth.onAuthStateChange((event,session) => {
      if (session?.user) {
        const {id,email} = session.user
        localStorage.setItem(cachedAccount,JSON.stringify({id,email}))
        setUser(session.user)
      } else if (event === 'INITIAL_SESSION' && !navigator.onLine) {
        setUser(JSON.parse(localStorage.getItem(cachedAccount) || 'null'))
      } else {
        localStorage.removeItem(cachedAccount)
        setUser(null)
      }
    })
    supabase.auth.getSession().then(({error}) => {
      if (error && navigator.onLine) setAuthError(errorText(error))
    }).catch(error => { setAuthError(errorText(error)) })
    return () => subscription.unsubscribe()
  },[])
  useEffect(()=>{
    if(!user||demoMode||!isNativeApp())return
    initializeNativePush().catch(error=>console.warn('Initialisation push native différée',error))
  },[user?.id])
  if (user === undefined) return <div className="auth"><Logo/><p>Chargement de votre espace…</p></div>
  return user ? <Chat key={user.id} user={user} notificationAudio={notificationContext}/> : <Auth initialError={authError}/>
}
function InstallButton(){
  const [deferred,setDeferred]=useState(null),[guide,setGuide]=useState(false),[installed,setInstalled]=useState(()=>window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone===true)
  const appleMobile=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
  useEffect(()=>{
    const before=event=>{event.preventDefault();setDeferred(event)}
    const done=()=>{setInstalled(true);setDeferred(null);setGuide(false)}
    window.addEventListener('beforeinstallprompt',before);window.addEventListener('appinstalled',done)
    return()=>{window.removeEventListener('beforeinstallprompt',before);window.removeEventListener('appinstalled',done)}
  },[])
  async function install(){
    if(!deferred){setGuide(true);return}
    try{await deferred.prompt();const choice=await deferred.userChoice;if(choice?.outcome==='accepted')setInstalled(true)}catch{setGuide(true)}finally{setDeferred(null)}
  }
  if(installed)return null
  return <><button type="button" className="install-app-button" title="Installer Konekt+ sur cet appareil" aria-label="Installer Konekt+ sur cet appareil" onClick={install}><ArrowDownToLine size={16}/><span>Installer l’application</span></button>{guide&&createPortal(<div className="install-help" role="presentation" onClick={event=>{if(event.target===event.currentTarget)setGuide(false)}}><section role="dialog" aria-modal="true" aria-labelledby="install-help-title"><button className="icon install-help-close" aria-label="Fermer" onClick={()=>setGuide(false)}><X size={18}/></button><Logo/><h2 id="install-help-title">Emporte Konekt+ avec toi</h2>{appleMobile?<><p>Dans Safari sur iPhone ou iPad, touche <strong>Partager</strong>, puis <strong>Sur l’écran d’accueil</strong> et <strong>Ajouter</strong>.</p><small>Dans un autre navigateur iOS, cherche aussi « Ajouter à l’écran d’accueil » dans son menu de partage. Le nom et la disponibilité varient selon le navigateur et la version d’iOS.</small></>:<><p>Dans le menu du navigateur, cherche <strong>Installer Konekt+</strong> ou <strong>Ajouter à l’écran d’accueil</strong>. Le nom dépend du navigateur.</p><small>Si cette option n’existe pas dans ton navigateur, Konekt+ reste accessible depuis cet onglet. L’installation n’est pas proposée par tous les navigateurs.</small></>}<button className="primary" onClick={()=>setGuide(false)}>Compris</button></section></div>,document.body)}</>
}
function Logo() {
  return <div className="logo"><img className="logo-mark-image" src="/konekt-logo-192.png" alt=""/><span>Konekt<b>+</b></span></div>
}
function GoogleMark(){return <svg className="brand-mark google-brand" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5h6.6c3.9-3.6 6.1-8.8 6.1-14.9Z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.7l-6.6-5c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.8v5.2A20 20 0 0 0 24 44Z"/><path fill="#FBBC05" d="M12.6 27.9a12 12 0 0 1 0-7.8v-5.2H5.8a20 20 0 0 0 0 18.2l6.8-5.2Z"/><path fill="#EA4335" d="M24 11.7c3 0 5.7 1 7.8 3.1l5.9-5.9A19.7 19.7 0 0 0 24 4 20 20 0 0 0 5.8 14.9l6.8 5.2c1.6-4.8 6.1-8.4 11.4-8.4Z"/></svg>}
function AppleMark(){return <svg className="brand-mark apple-brand" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16.37 12.2c.02 2.27 1.99 3.03 2.01 3.04-.02.05-.31 1.08-1.04 2.14-.63.91-1.28 1.81-2.31 1.83-1.01.02-1.34-.59-2.5-.59s-1.53.57-2.48.61c-.99.04-1.74-.98-2.37-1.89-1.29-1.87-2.28-5.28-.95-7.59a3.65 3.65 0 0 1 3.07-1.87c.96-.02 1.87.65 2.46.65.59 0 1.7-.8 2.87-.69.49.02 1.86.2 2.74 1.5-.07.04-1.64.96-1.62 2.86ZM14.5 6.5a3.3 3.3 0 0 0 .78-2.4 3.34 3.34 0 0 0-2.15 1.1 3.1 3.1 0 0 0-.8 2.32 2.8 2.8 0 0 0 2.17-1.02Z"/></svg>}
function Auth({initialError}) {
  const [signup,setSignup] = useState(false)
  const [message,setMessage] = useState(initialError)
  const [busy,setBusy] = useState(false)
  const [avatar,setAvatar] = useState(avatarDefault)
  async function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    if(signup && !form.get('display_name')?.trim()){setMessage('Indique ton nom.');return}
    const username=String(form.get('username')||'').trim()
    if(signup&&(!username||username.length>60)){setMessage('Choisis un nom d’utilisateur (60 caractères maximum).');return}
    const credentials = {email:form.get('email').trim(),password:form.get('password')}
    setBusy(true)
    setMessage('')
    try {
      const result = signup
        ? await supabase.auth.signUp({...credentials,options:{emailRedirectTo:location.origin,data:{display_name:form.get('display_name')?.trim(),username,avatar}}})
        : await supabase.auth.signInWithPassword(credentials)
      if (!unwrap(result).session) setMessage('Consultez vos e-mails pour confirmer votre inscription.')
    } catch (error) { setMessage(errorText(error)) }
    finally { setBusy(false) }
  }
  async function continueWith(provider){
    try{setBusy(true);setMessage('');unwrap(await supabase.auth.signInWithOAuth({provider,options:{redirectTo:location.origin}}))}
    catch(error){setMessage(errorText(error))}
    finally{setBusy(false)}
  }
  async function continueWithPasskey(){
    try{setBusy(true);setMessage('');const result=await supabase.auth.signInWithPasskey();if(result.error)throw result.error}
    catch(error){setMessage(error.message||'La connexion biométrique n’est pas configurée pour ce site.')}
    finally{setBusy(false)}
  }
  return <main className={`auth ${signup?'auth-signup':''}`}><div className="auth-brand"><Logo/><span>Un espace pour se retrouver</span><InstallButton/></div><section className={`auth-card ${signup?'signup-card':''}`}><div className="auth-heading"><span className="auth-orbit" aria-hidden="true">✦</span><h1>{signup ? 'Créer votre compte' : 'Bienvenue sur Konekt+'}</h1><p>{signup ? 'Rejoins tes amis et personnalise ton espace.' : 'Connecte-toi pour retrouver tes amis et tes conversations.'}</p></div>
    {signup && <p className="auth-credit-note">200 crédits offerts à l’inscription</p>}
    <div className="auth-providers"><button type="button" className="subtle-btn" disabled={busy} onClick={()=>continueWith('google')}><GoogleMark/>Continuer avec Google</button><button type="button" className="subtle-btn" disabled={busy} onClick={()=>continueWith('apple')}><AppleMark/>Continuer avec Apple</button></div>
    {!signup&&<button type="button" className="passkey-login" disabled={busy} onClick={continueWithPasskey}><Fingerprint size={18}/> <span>Continuer avec Face ID, empreinte ou clé d’accès</span></button>}
    <div className="auth-divider"><span>ou avec votre e-mail</span></div>
    <form className={signup?'signup-form':''} onSubmit={submit}>{signup && <><label>Ton nom<input name="display_name" autoComplete="name" maxLength={60} placeholder="Comment tes amis te voient" required/></label><label>Nom d’utilisateur<input name="username" autoComplete="username" maxLength={60} placeholder="Choisis le nom que tu veux" required/></label></>}<label>Adresse e-mail<input name="email" type="email" autoComplete="email" placeholder="exemple@email.com" required/></label>
      <label>Mot de passe<input name="password" type="password" minLength={signup ? 8 : undefined} autoComplete={signup ? 'new-password' : 'current-password'} required/></label>
      <button className="primary" disabled={busy}>{signup ? 'S’inscrire' : 'Se connecter'}</button>
    </form>
    {signup&&<details className="signup-avatar"><summary>Personnaliser mon avatar</summary><p>Choisis ton apparence avant de créer ton compte.</p><AvatarEditor key="signup-avatar" initial={avatar} onChange={setAvatar} save={setAvatar} busy={busy}/></details>}
    {message && <p role="status">{message}</p>}
    <p className="auth-switch">{signup?'Tu as déjà un compte ?':'Tu nous rejoins ?'} <button className="text-btn" onClick={() => {setSignup(!signup);setMessage('')}}>{signup ? 'Se connecter' : 'Créer un compte'}</button></p>
  </section></main>
}
function Modal({title,close,children,className=''}) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog=ref.current
    if(!dialog)return
    try{if(!dialog.open)dialog.showModal()}catch{dialog.setAttribute('open','')}
    return () => ref.current?.close()
  },[])
  return createPortal(<dialog className={className} ref={ref} onCancel={event => {event.preventDefault();close()}}>
    <header><h2>{title}</h2><button className="icon" aria-label="Fermer" onClick={close}><X size={20}/></button></header>
    {children}
  </dialog>,document.body)
}

function PasswordChangePanel({user}){
  const [values,setValues]=useState({current:'',next:'',confirm:''}),[busy,setBusy]=useState(false),[message,setMessage]=useState('')
  async function change(event){
    event.preventDefault();setMessage('')
    if(!user?.email){setMessage('Ce compte ne possède pas de mot de passe Konekt+. Utilise la récupération par e-mail.');return}
    if(!values.current||!values.next||!values.confirm){setMessage('Renseigne l’ancien mot de passe, le nouveau et sa confirmation.');return}
    if(values.next.length<8){setMessage('Le nouveau mot de passe doit contenir au moins 8 caractères.');return}
    if(values.next!==values.confirm){setMessage('La confirmation ne correspond pas au nouveau mot de passe.');return}
    setBusy(true)
    try{
      const verified=await supabase.auth.signInWithPassword({email:user.email,password:values.current})
      if(verified.error){if(verified.error.status===400||/invalid login credentials/i.test(verified.error.message||''))throw new Error('L’ancien mot de passe est incorrect.');throw verified.error}
      const updated=await supabase.auth.updateUser({password:values.next})
      if(updated.error)throw updated.error
      setValues({current:'',next:'',confirm:''});setMessage('Mot de passe modifié avec succès.')
    }catch(error){setMessage(error.message||'Impossible de modifier le mot de passe.')}
    finally{setBusy(false)}
  }
  return <section className="password-change"><h3>Modifier le mot de passe</h3><p>Confirme ton mot de passe actuel avant d’en choisir un nouveau.</p><div className="password-change-fields"><label>Ancien mot de passe<input type="password" autoComplete="current-password" value={values.current} onChange={event=>setValues({...values,current:event.target.value})}/></label><label>Nouveau mot de passe<input type="password" autoComplete="new-password" value={values.next} onChange={event=>setValues({...values,next:event.target.value})}/></label><label>Confirmer le nouveau mot de passe<input type="password" autoComplete="new-password" value={values.confirm} onChange={event=>setValues({...values,confirm:event.target.value})}/></label>{message&&<p role="status" className="password-feedback">{message}</p>}<button type="button" className="primary" disabled={busy} onClick={()=>change({preventDefault(){}})}>{busy?'Modification…':'Enregistrer le nouveau mot de passe'}</button></div></section>
}

const PUSH_VAPID_STORAGE_KEY='konekt-plus:push-vapid-public-key'
function pushApplicationServerKey(){
  const vapidPublicKey=window.KONEKT_CONFIG?.VAPID_PUBLIC_KEY||import.meta.env.VITE_VAPID_PUBLIC_KEY
  if(!vapidPublicKey)throw new Error('La clé publique VAPID doit être configurée dans le déploiement Netlify.')
  if(!/^[A-Za-z0-9_-]{87}$/.test(vapidPublicKey))throw new Error('La clé publique VAPID configurée dans Netlify est invalide. Elle doit correspondre à la clé VAPID publique générée.')
  let key=vapidPublicKey.replace(/-/g,'+').replace(/_/g,'/')
  key+='='.repeat((4-key.length%4)%4)
  return {vapidPublicKey,applicationServerKey:Uint8Array.from(atob(key),character=>character.charCodeAt(0))}
}
function applicationServerKeyToBase64Url(key){
  if(!key)return ''
  return btoa(String.fromCharCode(...new Uint8Array(key))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
}
async function getConfiguredPushSubscription(registration){
  const {vapidPublicKey,applicationServerKey}=pushApplicationServerKey()
  let subscription=await registration.pushManager.getSubscription()
  const currentKey=subscription?.options?.applicationServerKey
  const subscriptionExpired=Number.isFinite(subscription?.expirationTime)&&subscription.expirationTime<=Date.now()
  const storedKey=localStorage.getItem(PUSH_VAPID_STORAGE_KEY)
  const currentKeyMismatch=currentKey?applicationServerKeyToBase64Url(currentKey)!==vapidPublicKey:storedKey!==vapidPublicKey
  if(subscription&&(subscriptionExpired||currentKeyMismatch)){
    try{await subscription.unsubscribe()}catch(error){console.warn('Ancien abonnement push non désactivé',error)}
    subscription=null
  }
  if(!subscription)subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey})
  return subscription
}
async function registerPushSubscription(subscription){
  const {data:{user},error:authError}=await supabase.auth.getUser()
  if(authError||!user)throw authError||new Error('Reconnecte-toi pour activer les notifications.')
  const result=await supabase.rpc('register_push_subscription',{p_endpoint:subscription.endpoint,p_subscription:subscription.toJSON(),p_user_agent:navigator.userAgent})
  if(result.error)throw result.error
  localStorage.setItem(PUSH_VAPID_STORAGE_KEY,pushApplicationServerKey().vapidPublicKey)
}
async function enablePushNotifications(){
  if(isNativeApp()){
    await enableNativePush()
    return 'Notifications de cet appareil activées.'
  }
  const appleMobile=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
  const standalone=window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone===true
  if(appleMobile&&!standalone)throw new Error('Sur iPhone ou iPad, ajoute d’abord Konekt+ à l’écran d’accueil (Partager → Sur l’écran d’accueil), puis ouvre Konekt+ depuis son icône pour activer les notifications.')
  if(!('serviceWorker'in navigator)||!('PushManager'in window)||!('Notification'in window))throw new Error('Ce navigateur ou cette version ne prend pas en charge les notifications push de Konekt+. Essaie un navigateur ou un système plus récent. Tu peux toujours recevoir les messages en ouvrant Konekt+.')
  pushApplicationServerKey()
  const permission=await Notification.requestPermission()
  if(permission!=='granted')throw new Error('Autorise les notifications dans les réglages de ton appareil.')
  const subscription=await getConfiguredPushSubscription(await navigator.serviceWorker.ready)
  await registerPushSubscription(subscription)
  return 'Notifications push activées sur cet appareil.'
}
async function syncExistingPushSubscription(){
  if(!('serviceWorker'in navigator)||!('PushManager'in window)||!('Notification'in window)||Notification.permission!=='granted')return false
  const registration=await navigator.serviceWorker.ready
  const subscription=await getConfiguredPushSubscription(registration)
  await registerPushSubscription(subscription)
  return true
}
async function pushFailureCode(error){
  try{
    const response=error?.context
    if(response&&typeof response.clone==='function'){
      const body=await response.clone().json()
      return body?.code||''
    }
  }catch{}
  return ''
}
function sendPush(roomId,kind,title,body,extra={}){
  if(!roomId||!supabase)return Promise.resolve({ok:false,error:new Error('Push indisponible')})
  const payload={room_id:roomId,kind,title,body,...extra}
  if(payload.callId){payload.call_id=payload.callId;delete payload.callId}
  if(payload.targetUserId){payload.target_user_id=payload.targetUserId;delete payload.targetUserId}
  return supabase.functions.invoke('send-push',{body:payload}).then(({data,error})=>{
    if(error){console.warn('Notification push non envoyée',error);return pushFailureCode(error).then(code=>({ok:false,error,code}))}
    return {ok:true,...(data||{})}
  }).catch(error=>{console.warn('Notification push non envoyée',error);return {ok:false,error}})
}

class LudoBoundary extends Component {
  constructor(props){super(props);this.state={failed:false}}
  static getDerivedStateFromError(){return {failed:true}}
  render(){
    if(this.state.failed)return this.props.fallback||<Modal title="Super Ludo" close={this.props.close} className="ludo-dialog"><p role="alert">Le jeu a rencontré une erreur au démarrage. La playlist ou le réseau ne doit pas empêcher la partie.</p><button className="primary" onClick={()=>this.setState({failed:false})}>Réessayer</button></Modal>
    return this.props.children
  }
}

function Chat({user,notificationAudio}) {
  const demo = user.id === demoUser.id
  const [data,setData] = useState(() => read(user.id))
  const [category,setCategory] = useState('all')
  const [selected,setSelected] = useState(()=>new URLSearchParams(location.search).get('open') || (demo ? 'studio' : null))
  const [query,setQuery] = useState('')
  const [draft,setDraft] = useState('')
  const [replyTarget,setReplyTarget] = useState(null)
  const [online,setOnline] = useState(navigator.onLine)
  const [tabVisible,setTabVisible] = useState(()=>document.visibilityState==='visible')
  const [simulate,setSimulate] = useState(false)
  const [modal,setModal] = useState(null)
  const [tasksOpen,setTasksOpen] = useState(false)
  const [loungeExpanded,setLoungeExpanded] = useState(false)
  const [mobileChat,setMobileChat] = useState(()=>!!new URLSearchParams(location.search).get('open')&&matchMedia('(max-width: 740px)').matches)
  const [menu,setMenu] = useState(null)
  const [roomMenu,setRoomMenu]=useState(null)
  const roomPressTimer=useRef(null)
  const roomPressPoint=useRef(null)
  const roomLongPress=useRef(false)
  const [emojiPickerFor,setEmojiPickerFor] = useState(null)
  const [selectionMode,setSelectionMode] = useState(false)
  const [selectedMessageIds,setSelectedMessageIds] = useState([])
  const [forwardTargets,setForwardTargets] = useState([])
  const [progress,setProgress] = useState(null)
  const [busy,setBusy] = useState(false)
  const [ringtoneUploading,setRingtoneUploading] = useState(false)
  const [recording,setRecording] = useState(false)
  const [notice,setNotice] = useState('')
  const [stories,setStories] = useState([])
  const [storyUploadProgress,setStoryUploadProgress] = useState(null)
  const [gameInvites,setGameInvites] = useState([])
  const [upload,setUpload] = useState(null)
  const touch = useRef(null)
  const stream = useRef(null)
  const fileInput = useRef(null)
  const composerInput = useRef(null)
  const recorder = useRef(null)
  const seenMessageIds=useRef(new Set())
  const realtimeMessageEvents=useRef(new Map())
  const messageSoundReady=useRef(false)
  const initialSnapshotDone=useRef(demo)
  const readTrackingWarningShown=useRef(false)
  const notificationContext=notificationAudio
  const callPreviewAudio=useRef(null)
  const onlineRef = useRef(online)
  onlineRef.current = online && !simulate
  useEffect(()=>{const updateVisibility=()=>setTabVisible(document.visibilityState==='visible');document.addEventListener('visibilitychange',updateVisibility);return()=>document.removeEventListener('visibilitychange',updateVisibility)},[])
  useEffect(()=>()=>clearTimeout(roomPressTimer.current),[])
  useEffect(()=>{if(!roomMenu)return;const closeOnOutside=event=>{if(!event.target.closest?.('.room-context-menu')&&!event.target.closest?.('.room'))setRoomMenu(null)};const closeOnEscape=event=>{if(event.key==='Escape'){setRoomMenu(null);document.getElementById(`room-${roomMenu.id}`)?.focus()}};document.addEventListener('pointerdown',closeOnOutside);document.addEventListener('keydown',closeOnEscape);return()=>{document.removeEventListener('pointerdown',closeOnOutside);document.removeEventListener('keydown',closeOnEscape)}},[roomMenu])
  const connected = online && !simulate
  const contacts = data.contacts || []
  const preferences = {...defaults,...data.profile?.preferences}
  const activeTheme=appThemes[preferences.themeId]||null
  useEffect(()=>{
    const root=document.documentElement
    const vars=activeTheme?{'--theme-bg':activeTheme.background,'--theme-secondary':activeTheme.secondary,'--theme-surface':activeTheme.surface,'--theme-text':activeTheme.text,'--theme-muted':activeTheme.muted,'--theme-border':activeTheme.border,'--theme-accent':activeTheme.accent,'--theme-sent':activeTheme.sent,'--theme-received':activeTheme.received,'--theme-art':`url(${activeTheme.art})`}:{}
    if(activeTheme){root.dataset.konektTheme=preferences.themeId;for(const [key,value] of Object.entries(vars))root.style.setProperty(key,value)}
    else delete root.dataset.konektTheme
    return()=>{if(root.dataset.konektTheme===preferences.themeId){delete root.dataset.konektTheme;for(const key of Object.keys(vars))root.style.removeProperty(key)}}
  },[preferences.themeId])
  const selectedCallSound=preferences.notifications?.callSound==='custom'&&preferences.notifications?.customCallSound?.path?'custom':callRingtones.some(sound=>sound.id===preferences.notifications?.callSound)?preferences.notifications.callSound:'aurora'
  const ownStory=stories.find(item=>item.user_id===user.id)
  const credits = balance(data)
  const update = next => { write(user.id,next); setData(next) }
  const classifiedRooms = data.rooms.map(room=>{
    const contact=contacts.find(item=>item.handle===room.contact)
    return contact ? {...room,person:contact,category:contact.category||room.category} : room
  })
  const readMarkers=new Map((data.reads||[]).map(row=>[row.conversation_id,row.last_read_at]))
  const roomOptions=preferences.roomOptions||{}
  const unreadCount=roomId=>{const marker=Date.parse(readMarkers.get(roomId)||'1970-01-01T00:00:00Z'),actual=data.messages.filter(message=>message.conversation_id===roomId&&message.sender_id!==user.id&&new Date(message.created_at||0).getTime()>marker&&!(data.hiddenMessages||[]).includes(message.id)).length;return roomOptions[roomId]?.forceUnread?Math.max(actual,1):actual}
  const unreadCounts=new Map(classifiedRooms.map(item=>[item.id,unreadCount(item.id)]))
  const unreadTotal=[...unreadCounts.entries()].reduce((sum,[roomId,count])=>sum+(!(data.hiddenRooms||[]).includes(roomId)?count:0),0)
  const rooms = classifiedRooms.filter(room => !(data.hiddenRooms||[]).includes(room.id) && (category==='all' || (category==='hubs' ? !!room.hub_kind : category==='unread' ? (unreadCounts.get(room.id)||0)>0 : !room.hub_kind && room.category===category)))
  const visibleRooms = rooms.filter(room => room.title.toLowerCase().includes(query.trim().toLowerCase())).sort((left,right)=>Number(!!roomOptions[right.id]?.pinned)-Number(!!roomOptions[left.id]?.pinned))
  // Do not implicitly open the first thread: merely loading or browsing the inbox
  // must never clear its unread badge. A thread is read only after explicit selection.
  const room = rooms.find(item => item.id === selected) || null
  const activeContact = room?.contact ? room.person || {handle:room.contact,display_name:room.title,photo:room.photo,online:room.online} : null
  const modalContact = modal?.person ? contacts.find(item=>item.handle===modal.person.handle) || modal.person : null
  const messages = room ? [...data.messages, ...data.queue.filter(row => !data.messages.some(item => item.id === row.id))]
    .filter(row => row.conversation_id === room.id && !(data.hiddenMessages||[]).includes(row.id)) : []
  const selectedMessages=messages.filter(row=>selectedMessageIds.includes(row.id))
  const pinnedMessage=room?(data.pinnedMessages||[]).find(item=>item.conversation_id===room.id):null
  const pinnedRow=pinnedMessage?(data.messages||[]).find(item=>item.id===pinnedMessage.message_id):null
  const tasks = room ? data.tasks.filter(task => task.conversation_id === room.id).sort((a,b) => a.due_on.localeCompare(b.due_on)) : []
  const pendingCount = data.queue.filter(row => !row.failed).length
  const failedCount = data.queue.length - pendingCount

  useEffect(()=>{
    if(!initialSnapshotDone.current||!messageSoundReady.current){data.messages.forEach(message=>seenMessageIds.current.add(message.id));if(initialSnapshotDone.current)messageSoundReady.current=true;return}
    const incoming=data.messages.filter(message=>!seenMessageIds.current.has(message.id)&&message.sender_id!==user.id)
    data.messages.forEach(message=>seenMessageIds.current.add(message.id))
    const notifications=incoming.filter(message=>(document.hidden||message.conversation_id!==room?.id)&&!isRoomMuted(message.conversation_id))
    if(!notifications.length)return
    if(preferences.notifications?.messages!==false){
      const context=notificationContext.current
      if(context?.state==='suspended')context.resume().then(()=>playNotificationSound(context,preferences.notifications?.messageSound||'classic','message',preferences.notifications?.volume??1)).catch(()=>{})
      else playNotificationSound(context,preferences.notifications?.messageSound||'classic','message',preferences.notifications?.volume??1)
    }
    if(document.hidden&&'Notification'in window&&Notification.permission==='granted'){
      const last=notifications[notifications.length-1],target=classifiedRooms.find(item=>item.id===last.conversation_id)
      try{const notice=new Notification(target?.title||'Nouveau message sur Konekt+',{body:last.body||last.file_name||'Tu as reçu un nouveau message.',icon:'/konekt-logo-192.png',tag:'konekt-message-'+last.conversation_id});notice.onclick=()=>{window.focus();chooseRoom(last.conversation_id);notice.close()}}catch{}
    }
  },[data.messages,room?.id,preferences.notifications?.messages,preferences.roomOptions])

  function reconcile() {
    return lock(user.id,async () => {
      if (!onlineRef.current) return
      let current = read(user.id)
      if (demo) {
        const settled = settleDemo(current)
        if (settled !== current) update(settled)
        return
      }
      const acknowledged = new Set()
      let queue = [...current.queue]
      for (const row of queue) {
        if (row.failed || !onlineRef.current) continue
        const {error,status} = await sendRemote(row)
        if (!error) {
          acknowledged.add(row.id)
          if(row.body||row.file_name)sendPush(row.conversation_id,'message','Nouveau message sur Konekt+',row.body||row.file_name||'Tu as reçu un fichier.').then(result=>{
            if(!result.ok||result.push_error)console.warn('Message livré à la conversation ; notification push non distribuée.',{code:result.code||result.push_error||'push_failed',staleRemoved:result.stale_removed||0})
          })
          continue
        }
        if (!status || status >= 500) { setOnline(false); break }
        if (status === 401 || error.code === 'PGRST301') break
        if (error.message.includes('insufficient_credits')) setModal({kind:'insufficient'})
        queue = queue.map(item => item.id === row.id ? {...item,failed:errorText(error)} : item)
        current = {...current,queue}
        update(current)
      }
      if (!onlineRef.current) return
      let latest = await snapshot(user.id)
      // A snapshot started before a Realtime event can finish after it and
      // overwrite the just-arrived message. Overlay the latest event journal.
      if(realtimeMessageEvents.current.size){
        const merged=new Map(latest.messages.map(message=>[message.id,message]))
        for(const [id,row] of realtimeMessageEvents.current){if(row)merged.set(id,{...merged.get(id),...row});else merged.delete(id)}
        latest={...latest,messages:[...merged.values()].sort((a,b)=>new Date(a.created_at||0)-new Date(b.created_at||0))}
      }
      if(latest.readTrackingAvailable===false&&!readTrackingWarningShown.current){readTrackingWarningShown.current=true;setNotice('Tes messages restent accessibles, mais le suivi des non lus doit être activé dans Supabase (migration 027).')}
      if(!initialSnapshotDone.current){latest.messages.forEach(message=>seenMessageIds.current.add(message.id));initialSnapshotDone.current=true;messageSoundReady.current=true}
      const received = new Set(latest.messages.map(row => row.id))
      update({...latest,queue:queue.filter(row => !acknowledged.has(row.id) && !received.has(row.id))})
    }).catch(error => {
      if (error.code) setNotice(errorText(error))
      else setOnline(false)
    })
  }

  useEffect(() => {
    const offline = () => setOnline(false)
    async function probe() {
      if (!navigator.onLine) return offline()
      try {
        const url = demo ? new URL('/health.txt',location.origin) : new URL('/auth/v1/health',import.meta.env.VITE_SUPABASE_URL)
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),4500)
        const response = await fetch(url,{cache:'no-store',signal:controller.signal,
          headers:demo ? {} : {apikey:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}}).finally(()=>clearTimeout(timer))
        setOnline(navigator.onLine && response.ok)
      } catch { offline() }
    }
    const changed = event => {if (event.key === 'konekt-plus-v1:' + user.id) setData(read(user.id))}
    const interval = setInterval(probe,7000)
    window.addEventListener('online',probe)
    window.addEventListener('offline',offline)
    window.addEventListener('storage',changed)
    probe()
    return () => {
      clearInterval(interval)
      window.removeEventListener('online',probe)
      window.removeEventListener('offline',offline)
      window.removeEventListener('storage',changed)
    }
  },[user.id])
  useEffect(() => {
    if (!connected) return
    if (demo) reconcile()
    else supabase.rpc('ensure_personal_hub').then(({error})=>{if(error)setNotice(errorText(error));reconcile()}).catch(error=>{setNotice(errorText(error));reconcile()})
    if (demo) return
    syncExistingPushSubscription().catch(error=>console.warn('Réactivation silencieuse des notifications push impossible',error))
    let channel = supabase.channel('konekt:' + user.id)
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'messages'},payload=>{
        const row=payload.new
        if(!row?.id)return
        realtimeMessageEvents.current.set(row.id,row)
        setData(current=>{
          const currentMessages=current.messages||[]
          const exists=currentMessages.some(message=>message.id===row.id)
          const messages=exists?currentMessages.map(message=>message.id===row.id?{...message,...row}:message):[...currentMessages,row]
          messages.sort((a,b)=>new Date(a.created_at||0)-new Date(b.created_at||0))
          const next={...current,messages,queue:(current.queue||[]).filter(message=>message.id!==row.id)}
          write(user.id,next)
          return next
        })
      })
      .on('postgres_changes',{event:'UPDATE',schema:'public',table:'messages'},payload=>{
        const row=payload.new
        if(!row?.id)return
        realtimeMessageEvents.current.set(row.id,row)
        setData(current=>{const messages=(current.messages||[]).map(message=>message.id===row.id?{...message,...row}:message);const next={...current,messages};write(user.id,next);return next})
      })
      .on('postgres_changes',{event:'DELETE',schema:'public',table:'messages'},payload=>{
        const id=payload.old?.id
        if(!id)return
        realtimeMessageEvents.current.set(id,null)
        setData(current=>{const next={...current,messages:(current.messages||[]).filter(message=>message.id!==id)};write(user.id,next);return next})
      })
    for (const table of ['tasks','members','profiles','credit_entries','conversations','conversation_reads','message_reactions','message_bookmarks','pinned_messages']) {
      channel = channel.on('postgres_changes',{event:'*',schema:'public',table},reconcile)
    }
    channel.subscribe(status => { if (status === 'SUBSCRIBED') reconcile() })
    const catchup = setInterval(reconcile,20000)
    return () => { clearInterval(catchup); supabase.removeChannel(channel) }
  },[connected,user.id])
  useEffect(()=>{
    if(!connected || demo) return
    const heartbeat=()=>{supabase.rpc('touch_presence').then(()=>{})}
    heartbeat()
    const timer=setInterval(heartbeat,25000)
    return()=>clearInterval(timer)
  },[connected,demo])
  useEffect(()=>{
    if(!connected||demo)return
    let alive=true
    const refresh=async()=>{try{const rows=unwrap(await supabase.rpc('list_game_invites'));if(alive)setGameInvites(rows||[])}catch(error){if(alive)console.warn('Chargement des invitations de jeu impossible',error)}}
    refresh()
    const channel=supabase.channel('konekt-game-invites:'+user.id)
      .on('postgres_changes',{event:'*',schema:'public',table:'game_invites',filter:'invitee_id=eq.'+user.id},refresh)
      .subscribe(status=>{if(status==='SUBSCRIBED')refresh()})
    const poll=setInterval(refresh,12000)
    return()=>{alive=false;clearInterval(poll);supabase.removeChannel(channel)}
  },[connected,demo,user.id])
  useEffect(()=>{
    if(demo){let active=true;hydrateDemoStories(data.stories||[]).then(rows=>{if(active)setStories(rows)}).catch(error=>setNotice(errorText(error)));return()=>{active=false}}
    if(!connected)return
    let active=true
    const refresh=async()=>{try{const rows=unwrap(await supabase.rpc('friend_stories'));const hydrated=await hydrateRemoteStories(rows);if(active)setStories(hydrated)}catch(error){if(active)setNotice(errorText(error))}}
    refresh()
    const channel=supabase.channel('konekt-stories:'+user.id).on('postgres_changes',{event:'*',schema:'public',table:'stories'},refresh).on('postgres_changes',{event:'*',schema:'public',table:'story_likes'},refresh).on('postgres_changes',{event:'*',schema:'public',table:'story_views'},refresh).subscribe()
    const viewsTimer=setInterval(async()=>{try{const result=unwrap(await supabase.rpc('story_view_counts'));const counts=new Map(result.map(row=>[row.story_id,Number(row.views)||0]));if(active)setStories(current=>current.map(item=>item.user_id===user.id?{...item,view_count:counts.get(item.id)||0}:item))}catch{}},15000)
    return()=>{active=false;clearInterval(viewsTimer);supabase.removeChannel(channel)}
  },[connected,user.id,demo,data.stories])
  useEffect(() => {
    if (stream.current) stream.current.scrollTop = stream.current.scrollHeight
  },[room?.id,messages[messages.length-1]?.id])
  useEffect(()=>{
    if(!room?.id)return
    const mobileLayout=window.matchMedia?.('(max-width: 740px)').matches
    if(!tabVisible||(mobileLayout&&!mobileChat))return
    if(demo){const current=read(user.id),reads=(current.reads||[]).filter(row=>row.conversation_id!==room.id);update({...current,reads:[...reads,{conversation_id:room.id,last_read_at:new Date().toISOString()}]});return}
    if(connected)supabase.rpc('mark_conversation_read',{room:room.id}).then(({error})=>{if(!error)reconcile();else{const current=read(user.id),reads=(current.reads||[]).filter(row=>row.conversation_id!==room.id);update({...current,reads:[...reads,{conversation_id:room.id,last_read_at:new Date().toISOString()}]});if(!readTrackingWarningShown.current){readTrackingWarningShown.current=true;setNotice('Tes messages restent accessibles, mais le suivi des non lus doit être activé dans Supabase (migration 027).')}}}).catch(error=>{console.warn('Impossible de marquer la discussion comme lue',error)})
  },[connected,demo,mobileChat,room?.id,messages[messages.length-1]?.id,tabVisible])

  async function queueMessage(target, body, attachment = {}, free = false, replyTo = null) {
    let added = false
    await lock(user.id,async () => {
      const current = read(user.id)
      const offline = !free && (!navigator.onLine || !onlineRef.current)
      const {id = newId(), ...file} = attachment
      const row = {id,conversation_id:target.id,sender_id:user.id,sender_name:current.profile?.handle || '',body,
        created_at:new Date().toISOString(),...(replyTo?{reply_to:replyTo}:{}),...file}
      const next = enqueue(current,row,offline)
      if (!next) { setModal({kind:'insufficient'}); return }
      if (next !== current) update(next)
      added = true
    })
    if (added && onlineRef.current) reconcile()
    return added
  }
  async function sendText(body) {
    if (busy || !room || !body?.trim()) return false
    setBusy(true)
    setNotice('')
    try { const sent=await queueMessage(room,body.trim(),{},false,replyTarget?.id||null);if(sent){setDraft('');setReplyTarget(null)}return sent }
    catch (error) { setNotice(errorText(error)) }
    finally { setBusy(false) }
  }
  async function send(event) {event.preventDefault();await sendText(draft)}
  async function socialAction(person,action,kind) {
    setBusy(true);setNotice('')
    try {
      if (demo) {
        await lock(user.id,()=>{
          const current=read(user.id)
          const existing=current.contacts.find(contact=>contact.handle===person.handle)
          if (action==='accept' && existing?.relationship!=='received') return
          if (action==='classify' && existing?.relationship!=='friend') return
          const result={...person,...existing}
          if(action==='classify') result.category=kind
          else if(action==='accept') result.relationship='friend'
          else result.relationship ||= 'sent'
          update({...current,contacts:[...current.contacts.filter(contact=>contact.handle!==person.handle),result]})
        })
      } else {
        unwrap(await supabase.rpc('friend_action',{peer_handle:person.handle,action,kind:kind??null}))
        await reconcile()
      }
    } catch(error){setNotice(errorText(error))}
    finally{setBusy(false)}
  }
  async function saveAppearance(photo,settings,confirmation='Apparence enregistrée.') {
    setBusy(true);setNotice('')
    try {
      if (demo) {
        await lock(user.id,()=>{
          const current=read(user.id)
          update({...current,profile:{...current.profile,photo,preferences:settings}})
        })
      } else {
        unwrap(await supabase.rpc('update_appearance',{picture:photo,settings}))
        await reconcile()
      }
      setNotice(confirmation)
      return true
    } catch(error){setNotice(errorText(error))}
    finally{setBusy(false)}
    return false
  }
  async function publishStory(story){
    setBusy(true);setNotice('')
    try{
      const created_at=new Date().toISOString(),expires_at=new Date(Date.now()+86400000).toISOString(),id=newId()
      if(demo){const current=read(user.id);const media_db_id=story.media_file?await saveDemoStoryMedia(story.media_file):null;const record={id,user_id:user.id,body:story.body||'',media_type:story.media_type,media_db_id,story_style:story.story_style||'midnight',view_count:0,created_at,expires_at};const next=[record,...(current.stories||[]).filter(item=>item.user_id!==user.id)];update({...current,stories:next});setStories(await hydrateDemoStories(next))}
      else{
        let media_path=null
        if(story.media_file){const ext=story.media_file.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,8)||'bin';media_path=user.id+'/'+id+'.'+ext;setStoryUploadProgress(0);await uploadFile(story.media_file,media_path,value=>setStoryUploadProgress(value),'story-files')}
        try{unwrap(await supabase.from('stories').insert({id,body:story.body||null,media_type:story.media_type,media_data:story.media_data||null,media_path,story_style:story.story_style||'midnight'}))}
        catch(error){if(media_path)await supabase.storage.from('story-files').remove([media_path]);throw error}
        const rows=unwrap(await supabase.rpc('friend_stories'));setStories(await hydrateRemoteStories(rows))
      }
      setModal(null)
    }catch(error){setNotice(errorText(error))}finally{setStoryUploadProgress(null);setBusy(false)}
  }
  async function recordStoryView(story){
    if(demo||story.user_id===user.id)return
    try{const count=unwrap(await supabase.rpc('record_story_view',{target_story:story.id}));setStories(current=>current.map(item=>item.id===story.id?{...item,view_count:Number(count)||0,viewed_by_me:true}:item))}catch(error){setNotice(errorText(error))}
  }
  async function toggleStoryLike(story){
    if(demo||!connected||story.user_id===user.id)return false
    try{const liked=unwrap(await supabase.rpc('toggle_story_like',{target_story:story.id}));setStories(current=>current.map(item=>item.id===story.id?{...item,liked_by_me:liked}:item));return liked}
    catch(error){setNotice('Le like n’a pas pu être enregistré. Vérifie ta connexion puis réessaie.');return null}
  }
  async function openPerson(person,kind) {
    setBusy(true)
    setNotice('')
    try {
      let id
      if (demo) {
        await lock(user.id,() => {
          const current = read(user.id)
          const existing = current.rooms.find(item=>item.contact===person.handle)
          id = existing?.id || newId()
          if (!existing) update({...current,rooms:[{id,title:display(person),contact:person.handle,photo:person.photo,category:kind},...current.rooms]})
        })
      } else {
        id = unwrap(await supabase.rpc('open_direct',{peer_handle:person.handle,kind}))
        await reconcile()
      }
      setCategory('all');setQuery('');chooseRoom(id);setModal(null)
    } catch(error) {setNotice(errorText(error))}
    finally {setBusy(false)}
  }
  async function saveName(event) {
    event.preventDefault()
    setNotice('')
    try {
      unwrap(await supabase.rpc('set_display_name',{label:new FormData(event.currentTarget).get('display_name')}))
      await reconcile()
      setNotice('Nom enregistré.')
    } catch(error) {setNotice(errorText(error))}
  }
  async function saveUsername(event){
    event.preventDefault();setNotice('')
    const handle=new FormData(event.currentTarget).get('handle').trim().replace(/^@/,'').toLowerCase()
    if(!/^[a-z0-9_]{3,24}$/.test(handle)){setNotice('Utilise 3 à 24 lettres, chiffres ou tirets bas.');return}
    try{
      if(demo){const current=read(user.id);update({...current,profile:{...current.profile,handle}})}
      else{unwrap(await supabase.rpc('set_username',{username:handle}));await reconcile()}
      setNotice('Identifiant mis à jour.')
    }catch(error){setNotice(error.message==='username_taken'?'Cet identifiant est déjà pris.':errorText(error))}
  }
  async function savePrivacy(event){
    event.preventDefault()
    const form=new FormData(event.currentTarget)
    const settings={...preferences,privacy:{storyAudience:form.get('storyAudience'),onlineVisibility:form.get('onlineVisibility'),readReceipts:form.get('readReceipts')==='on'},notifications:{...preferences.notifications,messages:form.get('messageSound')==='on',calls:form.get('callSound')==='on',messageSound:form.get('messageTone')||'classic',callSound:form.get('callTone')||'aurora',volume:Number(form.get('notificationVolume')||100)/100}}
    await saveAppearance(data.profile?.photo??null,settings,'Confidentialité enregistrée.')
  }
  async function uploadCallRingtone(event){
    const file=event.currentTarget.files?.[0];event.currentTarget.value=''
    if(!file)return
    if(demo){setNotice('Connecte-toi à ton compte pour enregistrer une sonnerie personnelle.');return}
    const extension=(file.name.split('.').pop()||'').toLowerCase()
    const allowed=['mp3','wav','ogg','aac','m4a','webm']
    if(!file.type.startsWith('audio/')&&!allowed.includes(extension)){setNotice('Choisis un fichier audio MP3, WAV, OGG, AAC, M4A ou WebM.');return}
    if(file.size>15*1024*1024){setNotice('La sonnerie doit faire 15 Mo maximum.');return}
    setRingtoneUploading(true);setNotice('Importation de ta sonnerie…')
    const oldPath=preferences.notifications?.customCallSound?.path
    const ext=allowed.includes(extension)?extension:'mp3',path=user.id+'/'+newId()+'.'+ext
    try{
      unwrap(await supabase.storage.from('call-ringtones').upload(path,file,{contentType:file.type||'audio/mpeg',cacheControl:'3600',upsert:false}))
      const settings={...preferences,notifications:{...preferences.notifications,callSound:'custom',customCallSound:{path,name:file.name}}}
      const saved=await saveAppearance(data.profile?.photo??null,settings,'Ta sonnerie personnelle est ajoutée et sélectionnée.')
      if(saved&&oldPath&&oldPath!==path)await supabase.storage.from('call-ringtones').remove([oldPath])
      else if(!saved)await supabase.storage.from('call-ringtones').remove([path])
    }catch(error){setNotice(errorText(error))}
    finally{setRingtoneUploading(false)}
  }
  async function previewCallTone(){
    const selected=document.querySelector('[name="callTone"]')?.value||'aurora'
    if(selected!=='custom'){previewNotificationSound('call',selected);return}
    const path=preferences.notifications?.customCallSound?.path
    if(!path){setNotice('Importe d’abord une sonnerie personnelle.');return}
    try{const signed=unwrap(await supabase.storage.from('call-ringtones').createSignedUrl(path,300));callPreviewAudio.current?.pause();const audio=new Audio(signed.signedUrl);audio.volume=preferences.notifications?.volume??1;callPreviewAudio.current=audio;await audio.play()}
    catch(error){setNotice(error.message||'Impossible de lire cette sonnerie.')}
  }
  function previewNotificationSound(kind,id){
    try{const AudioContext=window.AudioContext||window.webkitAudioContext;if(!AudioContext)return;notificationContext.current||=new AudioContext();const context=notificationContext.current,play=()=>playNotificationSound(context,id,kind,1);if(context.state==='suspended')context.resume().then(play).catch(()=>{});else play()}catch{}
  }
  async function addPasskey(){
    setBusy(true);setNotice('')
    try{const {error}=await supabase.auth.registerPasskey();if(error)throw error;setNotice('Clé d’accès enregistrée. Tu pourras utiliser Windows Hello, Face ID, une empreinte ou le code de ton appareil pour te connecter.')}
    catch(error){setNotice(error.message||'Impossible d’enregistrer la clé d’accès.')}
    finally{setBusy(false)}
  }
  async function copyHandle() {
    try {
      await navigator.clipboard.writeText('@'+data.profile.handle)
      setNotice('Identifiant copié.')
    } catch {setNotice('Sélectionne ton identifiant pour le copier.')}
  }
  async function createRoom(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const mode = form.get('mode')
    const handles = [...new Set([...form.getAll('members'),...(form.get('handles')||'').split(',')].map(value=>value.trim().toLowerCase().replace(/^@/, '')).filter(Boolean))]
    if(!demo && !handles.length && mode!=='lounge'){setNotice('Ajoute au moins un membre à ce Hub de travail.');return}
    const kind = mode==='work'?'work':'personal'
    const title = form.get('title').trim()
    if (!title) return
    setBusy(true)
    try {
      let id
      if (demo) {
        id = newId()
        await lock(user.id,() => {
          const current = read(user.id)
          update({...current,rooms:[{id,title,category:kind,hub_kind:mode,participants:handles},...current.rooms]})
        })
      } else {
        id = unwrap(await supabase.rpc('create_hub',{label:title,mode,handles}))
        await reconcile()
      }
      setCategory('hubs'); setSelected(id); setQuery(''); setMobileChat(true);setModal(null)
    } catch(error) {setNotice(errorText(error))}
    finally {setBusy(false)}
  }
  async function inviteToHub(target,person){
    if(demo){
      await lock(user.id,()=>{const current=read(user.id);update({...current,rooms:current.rooms.map(item=>item.id===target.id?{...item,participants:[...new Set([...(item.participants||[]),person.handle])]}:item)})})
      return
    }
    unwrap(await supabase.rpc('invite_hub_friend',{room:target.id,peer_handle:person.handle}))
    await reconcile()
  }
  async function inviteToGame(roomId,person){
    if(demo)return
    unwrap(await supabase.rpc('send_game_invite',{p_room_id:roomId,p_peer_handle:person.handle}))
  }
  async function answerGameInvite(invite,decision){
    try{
      unwrap(await supabase.rpc('answer_game_invite',{p_invite_id:invite.invite_id,p_decision:decision}))
      setGameInvites(current=>current.filter(item=>item.invite_id!==invite.invite_id))
      if(decision==='accepted'){
        setCategory('all');await reconcile();chooseRoom(invite.room_id)
        setModal({kind:'ludo',room:{id:invite.room_id,title:invite.room_title,hub_kind:'lounge'}})
      }
    }catch(error){setNotice(errorText(error))}
  }
  async function makeTask(event) {
    event.preventDefault()
    const due_on = new FormData(event.currentTarget).get('due')
    const row = modal.row
    setBusy(true)
    try {
      if (demo) {
        await lock(user.id,() => {
          const current = read(user.id)
          if (current.tasks.some(task=>task.message_id===row.id)) return
          update({...current,tasks:[...current.tasks,{id:newId(),message_id:row.id,
            conversation_id:row.conversation_id,title:(row.body || row.file_name).slice(0,180),due_on,done:false}]})
        })
      } else {
        unwrap(await supabase.rpc('make_task',{source_message:row.id,deadline:due_on}))
        await reconcile()
      }
      setTasksOpen(true);setModal(null)
    } catch(error) {setNotice(errorText(error))}
    finally {setBusy(false)}
  }
  async function hideMessage(row){
    try{
      if(demo){const current=read(user.id);update({...current,hiddenMessages:[...new Set([...(current.hiddenMessages||[]),row.id])]})}
      else{unwrap(await supabase.rpc('hide_message',{message:row.id}));const current=read(user.id);update({...current,hiddenMessages:[...new Set([...(current.hiddenMessages||[]),row.id])]})}
      setMenu(null)
    }catch(error){setNotice(errorText(error))}
  }
  async function copyMessage(row){
    try{
      if(!row.body)throw new Error('Ce message ne contient pas de texte à copier.')
      await navigator.clipboard.writeText(row.body)
      setNotice('Message copié.')
      setMenu(null)
    }catch(error){setNotice(errorText(error))}
  }
  async function copySelectedMessages(){try{await navigator.clipboard.writeText(selectedMessages.map(row=>row.body||row.file_name||'').filter(Boolean).join('\n'));setNotice(`${selectedMessages.length} message${selectedMessages.length===1?'':'s'} copié${selectedMessages.length===1?'':'s'}.`)}catch(error){setNotice(errorText(error))}}
  async function deleteSelectedMessages(){
    if(!selectedMessages.length||!window.confirm(`Supprimer ${selectedMessages.length} message${selectedMessages.length===1?'':'s'} pour toi ?`))return
    for(const row of selectedMessages)await hideMessage(row)
    setSelectedMessageIds([]);setSelectionMode(false)
  }
  async function toggleMessageReaction(row,emoji){
    const currentRows=data.reactions||[],existing=currentRows.find(item=>item.message_id===row.id&&item.user_id===user.id&&item.emoji===emoji)
    try{
      let next
      if(demo){next=existing?currentRows.filter(item=>item!==existing):[...currentRows,{message_id:row.id,user_id:user.id,emoji}]}
      else if(existing){unwrap(await supabase.from('message_reactions').delete().eq('message_id',row.id).eq('user_id',user.id).eq('emoji',emoji));next=currentRows.filter(item=>!(item.message_id===row.id&&item.user_id===user.id&&item.emoji===emoji))}
      else{const inserted={message_id:row.id,user_id:user.id,emoji};unwrap(await supabase.from('message_reactions').insert(inserted));next=[...currentRows,inserted]}
      update({...read(user.id),...data,reactions:next});setMenu(null);setEmojiPickerFor(null)
    }catch(error){setNotice(errorText(error))}
  }
  async function toggleMessageBookmark(row){
    const currentRows=data.bookmarks||[],existing=currentRows.some(item=>item.message_id===row.id&&item.user_id===user.id)
    try{
      let next
      if(demo)next=existing?currentRows.filter(item=>item.message_id!==row.id):[...currentRows,{message_id:row.id,user_id:user.id}]
      else if(existing){unwrap(await supabase.from('message_bookmarks').delete().eq('message_id',row.id).eq('user_id',user.id));next=currentRows.filter(item=>item.message_id!==row.id)}
      else{const saved={message_id:row.id,user_id:user.id};unwrap(await supabase.from('message_bookmarks').insert(saved));next=[...currentRows,saved]}
      update({...read(user.id),...data,bookmarks:next});setMenu(null);setNotice(existing?'Message retiré des favoris.':'Message enregistré dans tes favoris.')
    }catch(error){setNotice(errorText(error))}
  }
  async function togglePinnedMessage(row){
    const currentRows=data.pinnedMessages||[],existing=currentRows.find(item=>item.conversation_id===row.conversation_id)
    try{
      let next
      if(demo)next=existing?.message_id===row.id?currentRows.filter(item=>item.conversation_id!==row.conversation_id):[...currentRows.filter(item=>item.conversation_id!==row.conversation_id),{conversation_id:row.conversation_id,message_id:row.id,pinned_by:user.id}]
      else if(existing?.message_id===row.id){unwrap(await supabase.from('pinned_messages').delete().eq('conversation_id',row.conversation_id));next=currentRows.filter(item=>item.conversation_id!==row.conversation_id)}
      else{const pinned={conversation_id:row.conversation_id,message_id:row.id,pinned_by:user.id};unwrap(await supabase.from('pinned_messages').upsert(pinned,{onConflict:'conversation_id'}));next=[...currentRows.filter(item=>item.conversation_id!==row.conversation_id),pinned]}
      update({...read(user.id),...data,pinnedMessages:next});setMenu(null)
    }catch(error){setNotice(errorText(error))}
  }
  async function openSavedMessages(){
    try{
      if(demo){const ids=new Set((data.bookmarks||[]).map(item=>item.message_id));setModal({kind:'bookmarks',rows:data.messages.filter(row=>ids.has(row.id))});return}
      const ids=(data.bookmarks||[]).map(item=>item.message_id)
      if(!ids.length){setModal({kind:'bookmarks',rows:[]});return}
      const result=unwrap(await supabase.from('messages').select('*').in('id',ids).order('created_at',{ascending:false}))
      setModal({kind:'bookmarks',rows:result})
    }catch(error){setNotice(errorText(error))}
  }
  function openSavedMessage(row){close();setCategory('all');setSelected(row.conversation_id);setMobileChat(true);setTimeout(()=>document.getElementById('message-'+row.id)?.scrollIntoView({behavior:'smooth',block:'center'}),180)}
  async function forwardMessages(rows){
    const targets=rooms.filter(item=>forwardTargets.includes(item.id)&&!rows.some(row=>row.conversation_id===item.id))
    if(!targets.length){setNotice('Choisis au moins une autre discussion.');return}
    if(!rows.some(row=>row.body||row.file_path)){setNotice('Ces messages ne peuvent pas être transférés.');return}
    setBusy(true)
    try{
      const forwarded=[]
      for(const row of rows){
        let file=null
        if(row.file_path){let blob;if(demo){const cache=await caches.open('konekt-demo-files'),response=await cache.match('/demo-file/'+row.file_path);if(!response)throw new Error('La pièce jointe n’est plus disponible sur cet appareil.');blob=await response.blob()}else{const result=await supabase.storage.from('chat-files').download(row.file_path);if(result.error)throw result.error;blob=result.data}file=new File([blob],row.file_name||'piece-jointe',{type:blob.type||'application/octet-stream'})}
        forwarded.push({body:row.body||'',file})
      }
      for(const target of targets){for(const item of forwarded){if(item.body&&!await queueMessage(target,item.body))throw new Error('Un message n’a pas pu être transféré.');if(item.file&&!await sendFile(item.file,target))throw new Error('Une pièce jointe n’a pas pu être transférée.')}}
      setNotice(rows.length>1?'Messages transférés.':'Message transféré.')
      setModal(null);setForwardTargets([]);setMenu(null)
    }catch(error){setNotice(errorText(error))}
    finally{setBusy(false)}
  }
  async function deleteMessageForEveryone(row){
    if(!window.confirm('Supprimer définitivement ce message pour tous les participants ?'))return
    try{
      if(demo){const current=read(user.id);update({...current,messages:current.messages.filter(item=>item.id!==row.id),tasks:current.tasks.filter(item=>item.message_id!==row.id)})}
      else{unwrap(await supabase.rpc('delete_message_everyone',{message:row.id}));await reconcile()}
      setMenu(null)
    }catch(error){setNotice(errorText(error))}
  }
  async function hideConversation(item){
    if(!window.confirm('Supprimer cette conversation de ta liste ? Elle restera visible aux autres participants.'))return
    try{
      if(demo){const current=read(user.id);update({...current,hiddenRooms:[...new Set([...(current.hiddenRooms||[]),item.id])]})}
      else{unwrap(await supabase.rpc('hide_conversation',{room:item.id}));const current=read(user.id);update({...current,hiddenRooms:[...new Set([...(current.hiddenRooms||[]),item.id])]})}
      if(selected===item.id){setSelected(null);setMobileChat(false)}
    }catch(error){setNotice(errorText(error))}
  }
  async function toggleTask(task) {
    try {
      if (demo) {
        await lock(user.id,() => {
          const current = read(user.id)
          update({...current,tasks:current.tasks.map(item=>item.id===task.id ? {...item,done:!item.done} : item)})
        })
      } else {
        unwrap(await supabase.rpc('set_task_done',{task_id:task.id,completed:!task.done}))
        await reconcile()
      }
    } catch(error) {setNotice(errorText(error))}
  }
  async function sendFile(file, target = room, previous = null) {
    if (!connected || !target || !file || progress !== null) return false
    const id = previous?.id || newId()
    const path = target.id + '/' + user.id + '/' + id
    const job = {file,target,id,uploaded:previous?.uploaded ?? false}
    setUpload(job);setProgress(0);setNotice('')
    try {
      if (!job.uploaded) {
        if (demo) {
          const cache = await caches.open('konekt-demo-files')
          const reader = file.stream().getReader()
          let received = 0
          const bytes = new ReadableStream({async pull(controller) {
            const {done,value} = await reader.read()
            if (done) return controller.close()
            received += value.byteLength
            setProgress(Math.round(received / file.size * 100))
            controller.enqueue(value)
          }})
          await cache.put(new Request('/demo-file/' + path), new Response(bytes))
        } else await uploadFile(file,path,setProgress)
        job.uploaded = true
      }
      await queueMessage(target,'',{id,file_path:path,file_name:file.name.slice(0,255)},true)
      setUpload(null)
      return true
    } catch(error) {setNotice(errorText(error));setUpload({...job});return false}
    finally {setProgress(null)}
  }
  async function toggleVoiceRecording(){
    if(recorder.current){recorder.current.stop();recorder.current=null;setRecording(false);return}
    try{
      const media=await navigator.mediaDevices.getUserMedia({audio:true})
      const type=MediaRecorder.isTypeSupported('audio/webm;codecs=opus')?'audio/webm;codecs=opus':'audio/webm'
      const capture=new MediaRecorder(media,{mimeType:type}),chunks=[]
      capture.ondataavailable=event=>{if(event.data.size)chunks.push(event.data)}
      capture.onstop=()=>{media.getTracks().forEach(track=>track.stop());const blob=new Blob(chunks,{type:capture.mimeType||'audio/webm'});if(blob.size){const file=new File([blob],'vocal-'+Date.now()+'.webm',{type:blob.type});sendFile(file)}setRecording(false)}
      recorder.current=capture;capture.start();setRecording(true);setNotice('Enregistrement vocal en cours. Appuie sur le micro pour envoyer.')
    }catch(error){setNotice(error.name==='NotAllowedError'?'Autorise le microphone dans ton navigateur pour enregistrer.':'Microphone indisponible sur cet appareil.')}
  }
  async function download(row) {
    try {
      const link = document.createElement('a')
      if (demo) {
        const cache = await caches.open('konekt-demo-files')
        const response = await cache.match('/demo-file/' + row.file_path)
        if (!response) throw new Error('Fichier indisponible sur cet appareil.')
        link.href = URL.createObjectURL(await response.blob())
      } else {
        const signed = unwrap(await supabase.storage.from('chat-files').createSignedUrl(row.file_path,60,{download:row.file_name}))
        link.href = signed.signedUrl
      }
      link.download = row.file_name
      link.click()
      if (demo) setTimeout(() => URL.revokeObjectURL(link.href),30000)
    } catch(error) {setNotice(errorText(error))}
  }
  useEffect(()=>()=>{if(recorder.current?.state!=='inactive')recorder.current?.stop()},[])
  async function discard(row) {
    try {
      await lock(user.id,() => {
        const current = read(user.id)
        update({...current,queue:current.queue.filter(item => item.id !== row.id)})
      })
    } catch(error) {setNotice(errorText(error))}
  }
  const [audioPlace,setAudioPlace]=useState('Salon')
  const open = item => {setNotice('');setModal(item)}
  const close = () => {setNotice('');setModal(null)}
  function isRoomMuted(id){const until=roomOptions[id]?.muteUntil;if(!until)return false;if(until==='forever')return true;const expiry=Date.parse(until);return Number.isFinite(expiry)&&expiry>Date.now()}
  async function updateRoomOptions(id,patch,confirmation='Préférences de la discussion enregistrées.'){const next={...preferences,roomOptions:{...roomOptions,[id]:{...roomOptions[id],...patch}}};return saveAppearance(data.profile?.photo??null,next,confirmation)}
  const chooseRoom = id => {setSelected(id);setDraft('');setReplyTarget(null);setMenu(null);setRoomMenu(null);setMobileChat(true);if(roomOptions[id]?.forceUnread)updateRoomOptions(id,{forceUnread:false},'Discussion marquée comme lue.').catch(error=>console.warn('Impossible de mettre à jour la discussion',error))}
  const showMenu = row => { if (!row.queued) setMenu(row.id) }
  function openRoomMenu(id,x,y){setRoomMenu({id,x:Math.max(8,Math.min(x,window.innerWidth-270)),y:Math.max(8,Math.min(y,window.innerHeight-430))});setMenu(null)}
  function beginRoomPress(event,id){if(event.pointerType!=='touch')return;roomLongPress.current=false;roomPressPoint.current={x:event.clientX,y:event.clientY,id};clearTimeout(roomPressTimer.current);const x=event.clientX,y=event.clientY;roomPressTimer.current=setTimeout(()=>{roomLongPress.current=true;openRoomMenu(id,x,y);if(navigator.vibrate)navigator.vibrate(10)},520)}
  function moveRoomPress(event){if(!roomPressPoint.current)return;const dx=event.clientX-roomPressPoint.current.x,dy=event.clientY-roomPressPoint.current.y;if(Math.hypot(dx,dy)>10){clearTimeout(roomPressTimer.current);roomPressPoint.current=null}}
  function endRoomPress(){clearTimeout(roomPressTimer.current);roomPressPoint.current=null}

  const accent = colors[preferences.accent] || (/^#[0-9a-f]{6}$/i.test(preferences.accent) ? preferences.accent : colors.indigo)
  const rgb = accent.slice(1).match(/../g).map(channel=>parseInt(channel,16)/255)
  const luminosity = rgb.map(channel=>channel<=.04045 ? channel/12.92 : ((channel+.055)/1.055)**2.4)
  const bright = luminosity[0]*.2126 + luminosity[1]*.7152 + luminosity[2]*.0722 > .25
  const wall = preferences.background==='salon' ? 'url(/salon.webp)' : preferences.background==='custom' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(preferences.wallpaper||'') ? 'url('+preferences.wallpaper+')' : 'none'
  const panelTint = isColor(preferences.panelTint)?preferences.panelTint:defaults.panelTint
  const panelRgb=panelTint.slice(1).match(/../g).map(channel=>parseInt(channel,16)/255),panelLum=panelRgb.map(channel=>channel<=.04045?channel/12.92:((channel+.055)/1.055)**2.4),panelBright=panelLum[0]*.2126+panelLum[1]*.7152+panelLum[2]*.0722>.43
  const glassTransparency=Math.max(preferences.themeId==='aura_glass'?80:25,Math.min(95,Number(preferences.glassTransparency??(preferences.themeId==='aura_glass'?82:58))))
  return <div className="app-shell" style={{'--app-wall':applicationWallpaper(preferences),'--panel-tint':panelTint}}><div className={'app theme-'+preferences.background+(preferences.themeId?' theme-studio-'+preferences.themeId:'')+(preferences.transparent?' interface-transparent':'')} style={{'--choice':accent,'--bubble-ink':bright?'#15182d':'#fff','--control-accent':bright?accent:'#b4bcf1','--wall':wall,'--panel-ink':panelBright?'#17202a':'#f5f7ff','--panel-muted':panelBright?'#465363':'#d4dbe0','--glass-transparency':glassTransparency+'%','--glass-opacity':(100-glassTransparency)+'%','--glass-shade':String(Math.max(.025,(100-glassTransparency)/100*.24)),'--glass-blur':Math.max(0,Math.min(8,Number(preferences.glassBlur??4)))+'px','--glass-reflection':Math.max(0,Math.min(100,Number(preferences.glassReflection??42)))+'%',...(activeTheme?{'--theme-bg':activeTheme.background,'--theme-secondary':activeTheme.secondary,'--theme-surface':activeTheme.surface,'--theme-text':activeTheme.text,'--theme-muted':activeTheme.muted,'--theme-border':activeTheme.border,'--theme-accent':activeTheme.accent,'--theme-sent':activeTheme.sent,'--theme-received':activeTheme.received,'--theme-art':`url(${activeTheme.art})`}:{})}}>
    <header className="topbar">
      <Logo/>
      <div className="top-actions">
        <InstallButton/>
        {demo && <button title="Simuler une coupure réseau" className="demo-tag" aria-pressed={simulate} onClick={()=>setSimulate(!simulate)}>Démo</button>}
        <span className={'status ' + (!connected ? 'offline' : '')}>{connected ? <Wifi size={16}/> : <WifiOff size={16}/>}<span>{connected ? 'En ligne' : 'Hors ligne'}</span></span>
      </div>
      <div className="top-right"><button className="credit" onClick={()=>open({kind:'wallet'})}><Coins size={17}/><strong>{currency.format(credits)}</strong><span>crédits</span></button>
        <button className="profile" title="Paramètres du compte" aria-label="Paramètres du compte" onClick={()=>open({kind:'profile'})}><Face person={data.profile}/></button></div>
    </header>
    <div className={'workspace ' + (mobileChat ? 'mobile-chat ' : '') + (!tasksOpen ? 'tasks-closed ' : '') + (!room?'no-room-state':'')}>
      <aside className="sidebar" aria-label="Discussions">
        <div className="sidebar-head"><div className="section-title"><h1>Discussions</h1><div className="section-actions"><details className="sidebar-actions"><summary aria-label="Plus d’options" title="Plus d’options"><Ellipsis size={22}/></summary><div className="sidebar-actions-menu" role="menu"><button role="menuitem" disabled={!connected} onClick={event=>{event.currentTarget.closest('details')?.removeAttribute('open');open({kind:'room'})}}><UsersRound size={17}/> Créer un Hub</button><button role="menuitem" onClick={event=>{event.currentTarget.closest('details')?.removeAttribute('open');openSavedMessages()}}><Star size={17}/> Messages enregistrés</button><button role="menuitem" onClick={event=>{event.currentTarget.closest('details')?.removeAttribute('open');open({kind:'wallet'})}}><Wallet size={17}/> Portefeuille & Recharge</button></div></details><button className="square" aria-label="Ajouter une personne" title="Ajouter une personne" disabled={!connected} onClick={()=>open({kind:'people'})}><Plus size={21}/></button></div></div>
          <label className="search"><Search size={17}/><input placeholder="Rechercher une discussion" aria-label="Rechercher une discussion" value={query} onChange={event=>setQuery(event.target.value)}/></label>
          <div className="tabs" aria-label="Catégorie">{Object.entries({all:'Toutes',...labels,hubs:'Hubs',unread:'Non lues'}).map(([key,label])=><button key={key} title={key==='personal' ? 'Famille et amis' : key==='work' ? 'Collègues, études et projets' : key==='hubs' ? 'Espaces à plusieurs' : key==='unread'?'Discussions avec de nouveaux messages':'Toutes les discussions'} aria-pressed={category===key} onClick={()=>{setCategory(key);setSelected(null);setDraft('');setMenu(null)}}>{label}{key==='unread'&&<b className="unread-total">{unreadTotal}</b>}</button>)}</div>
        </div>
        <div className="story-strip"><div className="story-own"><button className="story-chip own-story" aria-label={ownStory?'Voir ma story':'Ajouter un statut'} onClick={()=>ownStory?open({kind:'story-view',story:ownStory}):open({kind:'story-compose'})}>{ownStory?<Face person={{display_name:data.profile?.display_name,photo:data.profile?.photo}}/>:<span><Plus size={15}/></span>}<small>{ownStory?'Ma story':'Ajouter un statut'}</small></button>{ownStory&&<button className="story-add" aria-label="Ajouter une autre story" title="Ajouter une autre story" onClick={()=>open({kind:'story-compose'})}><Plus size={13}/></button>}</div>{[...new Map(stories.filter(item=>item.user_id!==user.id).map(item=>[item.user_id,item])).values()].slice(0,8).map(item=><button className={'story-chip '+(item.viewed_by_me?'story-viewed':'story-unviewed')} key={item.user_id} onClick={()=>open({kind:'story-view',story:item})}><Face person={{display_name:item.display_name||item.handle||'Ami',photo:item.photo}}/><small>{item.display_name?.split(' ')[0]||item.handle||'Ami'}</small></button>)}</div>
        <div className="room-list">{visibleRooms.map((item,index)=>{
          const last = [...data.messages].reverse().find(row=>row.conversation_id===item.id)
          const unread=unreadCounts.get(item.id)||0
          const roomOption=roomOptions[item.id]||{}
          return <div className="room-row" key={item.id}><button id={`room-${item.id}`} className={'room ' + (room?.id===item.id ? 'active ' : '')+(unread?'has-unread':'')+(roomOption.pinned?' is-pinned':'')} aria-haspopup="menu" aria-expanded={roomMenu?.id===item.id} onContextMenu={event=>{event.preventDefault();openRoomMenu(item.id,event.clientX,event.clientY)}} onPointerDown={event=>beginRoomPress(event,item.id)} onPointerMove={moveRoomPress} onPointerUp={endRoomPress} onPointerCancel={endRoomPress} onKeyDown={event=>{if(event.key==='ContextMenu'||(event.shiftKey&&event.key==='F10')){event.preventDefault();const box=event.currentTarget.getBoundingClientRect();openRoomMenu(item.id,box.left+20,box.top+20)}}} onClick={()=>{if(roomLongPress.current){roomLongPress.current=false;return}chooseRoom(item.id)}}>
            {item.contact ? <Face person={item.person||{display_name:item.title,photo:item.photo}}/> : <Avatar item={item} index={index}/>}<span className="room-copy"><strong>{item.title}</strong><small>{last?.body || last?.file_name || (item.hub_kind ? (item.hub_kind==='work'?'Hub de travail':'Hub de conversation') : 'Nouvelle discussion')}</small></span>
            {(last||unread>0||roomOption.pinned||isRoomMuted(item.id))&&<span className="room-indicators">{roomOption.pinned&&<Pin size={13} aria-label="Épinglée"/>}{isRoomMuted(item.id)&&<span title="Notifications en silencieux">◌</span>}{last&&<time>{messageTime(last)}</time>}{unread>0&&<b className="unread-count" aria-label={`${unread} message${unread>1?'s':''} non lu${unread>1?'s':''}`}>{unread>99?'99+':unread}</b>}</span>}
          </button></div>
        })}{!visibleRooms.length && <p className="side-empty">{query ? 'Aucun résultat.' : category==='personal'||category==='work' ? 'Aucune discussion ici. Tes salons sont dans l’onglet Hubs.' : category==='hubs' ? 'Aucun salon disponible. Demande à un membre de t’ajouter, puis actualise la liste.' : 'Aucune discussion dans cet onglet.'}</p>}</div>
        {roomMenu&&(()=>{const selectedRoom=classifiedRooms.find(candidate=>candidate.id===roomMenu.id);if(!selectedRoom)return null;const roomOption=roomOptions[selectedRoom.id]||{},muted=isRoomMuted(selectedRoom.id);return <div className="room-context-menu" role="menu" aria-label={`Actions pour ${selectedRoom.title}`} style={{left:roomMenu.x,top:roomMenu.y}}><button role="menuitem" autoFocus onClick={()=>{chooseRoom(selectedRoom.id);setRoomMenu(null)}}><MessageCircle size={16}/> Ouvrir la discussion</button><button role="menuitem" onClick={()=>{updateRoomOptions(selectedRoom.id,{pinned:!roomOption.pinned},roomOption.pinned?'Discussion désépinglée.':'Discussion épinglée en haut.');setRoomMenu(null)}}><Pin size={16}/> {roomOption.pinned?'Désépingler':'Épingler en haut'}</button><div className="room-mute-options"><strong>{muted?'Réactiver les notifications':'Mettre en silencieux'}</strong>{muted?<button role="menuitem" onClick={()=>{updateRoomOptions(selectedRoom.id,{muteUntil:null});setRoomMenu(null)}}>Réactiver</button>:<>{[['1h',1],['8h',8],['24h',24],['Toujours',0]].map(([label,hours])=><button role="menuitem" key={label} onClick={()=>{const muteUntil=hours===0?'forever':new Date(Date.now()+Number(hours)*3600000).toISOString();updateRoomOptions(selectedRoom.id,{muteUntil});setRoomMenu(null)}}>{label}</button>)}</>}</div><button role="menuitem" onClick={()=>{updateRoomOptions(selectedRoom.id,{forceUnread:!roomOption.forceUnread},roomOption.forceUnread?'Discussion marquée comme lue.':'Discussion marquée comme non lue.');setRoomMenu(null)}}><Check size={16}/> {roomOption.forceUnread?'Marquer comme lue':'Marquer comme non lue'}</button><button className="destructive" role="menuitem" onClick={()=>{setRoomMenu(null);hideConversation(selectedRoom)}}><Trash2 size={16}/> Supprimer la discussion…</button></div>})()}
      </aside>
      {room ? <main className="conversation" aria-label={room.title}>
        <header className="conversation-head"><button className="icon mobile-back" aria-label="Retour aux discussions" onClick={()=>setMobileChat(false)}><ChevronLeft/></button>{activeContact ? <button className="contact-face" aria-label={'Profil de '+room.title} onClick={()=>open({kind:'contact',person:activeContact})}><Face person={activeContact}/></button> : <Avatar item={room} index={rooms.indexOf(room)}/>}
          <div className="conversation-title"><h2>{room.title}</h2><span>{room.hub_kind ? (room.hub_kind==='work'?'Hub de travail':'Hub de conversation') : labels[room.category]}</span></div>
          {(activeContact||room.hub_kind)&&<VoiceCallLauncher room={room} user={user} connected={connected}/>}
          {room.hub_kind==='lounge'&&<button className="subtle-btn lounge-access" aria-label="Accéder à la scène du salon" onClick={()=>setLoungeExpanded(true)}><span className="lounge-access-wide">Accéder au salon</span><span className="lounge-access-compact">Scène</span></button>}
          <button className="icon task-toggle" title="Tâches du groupe" aria-label="Tâches du groupe" aria-expanded={tasksOpen} onClick={()=>setTasksOpen(!tasksOpen)}><ClipboardList size={20}/></button>
        </header>
        {pinnedMessage&&<button className="pinned-message-banner" onClick={()=>{if(pinnedRow)document.getElementById('message-'+pinnedRow.id)?.scrollIntoView({behavior:'smooth',block:'center'})}}><Pin size={15}/><span><strong>Message épinglé</strong><small>{pinnedRow?.body||pinnedRow?.file_name||'Afficher le message épinglé'}</small></span></button>}
        {selectionMode&&<div className="message-selection-toolbar"><strong>{selectedMessages.length} sélectionné{selectedMessages.length===1?'':'s'}</strong><button className="subtle-btn" disabled={!selectedMessages.length} onClick={copySelectedMessages}><Copy size={15}/> Copier</button><button className="subtle-btn" disabled={!selectedMessages.length} onClick={()=>{setForwardTargets([]);setModal({kind:'forward',rows:selectedMessages})}}><Forward size={15}/> Transférer</button><button className="subtle-btn destructive" disabled={!selectedMessages.length} onClick={deleteSelectedMessages}><Trash2 size={15}/> Supprimer</button><button className="icon" aria-label="Quitter la sélection" onClick={()=>{setSelectionMode(false);setSelectedMessageIds([])}}><X size={16}/></button></div>}
        {room.hub_kind==='lounge' && <Lounge key={room.id} room={room} profile={data.profile} userId={user.id} demo={demo} connected={connected} ambienceActive={modal?.kind!=='ludo'} messages={messages} expanded={loungeExpanded} onExpandedChange={setLoungeExpanded} onSendMessage={sendText} onAudioPlace={setAudioPlace} onGame={target=>open({kind:'ludo',room:target})} friends={contacts.filter(person=>person.relationship==='friend')} credits={credits} onInvite={inviteToHub} onRefresh={reconcile}/>}
        <div className="stream" ref={stream} onClick={()=>setMenu(null)}>
          {messages.length ? <div className="divider"><span>Discussion</span></div> : <div className="conversation-empty"><MessageCircle size={30}/><p>Envoyez le premier message.</p></div>}
          {messages.map(row => {
            const own = row.sender_id===user.id
            const missedCall=row.message_type==='missed_call'
            const missedKind=row.call_kind==='video'?'video':'voice'
            const quoted=row.reply_to?data.messages.find(message=>message.id===row.reply_to):null
            const rowReactions=(data.reactions||[]).filter(item=>item.message_id===row.id)
            const reactionGroups=[...new Set(rowReactions.map(item=>item.emoji))].map(emoji=>({emoji,count:rowReactions.filter(item=>item.emoji===emoji).length,mine:rowReactions.some(item=>item.emoji===emoji&&item.user_id===user.id)}))
            const isBookmarked=(data.bookmarks||[]).some(item=>item.message_id===row.id&&item.user_id===user.id)
            const isPinned=pinnedMessage?.message_id===row.id
            return <article id={'message-'+row.id} key={row.id} className={'message ' + (own ? 'own ' : '')+(missedCall?'call-event':'')+(selectedMessageIds.includes(row.id)?' selected-message':'')} onClick={selectionMode?event=>{if(event.target.closest('button,a,input'))return;setSelectedMessageIds(current=>current.includes(row.id)?current.filter(id=>id!==row.id):[...current,row.id])}:undefined} onContextMenu={event=>{event.preventDefault();if(!missedCall)showMenu(row)}}
              onTouchStart={()=>{if(!missedCall)touch.current=setTimeout(()=>showMenu(row),550)}} onTouchEnd={()=>clearTimeout(touch.current)} onTouchCancel={()=>clearTimeout(touch.current)} onTouchMove={()=>clearTimeout(touch.current)}>
              {selectionMode&&<label className="message-select"><input type="checkbox" aria-label="Sélectionner le message" checked={selectedMessageIds.includes(row.id)} onChange={()=>setSelectedMessageIds(current=>current.includes(row.id)?current.filter(id=>id!==row.id):[...current,row.id])}/></label>}{!own && <div className="sender-avatar">{row.sender_name.slice(0,1).toUpperCase()}</div>}
              <div className="message-content">
                {!own && <strong className="sender">{room.contact ? room.title : row.sender_name}</strong>}
                <div className="bubble">{missedCall?<div className="missed-call-card"><PhoneMissed size={19}/><span><strong>{missedKind==='video'?'Appel vidéo manqué':'Appel vocal manqué'}</strong><small>{own?'Appel sortant sans réponse':'Appel manqué de '+row.sender_name}</small></span><button className="missed-call-recall subtle-btn" disabled={!connected} onClick={event=>{event.stopPropagation();window.dispatchEvent(new CustomEvent('konekt-call-command',{detail:{action:'start',room:{id:room.id,title:room.title,hub_kind:room.hub_kind||null},kind:missedKind}}))}}><Phone size={15}/> Rappeler</button></div>:<>{row.reply_to&&<div className="message-quote"><strong>{quoted?.sender_name||'Message cité'}</strong><span>{quoted?.body||quoted?.file_name||'Réponse à un message'}</span></div>}{row.body}{row.file_path && (/\.(webm|ogg|mp3|wav|m4a|aac)$/i.test(row.file_name||'')?<AudioMessage row={row} demo={demo}/>:/\.(jpe?g|png|webp|gif|avif)$/i.test(row.file_name||'')?<ImageMessage row={row} demo={demo} download={()=>download(row)}/>:<button className="download" disabled={!!row.queued || (!connected && !demo)} onClick={()=>download(row)}><ArrowDownToLine size={17}/>{row.file_name}</button>)}</>}</div>
                {!!reactionGroups.length&&<div className="message-reactions" aria-label="Réactions au message">{reactionGroups.map(item=><button type="button" key={item.emoji} aria-pressed={item.mine} onClick={()=>toggleMessageReaction(row,item.emoji)}>{item.emoji} <small>{item.count}</small></button>)}</div>}
                <div className="meta"><time>{messageTime(row)}</time>{isPinned&&<Pin size={12} title="Épinglé"/>}{isBookmarked&&<Star size={12} title="Dans tes favoris"/>}{row.queued ? <span>{row.failed ? 'Échec de synchronisation' : row.cost ? 'En attente · 10 crédits' : 'En attente'}</span> : own && preferences.privacy?.readReceipts!==false && (row.read_at?<CheckCheck size={14} className="read-receipt" title="Lu"/>:<Check size={13} title="Envoyé"/>)}
                {row.failed && <button className="text-btn" title={row.failed} onClick={()=>discard(row)}>Retirer</button>}</div>
              </div>
              {!row.queued&&!missedCall && <div className="message-actions" onClick={event=>event.stopPropagation()}><button className="icon" aria-label="Options du message" aria-expanded={menu===row.id} onClick={()=>setMenu(menu===row.id ? null : row.id)}><Ellipsis size={18}/></button>
              {menu===row.id && <div className="message-menu"><div className="quick-reactions">{['👍','❤️','😂','😮','😢','🙏'].map(emoji=><button type="button" key={emoji} aria-label={'Réagir '+emoji} onClick={()=>toggleMessageReaction(row,emoji)}>{emoji}</button>)}<button type="button" aria-label="Plus de réactions" onClick={()=>setEmojiPickerFor(emojiPickerFor===row.id?null:row.id)}>＋</button></div>{emojiPickerFor===row.id&&<div className="extra-reactions">{['🔥','🎉','👏','🥰','😡','✨','💯','🤔'].map(emoji=><button type="button" key={emoji} onClick={()=>toggleMessageReaction(row,emoji)}>{emoji}</button>)}</div>}<button className="task-action" disabled={!connected} onClick={()=>{setReplyTarget(row);setMenu(null);requestAnimationFrame(()=>composerInput.current?.focus())}}><MessageCircle size={16}/> Répondre</button><button className="task-action" disabled={!row.body} onClick={()=>copyMessage(row)}><Copy size={15}/> Copier</button><button className="task-action" disabled={!connected||(!row.body&&!row.file_path)} onClick={()=>{setForwardTargets([]);setMenu(null);setModal({kind:'forward',row})}}><Forward size={15}/> Transférer</button><button className="task-action" disabled={!connected} onClick={()=>togglePinnedMessage(row)}><Pin size={15}/> {isPinned?'Désépingler':'Épingler'}</button><button className="task-action" onClick={()=>toggleMessageBookmark(row)}><Star size={15}/> {isBookmarked?'Retirer des favoris':'Marquer comme important'}</button><button className="task-action" onClick={()=>{setSelectionMode(true);setSelectedMessageIds(current=>current.includes(row.id)?current:[...current,row.id]);setMenu(null)}}><Check size={15}/> Sélectionner</button><button className="task-action" disabled={!connected} onClick={()=>{setMenu(null);open({kind:'task',row})}}><ClipboardList size={16}/> Créer une tâche</button><button className="task-action" onClick={()=>hideMessage(row)}><Trash2 size={15}/> Supprimer pour moi</button>{own&&<button className="task-action destructive" onClick={()=>deleteMessageForEveryone(row)}><Trash2 size={15}/> Supprimer pour tous</button>}</div>}</div>}
            </article>
          })}
        </div>
        <div className="compose-area">
          {progress !== null && <div className="transfer" role="status"><span>Envoi de {upload?.file.name} · {progress} %</span><progress max="100" value={progress}/></div>}
          {progress === null && upload && <button className="text-btn" disabled={!connected} onClick={()=>sendFile(upload.file,upload.target,upload)}>Reprendre l’envoi du fichier</button>}
          {notice && !modal && <p role="alert" className="notice">{notice}</p>}
          {replyTarget&&<div className="reply-compose-preview"><div><strong>Réponse à {replyTarget.sender_name||'ce message'}</strong><span>{replyTarget.body||replyTarget.file_name||'Message joint'}</span></div><button type="button" className="icon" aria-label="Annuler la réponse" onClick={()=>setReplyTarget(null)}><X size={17}/></button></div>}
          <form className="composer" onSubmit={send}>
            <input ref={fileInput} type="file" hidden onChange={event=>{const file=event.target.files[0];event.target.value='';sendFile(file)}}/>
            <button className={'icon voice-button '+(recording?'recording':'')} type="button" aria-label={recording?'Terminer et envoyer le vocal':'Enregistrer un message vocal'} title={recording?'Terminer l’enregistrement':'Message vocal'} disabled={!connected||progress!==null} onClick={toggleVoiceRecording}><Mic size={19}/></button>
            <button className="icon" type="button" aria-label="Joindre un fichier" title="Joindre un fichier" disabled={!connected || progress!==null} onClick={()=>fileInput.current.click()}><Paperclip size={21}/></button>
            <input ref={composerInput} aria-label="Message" placeholder="Écrire un message…" maxLength={4000} value={draft} onChange={event=>setDraft(event.target.value)}/>
            <button className="send" aria-label="Envoyer le message" type="submit" disabled={!draft.trim() || busy}><Send size={18}/></button>
          </form>
          <div className="compose-meta"><span><Activity size={13}/>{pendingCount ? currency.format(pendingCount) + ' en attente' : connected ? 'Envoi gratuit' : '10 crédits/message · envoi à la reconnexion'}{failedCount ? ' · ' + failedCount + ' en échec' : ''}</span><span>Entrée pour envoyer</span></div>
        </div>
      </main> : <main className="conversation no-room"><div className="conversation-empty"><MessageCircle size={36}/><h2>Vos discussions</h2><p>Créez une discussion avec un autre membre.</p><button className="primary" disabled={!connected} onClick={()=>open({kind:'people'})}>Ajouter une personne</button></div>{notice && <p role="alert" className="notice">{notice}</p>}</main>}
      {room && tasksOpen && <aside className="task-panel" aria-label="Tâches du groupe">
        <header><div className="task-mark"><ClipboardList size={20}/></div><button className="icon" aria-label="Masquer les tâches" onClick={()=>setTasksOpen(false)}><X size={18}/></button></header>
        <h2>Tâches du groupe</h2><p className="task-count">{tasks.filter(task=>task.done).length} / {tasks.length} terminées</p>
        <div className="task-list">{tasks.map(task=><div className={'task-card ' + (task.done?'done':'')} key={task.id}><input aria-label={'Marquer ' + task.title} type="checkbox" checked={task.done} disabled={!connected} onChange={()=>toggleTask(task)}/><div><strong>{task.title}</strong><span><CalendarDays size={14}/>{day.format(new Date(task.due_on + 'T12:00:00'))}</span></div></div>)}</div>
        <div className="task-tip"><CircleHelp size={18}/><p>Faites un clic droit ou un appui long sur un message pour créer une tâche.</p></div>
      </aside>}
    </div>
    {!demo&&<><CallInviteInbox soundEnabled={preferences.notifications?.calls!==false} soundId={selectedCallSound} volume={preferences.notifications?.volume??1} audioContextRef={notificationContext}/><CallManager user={user} userDisplay={data.profile||{handle:'Konekt+ member'}} friends={contacts.filter(person=>person.relationship==='friend')} connected={connected} soundEnabled={preferences.notifications?.calls!==false} soundId={selectedCallSound} notificationVolume={preferences.notifications?.volume??1} audioContextRef={notificationContext} push={sendPush}/></>}
    {!!gameInvites.length&&<GameInviteInbox invites={gameInvites} onAnswer={answerGameInvite}/>}
    {modal?.kind==='insufficient' && <Modal title="Crédits insuffisants" close={close}><p>{insufficient}</p><button className="primary" onClick={()=>open({kind:'wallet'})}>Voir les recharges</button></Modal>}
    {modal?.kind==='wallet' && <Modal title="Portefeuille & Recharge" close={close}>
      <div className="wallet-total"><Coins size={23}/><strong>{currency.format(credits)}</strong> crédits disponibles</div>
      <p>Un message mis en attente hors ligne coûte 10 crédits.</p><div className="packs">{packs.map(pack=><button key={pack} className="pack" onClick={()=>open({kind:'pay',pack})}><Coins size={19}/><strong>{currency.format(pack)} crédits</strong><ChevronRight size={16}/></button>)}</div>
      {!!data.entries.length && <><h3>Derniers mouvements</h3><ul className="ledger">{data.entries.slice(0,6).map(entry=><li key={entry.id}><span>{entry.reference==='welcome' ? 'Crédits de bienvenue' : entry.delta>0 ? 'Recharge' : 'Message hors ligne'}</span><strong>{entry.delta>0?'+':''}{entry.delta}</strong></li>)}</ul></>}
    </Modal>}
    {modal?.kind==='pay' && <Modal title={currency.format(modal.pack)+' crédits'} close={close}><p>Le paiement Mobile Money sera disponible après activation du prestataire.</p><button className="primary" onClick={()=>open({kind:'wallet'})}>Retour au portefeuille</button></Modal>}
    {modal?.kind==='ludo' && <LudoBoundary key={modal.room?.id||'ludo'} close={close}><Ludo close={()=>{focusAmbience('Salon');window.dispatchEvent(new CustomEvent('konekt-audio-resume',{detail:'Salon'}));close()}} roomId={modal.room?.id} userId={user.id} demo={demo} connected={connected} friends={contacts.filter(person=>person.relationship==='friend')} onInviteFriend={inviteToGame}/></LudoBoundary>}
    {modal?.kind==='story-compose' && <StoryComposer close={close} publish={publishStory} busy={busy} notice={notice} demo={demo} connected={connected} uploadProgress={storyUploadProgress} audience={preferences.privacy?.storyAudience||'friends'}/>}
    {modal?.kind==='story-view' && <StoryViewer story={modal.story} stories={stories.filter(item=>item.user_id===modal.story.user_id)} close={close} onView={recordStoryView} onLike={toggleStoryLike} isOwn={modal.story.user_id===user.id} demo={demo} onReply={body=>{close();if(modal.story.user_id!==user.id)openPerson({handle:modal.story.handle,display_name:modal.story.display_name||modal.story.handle},'personal').then(()=>sendText(body))}}/>}
    {modal?.kind==='privacy' && <Modal title="Confidentialité & sécurité" close={close} className="settings-dialog"><form className="privacy-form" onSubmit={savePrivacy}><label>Qui peut voir mes stories ?<select name="storyAudience" defaultValue={preferences.privacy?.storyAudience||'friends'}><option value="everyone">Tout le monde</option><option value="friends">Mes amis</option><option value="only_me">Personne</option></select></label><label>Qui peut voir quand je suis en ligne ?<select name="onlineVisibility" defaultValue={preferences.privacy?.onlineVisibility||'everyone'}><option value="everyone">Tout le monde</option><option value="friends">Mes amis</option><option value="nobody">Personne</option></select></label><label className="privacy-check"><input type="checkbox" name="readReceipts" defaultChecked={preferences.privacy?.readReceipts!==false}/> Afficher les confirmations de lecture</label><small>Désactive cette option pour masquer les coches sous tes messages.</small><fieldset className="notification-preferences"><legend>Alertes de messages et d’appels</legend><label className="notification-enable"><input type="checkbox" name="messageSound" defaultChecked={preferences.notifications?.messages!==false}/> Son des nouveaux messages</label><label className="notification-enable"><input type="checkbox" name="callSound" defaultChecked={preferences.notifications?.calls!==false}/> Sonnerie des appels entrants</label><label className="notification-tone">Son des messages<select name="messageTone" defaultValue={preferences.notifications?.messageSound||'classic'}>{notificationSounds.map(sound=><option key={sound.id} value={sound.id}>{sound.name}</option>)}</select><button type="button" className="subtle-btn" onClick={()=>previewNotificationSound('message',document.querySelector('[name=messageTone]')?.value||'classic')}>Écouter</button></label><label className="notification-tone">Son des appels<select key={selectedCallSound} name="callTone" defaultValue={selectedCallSound}>{callRingtones.map(sound=><option key={sound.id} value={sound.id}>{sound.name}</option>)}{preferences.notifications?.customCallSound?.path&&<option value="custom">Ma sonnerie importée · {preferences.notifications.customCallSound.name}</option>}</select><button type="button" className="subtle-btn" onClick={previewCallTone}>Écouter</button></label><label className="upload-label call-ringtone-upload"><ImagePlus size={15}/> {ringtoneUploading?'Importation…':'Importer ma sonnerie'}<input type="file" accept="audio/*,.mp3,.wav,.ogg,.aac,.m4a,.webm" disabled={ringtoneUploading||busy||!connected||demo} onChange={uploadCallRingtone}/></label><label className="notification-volume">Volume <input type="range" name="notificationVolume" min="30" max="100" step="5" defaultValue={Math.round((preferences.notifications?.volume??1)*100)} onInput={event=>{event.currentTarget.nextElementSibling.value=event.currentTarget.value+' %'}}/><output>{Math.round((preferences.notifications?.volume??1)*100)} %</output></label><small>Pour les alertes en arrière-plan, installe Konekt+, autorise les notifications et configure la clé VAPID.</small></fieldset><PasswordChangePanel user={user}/><div className="security-card"><div><strong>Connexion biométrique</strong><p>Ajoute une clé d’accès avec Windows Hello, Face ID, une empreinte ou le code de ton appareil.</p></div><button type="button" className="subtle-btn" disabled={busy||demo} onClick={addPasskey}>Ajouter une clé d’accès</button></div><button type="button" className="subtle-btn" disabled={!connected} onClick={async()=>{try{setNotice(await enablePushNotifications())}catch(error){console.warn('Activation des notifications impossible',error);setNotice('Les notifications n’ont pas pu être activées sur cet appareil. Vérifie l’autorisation du navigateur et réessaie.')}}}>Activer les notifications sur cet appareil</button><p className="security-note">Les alertes push peuvent arriver quand Konekt+ est installé et fermé, après activation des notifications et configuration VAPID sur Supabase et Netlify.</p>{notice&&<p role="alert">{notice}</p>}<button className="primary" disabled={busy||ringtoneUploading||!connected&&!demo}>Enregistrer</button></form></Modal>}
    {modal?.kind==='people' && <Modal title="Ajouter une personne" close={close} className="people-dialog"><Directory category={category} demo={demo} contacts={contacts} busy={busy} notice={notice} onChat={openPerson} onAction={socialAction} onHub={()=>open({kind:'room'})}/></Modal>}
    {modal?.kind==='room' && <Modal title="Créer un Hub" close={close} className="hub-dialog"><form onSubmit={createRoom}>
      <label>Nom du Hub<input name="title" required maxLength={80} autoFocus/></label>
      <label>Type de Hub<select name="mode"><option value="work">Hub de travail</option><option value="lounge">Salon de conversation</option></select></label><p className="hub-help">Un salon peut être créé pour toi seul. Tu pourras inviter tes amis ensuite.</p>
      <fieldset className="hub-members"><legend>Membres</legend>{(demo?samples:contacts.filter(person=>person.relationship==='friend')).map(person=><label key={person.handle}><input type="checkbox" name="members" value={person.handle}/><Face person={person}/>{display(person)}</label>)}</fieldset>
      {!demo && <label>Ajouter par @ID<input name="handles" placeholder="@identifiant, @identifiant"/><small>Sépare les identifiants par des virgules.</small></label>}
      {notice && <p role="alert" className="notice">{notice}</p>}<button className="primary" disabled={busy || !connected}>Créer le Hub</button>
    </form></Modal>}
    {modal?.kind==='task' && <Modal title="Créer une tâche" close={close}><form onSubmit={makeTask}><blockquote>{modal.row.body || modal.row.file_name}</blockquote><label>Date limite<input type="date" name="due" autoFocus required/></label>
      {notice && <p role="alert" className="notice">{notice}</p>}<button className="primary" disabled={busy || !connected}>Ajouter aux tâches</button></form></Modal>}
    {modal?.kind==='bookmarks' && <Modal title="Messages enregistrés" close={close}>{modal.rows?.length?<div className="saved-message-list">{modal.rows.map(row=><button type="button" key={row.id} onClick={()=>openSavedMessage(row)}><strong>{row.sender_name||'Message'}</strong><span>{row.body||row.file_name||'Pièce jointe'}</span><small>{data.rooms.find(item=>item.id===row.conversation_id)?.title||'Discussion'}</small></button>)}</div>:<p>Tu n’as pas encore enregistré de message.</p>}</Modal>}
    {modal?.kind==='forward' && <Modal title={modal.rows?.length>1?'Transférer les messages':'Transférer le message'} close={close}><form onSubmit={event=>{event.preventDefault();forwardMessages(modal.rows||[modal.row])}}>{(modal.rows||[modal.row]).map(row=><blockquote key={row.id}>{row.body||row.file_name||'Pièce jointe'}</blockquote>)}<fieldset className="forward-targets"><legend>Choisis une ou plusieurs discussions</legend>{rooms.filter(item=>!(modal.rows||[modal.row]).some(row=>row.conversation_id===item.id)).map(item=><label key={item.id}><input type="checkbox" checked={forwardTargets.includes(item.id)} onChange={event=>setForwardTargets(current=>event.target.checked?[...new Set([...current,item.id])]:current.filter(id=>id!==item.id))}/>{item.title}</label>)}</fieldset>{notice&&<p role="status">{notice}</p>}<button className="primary" disabled={busy||!connected||!forwardTargets.length}>Transférer</button></form></Modal>}
    {modal?.kind==='contact' && modalContact && <Modal title={display(modalContact)} close={close}><div className="contact-card"><Face person={modalContact}/><p>@{modalContact.handle} · {modalContact.online?'En ligne':'Hors ligne'}</p></div>{modalContact.relationship==='friend' ? <label>Classer cet ami<select value={modalContact.category||''} disabled={busy||!connected} onChange={event=>socialAction(modalContact,'classify',event.target.value)}><option value="" disabled>Choisir une catégorie</option>{Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label> : modalContact.relationship==='sent' ? <p>Invitation envoyée</p> : <button className="subtle-btn" disabled={busy||!connected} onClick={()=>socialAction(modalContact,modalContact.relationship==='received'?'accept':'invite')}>{modalContact.relationship==='received'?'Accepter l’invitation':'Inviter comme ami'}</button>}{notice && <p role="alert">{notice}</p>}</Modal>}
    {modal?.kind==='profile' && <Modal title="Paramètres du compte" close={close} className="profile-dialog"><div className="profile-settings"><aside className="profile-settings-side"><div className="settings-identity"><Face person={data.profile||{handle:'',display_name:'Mon profil'}}/><div><strong>{display(data.profile||{display_name:'Mon profil'})}</strong><small>{user.email}</small></div></div><nav className="profile-settings-nav" aria-label="Rubriques des paramètres"><button className="subtle-btn" onClick={()=>open({kind:'appearance'})}><Settings size={16}/> Apparence et photo</button><button className="subtle-btn" onClick={()=>open({kind:'avatar'})}><UserRound size={16}/> Créer ou modifier mon avatar</button><button className="subtle-btn" onClick={()=>open({kind:'privacy'})}><ShieldCheck size={16}/> Confidentialité & sécurité</button></nav></aside><section className="profile-settings-content">
      <p>{user.email}</p>{!demo && <form className="edit-name" onSubmit={saveName}><label>Nom visible<input key={data.profile?.display_name} name="display_name" defaultValue={data.profile?.display_name || ''} maxLength={60} required/></label><button className="text-btn" disabled={!connected}>Enregistrer le nom</button></form>}<form className="edit-name" onSubmit={saveUsername}><label>Identifiant unique @<input key={data.profile?.handle} name="handle" defaultValue={data.profile?.handle||''} minLength={3} maxLength={24} pattern="[A-Za-z0-9_]{3,24}" required/></label><small>3 à 24 lettres, chiffres ou tirets bas. L’identifiant doit rester unique.</small><button className="text-btn" disabled={!connected&&!demo}>Modifier mon identifiant</button></form><p>Partager <strong className="handle">{data.profile?.handle ? '@'+data.profile.handle : '…'}</strong></p><button className="text-btn" disabled={!data.profile} onClick={copyHandle}>Copier mon identifiant</button>
      {demo ? <p>Les échanges de démonstration restent dans ce navigateur.</p> : <button className="primary" onClick={async()=>{try {unwrap(await supabase.auth.signOut({scope:'local'}))} catch(error) {setNotice(errorText(error))}}}><LogOut size={16}/> Se déconnecter</button>}
      {notice && <p role="alert" className="notice">{notice}</p>}
    </section></div></Modal>}
    {modal?.kind==='avatar' && <Modal title="Mon avatar 3D" close={close}><AvatarEditor initial={preferences.avatar} save={avatar=>saveAppearance(data.profile?.photo??null,{...preferences,avatar},'Avatar enregistré.')} busy={busy||(!connected&&!demo)} notice={notice}/></Modal>}
    {modal?.kind==='appearance' && <Modal title="Apparence et photo" close={close} className="settings-dialog"><Appearance profile={data.profile} preferences={preferences} save={saveAppearance} busy={busy||(!connected&&!demo)}/>{notice && <p role="status">{notice}</p>}</Modal>}
  </div></div>
}
function Avatar({item,index}) {
  return <span className={'avatar ' + (item.color || roomColors[index % roomColors.length])+(item.photo?' room-avatar-photo':'')} aria-hidden="true">{item.photo?<img src={item.photo} alt=""/>:item.id==='studio'?<span className="studio-brand-mark"><MessageCircle size={17}/><Plus size={8}/></span>:item.icon || item.title.trim().slice(0,2).toUpperCase()}</span>
}
function GameInviteInbox({invites,onAnswer}){
  return createPortal(<aside className="game-invite-inbox" role="region" aria-label="Invitations à jouer">{invites.map(invite=><article className="game-invite-card" key={invite.invite_id}><div><strong>Invitation Ludo</strong><span>{invite.inviter_name||invite.inviter_handle} t’invite dans {invite.room_title||'un salon'}.</span></div><div className="game-invite-actions"><button className="primary" onClick={()=>onAnswer(invite,'accepted')}>Accepter</button><button className="subtle-btn" onClick={()=>onAnswer(invite,'rejected')}>Refuser</button></div></article>)}</aside>,document.body)
}
function AudioMessage({row,demo}){
  const [source,setSource]=useState('')
  const [error,setError]=useState('')
  useEffect(()=>{
    let active=true,objectUrl=''
    async function load(){
      try{
        if(demo){const cache=await caches.open('konekt-demo-files');const response=await cache.match('/demo-file/'+row.file_path);if(!response)throw Error('Vocal indisponible sur cet appareil.');objectUrl=URL.createObjectURL(await response.blob());if(active)setSource(objectUrl)}
        else{const result=unwrap(await supabase.storage.from('chat-files').createSignedUrl(row.file_path,3600));if(active)setSource(result.signedUrl)}
      }catch(error){if(active)setError(error.message)}
    }
    if(!row.queued)load()
    return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl)}
  },[row.file_path,row.queued,demo])
  return <div className="audio-message">{source?<audio controls preload="none" src={source}/>:<small>{error||'Préparation du vocal…'}</small>}<small>{row.file_name}</small></div>
}
function ImageMessage({row,demo,download}){
  const [source,setSource]=useState(''),[error,setError]=useState('')
  useEffect(()=>{let active=true,objectUrl='';async function load(){try{if(demo){const cache=await caches.open('konekt-demo-files'),response=await cache.match('/demo-file/'+row.file_path);if(!response)throw Error('Image indisponible sur cet appareil.');objectUrl=URL.createObjectURL(await response.blob());if(active)setSource(objectUrl)}else{const signed=unwrap(await supabase.storage.from('chat-files').createSignedUrl(row.file_path,3600));if(active)setSource(signed.signedUrl)}}catch(err){if(active)setError(err.message)}}if(!row.queued)load();return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl)}},[row.file_path,row.queued,demo])
  return <div className="image-message">{source?<a href={source} target="_blank" rel="noreferrer" aria-label={'Ouvrir '+row.file_name}><img src={source} loading="lazy" alt={row.file_name||'Image partagée'} onError={()=>setError('Aperçu indisponible.')}/></a>:<small>{error||'Chargement de l’image…'}</small>}<button className="download" disabled={!!row.queued} onClick={download}><ArrowDownToLine size={16}/>{row.file_name||'Télécharger l’image HD'}</button></div>
}
function Ludo({close,friends=[],roomId=null,userId=null,demo=false,connected=true,onInviteFriend=async()=>{}}){
  const colors=['blue','green','red','gold'],names=['Bleu','Vert','Rouge','Jaune'],start=[13,0,39,26]
  const track=[[6,1],[6,2],[6,3],[6,4],[6,5],[5,6],[4,6],[3,6],[2,6],[1,6],[0,6],[0,7],[0,8],[1,8],[2,8],[3,8],[4,8],[5,8],[6,9],[6,10],[6,11],[6,12],[6,13],[6,14],[7,14],[8,14],[8,13],[8,12],[8,11],[8,10],[8,9],[9,8],[10,8],[11,8],[12,8],[13,8],[14,8],[14,7],[14,6],[13,6],[12,6],[11,6],[10,6],[9,6],[8,5],[8,4],[8,3],[8,2],[8,1],[8,0],[7,0],[6,0]]
  const lanes=[[[1,7],[2,7],[3,7],[4,7],[5,7],[6,7]],[[7,1],[7,2],[7,3],[7,4],[7,5],[7,6]],[[13,7],[12,7],[11,7],[10,7],[9,7],[8,7]],[[7,13],[7,12],[7,11],[7,10],[7,9],[7,8]]]
  const bases=[[[1,10],[4,10],[1,13],[4,13]],[[1,1],[4,1],[1,4],[4,4]],[[10,1],[13,1],[10,4],[13,4]],[[10,10],[13,10],[10,13],[13,13]]]
  const stars=new Set([0,8,13,21,26,34,39,47])
  const [tokens,setTokens]=useState(()=>colors.map(()=>[-1,-1,-1,-1]))
  const [turn,setTurn]=useState(0),[die,setDie]=useState(null),[status,setStatus]=useState('À toi de jouer. Lance le dé.'),[winner,setWinner]=useState(-1)
  const [phase,setPhase]=useState('lobby'),[playerCount,setPlayerCount]=useState(4),[invited,setInvited]=useState([]),[inviteBusy,setInviteBusy]=useState(''),[inviteError,setInviteError]=useState(''),[difficulty,setDifficulty]=useState('standard'),[pawnStyle,setPawnStyle]=useState('royal')
  const [onlineGame,setOnlineGame]=useState(null)
  const gameRef=useRef(null);gameRef.current=onlineGame
  const botTimer=useRef(null)
  useEffect(()=>()=>clearTimeout(botTimer.current),[])
  useEffect(()=>{
    if(demo||!connected||!roomId)return
    let alive=true
    const sync=async()=>{try{const row=unwrap(await supabase.from('ludo_games').select('*').eq('conversation_id',roomId).maybeSingle());if(!alive||!row||!row.player_ids?.includes(userId))return;setOnlineGame(row);setTokens(row.game_state.tokens);setTurn(row.game_state.turn);setDie(row.game_state.die);setWinner(row.game_state.winner);setStatus(row.game_state.status);setPlayerCount(row.player_count);setPhase('game')}catch(error){console.warn('Synchronisation Ludo indisponible',error)}}
    const syncInvites=async()=>{try{const rows=unwrap(await supabase.rpc('list_ludo_room_invites',{p_room_id:roomId}));if(alive)setInvited(rows||[])}catch(error){console.warn('État des invitations Ludo indisponible',error)}}
    sync();syncInvites()
    const channel=supabase.channel('konekt-ludo:'+roomId)
      .on('postgres_changes',{event:'*',schema:'public',table:'ludo_games',filter:'conversation_id=eq.'+roomId},sync)
      .on('postgres_changes',{event:'*',schema:'public',table:'game_invites',filter:'conversation_id=eq.'+roomId},syncInvites)
      .subscribe(()=>{sync();syncInvites()})
    const poll=setInterval(()=>{sync();syncInvites()},3000)
    return()=>{alive=false;clearInterval(poll);supabase.removeChannel(channel)}
  },[demo,connected,roomId,userId])
  const cellKey=(x,y)=>x+','+y
  const pathMap=new Map(track.map(([x,y],index)=>[cellKey(x,y),index]))
  const homeMap=new Map();lanes.forEach((lane,player)=>lane.forEach(([x,y])=>homeMap.set(cellKey(x,y),player)))
  const baseMap=new Map();bases.forEach((base,player)=>base.forEach(([x,y])=>baseMap.set(cellKey(x,y),player)))
  function destination(player,progress,pawn=0){if(progress<0)return bases[player][pawn];if(progress<52)return track[(start[player]+progress)%52];if(progress<58)return lanes[player][progress-52];return [7,7]}
  const currentSeat=onlineGame?Math.max(0,onlineGame.player_ids.indexOf(userId)):0
  const onlineMultiplayer=!!onlineGame&&onlineGame.player_ids.length>1
  const myTurn=onlineMultiplayer?turn===currentSeat:turn===0
  const turnLabel=onlineMultiplayer?(myTurn?'À toi':invited.find(person=>person.user_id===onlineGame.player_ids[turn])?.display_name||'À ton ami'):turn===0?'À toi':'Tour · '+names[turn]
  const valid=tokens[turn].map(progress=>progress===58?false:progress===-1?die===6:progress+die<=57)
  async function persistGame(nextTokens,nextTurn,nextDie,nextWinner,nextStatus){
    const current=gameRef.current;if(!current)return false
    const state={tokens:nextTokens,turn:nextTurn,die:nextDie,winner:nextWinner,status:nextStatus}
    try{const row=unwrap(await supabase.rpc('update_ludo_game',{p_room_id:roomId,p_expected:current.updated_at,p_game_state:state}));setOnlineGame(row);gameRef.current=row;setTokens(row.game_state.tokens);setTurn(row.game_state.turn);setDie(row.game_state.die);setWinner(row.game_state.winner);setStatus(row.game_state.status);return true}
    catch(error){setStatus(error.message==='game_state_changed'?'Un autre joueur vient de jouer. Synchronisation…':error.message||'Impossible de synchroniser le coup.');setTimeout(()=>supabase.from('ludo_games').select('*').eq('conversation_id',roomId).maybeSingle().then(({data})=>{if(data){setOnlineGame(data);setTokens(data.game_state.tokens);setTurn(data.game_state.turn);setDie(data.game_state.die);setWinner(data.game_state.winner);setStatus(data.game_state.status)}}),400);return false}
  }
  function applyMove(current,player,index,rollValue){
    const next=JSON.parse(JSON.stringify(current)),old=next[player][index],progress=old<0?0:old+rollValue
    next[player][index]=progress===57?58:progress
    if(progress<52){const square=(start[player]+progress)%52;if(!stars.has(square))for(let rival=0;rival<playerCount;rival++)if(rival!==player)for(let pawn=0;pawn<4;pawn++){const opponent=next[rival][pawn];if(opponent>=0&&opponent<52&&(start[rival]+opponent)%52===square)next[rival][pawn]=-1}}
    return next
  }
  function botTurn(current,player){
    if(player===0||winner>=0)return
    const rollValue=1+Math.floor(Math.random()*6)
    const options=current[player].map((progress,index)=>({progress,index,valid:progress===58?false:progress===-1?rollValue===6:progress+rollValue<=57})).filter(item=>item.valid)
    if(!options.length){const next=(player+1)%playerCount;setStatus(names[player]+' passe son tour.');botTimer.current=setTimeout(()=>{setTurn(next);if(next)botTurn(current,next);else setStatus('À toi de jouer. Lance le dé.')},560);return}
    setDie(rollValue);setStatus(names[player]+' joue · '+({relaxed:'Détente',standard:'Standard',intermediate:'Intermédiaire',expert:'Expert'}[difficulty])+'.')
    botTimer.current=setTimeout(()=>{
      const scored=options.map(item=>{const progress=item.progress<0?0:item.progress+rollValue,square=progress<52?(start[player]+progress)%52:-1;let score=item.progress<0?5:progress;if(progress===57)score+=difficulty==='expert'?24:12;if(square>=0&&!stars.has(square))for(let rival=0;rival<playerCount;rival++)if(rival!==player)for(const opponent of current[rival])if(opponent>=0&&opponent<52&&(start[rival]+opponent)%52===square)score+=difficulty==='expert'?32:difficulty==='intermediate'?18:8;return {...item,score}})
      const chosen=difficulty==='relaxed'?options[Math.floor(Math.random()*options.length)]:scored.sort((a,b)=>b.score-a.score)[0]
      const next=applyMove(current,player,chosen.index,rollValue);setTokens(next);setDie(null)
      if(next[player].every(value=>value===58)){setWinner(player);setStatus('JOUEUR '+names[player].toUpperCase()+' GAGNE !');return}
      const nextTurn=rollValue===6?player:(player+1)%playerCount;setTurn(nextTurn);setStatus(rollValue===6?names[player]+' rejoue.':'Au tour de '+(nextTurn===0?'toi':names[nextTurn])+'.')
      if(nextTurn)botTimer.current=setTimeout(()=>botTurn(next,nextTurn),560)
    },560)
  }
  function roll(){
    if(phase!=='game'||!myTurn||die!==null||winner>=0)return
    const seat=onlineMultiplayer?currentSeat:0,result=1+Math.floor(Math.random()*6),moves=tokens[seat].map(progress=>progress===58?false:progress===-1?result===6:progress+result<=57)
    if(onlineMultiplayer){
      if(!moves.some(Boolean)){const next=(turn+1)%playerCount;persistGame(tokens,next,null,-1,result===6?'Aucun pion ne peut sortir. Au joueur suivant.':'Aucun mouvement possible. Au joueur suivant.');return}
      persistGame(tokens,turn,result,-1,result===6?'Un 6 permet de sortir un pion.':'Choisis un pion éclairé.');return
    }
    setDie(result)
    if(!moves.some(Boolean)){setStatus(result===6?'Aucun pion ne peut sortir.':'Aucun mouvement possible.');botTimer.current=setTimeout(()=>{setDie(null);if(playerCount>1){setTurn(1);botTurn(tokens,1)}else setStatus('À toi de jouer.')},620)}
    else setStatus(result===6?'Un 6 permet de sortir un pion.':'Choisis un pion éclairé.')
  }
  function movePawn(index){
    if(phase!=='game'||!myTurn||die===null||!valid[index]||winner>=0)return
    const player=onlineMultiplayer?currentSeat:0,rollValue=die,next=applyMove(tokens,player,index,rollValue)
    if(onlineMultiplayer){const won=next[player].every(value=>value===58),nextTurn=won?player:rollValue===6?player:(player+1)%playerCount;persistGame(next,nextTurn,null,won?player:-1,won?'JOUEUR '+names[player].toUpperCase()+' GAGNE !':rollValue===6?names[player]+' rejoue.':'Au tour de '+names[nextTurn]+'.');return}
    setTokens(next);setDie(null)
    if(next[0].every(value=>value===58)){setWinner(0);setStatus('JOUEUR BLEU GAGNE !');return}
    const nextTurn=rollValue===6?0:(1%playerCount);setTurn(nextTurn);setStatus(rollValue===6?'Six ! Tu rejoues.':'Au tour de '+names[nextTurn]+'.')
    if(nextTurn)botTimer.current=setTimeout(()=>botTurn(next,nextTurn),560)
  }
  function squareClass(x,y){
    const key=cellKey(x,y),trackIndex=pathMap.get(key),base=baseMap.get(key),home=homeMap.get(key)
    if(base!==undefined)return 'ludo-cell base-cell '+colors[base]
    if(home!==undefined)return 'ludo-cell home-cell '+colors[home]
    if(trackIndex!==undefined)return 'ludo-cell track-cell '+(stars.has(trackIndex)?'safe':'')+' '+([13,0,39,26].includes(trackIndex)?colors[[13,0,39,26].indexOf(trackIndex)]+'-start':'')
    if(x>=6&&x<=8&&y>=6&&y<=8)return 'ludo-cell center-cell'
    if((x<6&&y<6)||(x>8&&y<6)||(x<6&&y>8)||(x>8&&y>8))return 'ludo-cell base-bg '+colors[y<6?(x<6?1:2):(x<6?0:3)]
    return 'ludo-cell'
  }
  const occupants=new Map()
  for(let player=0;player<playerCount;player++)for(let pawn=0;pawn<4;pawn++){const progress=tokens[player][pawn],key=cellKey(...destination(player,progress,pawn));if(!occupants.has(key))occupants.set(key,[]);occupants.get(key).push({player,pawn,home:progress<0})}
  function reset(){clearTimeout(botTimer.current);setTokens(colors.map(()=>[-1,-1,-1,-1]));setTurn(0);setDie(null);setWinner(-1);setStatus('À toi de jouer. Lance le dé.')}
  async function inviteFriend(friend){if(invited.some(person=>person.handle===friend.handle)||inviteBusy)return;setInviteBusy(friend.handle);setInviteError('');try{await onInviteFriend(roomId,friend);setInvited(current=>current.some(person=>person.handle===friend.handle)?current:[...current,friend])}catch(error){setInviteError(error.message||'Invitation impossible. Vérifie que cette personne est ton amie.')}finally{setInviteBusy('')}}
  async function launch(){
    clearTimeout(botTimer.current)
    if(!demo&&connected&&roomId&&invited.some(person=>person.status==='accepted')){
      setInviteError('')
      try{const row=unwrap(await supabase.rpc('start_ludo_game',{p_room_id:roomId,p_player_count:playerCount}));setOnlineGame(row);gameRef.current=row;setTokens(row.game_state.tokens);setTurn(0);setDie(null);setWinner(-1);setStatus('À toi de jouer. Lance le dé.');setPlayerCount(row.player_count);setPhase('game')}
      catch(error){setInviteError(error.message==='need_one_ready_friend'?'Attends qu’un ami accepte avant de lancer la partie.':error.message||'Impossible de démarrer la partie en ligne.');return}
    }else{setOnlineGame(null);gameRef.current=null;reset();setPhase('game')}
    focusAmbience('Jeu');window.dispatchEvent(new CustomEvent('konekt-game-start'))
  }
  const difficultyLabels={relaxed:'Détente',standard:'Standard',intermediate:'Intermédiaire',expert:'Expert / Stratège'}
  const pawnLabels={royal:'Royal 3D',neon:'Néon Cyber',crystal:'Cristal & Or',classic:'Classique Sculpté'}
  return <Modal title={phase==='lobby'?'Super Ludo · Salon de jeu':'Super Ludo · Konekt+'} close={close} className="ludo-dialog">
    <LudoBoundary close={close} fallback={<p role="status" className="ludo-audio-note">La playlist est momentanément indisponible. La partie reste accessible.</p>}><AmbiencePlayer place="Jeu" label="Playlist de l’hôte" roomId={roomId} userId={userId} demo={demo} connected={connected}/></LudoBoundary>
    {phase==='lobby'?<div className="ludo-lobby">
      <section className="ludo-lobby-main">
        <div className="ludo-lobby-title"><h3>Joueurs dans le salon</h3><span>{Math.min(1+invited.filter(person=>person.status==='accepted').length,playerCount)}/{playerCount}</span></div>
        <div className="ludo-lobby-players"><div className="ludo-lobby-player"><span>🙂</span><div><strong>Moi</strong><small>PRÊT · hôte</small></div></div>
          {invited.slice(0,playerCount-1).map(friend=><div className="ludo-lobby-player" key={friend.id||friend.handle}><span>{(friend.display_name||friend.handle||'A')[0].toUpperCase()}</span><div><strong>{friend.display_name||friend.handle||'Ami'}</strong><small>{friend.status==='accepted'?'PRÊT · a accepté':'INVITATION EN ATTENTE'}</small></div></div>)}
          {Array.from({length:Math.max(0,playerCount-1-invited.length)},(_,index)=><button className="ludo-invite-slot" key={index} onClick={()=>document.getElementById('ludo-friend-list')?.scrollIntoView({block:'nearest'})}>＋ Inviter un ami</button>)}
        </div>
        <div className="ludo-friend-list" id="ludo-friend-list"><strong>Inviter des amis</strong>{friends.length?friends.map(friend=><button className="subtle-btn" key={friend.id||friend.handle} disabled={invited.some(person=>person.handle===friend.handle)||inviteBusy===friend.handle} onClick={()=>inviteFriend(friend)}>＋ {inviteBusy===friend.handle?'Envoi…':friend.display_name||friend.handle}</button>):<small>Ajoute des amis à Konekt+ pour les inviter ici.</small>}</div>{inviteError&&<small className="ludo-invite-error" role="alert">{inviteError}</small>}
        <small className="ludo-room-id">Les invitations sont envoyées à tes amis et restent disponibles jusqu’à leur réponse.</small>
      </section>
      <aside className="ludo-lobby-controls"><label>Nombre de joueurs</label><div className="ludo-count"><button className="subtle-btn" disabled={playerCount<=2} onClick={()=>setPlayerCount(value=>Math.max(2,value-1))}>−</button><strong>{playerCount}</strong><button className="subtle-btn" disabled={playerCount>=4} onClick={()=>setPlayerCount(value=>Math.min(4,value+1))}>＋</button></div>
        <label>Difficulté des adversaires</label><select value={difficulty} onChange={event=>setDifficulty(event.target.value)}>{Object.entries(difficultyLabels).map(([value,label])=><option value={value} key={value}>{label}</option>)}</select>
        <label>Style des pions</label><select value={pawnStyle} onChange={event=>setPawnStyle(event.target.value)}>{Object.entries(pawnLabels).map(([value,label])=><option value={value} key={value}>{label}</option>)}</select>
        <div className={'pawn-preview '+pawnStyle}><i/><i/><i/><i/><small>{pawnLabels[pawnStyle]}</small></div>
        <button className="primary ludo-launch" disabled={invited.some(person=>person.status==='pending')&&!invited.some(person=>person.status==='accepted')} onClick={launch}>{invited.some(person=>person.status==='accepted')?'Lancer avec mes amis →':'Lancer contre l’IA →'}</button><small>{invited.some(person=>person.status==='accepted')?'Les amis prêts rejoignent la même partie en ligne.':'En attente de la réponse de ton ami pour jouer ensemble.'}</small>
      </aside><button className="subtle-btn ludo-lobby-back" onClick={close}>Retour au menu</button>
    </div>:<div className="ludo-layout"><section className="ludo-play"><div className="ludo-score"><span className={'turn-chip '+colors[turn]}>{turnLabel}</span><span>{tokens.slice(0,playerCount).map((group,i)=><b className={colors[i]} key={colors[i]}>{group.filter(n=>n===58).length}/4</b>)}</span></div>
      <div className="ludo-board-wrap"><div className={'ludo-board style-'+pawnStyle} role="grid" aria-label="Plateau de Ludo à quatre couleurs">{Array.from({length:225},(_,n)=>{const x=n%15,y=Math.floor(n/15),key=cellKey(x,y),pieces=occupants.get(key)||[],ci=squareClass(x,y);return <div role="gridcell" key={key} className={ci}>{ci.includes('safe')&&'★'}{pieces.map(({player,pawn,home})=><button key={player+'-'+pawn} aria-label={names[player]+' pion '+(pawn+1)} className={'ludo-pawn '+colors[player]+' '+(player===currentSeat&&myTurn&&die!==null&&valid[pawn]?'movable':'')} disabled={player!==currentSeat||!myTurn||die===null||!valid[pawn]||winner>=0} onClick={()=>movePawn(pawn)} title={home?'Dans sa base':'Déplacer ce pion'}/>)}</div>})}<div className="ludo-center">★</div></div></div><p className="ludo-status" aria-live="polite">{status}</p></section>
      <aside className="ludo-controls"><div className={'ludo-die '+(die?'rolled':'')} aria-label={die?'Résultat du dé : '+die:'Dé à lancer'}>{die??'🎲'}</div><button className="primary" disabled={!myTurn||die!==null||winner>=0} onClick={roll}>{myTurn?'Lancer le dé':turnLabel+' joue…'}</button>{winner>=0&&<><h3>JOUEUR {names[winner].toUpperCase()} GAGNE !</h3>{!onlineMultiplayer&&<button className="subtle-btn" onClick={reset}>Recommencer</button>}</>}<h3>Joueurs</h3>{names.slice(0,playerCount).map((name,i)=><span className={'ludo-player '+colors[i]} key={name}>{onlineMultiplayer?(i===currentSeat?'Toi':invited.find(person=>onlineGame.player_ids[i]===person.user_id)?.display_name||name):i===0?'Toi':name+' · IA'} · {tokens[i].filter(n=>n===58).length}/4 au centre</span>)}<small>{onlineMultiplayer?'Partie en ligne synchronisée avec tes amis.':'Règles classiques : sortie sur 6, captures, cases sûres et arrivée exacte. Niveau : '+difficultyLabels[difficulty]+'.'}</small>{!onlineMultiplayer&&<button className="subtle-btn" onClick={()=>setPhase('lobby')}>Retour au salon</button>}</aside>
    </div>}
  </Modal>
}function StoryComposer({close,publish,busy,notice,demo,connected,uploadProgress,audience='friends'}){
  const [text,setText]=useState(''),[media,setMedia]=useState(null),[styleKey,setStyleKey]=useState('midnight'),[error,setError]=useState(''),[preparing,setPreparing]=useState(false)
  useEffect(()=>()=>{if(media?.preview)URL.revokeObjectURL(media.preview)},[media?.preview])
  async function choose(event){
    const file=event.target.files[0];event.target.value='';if(!file)return;setError('')
    const type=file.type.startsWith('video/')?'video':file.type.startsWith('image/')?'image':null
    if(!type||!(type==='image'||['video/mp4','video/webm'].includes(file.type))){setError('Choisis une image JPG, PNG, WebP ou une vidéo MP4/WebM.');return}
    const preview=URL.createObjectURL(file);setMedia({type,file,preview})
  }
  async function submit(event){event.preventDefault();setError('');if(!text.trim()&&!media)return
    let file=media?.file
    if(file?.size>STORY_MAX_BYTES&&media.type==='video'){setError('La vidéo dépasse la limite de stockage actuelle de 50 Mo. Réduis-la ou découpe-la avant de publier.');return}
    if(file&&media.type==='image'&&(file.size>STORY_MAX_BYTES||styleKey!=='midnight')){setPreparing(true);try{file=await optimizeStoryImage(file,styleKey)}catch(error){setError(error.message||'La photo n’a pas pu être optimisée.');setPreparing(false);return}setPreparing(false)}
    publish({body:text.trim(),media_type:media?.type||'text',media_file:file||null,story_style:styleKey})
  }
  const styleNames={midnight:'Minuit',sunset:'Soleil',lagoon:'Lagune',rose:'Rose',paper:'Papier'}
  return <Modal title="Créer un statut" close={close} className="story-studio-modal">
    <form className="story-studio" onSubmit={submit}>
      <div className="story-studio-tools">
        <label className="story-studio-file"><ImagePlus size={17}/>{media?'Changer le média':'Ajouter une photo ou vidéo'}<input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" onChange={choose}/></label>
        <span className="story-audience">Audience · {audience==='everyone'?'Tout le monde':'Mes amis'}</span>
      </div>
      <div className={'story-studio-preview story-theme-'+styleKey}>
        {media?.type==='image'&&<img src={media.preview} alt="Aperçu du statut" style={{filter:STORY_STYLE_FILTER[styleKey]||'none'}}/>}
        {media?.type==='video'&&<video src={media.preview} controls playsInline/>}
        {!media&&<div className="story-text-preview"><span>STATUT TEXTE</span><p>{text||'Quoi de neuf ?'}</p></div>}
        {media&&text&&<p className="story-caption-preview">{text}</p>}
      </div>
      <div className="story-studio-controls">
        <label className="story-studio-caption">{media?'Ajouter une légende':'Ton message'}<textarea maxLength={500} value={text} onChange={event=>setText(event.target.value)} placeholder={media?'Ajouter une légende…':'Écris ton statut…'}/></label>
        {(!media||media.type==='image')&&<fieldset className="story-styles"><legend>{media?'Style de la photo':'Arrière-plan'}</legend>{Object.entries(styleNames).map(([key,name])=><button type="button" key={key} aria-pressed={styleKey===key} className={'story-style story-theme-'+key} onClick={()=>setStyleKey(key)}><span>{name}</span></button>)}</fieldset>}
        {error&&<p role="alert" className="story-error">{error}</p>}{notice&&<p role="alert" className="story-error">{notice}</p>}
        <small className="story-studio-foot">Expire après 24 h · {audience==='everyone'?'Visible par tous':'Visible par tes amis'}{media?.type==='video'&&!demo&&' · Vidéo limitée à 50 Mo'}</small>
        {uploadProgress!==null&&uploadProgress!==undefined&&<div className="story-upload-progress" role="status"><span>Envoi du média · {uploadProgress}%</span><progress max="100" value={uploadProgress}/></div>}
        <button className="primary story-publish" disabled={busy||preparing||(!demo&&!connected)||(!text.trim()&&!media)}>{preparing?'Optimisation de la photo…':busy?'Publication…':'Publier le statut'}</button>
      </div>
    </form>
  </Modal>
}
function StoryViewer({story,stories=[],close,onReply=()=>{},onView=()=>{},onLike=()=>{},isOwn=false,demo=false}){
  const ordered=stories.length?stories:[story]
  const [index,setIndex]=useState(Math.max(0,ordered.findIndex(item=>item.id===story.id)))
  const current=ordered[Math.min(index,ordered.length-1)]||story
  const media=current.media_url||current.media_data
  const [reply,setReply]=useState(''),[progress,setProgress]=useState(0),[paused,setPaused]=useState(false),[liked,setLiked]=useState(Boolean(current.liked_by_me)),[activity,setActivity]=useState(null),[activityBusy,setActivityBusy]=useState(false),[activityError,setActivityError]=useState(''),viewed=useRef(new Set()),video=useRef(null),onViewRef=useRef(onView);onViewRef.current=onView
  useEffect(()=>{setLiked(Boolean(current.liked_by_me));setActivity(null);setProgress(0);if(!viewed.current.has(current.id)){viewed.current.add(current.id);onViewRef.current(current)}},[current.id])
  useEffect(()=>{if(!video.current)return;if(paused)video.current.pause();else video.current.play().catch(()=>{})},[paused,current.id])
  useEffect(()=>{if(paused||activity)return;let last=performance.now(),elapsed=0;const timer=setInterval(()=>{const now=performance.now(),duration=current.media_type==='video'&&Number.isFinite(video.current?.duration)&&video.current.duration>0?video.current.duration*1000:6500;if(current.media_type==='video'&&video.current&&!video.current.paused){setProgress(Math.min(100,video.current.currentTime/video.current.duration*100));return}elapsed+=now-last;last=now;const value=Math.min(100,elapsed/duration*100);setProgress(value);if(value>=100){clearInterval(timer);setIndex(value=>{if(value+1>=ordered.length){close();return value}return value+1})}},100);return()=>clearInterval(timer)},[current.id,paused,activity,ordered.length])
  useEffect(()=>{const keydown=event=>{if(event.target instanceof HTMLInputElement||event.target instanceof HTMLTextAreaElement)return;if(event.key==='Escape'){close();return}if(event.key==='ArrowRight'){event.preventDefault();step(1)}if(event.key==='ArrowLeft'){event.preventDefault();step(-1)}if(event.key===' '){event.preventDefault();setPaused(value=>!value)}};window.addEventListener('keydown',keydown);return()=>window.removeEventListener('keydown',keydown)},[index,ordered.length])
  const step=delta=>{setProgress(0);setIndex(value=>{const next=value+delta;if(next<0)return 0;if(next>=ordered.length){close();return value}return next})}
  async function openActivity(){setActivityBusy(true);setActivityError('');setPaused(true);setActivity([]);try{const rows=unwrap(await supabase.rpc('story_activity',{target_story:current.id}));setActivity(rows||[])}catch{setActivityError('Impossible de charger l’activité. La migration des interactions doit être appliquée dans Supabase.')}finally{setActivityBusy(false)}}
  async function like(){const next=await onLike(current);if(next!==null)setLiked(Boolean(next))}
  return createPortal(<div className="story-screen" role="dialog" aria-label={'Story de '+(current.display_name||current.handle||'ton ami')} onPointerDown={event=>{if(event.target===event.currentTarget)close()}}><div className="story-screen-card"><div className="story-progress">{ordered.map((item,i)=><span key={item.id||i}><i style={{width:i<index?'100%':i===index?progress+'%':'0%'}}/></span>)}</div><header className="story-screen-head"><Face person={{display_name:current.display_name||current.handle||'Ami',photo:current.photo}}/><div><strong>{current.user_id==='demo'?'Ma story':current.display_name||current.handle||'Ami'}</strong><small>{new Intl.DateTimeFormat('fr-FR',{hour:'2-digit',minute:'2-digit'}).format(new Date(current.created_at||Date.now()))}</small>{isOwn&&<small>{`${current.view_count??0} vues`}</small>}</div>{isOwn&&!demo&&<button className="story-activity-open" onClick={openActivity}><Activity size={17}/> Activité</button>}<button className="icon" onClick={close} aria-label="Fermer"><X/></button></header><div className={'story-screen-media '+(current.media_type==='text'?'story-text-only story-theme-'+(current.story_style||'midnight'):'')} style={{'--story-media-image':media?`url("${media}")`:'none'}} onPointerDown={()=>setPaused(true)} onPointerUp={()=>setPaused(false)} onPointerCancel={()=>setPaused(false)} onClick={event=>{const rect=event.currentTarget.getBoundingClientRect();step(event.clientX<rect.left+rect.width*.35?-1:1)}}>{current.media_type==='image'&&<img src={media} alt="Story" draggable="false"/>}{current.media_type==='video'&&<video ref={video} src={media} autoPlay={!paused} playsInline onTimeUpdate={event=>{if(Number.isFinite(event.currentTarget.duration)&&event.currentTarget.duration)setProgress(event.currentTarget.currentTime/event.currentTarget.duration*100)}} onEnded={()=>step(1)}/ >}{current.body&&<p>{current.body}</p>}<button className="story-step story-step-left" aria-label="Statut précédent" onClick={event=>{event.stopPropagation();step(-1)}}/><button className="story-step story-step-right" aria-label="Statut suivant" onClick={event=>{event.stopPropagation();step(1)}}/></div>{!isOwn?<form className="story-reply" onSubmit={event=>{event.preventDefault();if(reply.trim()){onReply(reply.trim());setReply('')}}}><input value={reply} onFocus={()=>setPaused(true)} onBlur={()=>setPaused(false)} onChange={event=>setReply(event.target.value)} placeholder="Envoyer un message…" aria-label="Répondre à la story"/><button className={'story-like '+(liked?'liked':'')} type="button" onClick={like} aria-label={liked?'Retirer le like':'Aimer ce statut'}><Heart size={21} fill={liked?'currentColor':'none'}/></button>{reply.trim()&&<button className="icon" aria-label="Envoyer la réponse"><Send size={18}/></button>}</form>:<div className="story-own-actions"><span><Eye size={17}/> {current.view_count||0} vues</span></div>}{activity&&<div className="story-activity-panel"><header><strong>Activité du statut</strong><button className="icon" onClick={()=>{setActivity(null);setPaused(false)}} aria-label="Fermer l’activité"><X size={18}/></button></header>{activityBusy?<p>Chargement…</p>:activityError?<p>{activityError}</p>:activity.length?activity.map((row,i)=><div className="story-activity-row" key={row.activity+row.user_id+i}><Face person={{display_name:row.display_name||row.handle,photo:row.photo}}/><div><strong>{row.display_name||row.handle||'Utilisateur'}</strong><small>{row.activity==='like'?'A aimé ton statut':'A vu ton statut'}</small></div>{row.activity==='like'&&<Heart size={16} fill="currentColor"/>}</div>):<p>Aucune vue ou réaction pour ce statut.</p>}</div>}</div></div>,document.body)
}
createRoot(document.getElementById('root')).render(<Root/>)
if(import.meta.env.PROD&&'serviceWorker'in navigator){
  let firstController=navigator.serviceWorker.controller,refreshing=false,waitingForCall=false
  const reloadSafely=()=>{
    if(refreshing)return
    if(window.__KONEKT_CALL_ACTIVE){
      if(!waitingForCall){waitingForCall=true;window.addEventListener('konekt-call-state',event=>{if(!event.detail?.active){waitingForCall=false;reloadSafely()}},{once:false})}
      return
    }
    refreshing=true
    window.location.reload()
  }
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    if(!firstController){firstController=navigator.serviceWorker.controller;return}
    reloadSafely()
  })
  navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).then(registration=>{
    if(registration.waiting)registration.waiting.postMessage({type:'SKIP_WAITING'})
    registration.update().catch(()=>{})
    registration.addEventListener('updatefound',()=>{
      const worker=registration.installing
      worker?.addEventListener('statechange',()=>{if(worker.state==='installed'&&navigator.serviceWorker.controller)worker.postMessage({type:'SKIP_WAITING'})})
    })
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')registration.update().catch(()=>{})})
    setInterval(()=>registration.update().catch(()=>{}),5*60*1000)
  }).catch(console.error)
}




