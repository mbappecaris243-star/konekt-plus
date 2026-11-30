import React,{useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {Mic,MicOff,Phone,PhoneOff,Video,VideoOff,UserPlus,X} from 'lucide-react'
import {supabase,unwrap} from './data'
import {display} from './social.jsx'
import {playNotificationSound} from './notification-sounds.js'

function isHubRoom(room){return Boolean(room?.hub_kind)&&!(room?.direct_first&&room?.direct_second)}

function attachMedia(node,stream){
  if(!node||!stream)return
  if(node.srcObject!==stream)node.srcObject=stream
  const playback=node.play?.()
  if(playback?.catch)playback.catch(()=>{})
}

export function VoiceCallLauncher({room,user,connected}){
  const hub=isHubRoom(room)
  const start=video=>window.dispatchEvent(new CustomEvent('konekt-call-command',{detail:{action:'start',room:{id:room.id,title:room.title,hub_kind:room.hub_kind||null,direct_first:room.direct_first||null,direct_second:room.direct_second||null},kind:video?'video':'voice'}}))
  const noun=hub?'réunion':'appel'
  return <div className="call-launcher"><button className="icon call-button" title={'Démarrer un '+noun+' vocal · '+room.title} aria-label={'Démarrer un '+noun+' vocal dans '+room.title} disabled={!connected||user.id==='demo'} onClick={()=>start(false)}><Phone size={17}/></button><button className="icon call-button video-call-button" title={'Démarrer un '+noun+' vidéo · '+room.title} aria-label={'Démarrer un '+noun+' vidéo dans '+room.title} disabled={!connected||user.id==='demo'} onClick={()=>start(true)}><Video size={17}/></button></div>
}

export function CallInviteInbox({soundEnabled=true,soundId='aurora',volume=1,audioContextRef}){
  const [invites,setInvites]=useState([])
  const [loadError,setLoadError]=useState('')
  const [answerErrors,setAnswerErrors]=useState({})
  const known=useRef(new Set()),hasLoaded=useRef(false),ring=useRef(null)
  useEffect(()=>{
    let live=true
    const refresh=async()=>{try{const rows=unwrap(await supabase.rpc('list_my_call_invites'));if(live){const next=rows||[];const arrived=hasLoaded.current?next.some(row=>!known.current.has(row.call_id)):next.length>0;known.current=new Set(next.map(row=>row.call_id));hasLoaded.current=true;setLoadError('');setInvites(next);if(arrived){navigator.vibrate?.([350,120,350]);if(document.hidden&&'Notification'in window&&Notification.permission==='granted')new Notification('Appel entrant sur Konekt+',{body:next[0]?.host_name+' t’invite à rejoindre.',icon:'/konekt-logo-192.png',tag:'konekt-call-invite'});if(soundEnabled){const sound=()=>{const context=audioContextRef?.current;if(!context)return;const play=()=>{if(context.state==='running')playNotificationSound(context,soundId,'call',volume)};if(context.state==='suspended')context.resume().then(play).catch(()=>{});else play()};sound();clearInterval(ring.current);ring.current=setInterval(sound,3800)}}}}catch(error){if(live){console.warn('Invitations d’appel indisponibles',error);const message=error?.message||'';setLoadError(/list_my_call_invites|schema cache|does not exist/i.test(message)?'Les appels ne sont pas configurés dans Supabase : la migration 031 doit être appliquée au projet Konekt+ utilisé par ce site.': 'Impossible de vérifier les appels entrants. Vérifie la connexion à Supabase.')}}}
    refresh()
    const nativeWake=()=>refresh()
    window.addEventListener('konekt-native-push-open',nativeWake)
    const nativeCallAction=event=>{
      const {callId,action}=event.detail||{}
      if(callId)refresh()
      if(!callId||!['accept','decline'].includes(action))return
      if(window.__KONEKT_PENDING_NATIVE_CALL_ACTION?.callId===callId)delete window.__KONEKT_PENDING_NATIVE_CALL_ACTION
      answer({call_id:callId},action==='accept')
    }
    window.addEventListener('konekt-native-call-action',nativeCallAction)
    if(window.__KONEKT_PENDING_NATIVE_CALL_ACTION)nativeCallAction({detail:window.__KONEKT_PENDING_NATIVE_CALL_ACTION})
    const channel=supabase.channel('konekt-call-invites').on('postgres_changes',{event:'*',schema:'public',table:'call_session_participants'},refresh).subscribe(status=>{if(status==='SUBSCRIBED')refresh()})
    const poll=setInterval(refresh,8000)
    return()=>{live=false;clearInterval(poll);clearInterval(ring.current);window.removeEventListener('konekt-native-push-open',nativeWake);window.removeEventListener('konekt-native-call-action',nativeCallAction);supabase.removeChannel(channel)}
  },[soundEnabled,soundId,volume,audioContextRef])
  useEffect(()=>{if(!invites.length){clearInterval(ring.current);ring.current=null}},[invites.length])
  async function answer(invite,accept){
    try{const result=unwrap(await supabase.rpc('respond_call_invite',{p_call_id:invite.call_id,p_accept:accept}));setAnswerErrors(current=>{const next={...current};delete next[invite.call_id];return next});setInvites(rows=>rows.filter(row=>row.call_id!==invite.call_id));if(accept)window.dispatchEvent(new CustomEvent('konekt-call-command',{detail:{action:'join',callId:invite.call_id,kind:result[0].kind,room:{id:result[0].room_id,title:result[0].room_title,hub_kind:result[0].hub_kind||null}}}))}
    catch(error){console.warn('Réponse à l’invitation d’appel impossible',error);if(error?.message==='call_invite_unavailable')setInvites(rows=>rows.filter(row=>row.call_id!==invite.call_id));else setAnswerErrors(current=>({...current,[invite.call_id]:error?.message==='meeting_limit'?'Cette réunion est complète : huit personnes peuvent participer à la fois.':'Impossible de rejoindre pour le moment. Vérifie ta connexion et réessaie.'}))}
  }
  if(!invites.length&&!loadError)return null
  return createPortal(<aside className="call-invite-inbox" aria-label="Invitations aux appels et réunions">{loadError&&<article className="call-invite-card" role="alert"><span>{loadError}</span></article>}{invites.map(invite=>{const noun=invite.hub_kind?'Réunion':'Appel';return <article className="call-invite-card" key={invite.call_id}><div><strong>{noun} {invite.kind==='video'?'vidéo':'vocal'} · {invite.room_title}</strong><span>{invite.host_name} t’invite à rejoindre.</span>{answerErrors[invite.call_id]&&<span role="alert">{answerErrors[invite.call_id]}</span>}</div><button className="primary" onClick={()=>answer(invite,true)}>Rejoindre</button><button className="icon" aria-label="Refuser l’invitation" onClick={()=>answer(invite,false)}><X size={18}/></button></article>})}</aside>,document.body)
}

export function CallManager({user,userDisplay,friends,connected,soundEnabled,soundId,notificationVolume,audioContextRef,push}){
  const [command,setCommand]=useState(null)
  useEffect(()=>{const listen=event=>setCommand(event.detail);window.addEventListener('konekt-call-command',listen);return()=>window.removeEventListener('konekt-call-command',listen)},[])
  if(!command)return null
  return <VoiceCall key={command.callId||command.room.id} command={command} room={command.room} user={user} userDisplay={userDisplay} friends={friends} connected={connected} soundEnabled={soundEnabled} soundId={soundId} notificationVolume={notificationVolume} audioContextRef={audioContextRef} push={push} onClose={()=>setCommand(null)}/>
}

export function VoiceCall({command,room,user,userDisplay,friends=[],connected,soundEnabled=true,soundId='aurora',notificationVolume=1,audioContextRef,push=()=>{},onClose=()=>{}}){
  const [sessionId,setSessionId]=useState(null),[state,setState]=useState('idle'),[video,setVideo]=useState(false),[mic,setMic]=useState(true),[camera,setCamera]=useState(true),[error,setError]=useState(''),[remote,setRemote]=useState([]),[peers,setPeers]=useState([]),[inviteOpen,setInviteOpen]=useState(false)
  const [panelPosition,setPanelPosition]=useState(null)
  const dragOffset=useRef(null),panelRef=useRef(null)
  const local=useRef(null),channel=useRef(null),connections=useRef(new Map()),candidateQueue=useRef(new Map()),remoteStreams=useRef(new Map()),audio=useRef(null),ring=useRef(null),notification=useRef(null),stateRef=useRef(state),sessionRef=useRef(sessionId),videoRef=useRef(video),displayRef=useRef(userDisplay),iceServersRef=useRef(null)
  stateRef.current=state;sessionRef.current=sessionId;videoRef.current=video;displayRef.current=userDisplay
  useEffect(()=>{
    const active=state==='starting'||state==='active'
    window.__KONEKT_CALL_ACTIVE=active
    window.dispatchEvent(new CustomEvent('konekt-call-state',{detail:{active}}))
    return()=>{window.__KONEKT_CALL_ACTIVE=false;window.dispatchEvent(new CustomEvent('konekt-call-state',{detail:{active:false}}))}
  },[state])
  function stopRing(){if(!ring.current)return;clearInterval(ring.current);ring.current=null}
  function startPanelDrag(event){
    if(event.target.closest('button')||!panelRef.current)return
    const rect=panelRef.current.getBoundingClientRect()
    dragOffset.current={x:event.clientX-rect.left,y:event.clientY-rect.top}
    setPanelPosition({x:rect.left,y:rect.top})
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }
  function movePanel(event){
    if(!dragOffset.current||!panelRef.current)return
    const rect=panelRef.current.getBoundingClientRect()
    const x=Math.max(0,Math.min(window.innerWidth-rect.width,event.clientX-dragOffset.current.x))
    const y=Math.max(0,Math.min(window.innerHeight-rect.height,event.clientY-dragOffset.current.y))
    setPanelPosition({x,y})
  }
  function stopPanelDrag(){dragOffset.current=null}
  function ringOnce(){if(!soundEnabled)return;const play=()=>{const context=audioContextRef?.current;if(context?.state==='running')playNotificationSound(context,soundId,'call',notificationVolume)};const context=audioContextRef?.current;if(context?.state==='suspended')context.resume().then(play).catch(()=>{});else play();ring.current=setInterval(()=>{const active=audioContextRef?.current;if(active?.state==='suspended')active.resume().then(play).catch(()=>{});else if(active)playNotificationSound(active,soundId,'call',notificationVolume)},3600)}
  async function send(payload){const status=await channel.current?.send({type:'broadcast',event:'signal',payload:{...payload,call_id:sessionRef.current,from:user.id}});if(status!=='ok')throw new Error('La connexion de réunion a expiré. Réessaie.')}
  function closePeer(id){const pc=connections.current.get(id);if(pc){pc.ontrack=null;pc.close();connections.current.delete(id)}candidateQueue.current.delete(id);remoteStreams.current.delete(id);setRemote(rows=>rows.filter(row=>row.id!==id));setPeers(rows=>rows.filter(row=>row.id!==id))}
  function cleanup(){stopRing();notification.current?.close?.();notification.current=null;for(const pc of connections.current.values())pc.close();connections.current.clear();candidateQueue.current.clear();remoteStreams.current.clear();iceServersRef.current=null;local.current?.getTracks().forEach(track=>track.stop());local.current=null;if(audio.current)audio.current.srcObject=null;setRemote([]);setPeers([]);setSessionId(null);setState('idle')}
  async function configureIceServers(){
    const clean=value=>typeof value==='string'?value.trim():''
    const normalizeServer=server=>{
      if(!server||typeof server!=='object')return null
      const urls=(Array.isArray(server.urls)?server.urls:[server.urls]).map(clean).filter(Boolean)
      if(!urls.length)return null
      const normalized={urls}
      const username=clean(server.username),credential=clean(server.credential)
      if(username&&credential){normalized.username=username;normalized.credential=credential}
      return normalized
    }
    const servers=[{urls:'stun:stun.l.google.com:19302'},...(Array.isArray(window.KONEKT_CONFIG?.ICE_SERVERS)?window.KONEKT_CONFIG.ICE_SERVERS.map(normalizeServer).filter(Boolean):[])]
    const turnUrls=clean(import.meta.env.VITE_TURN_URL||import.meta.env.VITE_TURN_SERVER_URL)
    const turnUsername=clean(import.meta.env.VITE_TURN_USERNAME)
    const turnCredential=clean(import.meta.env.VITE_TURN_CREDENTIAL)
    if(turnUrls&&turnUsername&&turnCredential){
      servers.push({urls:turnUrls.split(',').map(value=>value.trim()).filter(Boolean),username:turnUsername,credential:turnCredential})
      iceServersRef.current=servers
      return
    }
    try{
      const {data,error}=await supabase.functions.invoke('turn-credentials',{body:{}})
      if(error)throw error
      if(data?.configured&&Array.isArray(data.ice_servers))servers.push(...data.ice_servers.map(normalizeServer).filter(Boolean))
      else console.info('TURN non configuré : WebRTC continue avec STUN et la connexion directe.')
    }catch(error){
      console.warn('Identifiants TURN temporaires indisponibles',error)
    }
    iceServersRef.current=servers
  }
  async function makePeer(id){
    let pc=connections.current.get(id);if(pc)return pc
    const servers=iceServersRef.current||[{urls:'stun:stun.l.google.com:19302'}]
    pc=new RTCPeerConnection({iceServers:servers,iceCandidatePoolSize:5,bundlePolicy:'max-bundle',iceTransportPolicy:'all'});connections.current.set(id,pc)
    local.current?.getTracks().forEach(track=>pc.addTrack(track,local.current))
    pc.onicecandidate=event=>{if(event.candidate)send({type:'candidate',to:id,candidate:event.candidate.toJSON()}).catch(setError)}
    pc.ontrack=event=>{
      let stream=event.streams?.[0]||remoteStreams.current.get(id)
      if(!stream)stream=new MediaStream()
      remoteStreams.current.set(id,stream)
      if(event.track&&!stream.getTracks().some(track=>track.id===event.track.id))stream.addTrack(event.track)
      event.track.onunmute=()=>setRemote(rows=>rows.some(row=>row.id===id)?rows.map(row=>row.id===id?{...row,stream}:row):[...rows,{id,stream}])
      setRemote(rows=>rows.some(row=>row.id===id)?rows.map(row=>row.id===id?{...row,stream}:row):[...rows,{id,stream}])
    }
    const hasTurn=servers.some(server=>String(server.urls).toLowerCase().includes('turn:'))
    const failedConnection=()=>setError(hasTurn?'La connexion vidéo n’a pas abouti. Vérifie les autorisations caméra et réessaie.':'Le réseau bloque la connexion directe. Konekt+ a besoin d’un relais TURN pour ce réseau; les deux appareils peuvent être connectés sans se voir.')
    pc.oniceconnectionstatechange=()=>{if(pc.iceConnectionState==='failed')failedConnection()}
    pc.onconnectionstatechange=()=>{if(pc.connectionState==='failed')failedConnection();else if(pc.connectionState==='connected')setError(current=>current.startsWith('Le réseau bloque la connexion directe.')||current.startsWith('La connexion vidéo n’a pas abouti.')||current.startsWith('Relais TURN')?'':current)}
    return pc
  }
  async function applyQueuedCandidates(id,pc){
    const queued=candidateQueue.current.get(id)||[]
    candidateQueue.current.delete(id)
    for(const candidate of queued){try{await pc.addIceCandidate(candidate)}catch(error){console.warn('Candidat ICE ignoré après application de la description distante',error)}}
  }
  async function offerPeer(id){
    if(user.id.localeCompare(id)>=0||connections.current.has(id)||!local.current)return
    const pc=await makePeer(id),offer=await pc.createOffer();await pc.setLocalDescription(offer);await send({type:'offer',to:id,offer:pc.localDescription})
  }
  async function inviteFriend(handle){
    try{const target=unwrap(await supabase.rpc('invite_call_participant',{p_call_id:sessionRef.current,p_handle:handle}));const hub=isHubRoom(room);push(room.id,'call',hub?'Invitation à une réunion Konekt+':'Invitation à un appel Konekt+',hub?'Tu es invité à rejoindre une réunion.':'Tu es invité à rejoindre un appel.',{callId:sessionRef.current,targetUserId:target});setInviteOpen(false)}catch(err){setError(err.message==='meeting_limit'?'Cette réunion a atteint sa limite de 8 personnes.':err.message==='friend_required'?'Cette personne doit être ton amie ou déjà membre du salon.':err.message||'Impossible d’inviter cette personne.')}
  }
  async function prepareMedia(kind){
    if(!navigator.mediaDevices?.getUserMedia)throw new Error('Les appels nécessitent HTTPS et un navigateur récent.')
    const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:kind==='video'?{width:{ideal:1280},height:{ideal:720},frameRate:{ideal:30,max:30}}:false})
    local.current=stream;setVideo(kind==='video');setMic(true);setCamera(true);await configureIceServers();return stream
  }
  async function beginNew(kind){
    if(!connected||stateRef.current!=='idle')return
    setError('');setState('starting')
    try{await prepareMedia(kind);const id=unwrap(await supabase.rpc('create_call_session',{p_room_id:room.id,p_kind:kind}));setSessionId(id);setState('active');const hub=Boolean(room.hub_kind);push(room.id,'call',hub?(kind==='video'?'Réunion vidéo Konekt+':'Réunion vocale Konekt+'):(kind==='video'?'Appel vidéo Konekt+':'Appel vocal Konekt+'),hub?display(displayRef.current)+' démarre une réunion.':display(displayRef.current)+' t’appelle.',{callId:id})}
    catch(err){cleanup();const message=err.message||'';setError(err.name==='NotAllowedError'?'Autorise le microphone et la caméra pour démarrer l’appel.':/create_call_session|schema cache/i.test(message)?'La configuration Supabase des appels manque : applique la migration 031 des appels.':message||'Impossible de démarrer l’appel.');setState('error')}
  }
  async function joinExisting(callId,kind){
    if(stateRef.current!=='idle')return
    setError('');setState('starting')
    try{await prepareMedia(kind);setSessionId(callId);setState('active')}
    catch(err){try{await supabase.rpc('end_call_session',{p_call_id:callId})}catch{}cleanup();setError(err.name==='NotAllowedError'?'Autorise le microphone et la caméra pour rejoindre.':err.message);setState('error')}
  }
  useEffect(()=>{if(command?.action==='start')beginNew(command.kind);else if(command?.action==='join')joinExisting(command.callId,command.kind)},[])
  useEffect(()=>{
    if(!sessionId||state!=='active'||!connected)return
    let live=true
    const ch=supabase.channel('konekt-call:'+sessionId,{config:{private:true,broadcast:{self:false},presence:{key:user.id}}});channel.current=ch
    const statusChannel=supabase.channel('konekt-call-status:'+sessionId).on('postgres_changes',{event:'UPDATE',schema:'public',table:'call_sessions',filter:'id=eq.'+sessionId},payload=>{
      if(live&&payload.new?.status==='ended'){setError('Cet appel est terminé.');cleanup()}
    }).subscribe()
    ch.on('broadcast',{event:'signal'},async({payload})=>{
      if(!live||payload.call_id!==sessionId||payload.from===user.id||payload.to&&payload.to!==user.id)return
      try{
        if(payload.type==='join'){setPeers(rows=>rows.some(row=>row.id===payload.from)?rows:[...rows,{id:payload.from,name:payload.name||'Participant',handle:payload.handle||''}]);await offerPeer(payload.from)}
        else if(payload.type==='offer'){const pc=await makePeer(payload.from);await pc.setRemoteDescription(payload.offer);await applyQueuedCandidates(payload.from,pc);const answer=await pc.createAnswer();await pc.setLocalDescription(answer);await send({type:'answer',to:payload.from,answer:pc.localDescription})}
        else if(payload.type==='answer'){const pc=connections.current.get(payload.from);if(pc&&pc.signalingState==='have-local-offer'){await pc.setRemoteDescription(payload.answer);await applyQueuedCandidates(payload.from,pc)}}
        else if(payload.type==='candidate'){const pc=connections.current.get(payload.from);if(pc?.remoteDescription)await pc.addIceCandidate(payload.candidate);else candidateQueue.current.set(payload.from,[...(candidateQueue.current.get(payload.from)||[]),payload.candidate])}
        else if(payload.type==='leave'){closePeer(payload.from)}
        else if(payload.type==='end'){cleanup();setError('La réunion est terminée.')}
      }catch(err){setError(err.message||'Erreur de connexion audio/vidéo.')}
    }).on('presence',{event:'sync'},()=>{
      const all=ch.presenceState();const members=Object.entries(all).filter(([id])=>id!==user.id).flatMap(([id,metas])=>metas.filter(meta=>meta.call_id===sessionId).map(meta=>({id,name:meta.name||'Participant',handle:meta.handle||''})))
      setPeers(members);members.forEach(person=>offerPeer(person.id).catch(err=>setError(err.message)))
    }).subscribe(async status=>{
      if(status==='SUBSCRIBED'&&live){try{await ch.track({call_id:sessionId,name:display(displayRef.current),handle:displayRef.current?.handle,video:videoRef.current});await ch.send({type:'broadcast',event:'signal',payload:{type:'join',from:user.id,call_id:sessionId,name:display(displayRef.current),handle:displayRef.current?.handle}})}catch(err){setError(err.message)}}
      if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status)&&live){setError('La connexion de réunion Supabase est perdue.');}
    })
    return()=>{live=false;supabase.removeChannel(ch);supabase.removeChannel(statusChannel);if(channel.current===ch)channel.current=null;for(const pc of connections.current.values())pc.close();connections.current.clear()}
  },[sessionId,state,connected,user.id])
  async function leave(){const id=sessionRef.current;if(id){try{await send({type:command.action==='start'?'end':'leave'})}catch{}try{await supabase.rpc('end_call_session',{p_call_id:id})}catch{}}cleanup();onClose()}
  useEffect(()=>{
    if(state==='active'){stopRing();notification.current?.close?.();return}
    if(state==='incoming'){ringOnce();navigator.vibrate?.([350,120,350]);if(document.hidden&&'Notification'in window&&Notification.permission==='granted'){try{notification.current=new Notification('Invitation à un appel Konekt+', {body:'Rejoins '+room.title+'.',icon:'/konekt-logo-192.png',tag:'konekt-call-'+room.id})}catch{}}}
    return()=>stopRing()
  },[state])
  if(state==='idle'&&!error)return null
  const hub=isHubRoom(room),title=hub?(video?'Réunion vidéo':'Réunion vocale'):(video?'Appel vidéo':'Appel vocal')
  return createPortal(<section ref={panelRef} className="group-call-panel" role="dialog" aria-label={title} style={panelPosition?{left:panelPosition.x,top:panelPosition.y,right:'auto',bottom:'auto'}:undefined}>
    <header className="group-call-drag-handle" onPointerDown={startPanelDrag} onPointerMove={movePanel} onPointerUp={stopPanelDrag} onPointerCancel={stopPanelDrag}><div><strong>{state==='starting'?'Connexion…':title}</strong><small>{room.title} · {peers.length+1}{hub?'/8':''} participant{peers.length===0?'':'s'} · Déplacer le panneau</small></div><button className="icon" aria-label={hub?'Quitter la réunion':'Raccrocher'} onClick={leave}><X size={17}/></button></header>
    {video&&<div className="group-call-videos"><video autoPlay playsInline muted ref={node=>attachMedia(node,local.current)}/>{remote.filter(item=>item.stream?.getVideoTracks().length).map(item=><video key={item.id} autoPlay playsInline ref={node=>attachMedia(node,item.stream)}/>)}{remote.filter(item=>!item.stream?.getVideoTracks().length).map(item=><audio key={item.id} autoPlay ref={node=>attachMedia(node,item.stream)}/>)}{peers.some(person=>!remote.some(item=>item.id===person.id&&item.stream?.getVideoTracks().length))&&<small className="group-call-video-status">{error||'Connexion vidéo en cours…'}</small>}</div>}
    {!video&&remote.map(item=><audio key={item.id} autoPlay ref={node=>attachMedia(node,item.stream)}/>)}
    <div className="group-call-people"><span>Toi · {display(displayRef.current)}</span>{peers.map(person=><span key={person.id}>{person.name}</span>)}{!peers.length&&<small>En attente des invités…</small>}</div>
    <div className="group-call-actions"><button className="icon" aria-label={mic?'Couper le microphone':'Activer le microphone'} onClick={()=>{const next=!mic;local.current?.getAudioTracks().forEach(track=>track.enabled=next);setMic(next)}}>{mic?<Mic size={18}/>:<MicOff size={18}/>}</button>{video&&<button className="icon" aria-label={camera?'Couper la caméra':'Activer la caméra'} onClick={()=>{const next=!camera;local.current?.getVideoTracks().forEach(track=>track.enabled=next);setCamera(next)}}>{camera?<Video size={18}/>:<VideoOff size={18}/>}</button>}<button className="subtle-btn" onClick={()=>setInviteOpen(!inviteOpen)}><UserPlus size={17}/> {hub?'Ajouter un ami':'Ajouter quelqu’un'}</button><button className="icon call-end" aria-label={hub?'Quitter la réunion':'Raccrocher'} onClick={leave}><PhoneOff size={18}/></button></div>
    {inviteOpen&&<div className="group-call-invite"><strong>{hub?'Inviter un ami à la réunion':'Ajouter quelqu’un à l’appel'}</strong>{friends.filter(friend=>!peers.some(person=>person.handle===friend.handle)).map(friend=><button className="subtle-btn" key={friend.handle} onClick={()=>inviteFriend(friend.handle)}>{display(friend)} · Inviter</button>)}{!friends.length&&<small>Ajoute d’abord des amis à Konekt+.</small>}</div>}
    {error&&<small role="alert">{error}</small>}
  </section>,document.body)
}
