import React, {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {RoomView,avatarStyle,isColor} from './avatar.jsx'
import {ArrowUpRight, Bed, Check, ImagePlus, MessageCircle, Palette, TreePine, UserPlus, Armchair, Gamepad2, Paintbrush, Coins, Settings, X} from 'lucide-react'
import {labels,supabase,unwrap} from './data'
import {AmbiencePlayer,focusAmbience} from './ambience.jsx'

export const colors = {indigo:'#8f9df9', ocean:'#6bc9ed', plum:'#c5a0f5', coral:'#f0a296', sage:'#a2c5b4', rose:'#ed94b4', emerald:'#71d6aa', amber:'#f1bd68', sky:'#82b9ff', lilac:'#c0a5ff'}
export const defaults = {accent:'indigo',background:'midnight',wallpaper:null,appBackground:'midnight',appWallpaper:null,panelTint:'#171923',transparent:false}

// Optional global art direction layer. Existing wallpaper, tint, accent and glass
// preferences remain independent and continue to override these base tokens.
export const appThemes = {
  royal:{name:'Éclipse royale',accent:'#E9BA60',background:'#090B10',secondary:'#242019',surface:'#211F1B',text:'#FFF5DE',muted:'#D1C6AE',border:'#594B32',sent:'#554321',received:'#211F1B',art:'/themes/royal.svg',preview:'linear-gradient(135deg,#090b10 0%,#242019 100%)'},
  nebula:{name:'Nébuleuse',accent:'#B49AFF',background:'#100B24',secondary:'#322259',surface:'#292044',text:'#F5EEFF',muted:'#C9BFE0',border:'#5B4A83',sent:'#493871',received:'#292044',art:'/themes/nebula.svg',preview:'linear-gradient(135deg,#100b24 0%,#493477 100%)'},
  lagoon:{name:'Lagon cristal',accent:'#087E89',background:'#DDF8F6',secondary:'#9BDDDC',surface:'#E8FCFA',text:'#103D49',muted:'#426B70',border:'#8ECBC8',sent:'#B6EAE4',received:'#E8FCFA',art:'/themes/lagoon.svg',preview:'linear-gradient(135deg,#ddf8f6 0%,#9bdddc 100%)'},
  ruby:{name:'Velours rubis',accent:'#FF7896',background:'#350914',secondary:'#8C1738',surface:'#521425',text:'#FFF0F2',muted:'#E3B7C0',border:'#9F405A',sent:'#7D2540',received:'#521425',art:'/themes/ruby.svg',preview:'linear-gradient(135deg,#350914 0%,#8c1738 100%)'},
  sakura:{name:'Sakura dream',accent:'#A83F77',background:'#FFF0F6',secondary:'#E4D8FA',surface:'#FFF7FC',text:'#48243C',muted:'#855D76',border:'#E5C8D8',sent:'#F4D7E8',received:'#FFF7FC',art:'/themes/sakura.svg',preview:'linear-gradient(135deg,#fff0f6 0%,#e4d8fa 100%)'},
  jungle:{name:'Jungle émeraude',accent:'#6DE6AD',background:'#061B15',secondary:'#164D36',surface:'#12372B',text:'#E9FFF3',muted:'#AED4C0',border:'#326C53',sent:'#1D6043',received:'#12372B',art:'/themes/jungle.svg',preview:'linear-gradient(135deg,#061b15 0%,#164d36 100%)'},
  aura_glass:{name:'AURA GLASS',accent:'#98B9FF',background:'#0B1220',secondary:'#18253B',surface:'#111D31',text:'#F4FAFF',muted:'#B9C9E0',border:'#C8F5FF66',sent:'#98B9FF2E',received:'#C8F5FF18',art:'/themes/aura-glass.svg',preview:'linear-gradient(135deg,#0B1220 0%,#243456 56%,#4a3768 100%)'}
}

export const appWallpapers = {
  midnight:{label:'Minuit',image:'radial-gradient(ellipse at 10% 15%,#39304d 0%,transparent 57%),radial-gradient(ellipse at 95% 95%,#23484c 0%,transparent 58%),#11121e'},
  apartment:{label:'Appartement',image:'linear-gradient(#0c101937,#11132268),url(/salon.webp)'},
  sunset:{label:'Crépuscule',image:'radial-gradient(ellipse at 22% 12%,#824b59 0%,transparent 58%),radial-gradient(ellipse at 90% 100%,#544064 0%,transparent 59%),#1b182b'},
  forest:{label:'Forêt',image:'radial-gradient(ellipse at 18% 18%,#31594d 0%,transparent 58%),radial-gradient(ellipse at 88% 98%,#315c4a 0%,transparent 56%),#0d2428'},
  ocean:{label:'Océan',image:'radial-gradient(ellipse at 18% 12%,#275f80 0%,transparent 58%),radial-gradient(ellipse at 92% 95%,#174a62 0%,transparent 56%),#101b31'},
  rose:{label:'Rose poudré',image:'radial-gradient(ellipse at 15% 10%,#87536a 0%,transparent 58%),radial-gradient(ellipse at 90% 95%,#594366 0%,transparent 55%),#211926'},
  lavender:{label:'Lavande',image:'radial-gradient(ellipse at 18% 12%,#64528c 0%,transparent 59%),radial-gradient(ellipse at 92% 95%,#354b70 0%,transparent 56%),#171a31'},
  emerald:{label:'Émeraude',image:'radial-gradient(ellipse at 15% 12%,#31775f 0%,transparent 58%),radial-gradient(ellipse at 90% 95%,#20535a 0%,transparent 56%),#101f25'}
}
export const panelColors={saphir:'#284b78',ocean:'#245a72',lagon:'#246c69',emerald:'#28644f',lavande:'#4a4077',prune:'#633f69',rose:'#704356',corail:'#814b4a',ardoise:'#45566d',cuivre:'#77503a'}
export const imageData=value=>typeof value==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(value)
export function applicationWallpaper(settings){
  if(settings.appBackground==='custom'&&imageData(settings.appWallpaper))return 'linear-gradient(#0d10143b,#0d101468),url('+settings.appWallpaper+')'
  return (appWallpapers[settings.appBackground]||appWallpapers.midnight).image
}
async function prepareLoungePhoto(file){
  if(!file?.type.startsWith('image/'))throw Error('Choisis un fichier image.')
  if(file.size>16*1024*1024)throw Error('La photo doit faire 16 Mio maximum.')
  const url=URL.createObjectURL(file)
  try{
    const image=await new Promise((resolve,reject)=>{const element=new Image();element.onload=()=>resolve(element);element.onerror=()=>reject(Error('Cette image ne peut pas être ouverte.'));element.src=url})
    const side=Math.min(image.naturalWidth,image.naturalHeight),canvas=document.createElement('canvas'),context=canvas.getContext('2d')
    let size=320,result=''
    for(let attempt=0;attempt<9;attempt++){
      canvas.width=canvas.height=size
      context.drawImage(image,(image.naturalWidth-side)/2,(image.naturalHeight-side)/2,side,side,0,0,size,size)
      result=canvas.toDataURL('image/jpeg',Math.max(.42,.84-attempt*.05))
      if(result.length<=110000)break
      if(attempt%2===1)size=Math.max(192,Math.round(size*.84))
    }
    if(result.length>110000)throw Error('Impossible de réduire cette photo. Choisis une autre image.')
    return result
  }finally{URL.revokeObjectURL(url)}
}

export const samples = [
  {display_name:'Maya Laurent',handle:'maya',online:true},
  {display_name:'Jonas Diallo',handle:'jonas',online:true},
  {display_name:'Lina Moreau',handle:'lina',online:false},
  {display_name:'Karim Bello',handle:'karim',online:true},
  {display_name:'Inès Martin',handle:'ines',online:false}
]
export const display = person => person?.display_name || person?.handle || 'Compte'
export const initials = name => name.trim().split(/\s+/).slice(0,2).map(word=>word.slice(0,1).toUpperCase()).join('')
export function Face({person,className=''}) {
  const name = display(person)
  return <span className={'face ' + className} aria-hidden="true">{person?.photo ? <img src={person.photo} alt=""/> : initials(name)}</span>
}
async function encodePicture(file,maxSize,maxLength) {
  if (!file?.type.startsWith('image/')) throw Error('Choisis un fichier image.')
  if (file.size > 16*1024*1024) throw Error('Choisis une image de 16 Mio maximum.')
  const bitmap=await createImageBitmap(file)
  try {
    const canvas=document.createElement('canvas')
    let ratio=Math.min(1,maxSize/Math.max(bitmap.width,bitmap.height))
    for(let attempt=0;attempt<6;attempt++){
      canvas.width=Math.max(1,Math.round(bitmap.width*ratio))
      canvas.height=Math.max(1,Math.round(bitmap.height*ratio))
      const context=canvas.getContext('2d')
      context.fillStyle='#171821'
      context.fillRect(0,0,canvas.width,canvas.height)
      context.drawImage(bitmap,0,0,canvas.width,canvas.height)
      const result=canvas.toDataURL('image/jpeg',.82-attempt*.07)
      if(result.length<=maxLength) return result
      ratio*=.77
    }
    throw Error('Cette image est trop grande.')
  } finally {bitmap.close()}
}
export function Appearance({profile,preferences,save,busy}) {
  const [settings,setSettings]=useState(()=>({...preferences}))
  const [photo,setPhoto]=useState(profile?.photo ?? null)
  const [crop,setCrop]=useState(null)
  const [zoom,setZoom]=useState(1)
  const [error,setError]=useState('')
  const [loading,setLoading]=useState(false)
  async function pick(event,target){
    const file=event.target.files[0]
    event.target.value=''
    if(!file) return
    setLoading(true);setError('')
    try{
      if(target==='profile'){
        if(!file.type.startsWith('image/'))throw Error('Choisis un fichier image.')
        if(file.size>16*1024*1024)throw Error('Choisis une image de 16 Mio maximum.')
        const url=URL.createObjectURL(file)
        setCrop({file,url});setZoom(1);return
      }
      const image=await encodePicture(file,target==='profile'?240:1500,target==='profile'?52000:250000)
      if(target==='app')setSettings(previous=>({...previous,appBackground:'custom',appWallpaper:image}))
      else setSettings(previous=>({...previous,background:'custom',wallpaper:image}))
    } catch(error){setError(error.message)}
    finally{setLoading(false)}
  }
  async function applyCrop(){
    if(!crop)return
    setLoading(true);setError('')
    try{
      const bitmap=await createImageBitmap(crop.file)
      const side=Math.min(bitmap.width,bitmap.height)/zoom
      const canvas=document.createElement('canvas'),context=canvas.getContext('2d')
      let size=512,image=''
      for(let attempt=0;attempt<10;attempt++){
        canvas.width=canvas.height=size
        context.drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,size,size)
        image=canvas.toDataURL('image/jpeg',Math.max(.42,.84-attempt*.05))
        if(image.length<=100000)break
        if(attempt%2===1)size=Math.max(256,Math.round(size*.84))
      }
      bitmap.close()
      if(image.length>100000)throw Error('Impossible de réduire cette image. Choisis une autre photo.')
      setPhoto(image);URL.revokeObjectURL(crop.url);setCrop(null)
      await save(image,settings,'Photo de profil enregistrée.')
    }catch(error){setError(error.message)}finally{setLoading(false)}
  }
  const activeTheme=appThemes[settings.themeId]||null
  return <div className="appearance">
    <div className="portrait-setting"><Face person={{...profile,photo}}/><div><strong>Photo de profil</strong><div className="inline-actions"><label className="upload-label"><ImagePlus size={15}/> {photo?'Modifier / recadrer':'Ajouter / recadrer'}<input type="file" accept="image/*" onChange={event=>pick(event,'profile')}/></label>{photo && <button className="subtle-btn" onClick={()=>setPhoto(null)}>Supprimer</button>}</div></div></div>
    {crop&&<section className="crop-editor"><strong>Recadrer la photo</strong><div className="crop-window"><img src={crop.url} style={{transform:`scale(${zoom})`}} alt="Aperçu du recadrage"/></div><label>Zoom <input type="range" min="1" max="2.5" step="0.05" value={zoom} onChange={event=>setZoom(Number(event.target.value))}/></label><div className="inline-actions"><button className="primary" type="button" disabled={loading} onClick={applyCrop}>Utiliser cette photo</button><button className="subtle-btn" type="button" onClick={()=>{URL.revokeObjectURL(crop.url);setCrop(null)}}>Annuler</button></div></section>}
    <fieldset className="wallpaper-select"><legend>Arrière-plan de l’application</legend><div className="wallpaper-tiles">{Object.entries(appWallpapers).map(([key,option])=><button type="button" key={key} aria-pressed={settings.appBackground===key} onClick={()=>setSettings({...settings,appBackground:key,appWallpaper:null})}><span style={{background:option.image}}/>{option.label}</button>)}</div>
      <label className="upload-label"><ImagePlus size={15}/> Importer un arrière-plan<input type="file" accept="image/*" onChange={event=>pick(event,'app')}/></label>
      {settings.appBackground==='custom' && <small> Image personnelle sélectionnée</small>}
    </fieldset>
    <fieldset className="theme-studio"><legend>Thèmes de l’application</legend><p>Choisis un thème : il habille les discussions, les menus, les boutons et les réglages. L’aperçu suit ton choix.</p><div className="theme-gallery">{Object.entries(appThemes).map(([id,theme])=><button type="button" className="theme-card" key={id} aria-pressed={settings.themeId===id} onClick={()=>setSettings(previous=>({...previous,themeId:id,accent:theme.accent,...(id==='aura_glass'?{glassTransparency:previous.glassTransparency??82,glassBlur:previous.glassBlur??4,glassReflection:previous.glassReflection??42}:{})}))} style={{'--theme-preview':theme.preview,'--theme-accent':theme.accent,'--theme-card-text':theme.text,'--theme-card-surface':theme.surface}}><span className="theme-thumb" style={{backgroundImage:`linear-gradient(0deg,${theme.background}22,${theme.background}22),url(${theme.art}),${theme.preview}`}}><i/><i/><b>Konekt+</b><small>Bonjour 👋</small></span><strong>{theme.name}</strong><small>{settings.themeId===id?'Sélectionné':'Choisir ce thème'}</small></button>)}</div>{activeTheme&&<div className="theme-preview" style={{'--theme-preview':activeTheme.preview,'--theme-accent':activeTheme.accent,'--theme-card-text':activeTheme.text,'--theme-card-surface':activeTheme.surface,'--theme-art-url':`url(${activeTheme.art})`}}><div><strong>Aperçu · {activeTheme.name}</strong><span>Discussion · en ligne</span></div><p>Salut ! Voici un aperçu de tes conversations avec ce thème.</p><small>Le thème sélectionné colore aussi les fenêtres de réglages.</small></div>}<button type="button" className="subtle-btn" onClick={()=>setSettings({...preferences})}>Restaurer l’apparence précédente</button></fieldset>
    <fieldset className={'visual-effects '+(settings.themeId==='aura_glass'?'aura-glass-controls':'')}><legend>{settings.themeId==='aura_glass'?'Réglages Aura Glass':'Effets visuels'}</legend><label className="transparent-toggle"><input type="checkbox" checked={!!settings.transparent} onChange={event=>setSettings({...settings,transparent:event.target.checked})}/> Mode verre dépoli <small>Ajoute de la transparence au thème choisi.</small></label>{(settings.transparent||settings.themeId==='aura_glass')&&<><label className="glass-transparency-control">Transparence du verre <input type="range" min={settings.themeId==='aura_glass'?80:25} max="95" step="1" value={settings.glassTransparency??(settings.themeId==='aura_glass'?82:58)} onChange={event=>setSettings({...settings,glassTransparency:Number(event.target.value)})}/><output>{settings.glassTransparency??(settings.themeId==='aura_glass'?82:58)} %</output></label>{settings.themeId==='aura_glass'&&<><label className="glass-transparency-control">Flou du verre <input type="range" min="0" max="8" step="1" value={settings.glassBlur??4} onChange={event=>setSettings({...settings,glassBlur:Number(event.target.value)})}/><output>{settings.glassBlur??4} px</output></label><label className="glass-transparency-control">Reflets holographiques <input type="range" min="0" max="100" step="5" value={settings.glassReflection??42} onChange={event=>setSettings({...settings,glassReflection:Number(event.target.value)})}/><output>{settings.glassReflection??42} %</output></label></>}</>}</fieldset>
    <fieldset><legend><Palette size={16}/> Couleur des messages</legend><div className="swatches">{Object.entries(colors).map(([key,color])=><button type="button" key={key} aria-pressed={settings.accent===key} aria-label={key} title={key} style={{'--swatch':color}} onClick={()=>setSettings({...settings,accent:key})}>{settings.accent===key && <Check size={16}/>}</button>)}<label className="custom-color">Au choix<input type="color" value={colors[settings.accent]||settings.accent} onChange={event=>setSettings({...settings,accent:event.target.value})}/></label></div></fieldset>
    <fieldset><legend>Fond de conversation</legend><div className="background-options">{Object.entries({midnight:'Minuit',salon:'Salon',plain:'Uni'}).map(([key,label])=><button type="button" key={key} aria-pressed={settings.background===key} onClick={()=>setSettings({...settings,background:key,wallpaper:null})}>{label}</button>)}<label className="upload-label"><ImagePlus size={15}/> Mon image<input type="file" accept="image/*" onChange={event=>pick(event,'chat')}/></label></div>{settings.background==='custom' && <small>Image personnelle sélectionnée</small>}</fieldset>
    {error && <p role="alert">{error}</p>}
    <button className="primary" disabled={busy||loading} onClick={()=>save(photo,settings)}>Enregistrer l’apparence</button>
  </div>
}
export function Directory({category,demo,contacts,busy,notice,onChat,onAction,onHub}) {
  const [term,setTerm]=useState('')
  const [kind,setKind]=useState(category==='work'?'work':'personal')
  const [found,setFound]=useState([])
  const [loading,setLoading]=useState(false)
  const [error,setError]=useState('')
  const query=term.trim()
  useEffect(()=>{
    setError('');setFound([])
    if(query.length<2){setLoading(false);return}
    let active=true
    setLoading(true)
    const timer=setTimeout(async()=>{
      try{
        const lower=query.toLowerCase()
        const rows=demo?samples.filter(person=>person.handle===lower.replace(/^@/,'') || (!lower.startsWith('@')&&display(person).toLowerCase().includes(lower)))
          :unwrap(await supabase.rpc('find_people',{term:query}))
        if(active)setFound(rows)
      }catch(error){if(active)setError(error.message)}
      finally{if(active)setLoading(false)}
    },220)
    return()=>{active=false;clearTimeout(timer)}
  },[query,demo])
  const displayed=query.length>=2 ? found.map(person=>({...person,...contacts.find(contact=>contact.handle===person.handle)})) : contacts
  return <div className="people directory">
    <label>Rechercher un nom ou @ID<input autoFocus maxLength={61} value={term} onChange={event=>setTerm(event.target.value)} placeholder="Nom complet ou @identifiant"/></label>
    <label className="directory-category">Catégorie de la discussion<select value={kind} onChange={event=>setKind(event.target.value)}>{Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
    {query.length<2 && !contacts.length && <p>{demo?'Essaie Maya ou @maya.':'Cherche une personne déjà inscrite sur Konekt+.'}</p>}
    {loading && <p role="status">Recherche…</p>}
    {error && <p role="alert">{error}</p>}
    {!loading && !error && query.length>=2 && !displayed.length && <p role="status">Aucun compte trouvé.</p>}
    <div className="directory-results">{displayed.map(person=><div className="person" key={person.handle}>
      <div className="person-identity"><Face person={person}/><div><strong>{display(person)}</strong><small>@{person.handle} · {person.online?'En ligne':'Hors ligne'}</small></div></div>
      <div className="person-actions"><button className="subtle-btn" disabled={busy} onClick={()=>onChat(person,person.category||kind)}><MessageCircle size={15}/> Discuter</button>
        {person.relationship==='received' ? <button className="subtle-btn" disabled={busy} onClick={()=>onAction(person,'accept')}>Accepter</button> :
          person.relationship==='sent' ? <small>Invitation envoyée</small> :
          person.relationship==='friend' ? <select aria-label={'Classer '+display(person)} value={person.category||''} disabled={busy} onChange={event=>onAction(person,'classify',event.target.value)}><option value="" disabled>Classer l’ami</option>{Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select> :
          <button className="subtle-btn" disabled={busy} onClick={()=>onAction(person,'invite')}><UserPlus size={15}/> Inviter</button>}
      </div>
    </div>)}</div>
    {notice && <p role="alert">{notice}</p>}
    <button className="subtle-btn hub-link" onClick={onHub}>Créer un Hub <ArrowUpRight size={15}/></button>
  </div>
}
const sampleLooks = {
  maya:{skin:'#a46b4e',hair:'long',hairColor:'#3f2729',outfit:'hoodie',top:'#625590',bottom:'#292d42',accessory:'earrings'},
  jonas:{skin:'#6c4339',hair:'short',hairColor:'#292332',outfit:'jacket',top:'#596e8e',bottom:'#202637',accessory:'glasses'},
  lina:{skin:'#dca77d',hair:'bun',hairColor:'#5d3734',outfit:'shirt',top:'#a65754',bottom:'#4c445b'}
}
export function Lounge({room,profile,demo,connected,userId,ambienceActive=true,onGame,onAudioPlace=()=>{},messages=[],expanded=false,onExpandedChange=()=>{},onSendMessage=async()=>false,friends=[],credits=0,onInvite=async()=>{},onRefresh=async()=>{}}) {
  const [people,setPeople]=useState([])
  const [position,setPosition]=useState({x:49,y:54})
  const [emote,setEmote]=useState(null)
  const [error,setError]=useState('')
  const [say,setSay]=useState('')
  const [bubble,setBubble]=useState('')
  const [environment,setEnvironment]=useState('apartment')
  const [location,setLocation]=useState('apartment')
  const [pose,setPose]=useState('walk')
  const [decoration,setDecoration]=useState(room.decoration||{theme:'classic',owned:['theme_classic'],items:[]})
  const [decorOpen,setDecorOpen]=useState(false)
  const [inviteOpen,setInviteOpen]=useState(false)
  const [actionMessage,setActionMessage]=useState('')
  const [titleDraft,setTitleDraft]=useState(room.title||'')
  const [roomPhoto,setRoomPhoto]=useState(room.photo||'')
  const [savingTitle,setSavingTitle]=useState(false)
  const [mobileLayout,setMobileLayout]=useState(()=>typeof window!=='undefined'&&window.matchMedia('(max-width: 740px)').matches)
  const pendingMove=useRef(Promise.resolve())
  useEffect(()=>{
    const media=window.matchMedia('(max-width: 740px)'),change=event=>setMobileLayout(event.matches)
    setMobileLayout(media.matches)
    media.addEventListener?.('change',change)
    return()=>media.removeEventListener?.('change',change)
  },[])
  useEffect(()=>{
    if(demo || !connected) return
    let active=true
    async function refresh(){
      try{
        const rows=unwrap(await supabase.rpc('hub_people',{room:room.id}))
        if(active){setPeople(rows);const self=rows.find(person=>person.handle===profile?.handle);if(self)setLocation(self.location||'apartment')}
      }catch(error){if(active)setError(error.message)}
    }
    refresh()
    const timer=setInterval(refresh,2000)
    return()=>{active=false;clearInterval(timer)}
  },[room.id,demo,connected])
  useEffect(()=>{
    if(!emote)return
    const timer=setTimeout(()=>setEmote(null),4000)
    return()=>clearTimeout(timer)
  },[emote])
  useEffect(()=>{
    if(!expanded)return
    const escape=event=>{if(event.key==='Escape')exitSalon()}
    window.addEventListener('keydown',escape)
    return()=>window.removeEventListener('keydown',escape)
  },[expanded,onExpandedChange])
  function exitSalon(){focusAmbience('');onExpandedChange(false)}
  async function move(x,y,reaction=null){
    if(!connected)return
    x=Math.min(95,Math.max(5,x));y=Math.min(78,Math.max(10,y))
    setPosition({x,y});setPose('walk');setEmote(reaction);setError('')
    if(!demo){
      pendingMove.current=pendingMove.current.then(async()=>{
        unwrap(await supabase.rpc('update_hub_position',{room:room.id,px:x,py:y,reaction}))
      }).catch(error=>setError(error.message))
    }
  }
  async function changeLocation(next){
    setLocation(next);setEnvironment(next)
    // Garden and apartment are one shared Hub audio space. Moving between
    // them must not change focus, pause playback, or restart the playlist.
    onAudioPlace('Salon')
    if(next==='garden'&&pose==='sleep')setPose('walk')
    if(demo||!connected)return
    try{
      unwrap(await supabase.rpc('set_hub_location',{room:room.id,place:next}))
      if(next==='garden'&&pose==='sleep')unwrap(await supabase.rpc('update_hub_pose',{room:room.id,pose:'walk'}))
    }catch(error){setError(error.message);setLocation(location);setEnvironment(location)}
  }
  const onKeyDown=event=>{
    if(event.key==='Escape'){setPose('walk');return}
    const direction={ArrowLeft:[-6,0],ArrowRight:[6,0],ArrowUp:[0,-8],ArrowDown:[0,8]}[event.key]
    if(direction){event.preventDefault();move(position.x+direction[0],position.y+direction[1])}
  }
  const own=profile?.handle
  const isLoungeOwner=!demo&&room.hub_kind==='lounge'&&room.owner_id===userId
  useEffect(()=>{setTitleDraft(room.title||'');setRoomPhoto(room.photo||'')},[room.id,room.title,room.photo])
  useEffect(()=>{if(!actionMessage)return;const timer=setTimeout(()=>setActionMessage(''),5000);return()=>clearTimeout(timer)},[actionMessage])
  const guests=demo?(room.id==='lounge'?samples.slice(0,3):samples.filter(person=>room.participants?.includes(person.handle))):people.filter(person=>person.handle!==own)
  const cutoff=Date.now()-7500
  const recentBubbles=new Map(messages.filter(message=>message.conversation_id===room.id&&message.body&&new Date(message.created_at||0).getTime()>cutoff).sort((a,b)=>new Date(a.created_at||0)-new Date(b.created_at||0)).map(message=>[String(message.sender_name||'').toLowerCase(),message.body]))
  const characters=guests.map((person,index)=>({
    handle:person.handle,name:display(person).split(' ')[0],online:person.online,location:person.location||'apartment',
    x:person.x??(22+index%4*17),y:person.y??(40+index%2*24),emote:person.emote,
    style:avatarStyle(demo?sampleLooks[person.handle]:person.avatar),pose:person.pose||'walk',bubble:recentBubbles.get(String(person.handle||'').toLowerCase())||person.bubble
  }))
  characters.push({handle:own||'self',name:'Toi',self:true,online:connected,location,...position,emote,pose,bubble,style:avatarStyle(profile?.preferences?.avatar)})
  const mentionMatch=say.match(/(?:^|\s)@([\w.-]*)$/)
  const suggestions=mentionMatch?characters.filter(person=>!person.self&&person.handle.toLowerCase().startsWith(mentionMatch[1].toLowerCase())):[]
  async function changePose(next){
    setPose(next)
    if(!connected||demo)return
    try{unwrap(await supabase.rpc('update_hub_pose',{room:room.id,pose:next}))}catch(error){setError(error.message)}
  }
  const decorItems=[['theme_classic','Classique','Gratuit'],['theme_lagoon','Lagune','150'],['theme_sunset','Coucher de soleil','150'],['theme_garden','Jardin','150'],['plant_pack','Collection de plantes','100'],['neon_sign','Enseigne lumineuse','120']]
  async function useDecor(code){
    setActionMessage('')
    try{
      if(demo){
        const owned=decoration.owned||['theme_classic']
        if(!owned.includes(code)){setActionMessage('Les achats de décoration seront disponibles après connexion au compte.');return}
        setDecoration(code.startsWith('theme_')?{...decoration,theme:code.replace('theme_','')}:{...decoration,items:decoration.items||[]})
        return
      }
      const rpc=decoration.owned?.includes(code)?'set_hub_decoration':'purchase_hub_decoration'
      const next=unwrap(await supabase.rpc(rpc,{room:room.id,item_code:code}))
      setDecoration(next);setDecorOpen(false);await onRefresh();setActionMessage('Décoration enregistrée.')
    }catch(error){setActionMessage(error.message==='insufficient_credits'?'Tu n’as pas assez de crédits pour cet accessoire.':error.message==='not_hub_owner'?'Seule la personne qui a créé ce salon peut le décorer.':error.message||'Décoration indisponible.')}
  }
  async function inviteFriend(person){
    setActionMessage('')
    try{await onInvite(room,person);setActionMessage('');setInviteOpen(false)}
    catch(error){setActionMessage(error.message==='friend_required'?'Ajoute d’abord cette personne à tes amis.':error.message||'Impossible d’inviter cette personne.')}
  }
  async function saveLoungeSettings(event){
    event.preventDefault()
    const title=titleDraft.trim()
    if(!title||title.length>80){setActionMessage('Le nom doit contenir entre 1 et 80 caractères.');return}
    if(!isLoungeOwner){setActionMessage('Seul l’administrateur du salon peut modifier son nom.');return}
    setSavingTitle(true);setActionMessage('')
    try{unwrap(await supabase.rpc('update_lounge_settings',{p_room_id:room.id,p_title:title,p_photo:roomPhoto||null}));await onRefresh();setActionMessage('Salon mis à jour.')}
    catch(error){setActionMessage(error.message==='not_lounge_owner'?'Seul l’administrateur du salon peut modifier ce salon.':error.message==='invalid_lounge_name'?'Le nom doit contenir entre 1 et 80 caractères.':error.message==='invalid_lounge_photo'?'La photo est invalide. Choisis une image JPEG.':error.message||'Impossible d’enregistrer les paramètres du salon.')}
    finally{setSavingTitle(false)}
  }
  async function post(event){event.preventDefault();const text=say.trim();if(!text)return;if(await onSendMessage(text)){setSay('');setBubble(text);setTimeout(()=>setBubble(''),7000);const target=characters.find(person=>!person.self&&new RegExp('(?:^|\\s)@'+person.handle+'(?:\\b|$)','i').test(text));if(target){move(Math.max(5,Math.min(95,target.x+(target.x<50?-7:7))),target.y);setPose('walk')}}}
  function chooseMention(person){setSay(value=>value.replace(/@[\w.-]*$/,'@'+person.handle+' '))}
  const closePopover=event=>{const details=event.currentTarget.closest('details');if(details)details.open=false}
  const actionButtons=<>{['👋','💬','✨'].map((reaction,index)=><button className="subtle-btn" disabled={!connected} key={reaction} aria-label={['Saluer','Bavarder','Envoyer des étincelles'][index]} onClick={()=>move(position.x,position.y,reaction)}>{reaction}</button>)}<button className="subtle-btn" disabled={!connected} title="S’asseoir" onClick={()=>changePose(pose==='sit'?'walk':'sit')}><Armchair size={16}/><span>{pose==='sit'?'Se lever':'S’asseoir'}</span></button>{environment==='apartment'&&<button className="subtle-btn" disabled={!connected} title="Dormir" onClick={()=>changePose(pose==='sleep'?'walk':'sleep')}><Bed size={16}/><span>{pose==='sleep'?'Se réveiller':'Dormir'}</span></button>}<button className="subtle-btn" disabled={!connected} onClick={()=>changeLocation(environment==='garden'?'apartment':'garden')}>{environment==='garden'?<><Armchair size={16}/>Appartement</>:<><TreePine size={16}/>Sortir au jardin</>}</button></>
  const loungeTools=<><details className="lounge-tool"><summary className="subtle-btn"><Paintbrush size={15}/> Décorer</summary><div className="lounge-popover"><div className="lounge-popover-head"><strong>Décor du salon</strong><button type="button" aria-label="Fermer le décor" onClick={closePopover}><X size={18}/></button></div>{decorItems.map(([code,name,price])=>{const owned=decoration.owned?.includes(code)||code==='theme_classic';const selected=code.startsWith('theme_')?decoration.theme===code.replace('theme_',''):decoration.items?.includes(code);return <button key={code} className="subtle-btn" disabled={!connected||selected} onClick={()=>useDecor(code)}><span>{selected?'✓':owned?'Appliquer':'Acheter'}</span><span>{name}</span><small>{owned?'Possédé':price==='Gratuit'?price:`${price} crédits`}</small></button>})}<small><Coins size={13}/> Solde : {credits} crédits</small></div></details><details className="lounge-tool"><summary className="subtle-btn"><UserPlus size={15}/> Inviter</summary><div className="lounge-popover"><div className="lounge-popover-head"><strong>Inviter un ami</strong><button type="button" aria-label="Fermer les invitations" onClick={closePopover}><X size={18}/></button></div>{friends.length?friends.map(person=><button className="subtle-btn" key={person.handle} disabled={!connected||people.some(member=>member.handle===person.handle)||room.participants?.includes(person.handle)} onClick={()=>inviteFriend(person)}><span>{person.display_name||person.handle}</span><small>{people.some(member=>member.handle===person.handle)?'Déjà présent':room.participants?.includes(person.handle)?'Invité':'Inviter'}</small></button>):<small>Ajoute d’abord des amis à Konekt+.</small>}</div></details>{isLoungeOwner&&<details className="lounge-tool lounge-admin-tool"><summary className="subtle-btn"><Settings size={15}/> Paramètres</summary><form className="lounge-popover lounge-admin-form" onSubmit={saveLoungeSettings}><div className="lounge-popover-head"><strong>Paramètres du salon</strong><button type="button" aria-label="Fermer les paramètres" onClick={closePopover}><X size={18}/></button></div><label className="lounge-photo-upload"><img src={roomPhoto||'/konekt-plus-icon.jpg'} alt="Aperçu de la photo du salon"/><span>{roomPhoto?'Changer la photo':'Ajouter une photo au salon'}</span><input type="file" accept="image/*" onChange={async event=>{const file=event.target.files?.[0];event.target.value='';if(!file)return;try{setRoomPhoto(await prepareLoungePhoto(file));setActionMessage('')}catch(error){setActionMessage(error.message)}}}/></label><label><span>Nom affiché</span><input value={titleDraft} onChange={event=>setTitleDraft(event.target.value)} maxLength={80} required aria-label="Nom du salon"/></label><button className="subtle-btn" disabled={!connected||savingTitle||!titleDraft.trim()}>{savingTitle?'Enregistrement…':'Enregistrer les changements'}</button></form></details>}</>
  const lobbyPlayer=<AmbiencePlayer place="Salon" label={'Son · '+(environment==='garden'?'Jardin':'Appartement')} roomId={room.id} userId={userId} demo={demo} connected={connected} active={ambienceActive}/>
  const actions=mobileLayout?<div className="lounge-mobile-actions"><button className="subtle-btn" onClick={()=>onGame(room)}><Gamepad2 size={17}/><span>Ludo</span></button><details className="lounge-mobile-menu"><summary className="subtle-btn"><Settings size={17}/><span>Options du salon</span></summary><div className="lounge-mobile-sheet"><div className="lounge-popover-head"><strong>Gérer le salon</strong><button type="button" aria-label="Fermer les options" onClick={closePopover}><X size={18}/></button></div><div className="lounge-mobile-grid">{actionButtons}</div><div className="lounge-mobile-tools">{loungeTools}</div></div></details>{lobbyPlayer}</div>:<div className="lounge-actions lounge-desktop-actions">{actionButtons}<button className="subtle-btn" onClick={()=>onGame(room)}><Gamepad2 size={16}/>Ludo</button>{loungeTools}{lobbyPlayer}</div>;
  const actionNotice=(error||actionMessage)&&<small className="lounge-action-status" role="status">{error||actionMessage}</small>
  const roomView=<RoomView people={characters.filter(person=>person.location===environment)} mode={environment} decoration={decoration} onMove={move} onKeyDown={onKeyDown} expanded={expanded} onExpand={()=>onExpandedChange(!expanded)}/>
  return <>
    {!expanded&&<section className="lounge" aria-label="Salon du Hub"><div className="lounge-head"><strong>{environment==='garden'?'Jardin du Hub':'Appartement du Hub'}</strong><small>{connected?'Clique sur le sol ou utilise les flèches.':'Reconnecte-toi pour déplacer ton avatar.'}</small></div>{roomView}{actions}{actionNotice}</section>}
    {expanded&&createPortal(<div className="lounge-fullscreen" role="dialog" aria-label="Salon du Hub en plein écran"><div className="lounge-fullscreen-head"><strong>{environment==='garden'?'Jardin du Hub':'Appartement du Hub'}</strong><button className="subtle-btn" onClick={exitSalon}>Quitter le salon</button></div><div className="lounge-fullscreen-scene">{roomView}</div><div className="lounge-fullscreen-actions">{actions}{actionNotice}<form className="lounge-say" onSubmit={post}><input value={say} onChange={event=>setSay(event.target.value)} placeholder="Écrire dans le salon…" aria-label="Message dans le salon"/><button className="icon" aria-label="Envoyer"><MessageCircle size={18}/></button>{suggestions.length>0&&<div className="mention-suggestions">{suggestions.map(person=><button type="button" key={person.handle} onClick={()=>chooseMention(person)}>@{person.handle} · {person.name}</button>)}</div>}</form></div></div>,document.body)}
  </>
}
