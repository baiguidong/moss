import {grounding,surface,view} from './lighting.js'
import {createRig} from './motion.js'
import * as T from '../../ui/node_modules/three/build/three.module.js'
import {GLTFLoader} from '../../ui/node_modules/three/examples/jsm/loaders/GLTFLoader.js'
import {film} from './camera.js'
import {ui,names} from './interface.js'
const scene=new T.Scene(),cam=new T.PerspectiveCamera(39,1,.1,100)
scene.background=new T.Color(0x90a69a)
const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
const canvas=renderer.domElement
document.body.prepend(canvas)
renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFSoftShadowMap
const lamps=[],finishes=[]
const hemi=new T.HemisphereLight(0xfff4df,0xffc0a3,1.55)
const sun=new T.DirectionalLight(0xfff6dc,2.25)
sun.position.set(-6,9,5)
sun.castShadow=true
Object.assign(sun.shadow.camera,{left:-11,right:11,top:10,bottom:-10})
sun.shadow.mapSize.set(1536,1536)
sun.shadow.normalBias=.025
scene.add(hemi,sun)
for(const x of [-3.55,3.55,3]){
  const lamp=new T.PointLight(0xffac50,10,6)
  lamp.position.set(x,x===3?2.52:4,x===3?-.46:-1)
  lamps.push(lamp);scene.add(lamp)
}
function plane(x,y,z,w,h,key){
  const map=document.createElement('canvas')
  map.width=1024
  map.height=Math.round(1024*h/w)
  const texture=new T.CanvasTexture(map)
  texture.colorSpace=T.SRGBColorSpace
  const mesh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:texture}))
  mesh.position.set(x,y,z)
  mesh.name=key+'_screen'
  scene.add(mesh)
  return draw=>{draw(map.getContext('2d',{willReadFrequently:true}),map.height);texture.needsUpdate=true}
}
const sky=plane(0,3,-5,19,12,'window')
const screen=plane(0,2.82,-.43,3.13,1.59,'chat')
const side=plane(-2.38,2.48,-.37,1.03,1.41,'work')
let night=false
function forest(){
  hemi.intensity=night?.54:1.55
  sun.intensity=night?.36:2.25
  sun.color.set(night?0x809fff:0xffe5bc)
  sky((c,h)=>view(c,h,night))
}
forest()
const drops=new T.BufferGeometry()
drops.setAttribute('position',new T.Float32BufferAttribute(Array.from({length:450},()=>{const x=Math.random()*10-5,y=Math.random()*8;return [x,y,-4,x-.04,y-.21,-4]}).flat(),3))
const rain=new T.LineSegments(drops,new T.LineBasicMaterial({color:0xcffaff,transparent:true,opacity:.55}))
rain.visible=false
scene.add(rain)
const settings={night:false,rain:false,rest:false,running:true,lamp:1,plant:0,decor:0}
const {home,frame,begin}=film(cam)
let current='',pending=true,printed=-10000,lastTime=0,rest=0
const reduce=matchMedia('(prefers-reduced-motion: reduce)')
const tip=document.querySelector('#tip')
function display(title,model){
  const running=settings.running&&!settings.rest
  screen(c=>{
    c.fillStyle=settings.rest?'#13251e':'#102e31';c.fillRect(0,0,1024,600)
    c.fillStyle='#88ffd0';c.font='bold 44px system-ui';c.fillText('MOSS   /   STUDIO',58,87)
    c.fillStyle='#fffbe6';c.font='bold 64px system-ui';c.fillText(settings.rest?'休息中':title.slice(0,12),58,210)
    c.font='38px system-ui';c.fillText(model,58,315)
    c.fillStyle='#8deaba';c.fillText(running?'●  Agent online':'Ⅱ  Paused',58,420)
    ;[1,3,2,5,3,6,5,8,7,10].forEach((n,i)=>c.fillRect(530+i*43,430-n*18,30,n*18))
  })
  side(c=>{
    c.fillStyle='#2d3946';c.fillRect(0,0,1024,1500)
    c.font='bold 122px system-ui';c.fillStyle='#ffd08b';c.fillText('MOSS',72,200)
    ;['读取文件','核对订单',running?'整理中':'已暂停'].forEach((name,i)=>{
      c.fillStyle=i===2?'#97ffda':'#c1cfd8';c.fillRect(72,340+i*264,58,58)
      c.font='104px system-ui';c.fillText(name,174,410+i*264)
      c.fillRect(174,480+i*264,415,17)
    })
  })
}
function toggle(field,value){
  settings[field]=value??!settings[field]
  night=settings.night;rain.visible=settings.rain
  if(field==='night')forest()
  for(const lamp of lamps)lamp.intensity=[0,9,21][settings.lamp]
  for(const mesh of finishes){
    const base=colors[mesh.name]
    if(['357553','438357','669142','255e48'].includes(base))mesh.material.color.set('#'+[base,'85af9c','d79355'][settings.plant])
    if(['436f60','477563','a0b8ac'].includes(base))mesh.material.color.set('#'+[base,'78905d','568587'][settings.decor])
    if(base==='fff09a')mesh.material.emissiveIntensity=[0,1,2][settings.lamp]
  }
  overlay.sync()
}
function zone(x){
  home.zone=x;home.yaw=x<0?.12:x>0?-.12:-.29;home.pitch=.405;home.zoom=1
  overlay.sync()
  begin('',null,lastTime,reduce.matches?0:600)
}
function go(id,point,fromHistory=false){
  if(!fromHistory&&id!==current){
    const next='#'+id
    if(!id&&history.state?.moss){history.back();return}
    if(id)history[current?'replaceState':'pushState']({moss:id},'',next)
    else history.replaceState(null,'',location.href.split('#')[0])
  }
  if(id==='seat')settings.rest=true
  if(id==='bot'||id==='chat')settings.rest=false
  overlay.hide(id)
  current=id
  pending=true
  begin(id,point,lastTime,reduce.matches?0:1050)
}
onpopstate=()=>go(Object.hasOwn(names,location.hash.slice(1))?location.hash.slice(1):'',null,true)
onkeydown=e=>{if(e.key==='Escape'&&current)go('')}
const overlay=ui({home,go,toggle,settings,screen:display,zone,print:()=>{printed=lastTime}})
const pos=new T.Vector3()
function positionLabels(){
  if(current||document.querySelector('#pins').hidden)return
  const placed=[]
  for(const [el,xyz] of overlay.pins){
    pos.set(...xyz).project(cam)
    const x=(1+pos.x)*innerWidth/2,y=(1-pos.y)*innerHeight/2-18
    const avoid=placed.some(p=>Math.abs(p.x-x)<100&&Math.abs(p.y-y)<42)
    el.hidden=pos.z>1||x<53||x>innerWidth-53||y<86||y>innerHeight-(cam.aspect<.85?158:90)||avoid
    if(!el.hidden){el.style.left=x+'px';el.style.top=y+'px';placed.push({x,y})}
  }
}
const ray=new T.Raycaster()
function hit(e){
  ray.setFromCamera(new T.Vector2(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2),cam)
  const intersection=ray.intersectObjects(scene.children,true).find(v=>v.object.isMesh)
  hit.point=intersection?.point
  const id=intersection?.object.name.split('_')[0]
  if(id==='bot')return 'bot'
  if(id==='room')return 'decor'
  return names[id]?id:''
}
let drag,moved=false
canvas.onpointerdown=e=>{
  drag=[e.clientX,e.clientY,home.yaw,home.pitch]
  moved=false
  canvas.setPointerCapture(e.pointerId)
}
canvas.onpointerup=canvas.onpointercancel=()=>{drag=null}
canvas.onwheel=e=>{if(!current)home.zoom=T.MathUtils.clamp(home.zoom*Math.exp(e.deltaY*.001),.5,1.2)}
canvas.onclick=e=>{if(!current&&!moved){const id=hit(e);if(id)go(id,hit.point)}}
canvas.onpointermove=e=>{
  if(current)return
  if(drag){
    const dx=e.clientX-drag[0],dy=e.clientY-drag[1]
    if(Math.hypot(dx,dy)>4)moved=true
    home.yaw=T.MathUtils.clamp(drag[2]-dx*.004,-1.25,1.25)
    home.pitch=T.MathUtils.clamp(drag[3]+dy*.004,.08,.86)
    tip.hidden=true
    return
  }
  const hover=hit(e);canvas.style.cursor=hover?'pointer':'default'
  tip.hidden=!hover
  if(hover){
    tip.textContent=names[hover][0]
    tip.style.left=Math.min(innerWidth-120,e.clientX+15)+'px'
    tip.style.top=e.clientY+16+'px'
  }
}
canvas.onpointerleave=()=>{tip.hidden=true}
onresize=()=>{
  cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix()
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));renderer.setSize(innerWidth,innerHeight)
}
onresize()
new GLTFLoader().parse(Uint8Array.from(atob(asset),c=>c.charCodeAt(0)).buffer,'',({scene:room})=>{
  scene.add(room)
  const keys=[],sheets=[]
  const moving=[]
  room.traverse(o=>{
    if(!o.isMesh)return
    finishes.push(o)
    o.material=surface(o,colors[o.name])
    o.castShadow=o.receiveShadow=true
    if(o.name.startsWith("keys")){keys.push(o);o.name="work_key"}
    if(/^(agents0|seat)/.test(o.name))moving.push(o)
    if(o.name.startsWith('sheet')){sheets.push(o);o.name='output_paper'}
  })
  const shade=grounding(scene)
  const move=createRig(scene,moving)
  if(Object.hasOwn(names,location.hash.slice(1)))go(location.hash.slice(1),null,true)
  function tick(t){
    const dt=Math.max(0,t-lastTime)
    lastTime=t
    rest=T.MathUtils.clamp(rest+(settings.rest?1:-1)*(reduce.matches?1:dt/2460),0,1)
    const s=frame(t,rest)
    if(s===1&&pending){pending=false;overlay.show()}
    positionLabels()
    const age=(t-printed)/1000
    const printing=age>=0&&age<2.9
    shade.position.z=1.66+1.38*rest
    shade.position.x=-.45*rest
    const live=settings.running&&!reduce.matches
    move(reduce.matches?0:t/1000,rest,live,printing)
    keys.forEach((key,i)=>key.position.y=live&&!rest&&(i===7||i===43)?-.032*Math.max(0,Math.sin(t*.015)*(i===7?1:-1)):0)
    for(const sheet of sheets)sheet.position.z=-.82*(1-T.MathUtils.clamp(age/2,0,1))
    rain.position.y=reduce.matches?0:-(t*.002%2)
    renderer.render(scene,cam)
    requestAnimationFrame(tick)
  }
  tick(0)
})
