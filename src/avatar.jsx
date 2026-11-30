import React, {useEffect,useRef,useState} from 'react'
import {Maximize2, Minimize2, RotateCcw, RotateCw} from 'lucide-react'

export const avatarDefault={
  skin:'#a46b4e',body:'medium',hair:'curls',hairColor:'#332526',outfit:'jacket',
  top:'#527d79',bottom:'#3b4156',shoes:'#e3d2ba',accessory:'none',eyeColor:'#27202a',expression:'smile'
}
const hex=/^#[a-f0-9]{6}$/i
const choices={
  body:{slim:'Mince',medium:'Moyen',athletic:'Costaud',curvy:'Gros'},
  hair:{short:'Court',fade:'Dégradé',curls:'Bouclé',afro:'Afro',twists:'Twists',long:'Long',bun:'Chignon'},
  outfit:{shirt:'T-shirt',hoodie:'Sweat à capuche',jacket:'Veste',jogging:'Ensemble jogging',smart:'Tenue habillée'},
  accessory:{none:'Aucun',glasses:'Lunettes',earrings:'Boucles'},
  expression:{smile:'Sourire',neutral:'Neutre',surprised:'Surpris',sleepy:'Reposé'}
}
export function avatarStyle(value={}){
  const input=value && typeof value==='object'?value:{}
  const result={...avatarDefault}
  for(const [key,initial] of Object.entries(avatarDefault)){
    const choice=input[key]
    if(choices[key] ? Object.hasOwn(choices[key],choice) : typeof choice==='string'&&hex.test(choice))result[key]=choice
    else result[key]=initial
  }
  return result
}
export function isColor(value){return typeof value==='string'&&hex.test(value)}
const skinOptions=['#f2c49e','#dca77d','#b97d58','#986047','#6c4339','#473032']
const avatarPresets=[
  {id:'golden',name:'Soleil',style:{skin:'#dca77d',body:'athletic',hair:'short',hairColor:'#281b18',outfit:'jacket',top:'#d6a43f',bottom:'#243b59',shoes:'#f2dfbd',accessory:'none',eyeColor:'#36251c',expression:'smile'}},
  {id:'neon',name:'Urbain',style:{skin:'#6c4339',body:'medium',hair:'fade',hairColor:'#15151b',outfit:'hoodie',top:'#7046c9',bottom:'#242536',shoes:'#f0f0f7',accessory:'glasses',eyeColor:'#281d18',expression:'neutral'}},
  {id:'garden',name:'Nature',style:{skin:'#986047',body:'curvy',hair:'afro',hairColor:'#211614',outfit:'shirt',top:'#3d9b72',bottom:'#66513f',shoes:'#e2d0a8',accessory:'earrings',eyeColor:'#3a251b',expression:'smile'}},
  {id:'classic',name:'Élégant',style:{skin:'#f2c49e',body:'slim',hair:'bun',hairColor:'#5b3529',outfit:'smart',top:'#3c506d',bottom:'#222a3b',shoes:'#eadfce',accessory:'earrings',eyeColor:'#477c78',expression:'neutral'}},
  {id:'rose',name:'Créatif',style:{skin:'#b97d58',body:'medium',hair:'twists',hairColor:'#1c1719',outfit:'jogging',top:'#ce527b',bottom:'#5a3453',shoes:'#fff0d9',accessory:'none',eyeColor:'#30231d',expression:'surprised'}}
]

export function RoomView({people,preview=false,onMove,onKeyDown,expanded=false,onExpand,mode='apartment',decoration}){
  const stage=useRef(null), engine=useRef(null), moveRef=useRef(onMove)
  const [labels,setLabels]=useState({})
  const [error,setError]=useState('')
  const [loading,setLoading]=useState(true)
  const [angle,setAngle]=useState(preview ? .23 : .32)
  moveRef.current=onMove
  const current=useRef(people)
  current.current=people
  useEffect(()=>{
    let active=true
    import('./apartment.js').then(({mountingScene})=>{
      if(!active)return
      engine.current=mountingScene(stage.current,{
        preview,onMove:(x,y)=>moveRef.current?.(x,y),onLabels:preview?undefined:setLabels,mode,decoration
      })
      engine.current.setPeople(current.current)
      setLoading(false)
    }).catch(()=>{
      if(active){setError('La vue 3D demande un navigateur compatible WebGL 2.');setLoading(false)}
    })
    return()=>{active=false;engine.current?.dispose();engine.current=null}
  },[preview,mode,JSON.stringify(decoration||{})])
  useEffect(()=>{engine.current?.setPeople(people)},[people])
  useEffect(()=>{engine.current?.view(angle,expanded?1.22:mode==='garden'?1.42:1)},[angle,expanded,loading,mode])
  return <div className={'room-view '+(preview?'avatar-preview':'apartment-view')} aria-label={preview?'Aperçu de ton avatar en 3D':mode==='garden'?'Jardin du Hub en 3D':'Appartement du Hub en 3D'}>
    <div className="scene-surface" ref={stage} role={preview?undefined:'group'} tabIndex={preview?undefined:0}
      aria-label={preview?undefined:'Zone de déplacement'} onKeyDown={onKeyDown}/>
    {loading && <span className="scene-feedback" role="status">Chargement de la vue 3D…</span>}
    {error && <span className="scene-feedback" role="status">{error}</span>}
    {!preview && <>
      <div className="scene-labels" aria-label="Avatars du salon">{people.map(person=>{
        const label=labels[person.handle]
        return <span key={person.handle} className={'scene-name '+(person.self?'scene-self':'')} title={person.name+(person.online?' · En ligne':' · Au repos')}
          style={label?{left:label.x+'%',top:label.y+'%'}:{visibility:'hidden'}}>
          {person.bubble&&<span className="scene-bubble">{person.bubble}</span>}
          {person.emote&&person.online&&<b>{person.emote}</b>}
          {!person.online&&<small>💤</small>}{person.name}
        </span>
      })}</div>
      <div className="scene-camera">
        <button type="button" className="icon" disabled={!!error||loading||angle<=-.53} onClick={()=>setAngle(Math.max(-.54,angle-.22))} aria-label="Tourner la vue à gauche"><RotateCcw size={16}/></button>
        <button type="button" className="icon" disabled={!!error||loading||angle>=.72} onClick={()=>setAngle(Math.min(.73,angle+.22))} aria-label="Tourner la vue à droite"><RotateCw size={16}/></button>
        <button type="button" className="icon" onClick={onExpand} aria-label={expanded?'Réduire la vue':'Agrandir la vue'}>{expanded?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button>
      </div>
    </>}
  </div>
}

export function AvatarEditor({initial,save,onChange,busy,notice}){
  const [style,setStyle]=useState(()=>avatarStyle(initial))
  const pick=(name,value)=>setStyle(previous=>{const next={...previous,[name]:value};onChange?.(next);return next})
  const applyPreset=preset=>{setStyle({...avatarDefault,...preset.style});onChange?.({...avatarDefault,...preset.style})}
  return <div className="avatar-editor">
    <RoomView preview people={[{handle:'preview',style,online:true}]}/>
    <div className="avatar-controls">
      <fieldset className="avatar-presets"><legend>Styles prêts à porter</legend><p>Choisis un style pour voir immédiatement le changement sur ton avatar.</p><div>{avatarPresets.map(preset=><button type="button" key={preset.id} className="avatar-preset" aria-pressed={JSON.stringify(style)===JSON.stringify({...avatarDefault,...preset.style})} onClick={()=>applyPreset(preset)}><i style={{'--preset-skin':preset.style.skin,'--preset-hair':preset.style.hairColor,'--preset-shirt':preset.style.top}}/><span>{preset.name}</span></button>)}</div></fieldset>
      <fieldset><legend>Morphologie</legend><div className="body-options">{Object.entries(choices.body).map(([value,label])=><button type="button" key={value} className="subtle-btn" aria-pressed={style.body===value} onClick={()=>pick('body',value)}>{label}</button>)}</div></fieldset>
      <fieldset><legend>Teint</legend><div className="swatches">{skinOptions.map((color,index)=>
        <button type="button" key={color} aria-pressed={style.skin===color} aria-label={'Teint '+(index+1)} style={{'--swatch':color}} onClick={()=>pick('skin',color)}/>
      )}</div></fieldset>
      <div className="avatar-options">
        <label>Coiffure<select value={style.hair} onChange={event=>pick('hair',event.target.value)}>{Object.entries(choices.hair).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
        <label>Couleur des cheveux<input type="color" value={style.hairColor} onChange={event=>pick('hairColor',event.target.value)}/></label>
        <label>Vêtement<select value={style.outfit} onChange={event=>pick('outfit',event.target.value)}>{Object.entries(choices.outfit).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
        <label>Couleur du haut<input type="color" value={style.top} onChange={event=>pick('top',event.target.value)}/></label>
        <label>Couleur du pantalon<input type="color" value={style.bottom} onChange={event=>pick('bottom',event.target.value)}/></label>
        <label>Couleur des chaussures<input type="color" value={style.shoes} onChange={event=>pick('shoes',event.target.value)}/></label>
        <label>Couleur des yeux<input type="color" value={style.eyeColor} onChange={event=>pick('eyeColor',event.target.value)}/></label>
        <label>Expression<select value={style.expression} onChange={event=>pick('expression',event.target.value)}>{Object.entries(choices.expression).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
        <label>Accessoire<select value={style.accessory} onChange={event=>pick('accessory',event.target.value)}>{Object.entries(choices.accessory).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      </div>
    </div>
    <button type="button" className="primary" disabled={busy} onClick={()=>save(style)}>Enregistrer mon avatar</button>
    {notice&&<p role="status">{notice}</p>}
  </div>
}

