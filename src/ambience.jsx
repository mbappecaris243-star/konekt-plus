import React,{useEffect,useRef,useState} from 'react'
import {Music2,Pause,Play,SkipBack,SkipForward,Trash2,Volume2,VolumeX,UsersRound,X} from 'lucide-react'
import {newId,supabase,unwrap,uploadFile} from './data.js'
import {resolveAudioSource,syncAudioElementSource} from './audio-source.js'

let audioFocus=''
export function focusAmbience(place){audioFocus=place;if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent('konekt-audio-focus',{detail:place}))}

const DB_NAME='konekt-audio-playlists',STORE='tracks'
function openAudioDb(){return new Promise((resolve,reject)=>{const request=indexedDB.open(DB_NAME,1);request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains(STORE)){const store=db.createObjectStore(STORE,{keyPath:'id',autoIncrement:true});store.createIndex('place','place')}};request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)})}
async function listLocalTracks(place){const db=await openAudioDb();return new Promise((resolve,reject)=>{const store=db.transaction(STORE,'readonly').objectStore(STORE),request=place==='Salon'||place==='Jeu'?store.getAll():store.index('place').getAll(place);request.onsuccess=()=>resolve((request.result||[]).filter(row=>place==='Salon'?['Salon','Jardin','Appartement'].includes(row.place):place==='Jeu'?['Jeu','Salon','Jardin','Appartement'].includes(row.place):true));request.onerror=()=>reject(request.error)})}
async function saveLocalTracks(place,files){const db=await openAudioDb();return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE);for(const file of files)store.add({place,name:file.name,type:file.type,blob:file,added_at:Date.now()});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('Stockage local indisponible'))})}
async function deleteLocalTrack(id){const db=await openAudioDb();return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).delete(id);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
const cleanName=name=>String(name||'son').replace(/[\\/]/g,'_').slice(0,100)
const extension=name=>String(name||'audio.mp3').split('.').pop().toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,8)||'mp3'
const matchesPlace=(track,place)=>place==='Salon'?['Salon','Jardin','Appartement'].includes(track.place):place==='Jeu'?['Jeu','Salon','Jardin','Appartement'].includes(track.place):track.place===place
const audioMimeByExtension={mp3:'audio/mpeg',m4a:'audio/mp4',mp4:'audio/mp4',aac:'audio/aac',wav:'audio/wav',ogg:'audio/ogg',oga:'audio/ogg',webm:'audio/webm',flac:'audio/flac',aif:'audio/aiff',aiff:'audio/aiff'}

async function uploadCloudTrack(file,place,userId,sourceKey=null,onProgress){
  const ext=extension(file.name),mime=audioMimeByExtension[ext]||file.type||'audio/mpeg'
  const uploadable=file.type===mime?file:new File([file],file.name,{type:mime,lastModified:file.lastModified})
  const storagePath=userId+'/'+newId()+'.'+ext
  await uploadFile(uploadable,storagePath,onProgress,'ambience-tracks')
  try{
    return unwrap(await supabase.from('ambience_tracks').insert({user_id:userId,place,name:cleanName(file.name),mime_type:mime,size_bytes:file.size||0,storage_path:storagePath,source_key:sourceKey}).select('*').single())
  }catch(error){await supabase.storage.from('ambience-tracks').remove([storagePath]);throw error}
}
async function loadCloudTracks(place,userId){
  const rows=unwrap(await supabase.from('ambience_tracks').select('*').eq('user_id',userId).order('created_at',{ascending:true}))
  const selected=rows.filter(row=>matchesPlace(row,place))
  return Promise.all(selected.map(async row=>{
    try{
      const signed=unwrap(await supabase.storage.from('ambience-tracks').createSignedUrl(row.storage_path,21600))
      return {...row,url:signed.signedUrl,cloud:true}
    }catch(error){
      console.warn('Fichier audio inaccessible; métadonnées conservées dans la playlist.',row.id,error)
      return {...row,url:'',cloud:true,unavailable:true,storageError:error?.message||'Erreur Storage inconnue'}
    }
  }))
}

export function AmbiencePlayer({place='Jeu',label,roomId=null,userId=null,demo=false,connected=true,active=true}){
  const audio=useRef(null),context=useRef(null),synthGain=useRef(null),tracksRef=useRef([]),sessionRef=useRef(null),remoteRef=useRef(false),remoteLoadRef=useRef(0),publishQueueRef=useRef(Promise.resolve()),volumeRef=useRef(.32),lastPositionRef=useRef(0),enabledRef=useRef(false)
  const [tracks,setTracks]=useState([]),[index,setIndex]=useState(0),[enabled,setEnabled]=useState(false),[volume,setVolume]=useState(.32),[error,setError]=useState(''),[loading,setLoading]=useState(true),[uploading,setUploading]=useState(false),[uploadProgress,setUploadProgress]=useState(0),[shared,setShared]=useState(null),[remoteTrack,setRemoteTrack]=useState(null),[remoteMuted,setRemoteMuted]=useState(false),[reload,setReload]=useState(0)
  tracksRef.current=tracks;sessionRef.current=shared;remoteRef.current=!!shared&&shared.host_id!==userId;volumeRef.current=volume;enabledRef.current=enabled
  const cloud=!demo&&!!userId&&connected
  const remote=remoteRef.current
  // A listener must never fall back to their own playlist while a room session exists.
  const audioSource=resolveAudioSource({remote,remoteTrack,sharedTrackId:shared?.track_id,localTrack:tracks[index]})
  const effectiveVolume=remote?remoteMuted?0:volume:volume

  function stopSynth(){if(context.current){context.current.close?.();context.current=null;synthGain.current=null}}
  function startSynth(){if(place==='Jeu')return false;if(context.current){context.current.resume?.();return true}const AudioContext=window.AudioContext||window.webkitAudioContext;if(!AudioContext)return false;const ctx=new AudioContext(),master=ctx.createGain();master.gain.value=volumeRef.current*.12;master.connect(ctx.destination);synthGain.current=master;const notes=place==='Jardin'?[196,246.94,293.66]:place==='Appartement'||place==='Salon'?[174.61,220,261.63]:[164.81,196,246.94];notes.forEach((frequency,i)=>{const oscillator=ctx.createOscillator(),voice=ctx.createGain(),lfo=ctx.createOscillator(),depth=ctx.createGain();oscillator.type='sine';oscillator.frequency.value=frequency;voice.gain.value=i===0?.56:.24;lfo.frequency.value=.08+i*.025;depth.gain.value=.055;lfo.connect(depth).connect(voice.gain);oscillator.connect(voice).connect(master);oscillator.start();lfo.start()});context.current=ctx;return true}
  async function publishSession(track=tracksRef.current[index],playing=true,position=0){
    if(!cloud||!roomId||!track?.cloud)return
    const request=publishQueueRef.current.catch(()=>{}).then(async()=>unwrap(await supabase.rpc('set_room_ambience',{room_id:roomId,track:track.id,playing,p_position_seconds:position})))
    publishQueueRef.current=request.catch(()=>{})
    try{await request}catch(err){setError(err.message==='not_room_member'?'Tu dois être membre du salon pour diffuser.':err.message==='track_not_owned'?'Seule ta playlist peut être diffusée depuis ton compte.':err.message||'Impossible de diffuser cette piste.')}
  }
  async function updateSession(playing,position){if(!cloud||!roomId||!sessionRef.current||sessionRef.current.host_id!==userId)return;try{unwrap(await supabase.rpc('update_room_ambience',{room_id:roomId,playing,p_position_seconds:position}))}catch(err){setError(err.message||'La lecture partagée n’a pas pu être synchronisée.')}}
  async function playActive(track=tracksRef.current[index],position=0,takeover=false){
    if(remoteRef.current&&!takeover){setRemoteMuted(false);return}
    if(track?.unavailable){
      const missing=/object not found|not found/i.test(track.storageError||'')
      setError(missing
        ?'Cette piste est encore dans ta playlist, mais son fichier a disparu de Supabase Storage. Supprime cette entrée avec la corbeille, puis réimporte le fichier audio original.'
        :`Supabase refuse la lecture du fichier audio${track.storageError?`: ${track.storageError}`:''}. Vérifie les permissions Storage du projet, puis réessaie.`)
      return
    }
    if(takeover){remoteRef.current=false;setRemoteTrack(null);setRemoteMuted(false);setShared(sessionRef.current?{...sessionRef.current,host_id:userId,track_id:track?.id,is_playing:true}:null)}
    if(track){
      stopSynth();setEnabled(true);setError('');focusAmbience(place)
      // Start from the click before awaiting Supabase: browsers can reject play()
      // if the user activation expires while the room state is being published.
      const element=audio.current
      if(element){
        syncAudioElementSource(element,track.url)
        element.volume=volumeRef.current
        try{element.currentTime=position||0}catch{}
        element.play().catch(err=>setError(err?.name==='NotAllowedError'?'Le navigateur bloque le son. Appuie sur Lecture pour autoriser ce morceau.':'Ce morceau n’a pas pu démarrer. Vérifie le fichier audio et réessaie.'))
      }
      if(track.cloud)await publishSession(track,true,position)
      return
    }
    if(place==='Jeu'){setEnabled(false);setError('Ajoute des sons à ta playlist Jeu pour en diffuser pendant la partie.');return}
    if(!startSynth())setError('La synthèse audio n’est pas disponible dans ce navigateur.');else setEnabled(true)
  }
  async function startRemotePlayback(){
    const row=sessionRef.current,track=remoteTrack,element=audio.current
    if(!row?.is_playing||!element||track?.id!==row.track_id||!track?.url){setError('Le morceau partagé se charge encore. Réessaie dans un instant.');return}
    const base=Number(row.position_seconds)||0,elapsed=row.started_at?Math.max(0,(Date.now()-Date.parse(row.started_at))/1000):0
    try{element.volume=volumeRef.current;const target=base+elapsed;if(Math.abs(element.currentTime-target)>1.5)element.currentTime=target;await element.play();setRemoteMuted(false);setError('')}
    catch(err){setRemoteMuted(true);setError(err?.name==='NotAllowedError'?'Le navigateur bloque la lecture automatique. Appuie sur « Écouter le morceau partagé ».':'La lecture du morceau partagé a échoué. Vérifie ta connexion et réessaie.')}
  }
  async function applySession(row){
    const loadId=++remoteLoadRef.current
    if(!row){setShared(null);setRemoteTrack(null);audio.current?.pause();setEnabled(false);setRemoteMuted(false);return}
    const sameRemoteTrack=!!remoteRef.current&&sessionRef.current?.host_id===row.host_id&&sessionRef.current?.track_id===row.track_id&&remoteTrack?.id===row.track_id
    setShared(row)
    if(row.host_id===userId){setRemoteTrack(null);return}
    if(sameRemoteTrack)return
    if(remoteTrack?.id!==row.track_id){setRemoteTrack(null);audio.current?.pause()}
    setRemoteMuted(false);setEnabled(false);stopSynth();audio.current?.pause()
    try{const item=unwrap(await supabase.from('ambience_tracks').select('*').eq('id',row.track_id).single());const signed=unwrap(await supabase.storage.from('ambience-tracks').createSignedUrl(item.storage_path,21600));if(loadId!==remoteLoadRef.current||sessionRef.current?.track_id!==row.track_id)return;setRemoteTrack({...item,url:signed.signedUrl,cloud:true});setError('')}
    catch(err){if(loadId!==remoteLoadRef.current)return;setRemoteTrack(null);setRemoteMuted(true);setError('Le son partagé n’est pas accessible : '+(err.message||'réessaie dans un instant.'))}
  }
  useEffect(()=>{
    let alive=true
    try{const persist=navigator.storage?.persist?.();persist?.catch(()=>{})}catch{}
    setLoading(true);setTracks([]);setIndex(0);setError('')
    const load=async()=>{try{if(cloud){const rows=await loadCloudTracks(place,userId);if(alive)setTracks(rows)}else{const rows=await listLocalTracks(place);if(alive)setTracks(rows.map(row=>({...row,url:URL.createObjectURL(row.blob),cloud:false})))}}catch(err){if(alive)setError(err.message||'Le stockage audio est indisponible.')}finally{if(alive)setLoading(false)}}
    load()
    return()=>{alive=false;tracksRef.current.filter(track=>!track.cloud&&track.url).forEach(track=>URL.revokeObjectURL(track.url));stopSynth();audio.current?.pause()}
  },[place,userId,cloud,reload])
  useEffect(()=>{
    if(!cloud||!roomId)return
    let alive=true
    const syncSession=async()=>{try{const row=unwrap(await supabase.from('ambience_sessions').select('*').eq('conversation_id',roomId).maybeSingle());if(alive)await applySession(row)}catch(err){if(alive)setError(err.message||'La synchronisation du son est indisponible.')}}
    const channel=supabase.channel('konekt-ambience:'+roomId,{config:{private:true}})
      .on('postgres_changes',{event:'*',schema:'public',table:'ambience_sessions',filter:'conversation_id=eq.'+roomId},payload=>{if(!alive)return;const row=payload.eventType==='DELETE'?null:payload.new;applySession(row)})
      .subscribe(status=>{if(status==='SUBSCRIBED'&&alive)syncSession()})
    const poll=setInterval(syncSession,12000)
    return()=>{alive=false;clearInterval(poll);supabase.removeChannel(channel);if(remoteRef.current){audio.current?.pause();setRemoteTrack(null);setShared(null)}}
  },[roomId,userId,cloud])
  useEffect(()=>{
    const unlock=()=>{if(!remoteRef.current||!sessionRef.current?.is_playing||!audio.current)return;audio.current.volume=volumeRef.current;audio.current.play().then(()=>{setRemoteMuted(false);setError('')}).catch(()=>{})}
    window.addEventListener('pointerdown',unlock,true);window.addEventListener('keydown',unlock,true)
    return()=>{window.removeEventListener('pointerdown',unlock,true);window.removeEventListener('keydown',unlock,true)}
  },[place])
  useEffect(()=>{
    const handle=event=>{if(event.detail!==place){setEnabled(false);stopSynth();if(!remoteRef.current)audio.current?.pause();return}if(remoteRef.current){setRemoteMuted(false);return}if(audioFocus===place&&enabledRef.current)playActive()}
    window.addEventListener('konekt-audio-focus',handle)
    if(audioFocus===place&&enabled&&!remoteRef.current)playActive()
    return()=>window.removeEventListener('konekt-audio-focus',handle)
  },[place])
  useEffect(()=>{const resume=event=>{if(event.detail===place&&active&&!remoteRef.current)playActive(tracksRef.current[index],lastPositionRef.current)};window.addEventListener('konekt-audio-resume',resume);return()=>window.removeEventListener('konekt-audio-resume',resume)},[place,active,index])
  useEffect(()=>{const handle=()=>{if(active&&place==='Jeu')playActive(tracksRef.current[index],0)};window.addEventListener('konekt-game-start',handle);return()=>window.removeEventListener('konekt-game-start',handle)},[place,active,index])
  useEffect(()=>{syncAudioElementSource(audio.current,audioSource)},[audioSource])
  useEffect(()=>{
    const audioElement=audio.current;if(audioElement){audioElement.volume=effectiveVolume;if(!active){audioElement.pause()}else if(remote){const row=shared;const exactRemoteSource=remoteTrack?.id===row?.track_id&&!!remoteTrack?.url;if(!row?.is_playing||!exactRemoteSource){audioElement.pause();if(row&&!row.is_playing&&Number.isFinite(row.position_seconds))try{audioElement.currentTime=row.position_seconds}catch{}}else{const base=Number(row.position_seconds)||0,elapsed=row.started_at?Math.max(0,(Date.now()-Date.parse(row.started_at))/1000):0;const position=base+elapsed;try{if(Math.abs(audioElement.currentTime-position)>1.5)audioElement.currentTime=position}catch{};audioElement.play().catch(()=>{setRemoteMuted(true);setError('Appuie sur Lecture pour autoriser le son partagé.')})}}}
    if(synthGain.current)synthGain.current.gain.value=volume*.12
  },[volume,index,tracks,enabled,place,remoteTrack,shared,remote,remoteMuted,active])
  async function toggle(){setError('');if(remote){if(remoteMuted||audio.current?.paused){await startRemotePlayback()}else{setRemoteMuted(true);audio.current?.pause()}return}if(audioFocus!==place){focusAmbience(place);return}if(enabled){setEnabled(false);stopSynth();audio.current?.pause();lastPositionRef.current=audio.current?.currentTime||0;await updateSession(false,lastPositionRef.current);return}await playActive(tracksRef.current[index],lastPositionRef.current)}
  async function importTracks(event){const files=[...event.target.files||[]].filter(file=>file.type.startsWith('audio/')||/\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(file.name));event.target.value='';if(!files.length){setError('Choisis un fichier MP3, WAV, OGG, M4A, AAC ou FLAC.');return}if(files.some(file=>file.size>50*1024*1024)){setError('Chaque fichier audio doit faire 50 Mo maximum.');return}setUploading(true);setUploadProgress(0);setError('');try{if(cloud){for(let i=0;i<files.length;i++)await uploadCloudTrack(files[i],place,userId,null,value=>setUploadProgress(Math.round((i+value/100)/files.length*100)));const rows=await loadCloudTracks(place,userId);setTracks(rows);const first=rows.length-files.length;const next=Math.max(0,first);setIndex(next);await playActive(rows[next],0)}else{await saveLocalTracks(place,files);const rows=await listLocalTracks(place),next=rows.map(row=>({...row,url:URL.createObjectURL(row.blob),cloud:false}));tracks.filter(track=>track.url&&!track.cloud).forEach(track=>URL.revokeObjectURL(track.url));setTracks(next);setIndex(Math.max(0,next.length-files.length));await playActive(next[Math.max(0,next.length-files.length)],0)}}catch(err){setError(/abort|timeout|timed out/i.test(err.message||'')?'Le transfert a expiré. Réessaie avec une connexion stable; le transfert reprend par morceaux.':err.message||'Impossible d’enregistrer cette playlist.')}finally{setUploading(false);setUploadProgress(0)}}
  async function removeTrack(track){try{if(track.cloud){if(shared?.track_id===track.id&&shared.host_id===userId){unwrap(await supabase.rpc('stop_room_ambience',{room_id:roomId}));setShared(null)}unwrap(await supabase.from('ambience_tracks').delete().eq('id',track.id));unwrap(await supabase.storage.from('ambience-tracks').remove([track.storage_path]))}else{await deleteLocalTrack(track.id);URL.revokeObjectURL(track.url)}const next=tracks.filter(item=>item.id!==track.id);setTracks(next);setIndex(value=>Math.min(value,Math.max(0,next.length-1)));if(!next.length){audio.current?.pause();setEnabled(false)}setError('')}catch(err){setError(err.message||'Impossible de supprimer cette piste.')}}
  async function selectTrack(trackIndex){const row=tracks[trackIndex];if(!row)return;if(remoteRef.current&&sessionRef.current?.is_playing){setError('Un ami diffuse son morceau. Tu pourras choisir le tien quand il sera terminé.');return}setIndex(trackIndex);lastPositionRef.current=0;await playActive(row,0,remoteRef.current)}
  async function step(delta){if(!tracks.length||remoteRef.current&&sessionRef.current?.is_playing)return;const nextIndex=(index+delta+tracks.length)%tracks.length;setIndex(nextIndex);lastPositionRef.current=0;if(enabled||remote)await playActive(tracks[nextIndex],0,remoteRef.current)}
  async function ended(){if(remote)return;if(!tracks.length)return;if(cloud&&roomId&&tracks[index]?.cloud){setEnabled(false);audio.current?.pause();await updateSession(false,0);return}if(tracks.length>1){const nextIndex=(index+1)%tracks.length;setIndex(nextIndex);await playActive(tracks[nextIndex],0)}else if(audio.current){audio.current.currentTime=0;audio.current.play().catch(()=>{})}}
  async function stopShare(){if(!cloud||!roomId||shared?.host_id!==userId)return;try{unwrap(await supabase.rpc('stop_room_ambience',{room_id:roomId}));setShared(null);setEnabled(false);audio.current?.pause()}catch(err){setError(err.message||'Impossible d’arrêter la diffusion.')}}
  function handleAudioError(){if(!audioSource)return;if(remote){setRemoteMuted(true);setError('Le fichier partagé n’a pas pu être chargé. Vérifie l’accès Storage du salon.')}else setError('Impossible de lire ce fichier audio. Vérifie son format ou son accès Storage.')}
  const isHost=!!shared&&shared.host_id===userId&&enabled
  const currentTitle=remote?(remoteTrack?.id===shared?.track_id?remoteTrack.name:'Chargement du son partagé…'):tracks[index]?.name||(place==='Jeu'?'Aucun son ajouté':'Ambiance douce générée')
  return <details className={'ambience-player '+(remote?'receiving':'')}><summary><Music2 size={15}/> {label||'Son · '+place}</summary><div className="ambience-popover"><div className="ambience-popover-head"><strong>Musique du salon</strong><button type="button" aria-label="Fermer le lecteur" onClick={event=>{event.currentTarget.closest('details').open=false}}><X size={18}/></button></div><div className="ambience-now"><span className={'sound-wave '+((enabled||remote&&shared?.is_playing)?'playing':'')}>{[1,2,3,4,5].map(n=><i key={n}/>)}</span><strong>{currentTitle}</strong></div>{remote&&<small className="ambience-live"><UsersRound size={13}/> Playlist partagée · tu écoutes sans l’ajouter à ta bibliothèque</small>}{remote&&shared?.is_playing&&<small className="ambience-live">Un ami diffuse. Ta playlist sera disponible à la fin du morceau.</small>}{remote&&shared?.is_playing&&remoteMuted&&<button type="button" className="primary ambience-listen" onClick={startRemotePlayback}>▶ Écouter le morceau partagé</button>}<div className="ambience-actions"><button className="icon" aria-label="Piste précédente" onClick={()=>step(-1)} disabled={!tracks.length||remote&&shared?.is_playing}><SkipBack size={15}/></button><button className="icon" aria-label={remote?(remoteMuted?'Réactiver le son':'Couper le son sur cet appareil'):enabled?'Mettre en pause':'Lire la playlist'} onClick={toggle}>{remote?(remoteMuted?<VolumeX size={16}/>:<Volume2 size={16}/>):enabled?<Pause size={16}/>:<Play size={16}/>}</button><button className="icon" aria-label="Piste suivante" onClick={()=>step(1)} disabled={!tracks.length||remote&&shared?.is_playing}><SkipForward size={15}/></button><label className="ambience-volume" aria-label="Volume"><Volume2 size={15}/><input type="range" min="0" max="1" step=".01" value={volume} onChange={event=>setVolume(Number(event.target.value))}/></label><button className="icon" aria-label="Muet" onClick={()=>setVolume(value=>value===0?.32:0)}><VolumeX size={15}/></button></div><label className="upload-label ambience-upload">{uploading?`Transfert ${uploadProgress}%…`:'Ajouter mes sons'}<input type="file" accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac" multiple onChange={importTracks} disabled={uploading}/></label>{tracks.length>0&&<div className="ambience-track-list">{tracks.map((track,trackIndex)=><div className={'ambience-track '+(trackIndex===index?'active':'')} key={track.id}><button type="button" disabled={remote&&shared?.is_playing} onClick={()=>selectTrack(trackIndex)} title={remote&&shared?.is_playing?'Attends la fin du morceau partagé':'Lire ma piste'}>{trackIndex+1}. {track.name}</button><button type="button" className="icon" aria-label={'Supprimer '+track.name} title="Supprimer cette piste de mon compte" onClick={()=>removeTrack(track)}><Trash2 size={14}/></button></div>)}</div>}{tracks.length>0&&<small>{index+1}/{tracks.length} · {cloud?'Playlist privée liée à ton compte':'Playlist conservée sur cet appareil'}</small>}{isHost&&<button className="subtle-btn ambience-stop" onClick={stopShare}>Arrêter la diffusion aux amis</button>}{error&&<small role="alert">{error}{!loading&&<button type="button" className="text-btn" onClick={()=>setReload(value=>value+1)}>Réessayer</button>}</small>}{loading&&<small>Chargement de ta playlist…</small>}<audio ref={audio}  onEnded={ended} onError={handleAudioError} preload="auto" onTimeUpdate={event=>{if(!remote&&!event.currentTarget.paused)lastPositionRef.current=event.currentTarget.currentTime}}/></div></details>
}
