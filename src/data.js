import { createClient } from '@supabase/supabase-js'
import { Upload } from 'tus-js-client'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const supabase = url && key ? createClient(url, key, {
  auth: { experimental: { passkey: true } },
  global: { fetch: (input, init = {}) => {
    // AbortSignal.timeout/any are unavailable in older iPadOS Safari releases.
    if (typeof AbortSignal.timeout === 'function' && typeof AbortSignal.any === 'function') {
      return fetch(input,{...init,signal:init.signal?AbortSignal.any([init.signal,AbortSignal.timeout(30000)]):AbortSignal.timeout(30000)})
    }
    const controller=new AbortController(),abort=()=>controller.abort(init.signal?.reason)
    if(init.signal?.aborted)abort();else init.signal?.addEventListener('abort',abort,{once:true})
    const timer=setTimeout(()=>controller.abort(),30000)
    return fetch(input,{...init,signal:controller.signal}).finally(()=>{clearTimeout(timer);init.signal?.removeEventListener('abort',abort)})
  } }
}) : null
export const demoUser = { id: 'demo', email: 'alex@example.test' }
export function newId(){return window.crypto?.randomUUID?.()||'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==='x'?r:(r&3|8)).toString(16)})}
const clone = value => JSON.parse(JSON.stringify(value))
const storyUrlCache = new Map()
function demoStoryDb(){return new Promise((resolve,reject)=>{const request=indexedDB.open('konekt-demo-story-media',1);request.onupgradeneeded=()=>request.result.createObjectStore('media',{keyPath:'id'});request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)})}
export async function saveDemoStoryMedia(file){const id=newId(),db=await demoStoryDb();await new Promise((resolve,reject)=>{const tx=db.transaction('media','readwrite');tx.objectStore('media').put({id,blob:file});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});return id}
export async function loadDemoStoryMedia(id){if(!id)return null;if(storyUrlCache.has(id))return storyUrlCache.get(id);const db=await demoStoryDb(),row=await new Promise((resolve,reject)=>{const req=db.transaction('media').objectStore('media').get(id);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});if(!row)return null;const url=URL.createObjectURL(row.blob);storyUrlCache.set(id,url);return url}
export async function hydrateDemoStories(rows){return Promise.all((rows||[]).map(async row=>row.media_db_id?{...row,media_url:await loadDemoStoryMedia(row.media_db_id)}:row))}
export const demoMode = !supabase || new URLSearchParams(location.search).has('demo')
export const packs = [500, 2000]
export const sample = {
  profile: { handle: 'Alex', credits: 200 },
  rooms: [
    { id: 'studio', title: 'Studio créatif', category: 'work', icon: '✦', color: 'mint' },
    { id: 'design', title: 'Équipe Design', category: 'work', icon: '◈', color: 'purple' },
    { id: 'class', title: 'Promo M1', category: 'work', icon: '▤', color: 'blue' },
    { id: 'launch', title: 'Projet Atlas', category: 'work', icon: '◉', color: 'amber' },
    { id: 'family', title: 'La famille', category: 'personal', icon: '♡', color: 'purple' },
    { id: 'friends', title: 'Les amis', category: 'personal', icon: '✶', color: 'mint' }
  ],
  messages: [
    ['studio','m1','Maya','Hello l’équipe ! J’ai déposé les dernières pistes de direction artistique. Vous pouvez me faire vos retours avant vendredi ?','09:24'],
    ['studio','m2','Jonas','Je regarde ça cet après-midi. On garde l’option avec les tons verts pour la présentation ?','09:28'],
    ['studio','m3','Alex','Oui, gardons cette piste. Je prépare une version pour la revue de vendredi.','09:31'],
    ['studio','m4','Maya','Parfait ! Pensez à ajouter les références visuelles au dossier partagé.','09:34'],
    ['design','d1','Inès','Merci pour les retours sur les maquettes !','09:12'],
    ['class','c1','Nora','Qui a les notes du dernier cours ?','08:50'],
    ['launch','a1','Sam','Le planning est à jour.','08:21'],
    ['family','f1','Lina','On se retrouve dimanche ?','09:00'],
    ['friends','f2','Karim','Vous êtes libres ce soir ?','09:15']
  ].map(([conversation_id,id,sender_name,body,time]) => ({
    conversation_id,id,sender_name,body,time,sender_id: sender_name === 'Alex' ? 'demo' : sender_name
  })),
  tasks: [
    { id: 'task1', message_id: 'm1', conversation_id: 'studio', title: 'Faire les retours sur la direction artistique', due_on: '2026-11-27', done: false },
    { id: 'task2', message_id: 'm4', conversation_id: 'studio', title: 'Ajouter les références visuelles', due_on: '2026-11-27', done: false }
  ],
  queue: [], entries: [{id:'welcome',delta:200,reference:'welcome'}]
}
const demoContacts = [{display_name:'Lina Moreau',handle:'lina',online:false,relationship:'received'}]
const empty = { profile: null, rooms: [], messages: [], tasks: [], queue: [], entries: [], contacts: [], hiddenMessages: [], hiddenRooms: [], reads: [], reactions: [], bookmarks: [], pinnedMessages: [] }
const storageKey = id => 'konekt-plus-v1:' + id
export function read(id) {
  const value = localStorage.getItem(storageKey(id))
  const data = value ? JSON.parse(value) : id === 'demo' ? clone(sample) : clone(empty)
  if (id === 'demo') {
    data.contacts ??= clone(demoContacts)
    data.rooms = data.rooms.map(room=>room.id==='studio'?{...room,hub_kind:'work'}:room)
    if(!data.rooms.some(room=>room.id==='lounge')) data.rooms.push({id:'lounge',title:'Salon Konekt+',category:'personal',hub_kind:'lounge',color:'purple',icon:'✦'})
    data.hiddenMessages ??=[];data.hiddenRooms ??=[]
  }
  data.reactions ??=[];data.bookmarks ??=[];data.pinnedMessages ??=[]
  return data
}
export const write = (id, data) => localStorage.setItem(storageKey(id), JSON.stringify(data))
let localLock = Promise.resolve()
export function lock(id, run) {
  if (navigator.locks) return navigator.locks.request(storageKey(id), run)
  const next = localLock.then(run)
  localLock = next.catch(() => {})
  return next
}
export function unwrap(result) {
  if (result.error) throw result.error
  return result.data
}
export async function snapshot(id) {
  const [messages, tasks, rooms, profile, entries, peers, contacts, hiddenMessages, hiddenRooms, reads, reactions, bookmarks, pinnedMessages] = await Promise.all([
    supabase.from('messages').select('*').order('created_at',{ascending:false}).limit(500),
    supabase.from('tasks').select('*').order('due_on').limit(500),
    supabase.from('conversations').select('*').order('created_at',{ascending:false}),
    supabase.from('profiles').select('*').eq('id',id).single(),
    supabase.from('credit_entries').select('*').order('created_at',{ascending:false}).limit(30),
    supabase.rpc('direct_people'),
    supabase.rpc('social_contacts'),
    supabase.from('hidden_messages').select('message_id').eq('user_id',id),
    supabase.from('hidden_conversations').select('conversation_id').eq('user_id',id),
    supabase.from('conversation_reads').select('conversation_id,last_read_at').eq('user_id',id),
    supabase.from('message_reactions').select('message_id,user_id,emoji,created_at'),
    supabase.from('message_bookmarks').select('message_id,user_id').eq('user_id',id),
    supabase.from('pinned_messages').select('conversation_id,message_id,pinned_by,created_at')
  ])
  let readRows=[]
  let readTrackingAvailable=true
  if(reads.error){
    readTrackingAvailable=false
    console.warn('Les marqueurs de lecture Supabase sont indisponibles; les discussions restent chargées.',reads.error)
    const cached=read(id).reads||[]
    const latestByRoom=new Map()
    for(const message of unwrap(messages)){const current=latestByRoom.get(message.conversation_id);if(!current||new Date(message.created_at||0)>new Date(current))latestByRoom.set(message.conversation_id,message.created_at)}
    readRows=cached.length?cached:[...latestByRoom].map(([conversation_id,last_read_at])=>({conversation_id,last_read_at}))
  }else readRows=unwrap(reads)
  const peerMap = new Map(unwrap(peers).map(peer=>[peer.room_id,peer]))
  const namedRooms = unwrap(rooms).map(room=>{
    const peer = peerMap.get(room.id)
    return peer ? {...room,title:peer.display_name || peer.handle,contact:peer.handle,photo:peer.photo,online:peer.online} : room
  })
  const optionalRows=(result,key)=>{if(result.error){console.warn(`Données ${key} non disponibles; applique la migration message_interactions.`,result.error);return read(id)[key]||[]}return result.data||[]}
  return { rooms:namedRooms, contacts:unwrap(contacts), messages:unwrap(messages).reverse(), tasks:unwrap(tasks), profile:unwrap(profile), entries:unwrap(entries), hiddenMessages:unwrap(hiddenMessages).map(row=>row.message_id), hiddenRooms:unwrap(hiddenRooms).map(row=>row.conversation_id), reads:readRows, reactions:optionalRows(reactions,'reactions'), bookmarks:optionalRows(bookmarks,'bookmarks'), pinnedMessages:optionalRows(pinnedMessages,'pinnedMessages'), readTrackingAvailable }
}
export function sendRemote(row) {
  const payload={
    message_id:row.id, room:row.conversation_id, content:row.body, queued_offline:row.cost > 0,
    attachment:row.file_path ?? null, filename:row.file_name ?? null
  }
  return row.reply_to
    ? supabase.rpc('send_message_with_reply',{...payload,reply_to_message:row.reply_to})
    : supabase.rpc('send_message',payload)
}
export async function uploadFile(file, path, onProgress, bucketName='chat-files') {
  const { session } = unwrap(await supabase.auth.getSession())
  if (!session) throw new Error('Reconnectez-vous pour envoyer un fichier.')
  const endpoint = import.meta.env.VITE_SUPABASE_TUS_URL ||
    url.replace(/\.supabase\.co\/?$/, '.storage.supabase.co').replace(/\/$/, '') + '/storage/v1/upload/resumable'
  return new Promise((resolve, reject) => {
    let settled=false
    const finish=(callback,value)=>{if(settled)return;settled=true;clearTimeout(timer);callback(value)}
    const timer=setTimeout(()=>{upload.abort(false).catch(()=>{});finish(reject,new Error('Le transfert du fichier a expiré. Réessaie avec une connexion stable; il pourra reprendre au dernier morceau reçu.'))},5*60*1000)
    const upload = new Upload(file, {
      endpoint, retryDelays: [0, 1000, 3000, 5000, 10000],
      // Supabase Storage requires both the signed-in user's JWT and the project's
      // public API key. Missing `apikey` often surfaces as a network/CORS error in
      // mobile browsers before tus-js-client can read a response body.
      headers: { authorization: 'Bearer ' + session.access_token, apikey: key },
      metadata: { bucketName, objectName:path, contentType:file.type || 'application/octet-stream' },
      chunkSize: 6 * 1024 * 1024, uploadDataDuringCreation:true, removeFingerprintOnSuccess:true,
      onProgress: (sent, total) => onProgress(total ? Math.round(sent / total * 100) : 0),
      onSuccess:()=>finish(resolve), onError:error=>finish(reject,error)
    })
    upload.findPreviousUploads().then(previous => {
      if(settled)return
      if (previous.length) upload.resumeFromPreviousUpload(previous[0])
      upload.start()
    }).catch(error=>finish(reject,error))
  })
}
export function messageTime(row) {
  return row.time || new Date(row.created_at).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})
}
export const labels = { personal:'Perso', work:'Travail / Pro' }

