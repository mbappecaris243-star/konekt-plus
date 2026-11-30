// Room playback has one authoritative source. A listener never falls back to
// the selected item in their private playlist while a room session is active.
export function resolveAudioSource({remote,remoteTrack,sharedTrackId,localTrack}){
  if(remote)return remoteTrack?.id===sharedTrackId?remoteTrack.url||undefined:undefined
  return localTrack?.url||undefined
}

// Keep imperative playback and React's source update in sync so a render does
// not reload the same media element while play() is starting.
export function syncAudioElementSource(element,source){
  if(!element)return false
  const current=element.getAttribute('src')
  if(source){
    if(current===source)return false
    element.src=source
    element.load()
    return true
  }
  if(current!==null){
    element.pause()
    element.removeAttribute('src')
    element.load()
    return true
  }
  return false
}
