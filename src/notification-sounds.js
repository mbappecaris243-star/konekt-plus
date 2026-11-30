export const notificationSounds = [
  {id:'classic',name:'Clochette'},
  {id:'bright',name:'Clair'},
  {id:'soft',name:'Doux'},
  {id:'digital',name:'Digital'},
  {id:'ripple',name:'Ondes'},
  {id:'spark',name:'Étincelle'}
]

export const callRingtones = [
  {id:'aurora',name:'Aurore'},
  {id:'serenade',name:'Sérénade'},
  {id:'crystal',name:'Cristal'},
  {id:'lagoon',name:'Lagon'},
  {id:'starlight',name:'Étoiles'},
  {id:'horizon',name:'Horizon'}
]

const messageVoices={classic:'sine',bright:'triangle',soft:'sine',digital:'square',ripple:'triangle',spark:'sawtooth'}
const messagePatterns={
  classic:[{hz:784,ms:150},{hz:1047,ms:230,gap:55}],
  bright:[{hz:988,ms:115},{hz:1319,ms:145,gap:30},{hz:1568,ms:210,gap:45}],
  soft:[{hz:587,ms:190},{hz:784,ms:250,gap:95}],
  digital:[{hz:880,ms:90},{hz:1175,ms:90,gap:35},{hz:1568,ms:90,gap:35},{hz:1175,ms:160,gap:40}],
  ripple:[{hz:659,ms:190},{hz:784,ms:190,gap:65},{hz:988,ms:260,gap:70}],
  spark:[{hz:1175,ms:110},{hz:1568,ms:150,gap:40},{hz:2093,ms:210,gap:60}]
}

// Original melodic patterns designed for a phone-like ringing cadence.
// Each note has a soft bell fundamental and two quiet harmonics instead of a short beep.
const callMelodies={
  aurora:[{hz:659,ms:360},{hz:784,ms:360},{hz:988,ms:520,gap:90},{hz:784,ms:380},{hz:988,ms:380},{hz:1175,ms:650}],
  serenade:[{hz:784,ms:310},{hz:988,ms:420,gap:35},{hz:880,ms:310},{hz:784,ms:560,gap:100},{hz:659,ms:360},{hz:784,ms:620}],
  crystal:[{hz:523,ms:300},{hz:659,ms:300},{hz:784,ms:380,gap:50},{hz:1047,ms:520,gap:100},{hz:988,ms:350},{hz:784,ms:620}],
  lagoon:[{hz:587,ms:430},{hz:698,ms:430,gap:45},{hz:880,ms:620,gap:100},{hz:698,ms:430},{hz:880,ms:430},{hz:1047,ms:650}],
  starlight:[{hz:880,ms:270},{hz:1175,ms:360},{hz:988,ms:330,gap:70},{hz:1319,ms:560,gap:120},{hz:1175,ms:330},{hz:1568,ms:680}],
  horizon:[{hz:587,ms:380},{hz:784,ms:380},{hz:988,ms:550,gap:90},{hz:880,ms:380},{hz:784,ms:380},{hz:659,ms:680}]
}

function playBell(context,hz,start,duration,volume){
  for(const [partial,level] of [[1,.48],[2.01,.18],[3.92,.08]]){
    const oscillator=context.createOscillator(),gain=context.createGain()
    oscillator.type='sine';oscillator.frequency.setValueAtTime(hz*partial,start)
    gain.gain.setValueAtTime(.0001,start)
    gain.gain.exponentialRampToValueAtTime(Math.max(.0002,level*volume),start+.018)
    gain.gain.exponentialRampToValueAtTime(.0001,start+duration)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start(start);oscillator.stop(start+duration+.015)
  }
}

export function playNotificationSound(context,id='classic',kind='message',volume=1){
  if(!context?.destination||context.state!=='running')return false
  const normalizedVolume=Math.max(0,Math.min(1,Number(volume)||0))
  if(kind==='call'){
    const key=callMelodies[id]?id:'aurora',melody=callMelodies[key]
    let cursor=context.currentTime+.025
    for(const note of melody){playBell(context,note.hz,cursor,note.ms/1000,normalizedVolume);cursor+=(note.ms+(note.gap||0))/1000}
    return true
  }
  const key=messagePatterns[id]?id:'classic',notes=messagePatterns[key],master=normalizedVolume*.62
  let cursor=context.currentTime+.025
  for(const note of notes){
    const oscillator=context.createOscillator(),gain=context.createGain(),duration=note.ms/1000
    oscillator.type=messageVoices[key]
    oscillator.frequency.setValueAtTime(note.hz,cursor)
    gain.gain.setValueAtTime(.0001,cursor)
    gain.gain.exponentialRampToValueAtTime(master,cursor+.014)
    gain.gain.setValueAtTime(master,cursor+Math.max(.02,duration-.035))
    gain.gain.exponentialRampToValueAtTime(.0001,cursor+duration)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start(cursor);oscillator.stop(cursor+duration+.01)
    cursor+=duration+(note.gap||0)/1000
  }
  return true
}
