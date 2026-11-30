import {
  ACESFilmicToneMapping, CanvasTexture, DirectionalLight, Group, HemisphereLight,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, OrthographicCamera, PCFShadowMap, Plane,
  Raycaster, RepeatWrapping, Scene, SphereGeometry, SRGBColorSpace, TorusGeometry,
  CylinderGeometry, CapsuleGeometry, ConeGeometry, Vector2, Vector3, WebGLRenderer
} from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'

const mat = (color,options={}) => new MeshStandardMaterial({color,roughness:.78,...options})
const sphere = new SphereGeometry(1,16,12)
const units = new Map()
function boxGeometry(w,h,d,r){
  const key=[w,h,d,r].join(',')
  if(!units.has(key))units.set(key,new RoundedBoxGeometry(w,h,d,2,r))
  return units.get(key)
}
function mesh(parent,geometry,material,x,y,z){
  const item=new Mesh(geometry,material)
  item.position.set(x,y,z);item.castShadow=true;item.receiveShadow=true
  parent.add(item)
  return item
}
function box(parent,material,x,y,z,w,h,d,r=.035){
  return mesh(parent,boxGeometry(w,h,d,r),material,x,y,z)
}
function oval(parent,material,x,y,z,sx,sy,sz){
  const item=mesh(parent,sphere,material,x,y,z);item.scale.set(sx,sy,sz)
  return item
}
function tube(parent,material,x,y,z,top,bottom,height){
  return mesh(parent,new CylinderGeometry(top,bottom,height,14),material,x,y,z)
}
function group(parent,x=0,y=0,z=0){
  const node=new Group();node.position.set(x,y,z);parent.add(node);return node
}
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value))

function floorMaterial(){
  const tile=document.createElement('canvas')
  tile.width=512;tile.height=512
  const ctx=tile.getContext('2d')
  let seed=419
  const random=()=>{seed=(seed*16807)%2147483647;return seed/2147483647}
  for(let row=0;row<9;row++){
    const top=row*57
    const hue=24+random()*10
    const brightness=39+random()*11
    const split=70+random()*350
    for(const [left,width] of [[0,split],[split,512-split]]){
      ctx.fillStyle='hsl('+hue+' 41% '+(brightness+random()*6)+'%)'
      ctx.fillRect(left,top,width,57)
    }
    for(let grain=0;grain<42;grain++){
      const start=random()*512,y=top+random()*57
      ctx.strokeStyle=grain%2?'#ffe9c619':'#42250e29'
      ctx.beginPath();ctx.moveTo(start,y);ctx.bezierCurveTo(start+40,y-2,start+100,y+2,start+162,y);ctx.stroke()
    }
    ctx.fillStyle='#39200e7a';ctx.fillRect(0,top,512,1.5);ctx.fillRect(split,top,1.5,57)
  }
  const map=new CanvasTexture(tile);map.colorSpace=SRGBColorSpace
  map.wrapS=map.wrapT=RepeatWrapping;map.repeat.set(2.4,2.4);map.anisotropy=4
  return mat('#ffffff',{map})
}

function apartment(scene,decoration={}){
  const theme=decoration?.theme||'classic'
  const palette=theme==='lagoon'?{sofa:'#438c89',sofaLight:'#70aaa2',rug:'#8cbdb2',accent:'#d49a74'}:theme==='sunset'?{sofa:'#b66567',sofaLight:'#d78a7a',rug:'#d5a17c',accent:'#f1c878'}:theme==='garden'?{sofa:'#718651',sofaLight:'#91a66a',rug:'#b5bd89',accent:'#d59c78'}:{sofa:'#61796d',sofaLight:'#7b8c79',rug:'#bca486',accent:'#a592ba'}
  const m={
    base:mat('#38354d'),wood:mat('#694535'),lightWood:mat('#b98659'),plaster:mat('#ded3c3'),
    trim:mat('#f2e1c7'),brass:mat('#b89454',{metalness:.64,roughness:.38}),night:mat('#26252e'),
    sofa:mat(palette.sofa),sofaLight:mat(palette.sofaLight),boucle:mat('#ece0cc'),rust:mat('#a45c4d'),
    rug:mat(palette.rug),rugEdge:mat('#e7cda9'),book:mat('#455680'),olive:mat('#557448'),
    leaf:mat('#42694c'),leafLight:mat('#789255'),soil:mat('#483732'),bed:mat('#c8b0a1'),
    accent:mat(palette.accent),window:new MeshBasicMaterial({color:'#a6c9de'}),sky:new MeshBasicMaterial({color:'#d4e8f5'})
  }
  box(scene,m.base,0,-.21,0,12.35,.38,8.85,.16)
  box(scene,floorMaterial(),0,-.045,0,12.05,.09,8.55,.02)
  const back=-4.24
  box(scene,m.plaster,0,.52,back,12,.99,.16)
  if(decoration?.items?.includes('neon_sign')){
    box(scene,mat('#583882',{emissive:'#a65eff',emissiveIntensity:.9}),4.78,2.08,back+.11,1.16,.34,.08,.08)
    box(scene,mat('#eadfff',{emissive:'#bd8cff',emissiveIntensity:1.2}),4.78,2.08,back+.17,.89,.045,.025,.02)
  }
  box(scene,m.plaster,0,2.79,back,12,.19,.16)
  for(const [x,width] of [[-5.55,.94],[-1.39,.3],[2.55,.47],[5.57,.88]])box(scene,m.plaster,x,1.84,back,width,1.69,.16)
  const frameXs=[-3.48,.55,4.02]
  for(const [i,x] of frameXs.entries()){
    const width=i===2?2.53:3.71
    box(scene,m.window,x,1.84,back-.115,width,1.69,.05)
    for(let j=0;j<7;j++){
      const height=.17+((j*7+i*3)%8)*.085
      box(scene,j%2?m.sky:m.window,x-width*.44+j*width*.145,1.015+height/2,back-.077,width*.114,height,.025,.004)
    }
    for(const at of [x-width/2,x,x+width/2])box(scene,m.trim,at,1.84,back+.015,.053,1.74,.1,.01)
    for(const y of [1,1.71,2.69])box(scene,m.trim,x,y,back+.015,width+.13,.061,.13,.012)
  }
  box(scene,m.plaster,-6,1.12,-1.98,.15,2.24,4.38)
  box(scene,m.trim,-5.87,.1,-1.98,.12,.17,4.38)
  box(scene,m.trim,0,.1,-4.08,11.8,.18,.11)
  box(scene,m.trim,-6,2.26,-1.98,.2,.11,4.39)

  // Main seating area, with a low table, individual cushions and a woven rug.
  box(scene,m.rug,-2.29,.018,.12,5.25,.038,3.8,.11)
  for(const x of [-4.79,.21]) box(scene,m.rugEdge,x,.045,.12,.035,.013,3.51,.008)
  for(const z of [-1.61,1.85]) box(scene,m.rugEdge,-2.29,.045,z,4.98,.013,.035,.008)
  const couch=group(scene,-2.7,0,-2.46)
  for(const x of [-1.38,1.38])for(const z of [-.38,.38])box(couch,m.wood,x,.13,z,.13,.26,.14)
  box(couch,m.sofa,0,.35,0,3.4,.32,1.1,.12)
  box(couch,m.sofa,0,.72,-.44,3.4,.72,.27,.12)
  for(const x of [-1.55,1.55])box(couch,m.sofa,x,.62,0,.27,.53,1.09,.09)
  for(const x of [-.96,0,.96]){
    box(couch,m.sofaLight,x,.55,.02,.91,.18,.83,.09)
    const cushion=box(couch,m.sofaLight,x,.86,-.31,.91,.49,.145,.075);cushion.rotation.x=-.13
  }
  const pillow=box(couch,m.boucle,-1.16,.76,-.12,.42,.43,.16,.08);pillow.rotation.z=.29
  const redPillow=box(couch,m.rust,1.03,.77,-.08,.34,.37,.16,.08);redPillow.rotation.z=-.31
  const coffee=group(scene,-2.29,0,-.42)
  for(const x of [-.58,.58])for(const z of [-.29,.29])box(coffee,m.wood,x,.19,z,.08,.37,.08)
  box(coffee,m.lightWood,0,.42,0,1.55,.115,.92,.15)
  box(coffee,m.book,-.31,.51,.11,.34,.075,.25,.02).rotation.y=.19
  box(coffee,m.trim,-.29,.555,.12,.3,.018,.21,.006).rotation.y=.19
  tube(coffee,m.boucle,.36,.54,-.09,.11,.07,.14)
  tube(coffee,m.olive,.36,.621,-.09,.064,.03,.037)
  const chair=group(scene,-4.62,0,.34);chair.rotation.y=1.03
  for(const x of [-.33,.33])for(const z of [-.3,.3])box(chair,m.lightWood,x,.14,z,.075,.27,.075)
  box(chair,m.boucle,0,.37,0,.91,.24,.84,.1)
  box(chair,m.boucle,0,.63,-.33,.9,.55,.19,.08)

  // Media console, artwork, lamp and houseplants.
  const media=group(scene,-4.7,0,-3.7)
  for(const x of [-.41,.41])box(media,m.wood,x,.14,0,.1,.28,.33)
  box(media,m.wood,0,.44,0,1.3,.44,.47,.05)
  for(const x of [-.3,.3])box(media,m.lightWood,x,.45,.246,.57,.34,.04,.02)
  const art=group(scene,-5.89,1.67,-2.87);art.rotation.y=Math.PI/2
  box(art,m.wood,0,0,0,.78,1.1,.07,.02)
  box(art,m.boucle,0,0,.043,.7,1.02,.026,.02)
  oval(art,m.rust,-.08,.14,.06,.21,.28,.013)
  oval(art,m.olive,.13,-.15,.07,.16,.28,.013)
  function plant(x,z,scale){
    const p=group(scene,x,0,z);p.scale.setScalar(scale)
    tube(p,m.rust,0,.2,0,.26,.19,.4)
    tube(p,m.soil,0,.401,0,.245,.245,.026)
    for(let i=0;i<7;i++){
      const angle=i*2.39
      const length=.27+(i%3)*.18
      const stem=group(p,0,.4,0);stem.rotation.y=angle;stem.rotation.z=.14+(i%3)*.19
      tube(stem,m.olive,0,length/2,0,.018,.025,length)
      const leaf=oval(stem,i%2?m.leaf:m.leafLight,.1,length,0,.19,.075,.11)
      leaf.rotation.z=.49
    }
  }
  plant(-5.38,-2.15,1.34);plant(1,-3.49,1.18);plant(5.25,-.4,.86)
  const lamp=group(scene,-.59,0,-2.71)
  tube(lamp,m.brass,0,.047,0,.23,.24,.09)
  tube(lamp,m.brass,0,.86,0,.029,.034,1.6)
  tube(lamp,mat('#e2c49c',{emissive:'#c48443',emissiveIntensity:.16}),0,1.71,0,.19,.34,.39)

  // Open sleeping alcove, with lower divider and three resting places.
  box(scene,m.wood,2.26,.66,-2.95,.13,1.31,2.3)
  for(const x of [3.23,4.18,5.12]){
    box(scene,m.wood,x,.19,-2.57,.86,.38,2.03,.07)
    box(scene,m.boucle,x,.43,-2.57,.82,.23,1.93,.12)
    box(scene,m.bed,x,.7,-3.53,.91,.87,.14,.07)
    box(scene,m.accent,x,.562,-2.23,.79,.095,1.21,.06)
    box(scene,m.boucle,x,.58,-3.22,.59,.15,.31,.07)
  }
  box(scene,m.rug,4.17,.021,-.91,2.91,.041,.81,.12)
  if(decoration?.items?.includes('plant_pack')){plant(-1.18,-.2,.7);plant(.2,.15,.64)}
  const shelf=group(scene,4.32,0,3.23)
  box(shelf,m.wood,0,.31,0,2.3,.61,.61,.05)
  box(shelf,m.lightWood,0,.63,0,2.32,.08,.64,.03)
  for(let i=0;i<5;i++)box(shelf,[m.rust,m.book,m.olive,m.boucle,m.accent][i],-.69+i*.14,.74,0,.1,.18,.2,.012)
  tube(shelf,m.boucle,.72,.78,0,.11,.15,.24)
  return scene
}

function makeAvatar(style){
  const skin=mat(style.skin), hair=mat(style.hairColor), top=mat(style.top), shorts=mat(style.bottom), shoes=mat(style.shoes)
  const iris=mat(style.eyeColor||'#27202a'), white=mat('#f1e3dc'), gold=mat('#d0a15d',{metalness:.55})
  const root=new Group()
  const body=group(root,0,.88,0)
  const torso=oval(body,top,0,.19,0,.247,.284,.133)
  if(style.outfit==='jacket'||style.outfit==='smart'){
    const layer=mat('#eadbc6')
    box(body,layer,0,.16,.115,.132,.405,.033,.022)
    for(const side of [-1,1]) box(body,top,side*.077,.24,.141,.06,.19,.028,.013).rotation.z=side*.2
    for(const y of [.09,.19])oval(body,gold,.082,y,.146,.015,.015,.01)
  } else if(style.outfit==='hoodie'||style.outfit==='jogging'){
    oval(body,top,0,.42,-.065,.2,.12,.154)
    for(const side of [-1,1])box(body,white,side*.051,.283,.119,.013,.15,.009,.003)
    box(body,top,0,.046,.12,.26,.1,.045,.025)
  } else {
    box(body,white,0,.256,.12,.165,.026,.024,.008)
  }
  oval(root,shorts,0,.836,0,.193,.14,.117)
  if(style.outfit==='jogging')for(const side of [-1,1])box(root,mat('#f0e7d9'),side*.1,.54,.112,.018,.34,.018,.005)
  tube(root,skin,0,1.372,0,.073,.079,.153)
  const head=group(root,0,1.54,0)
  oval(head,skin,0,0,0,.178,.207,.168)
  for(const side of [-1,1]){
    oval(head,skin,side*.165,-.004,0,.038,.062,.046)
    oval(head,white,side*.066,.029,.145,.042,.024,.022)
    oval(head,iris,side*.066,.028,.164,.017,.018,.008)
    box(head,hair,side*.064,.072,.143,.059,.018,.022,.008)
  }
  oval(head,skin,0,-.012,.162,.030,.038,.032)
  if(style.expression==='smile'){
    const smile=mesh(head,new TorusGeometry(.031,.006,6,18,Math.PI),mat('#7d4b4d'),0,-.082,.148)
    smile.rotation.z=Math.PI
  } else if(style.expression==='surprised'){
    oval(head,mat('#7d4b4d'),0,-.079,.148,.022,.027,.015)
  } else if(style.expression==='sleepy'){
    box(head,mat('#7d4b4d'),0,-.081,.148,.04,.007,.012,.003)
    for(const side of [-1,1])box(head,skin,side*.066,.031,.169,.059,.008,.01,.002)
  } else {
    box(head,mat('#7d4b4d'),0,-.081,.148,.04,.008,.012,.003)
  }
  oval(head,hair,0,.128,-.033,.186,.126,.16)
  if(style.hair==='curls'||style.hair==='afro'){
    for(let index=0;index<10;index++){
      const angle=index/10*Math.PI*2
      const afro=style.hair==='afro'
      oval(head,hair,Math.cos(angle)*.123,.149+index%2*.025+(afro?.045:0),Math.sin(angle)*.108-.022,.077,.084+(afro?.03:0),.071)
    }
  } else if(style.hair==='twists'){
    for(let index=0;index<14;index++){
      const angle=index/14*Math.PI*2
      const lock=oval(head,hair,Math.cos(angle)*.132,.17+(index%3)*.018,Math.sin(angle)*.11-.022,.043,.116,.043)
      lock.rotation.z=Math.cos(angle)*.22
    }
  } else if(style.hair==='fade'){
    oval(head,hair,0,.128,-.033,.185,.105,.16)
    for(const side of [-1,1])box(head,hair,side*.13,.046,.072,.05,.04,.14,.012)
  } else if(style.hair==='long'){
    for(const side of [-1,1])oval(head,hair,side*.151,-.04,-.11,.066,.213,.088)
    oval(head,hair,0,.003,-.143,.154,.208,.068)
  } else if(style.hair==='bun'){
    oval(head,hair,0,.223,-.103,.094,.08,.086)
  } else {
    oval(head,hair,.067,.128,.094,.111,.076,.069).rotation.z=-.38
  }
  if(style.accessory==='glasses'){
    for(const side of [-1,1])mesh(head,new TorusGeometry(.051,.009,7,18),gold,side*.064,.025,.17)
    box(head,gold,0,.024,.172,.037,.013,.012,.003)
  } else if(style.accessory==='earrings'){
    for(const side of [-1,1])mesh(head,new TorusGeometry(.024,.008,7,14),gold,side*.185,-.055,.02)
  }
  const arms=[],legs=[]
  for(const side of [-1,1]){
    const arm=group(root,side*.215,1.22,0);arms.push(arm)
    arm.rotation.z=side*.16
    mesh(arm,new CapsuleGeometry(.069,.19,4,9),top,0,-.176,0)
    mesh(arm,new CapsuleGeometry(.046,.099,4,9),skin,0,-.355,0)
    oval(arm,skin,0,-.444,.005,.055,.068,.052)
    const leg=group(root,side*.1,.85,0);legs.push(leg)
    mesh(leg,new CapsuleGeometry(.078,.57,4,9),shorts,0,-.353,0)
    box(leg,shoes,0,-.775,.057,.162,.11,.263,.051)
    box(leg,white,0,-.821,.06,.164,.028,.268,.013)
  }
  const silhouette={slim:[.84,1.04,.88],medium:[1,1,1],athletic:[1.16,1.04,1.02],curvy:[1.2,.99,1.12]}[style.body]||[1,1,1]
  root.scale.set(...silhouette)
  return {root,body,torso,arms,legs,head}
}

function freeCharacters(root){
  const materials=new Set(),geometries=new Set()
  root.traverse(item=>{
    if(!item.isMesh)return
    const materialsList=Array.isArray(item.material)?item.material:[item.material]
    for(const value of materialsList)materials.add(value)
    if(item.geometry!==sphere&&!Array.from(units.values()).includes(item.geometry))geometries.add(item.geometry)
  })
  for(const material of materials){material.map?.dispose();material.dispose()}
  for(const geometry of geometries)geometry.dispose()
}
function worldPosition(x,y){
  return new Vector3(-3.95+(clamp(x,5,95)-5)/90*8.54,0,.4+(clamp(y,10,78)-10)/68*2.05)
}

function makeGardenPet(scene,type,x,z,phase){
  const dog=type==='chien',root=group(scene,x,0,z),fur=mat(dog?'#bd8556':'#858a9c',{roughness:.82}),light=mat(dog?'#e2c39b':'#c9c8d0'),dark=mat('#3b3441'),collar=mat(dog?'#64a8a1':'#d08b8b',{metalness:.12})
  // Small, readable animal silhouettes: haunches, shoulders, muzzle and ears
  // distinguish them from the capsule shaped primitives used in the first pass.
  root.scale.setScalar(dog?.84:.82)
  const body=group(root,0,0,0);oval(body,fur,0,.34,-.04,dog?.27:.22,.2,dog?.34:.29)
  oval(body,light,0,.34,.19,dog?.19:.15,.16,.16)
  const head=group(root,0,.53,.27);oval(head,fur,0,.07,.03,dog?.205:.17,dog?.19:.18)
  if(dog){
    for(const side of [-1,1]){const ear=oval(head,dark,side*.16,.09,-.012,.073,.15,.068);ear.rotation.z=side*-.28}
    oval(head,light,0,.015,.174,.12,.076,.12);oval(head,dark,0,.055,.276,.032,.024,.022)
    for(const side of [-1,1])oval(head,dark,side*.09,.12,.17,.021,.022,.018)
  }else{
    for(const side of [-1,1]){const ear=mesh(head,new ConeGeometry(.088,.21,4),fur,side*.105,.218,-.005);ear.rotation.z=side*-.12;mesh(head,new ConeGeometry(.043,.13,4),light,side*.105,.219,.037)}
    oval(head,light,0,.015,.163,.088,.063,.1);oval(head,dark,0,.05,.249,.025,.02,.018)
    for(const side of [-1,1])oval(head,dark,side*.07,.12,.16,.017,.019,.015)
  }
  box(root,collar,0,.49,.17,dog?.3:.22,.048,.05,.015)
  const legs=[]
  for(const side of [-1,1])for(const front of [-1,1]){const leg=group(root,side*(dog?.19:.14),.23,front*.22);mesh(leg,new CapsuleGeometry(.055,.18,4,8),fur,0,-.09,0);oval(leg,light,0,-.19,.025,.062,.045,.085);legs.push(leg)}
  const tail=group(root,0,.4,-.34);tail.rotation.x=-.55
  if(dog)mesh(tail,new CapsuleGeometry(.043,.19,4,8),fur,0,-.09,-.08).rotation.x=-.28
  else oval(tail,fur,0,-.16,-.08,.06,.17,.06)
  return {root,body,head,legs,tail,phase,type,state:'walk',until:0,target:{x,z},home:{x,z}}
}

const petTrees=[[-4,-2.6],[-4.6,1.3],[4.5,-2.8],[4.45,1.8]]
const petWaypoints=[[-3.1,-3.45],[-1.6,-3.55],[0,-3.55],[1.6,-3.55],[3.2,-3.35],[3.35,-.55],[3.2,2.85],[1.6,3.3],[0,3.3],[-1.6,3.3],[-3.2,3.25],[-3.25,.25],[-2.4,.85],[-1.1,1.5],[.6,2.15],[1.8,.8]]
function petPointClear(x,z){
  if(x< -5.55||x>5.55||z< -3.82||z>3.82)return false
  if(petTrees.some(([tx,tz])=>Math.hypot(x-tx,z-tz)<1.08))return false
  if([-2.6,2.6].some(bx=>Math.abs(x-bx)<1.03&&z> -2.16&&z< -.83))return false
  return true
}
function petPathClear(from,to){
  const steps=Math.ceil(Math.hypot(to.x-from.x,to.z-from.z)/.12)
  for(let i=1;i<=steps;i++){const t=i/steps;if(!petPointClear(from.x+(to.x-from.x)*t,from.z+(to.z-from.z)*t))return false}
  return true
}
function nextPetBehavior(pet,now){
  const roll=Math.random()
  if(roll<.46){
    const candidates=petWaypoints.filter(([x,z])=>petPathClear(pet.root.position,{x,z}))
    if(candidates.length){const [x,z]=candidates[Math.floor(Math.random()*candidates.length)];pet.target={x,z};pet.state='walk';pet.until=now+2800+Math.random()*3600;return}
  }
  if(roll<.73){pet.state='sniff';pet.until=now+1400+Math.random()*1900}
  else if(roll<.91){pet.state='sleep';pet.until=now+4000+Math.random()*5000}
  else{pet.state='play';pet.until=now+1500+Math.random()*2200}
}

function garden(scene){
  const grass=mat('#497455'),path=mat('#c4aa83'),leaf=mat('#39784f'),trunk=mat('#72513a'),bench=mat('#a87549'),stone=mat('#a6a398')
  box(scene,mat('#343850'),0,-.21,0,12.35,.38,8.85,.16)
  box(scene,grass,0,-.045,0,12.05,.09,8.55,.02)
  box(scene,path,0,.015,.1,2.25,.08,8.35,.04)
  for(const [x,z] of [[-4,-2.6],[-4.6,1.3],[4.5,-2.8],[4.45,1.8]]){
    tube(scene,trunk,x,.72,z,.19,.23,1.5)
    for(const [dx,dy,dz,size] of [[0,1.65,0,.85],[-.4,1.42,.1,.58],[.37,1.46,-.1,.63]])oval(scene,leaf,x+dx,dy,z+dz,size,size*.82,size)
  }
  for(const x of [-2.6,2.6]){
    box(scene,bench,x,.48,-1.4,1.6,.17,.48,.06);box(scene,bench,x,.78,-1.58,1.6,.56,.13,.05)
    for(const dx of [-.62,.62])box(scene,trunk,x+dx,.22,-1.4,.1,.48,.1,.02)
  }
  for(const [x,z] of [[-1.5,2.5],[1.4,-2.7]])oval(scene,stone,x,.08,z,.36,.11,.4)
  return [makeGardenPet(scene,'chien',-3.15,.65,.2),makeGardenPet(scene,'chien',2.2,2.5,2.1),makeGardenPet(scene,'chat',-.9,-2.8,4.4)]
}

export function mountingScene(element,{preview=false,onMove,onLabels,mode='apartment',decoration={}}={}){
  const renderer=new WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'})
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.55))
  renderer.outputColorSpace=SRGBColorSpace;renderer.toneMapping=ACESFilmicToneMapping;renderer.toneMappingExposure=1.32
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=PCFShadowMap
  element.append(renderer.domElement)
  const scene=new Scene()
  scene.add(new HemisphereLight('#e8f4ff','#a39ab1',2.05))
  const sun=new DirectionalLight('#ffe6c2',3)
  sun.position.set(-4,8,-3);sun.castShadow=true
  Object.assign(sun.shadow.camera,{left:-8,right:8,top:8,bottom:-8,far:24})
  sun.shadow.mapSize.set(1024,1024);sun.shadow.normalBias=.035
  scene.add(sun)
  const fill=new DirectionalLight('#cbd6ff',1.55);fill.position.set(2,4,7);scene.add(fill)
  const pets=!preview&&mode==='garden'?garden(scene):[]
  if(!preview&&mode!=='garden')apartment(scene,decoration)
  else {
    const pedestal=mat('#535671')
    tube(scene,pedestal,0,-.072,0,.72,.74,.12)
    const edge=mat('#a2a5e1',{metalness:.45})
    tube(scene,edge,0,-.12,0,.745,.75,.037)
  }
  const camera=new OrthographicCamera(-5,5,5,-5,.05,70)
  const target=new Vector3(0,preview ? .83 : .53, preview ? 0 : -.32)
  const viewing={angle:preview ? .23 : .32,zoom:1}
  const floor=new Plane(new Vector3(0,1,0),0)
  const pointer=new Raycaster(), projected=new Vector3()
  const people=new Map()
  let input=[],start=0,last=0,settled=false,running=true,width=1,height=1,frame
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
  function cameraFit(){
    const aspect=Math.max(.3,width/height)
    const half=(preview?1.07:Math.max(3.85,7.5/aspect))/viewing.zoom
    Object.assign(camera,{left:-half*aspect,right:half*aspect,top:half,bottom:-half})
    camera.position.set(Math.sin(viewing.angle)*14,preview?4.3:10.6,Math.cos(viewing.angle)*14)
    camera.lookAt(target);camera.updateProjectionMatrix()
    settled=false
  }
  const watcher=new ResizeObserver(()=>{
    width=element.clientWidth||1;height=element.clientHeight||1
    renderer.setSize(width,height,false);cameraFit()
  })
  watcher.observe(element)
  function pick(event){
    if(preview||!onMove)return
    const bounds=renderer.domElement.getBoundingClientRect()
    pointer.setFromCamera(new Vector2((event.clientX-bounds.left)/bounds.width*2-1,1-(event.clientY-bounds.top)/bounds.height*2),camera)
    const point=pointer.ray.intersectPlane(floor,new Vector3())
    if(point && point.x>-6 && point.x<6 && point.z>-4.2 && point.z<4.24)
      onMove(clamp((point.x+3.95)/8.54*90+5,5,95),clamp((point.z-.4)/2.05*68+10,10,78))
  }
  renderer.domElement.addEventListener('click',pick)
  function setPeople(next){
    input=next
    for(const [key,state] of people){
      const updated=next.find(person=>person.handle===key)
      if(updated && JSON.stringify(updated.style)===state.styleKey)continue
      freeCharacters(state.model.root);scene.remove(state.model.root);people.delete(key)
    }
    let sleeping=0
    for(const person of next){
      const bed=mode==='garden'||(person.online&&person.pose!=='sleep') ? -1 : sleeping++
      const x=bed<3?3.23+bed*.945:3.2+(bed-3)%4*.65
      const resting=bed>=0
      const seated=person.pose==='sit'
      // Place the avatar origin at floor level: its lowered seated rig then lands
      // on the garden bench / sofa cushion instead of hovering above the seat.
      const position=preview?new Vector3():resting?new Vector3(x,bed<3 ? .645 : .04,bed<3?-1.79:-.93):seated?(mode==='garden'?new Vector3(-2.6,.04,-1.4):new Vector3(-2.7,.06,-1.64)):worldPosition(person.x,person.y)
      let state=people.get(person.handle)
      if(!state){
        const model=makeAvatar(person.style)
        model.root.position.copy(position)
        scene.add(model.root)
        state={model,styleKey:JSON.stringify(person.style),position,resting,lastEmote:null,emoteStart:0}
        people.set(person.handle,state)
      }
      if(state.resting!==resting){state.model.root.position.copy(position);state.resting=resting}
      state.position=position
      if(person.emote!==state.lastEmote){state.lastEmote=person.emote;state.emoteStart=performance.now()}
      state.model.root.rotation.x=resting?-Math.PI/2:0
      state.model.root.scale.set(1,seated?.88:1,1)
      if(seated)state.model.root.rotation.y=0
      if(resting)state.model.root.rotation.y=0
    }
    settled=false
  }
  function draw(now){
    if(!running)return
    frame=requestAnimationFrame(draw)
    if(!start)start=now
    const delta=Math.min(.05,(now-last)/1000||.016);last=now
    if(document.hidden||settled)return
    let moving=false
    const labels={}
    for(const pet of pets){
      if(!pet.until)nextPetBehavior(pet,now)
      if(now>=pet.until)nextPetBehavior(pet,now)
      const phase=now/1000*4.2+pet.phase,root=pet.root
      if(pet.state==='walk'){
        const dx=pet.target.x-root.position.x,dz=pet.target.z-root.position.z,distance=Math.hypot(dx,dz)
        if(distance<.12){pet.state='sniff';pet.until=now+1000+Math.random()*1200}
        else{
          const speed=pet.type==='chat'?.8:.62,step=Math.min(distance,delta*speed),nx=root.position.x+dx/distance*step,nz=root.position.z+dz/distance*step
          if(petPointClear(nx,nz)){root.position.x=nx;root.position.z=nz;root.rotation.y=Math.atan2(dx,dz);pet.legs.forEach((leg,index)=>{leg.rotation.x=Math.sin(phase+(index%2)*Math.PI)*.32});moving=true}
          else{pet.state='sniff';pet.until=now+700;nextPetBehavior(pet,pet.until)}
        }
        pet.body.position.y=.34+Math.abs(Math.sin(phase*2))*.025;pet.head.rotation.x=0
      }else if(pet.state==='sniff'){
        pet.head.rotation.x=.12+Math.sin(phase*.35)*.06;pet.legs.forEach(leg=>leg.rotation.x=0);pet.body.position.y=.34;moving=true
      }else if(pet.state==='sleep'){
        pet.head.rotation.x=.28+Math.sin(phase*.18)*.018;pet.body.position.y=.25;pet.legs.forEach((leg,index)=>{leg.rotation.x=index<2?-.72:.45});root.rotation.z=Math.sin(phase*.18)*.018;moving=true
      }else{
        pet.head.rotation.x=-.08+Math.sin(phase*.7)*.08;pet.body.position.y=.34+Math.abs(Math.sin(phase*.55))*.1;pet.legs.forEach((leg,index)=>{leg.rotation.x=Math.sin(phase*.55+(index%2)*Math.PI)*.22});moving=true
      }
      const wag=pet.state==='sleep'?.12:pet.state==='sniff'?.28:.68;pet.tail.rotation.y=Math.sin(now/1000*5+pet.phase)*wag
    }
    for(const person of input){
      const state=people.get(person.handle)
      if(!state)continue
      const {root,arms,legs,body}=state.model
      const dx=state.position.x-root.position.x,dz=state.position.z-root.position.z
      const distance=Math.hypot(dx,dz)
      const pace=now/1000*11
      const step=!state.resting&&distance>.025
      const wave=!state.resting&&person.emote==='👋'&&now-state.emoteStart<2700
      if(step){
        moving=true
        const amount=reduced?1:Math.min(1,delta*2.8/distance)
        root.position.lerp(state.position,amount)
        const direction=Math.atan2(dx,dz)
        root.rotation.y+=Math.atan2(Math.sin(direction-root.rotation.y),Math.cos(direction-root.rotation.y))*Math.min(1,delta*12)
      }else root.position.copy(state.position)
      if(preview){root.rotation.y=reduced ? .15 : .26+Math.sin((now-start)/1500)*.32;moving=!reduced}
      const stride=step&&!reduced?Math.sin(pace)*.46:0
      legs[0].rotation.x=step?stride:person.pose==='sit'?-1.18:0;legs[1].rotation.x=step?-stride:person.pose==='sit'?-1.18:0
      arms[0].rotation.x=-stride*.64;arms[1].rotation.x=stride*.64
      arms[1].rotation.z=wave?1.95+Math.sin(pace*1.38)*.29:.16
      if(wave)moving=true
      body.position.y=(person.pose==='sit'?.72:.88)+(step&&!reduced?Math.abs(Math.sin(pace))*.034:0)
      if(onLabels){
        projected.copy(root.position)
        projected.y+=state.resting ? .52 : 1.95
        if(state.resting)projected.z-=.85
        projected.project(camera)
        labels[person.handle]={x:(projected.x+1)*50,y:(1-projected.y)*50}
      }
    }
    renderer.render(scene,camera)
    if(onLabels)onLabels(labels)
    if(!moving)settled=true
  }
  frame=requestAnimationFrame(draw)
  return {
    setPeople,
    view(angle,zoom){viewing.angle=angle;viewing.zoom=zoom;cameraFit()},
    dispose(){running=false;cancelAnimationFrame(frame);watcher.disconnect();renderer.domElement.removeEventListener('click',pick);freeCharacters(scene);renderer.dispose();renderer.domElement.remove()}
  }
}

