import {syncDecorations} from './placement.js'
import * as T from '../../ui/node_modules/three/build/three.module.js'
import {GLTFLoader} from '../../ui/node_modules/three/examples/jsm/loaders/GLTFLoader.js'
import asset from './studio.asset.json'

const actions={projects:'projects',tasks:'pending',memory:'projects',cloud:'machine',notes:'today',sheet:'output',
  files:'files',history:'history',output:'output',mail:'mail',bot:'bot',coffee:'mail',
  dashboard:'dashboard',today:'today',machine:'machine',pending:'pending'}

function release(scene){
  scene.traverse(o=>{
    o.geometry?.dispose()
    if(o.material)for(const material of Array.isArray(o.material)?o.material:[o.material]){
      material.map?.dispose()
      material.bumpMap?.dispose()
      material.dispose()
    }
    if(o.isInstancedMesh)o.dispose()
    o.shadow?.dispose()
  })
}

export async function mountRoom(host,markers,select,signal,template,build){
  const {light,camera:defaults}=template
  const source=Uint8Array.from(atob(asset.model),c=>c.charCodeAt(0))
  const stream=new Blob([source]).stream().pipeThrough(new DecompressionStream('gzip'))
  const bytes=await new Response(stream).arrayBuffer()
  if(signal.aborted)return
  const {scene:room}=await new GLTFLoader().parseAsync(bytes,'')
  if(signal.aborted){release(room);return}
  const doc=host.ownerDocument
  const win=doc.defaultView
  const renderer=new T.WebGLRenderer({antialias:true,canvas:doc.createElement('canvas')})
  const canvas=renderer.domElement
  Object.assign(canvas.style,{display:'block',width:'100%',height:'100%',touchAction:'none'})
  const scene=new T.Scene()
  const cam=new T.PerspectiveCamera(defaults.fov,1,.1,250)
  const motion=win.matchMedia('(prefers-reduced-motion: reduce)')
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  scene.background=new T.Color(light.background)
  let world
  try{world=build(scene,room,cam,template,renderer)}
  catch(error){
    release(scene);renderer.dispose();renderer.forceContextLoss()
    throw error
  }
  const {camera,roomLayout,anchors,paths,updateScene,frame,hitTest}=world
  const sync=syncDecorations(scene,roomLayout.groups,template)
  const highlight=new T.Box3Helper(new T.Box3(),0x7ee5b2)
  highlight.raycast=()=>{}
  highlight.visible=false
  scene.add(highlight)
  function resetHome(zone=0){
    const pose=defaults.zones.find(item=>item.x===zone)
    Object.assign(camera.home,{zone,depth:pose?.z??0,yaw:pose?.yaw??defaults.yaw,pitch:defaults.pitch,zoom:defaults.zoom})
  }
  for(const pin of markers.querySelectorAll('[data-pin]'))pin.hidden=true
  const markers3d=Object.entries(anchors).map(([id,xyz])=>[markers.querySelector('[data-pin="'+id+'"]'),new T.Vector3(...xyz)])
  const pos=new T.Vector3()
  let state,rest=0,last=0,raf,printed=-5000,activity='',drag=null,dirty=true,moved=false
  let waiting=0
  // The portal's viewport and pixel ratio can differ from the main window's.
  function resize(){
    const w=host.clientWidth,h=host.clientHeight
    if(!w||!h)return
    const ratio=Math.min(win.devicePixelRatio,1.5)
    if(w===roomLayout.width&&h===roomLayout.height&&ratio===renderer.getPixelRatio())return
    roomLayout.width=w;roomLayout.height=h
    cam.aspect=w/h;cam.updateProjectionMatrix()
    renderer.setDrawingBufferSize(w,h,ratio)
    dirty=true
  }
  resize()
  host.append(canvas)
  const observer=new win.ResizeObserver(resize)
  observer.observe(host)
  win.addEventListener('resize',resize)
  function pins(){
    const placed=[]
    for(const [el,point] of markers3d){
      if(!el)continue
      if(!state.enabled[el.dataset.pin]||!roomLayout.shown(el.dataset.pin)){el.hidden=true;continue}
      if(el.dataset.pin==='mail'&&host.clientWidth<740){el.hidden=true;continue}
      const w=host.clientWidth,h=host.clientHeight
      roomLayout.point(el.dataset.pin,pos.copy(point)).project(cam)
      const x=(1+pos.x)*w/2,y=(1-pos.y)*h/2-20
      el.hidden=pos.z>1||x<62||x>w-62||y<36||y>h-40||placed.some(p=>Math.abs(p.x-x)<122&&Math.abs(p.y-y)<39)
      if(!el.hidden){el.style.left=x+'px';el.style.top=y+'px';placed.push({x,y})}
    }
  }
  function update(next){
    const prev=state
    state=next
    updateScene(next,prev)
    if(next.design!==prev?.design)sync(next.design)
    const selected=roomLayout.groups[next.preview]
    highlight.visible=!!selected
    if(selected){
      highlight.box.setFromObject(selected).expandByScalar(.055)
      highlight.visible=!highlight.box.isEmpty()
    }
    if(prev&&next.latest&&next.latest!==prev.latest&&prev.scope===next.scope)printed=last
    activity=next.activity
    if(prev&&next.turn!==prev.turn){
      camera.home.yaw+=(next.turn-prev.turn)*Math.PI/2
      camera.begin('',null,last,motion.matches?0:490)
    }
    if(prev?.focus!==next.focus||prev?.zone!==next.zone||(next.focus==='bot'&&prev?.activity!==activity)){
      if(!next.focus&&prev?.zone!==next.zone){
        resetHome(next.zone)
      }
      const id=next.focus==='bot'&&activity==='resting'?'seat':next.focus
      camera.begin(paths[id]||id,null,last,!prev||motion.matches?0:790)
    }
    dirty=true
  }
  const ray=new T.Raycaster()
  function hit(e){
    const rect=canvas.getBoundingClientRect()
    ray.setFromCamera(new T.Vector2((e.clientX-rect.left)*2/rect.width-1,1-(e.clientY-rect.top)*2/rect.height),cam)
    const item=ray.intersectObjects(scene.children,true).find(r=>{if(!r.object.isMesh)return false;for(let o=r.object;o;o=o.parent)if(!o.visible)return false;return true})
    const target=hitTest?.(item,state)
    if(target)return target
    if(state.focus==='dashboard')return
    const index=item?.object.userData.projectIndex
    if(index!=null&&state.projectIds[index])return {id:state.projectIds[index]}
    const id=item?.object.name.split('_')[0]
    return actions[id]
  }
  function available(e){
    if(state.editing||(state.focus&&state.focus!=='dashboard'))return
    const result=hit(e)
    if(!result)return
    if(result.id)return result
    const id=result.dashboard||result
    if(id!==state.focus&&state.enabled[id])return result
  }
  let hover
  function clearHover(){
    if(hover)win.cancelAnimationFrame(hover)
    hover=null
    canvas.style.cursor=''
    markers.parentElement.removeAttribute('data-hover')
  }
  canvas.onpointerleave=clearHover
  canvas.onpointerdown=e=>{
    clearHover()
    moved=false
    if(state.focus)return
    drag={x:e.clientX,y:e.clientY,...camera.home}
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove=e=>{
    if(!drag){
      if(e.pointerType==='mouse'&&!hover)hover=win.requestAnimationFrame(()=>{
        hover=null
        const target=available(e)
        const rect=host.getBoundingClientRect()
        markers.parentElement.style.setProperty('--hover-x',e.clientX-rect.left+'px')
        markers.parentElement.style.setProperty('--hover-y',e.clientY-rect.top+'px')
        canvas.style.cursor=target?'pointer':''
        markers.parentElement.dataset.hover=target?.dashboard||target?.id&&'projects'||target||''
      })
      return
    }
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y
    if(!moved&&Math.hypot(dx,dy)<3)return
    moved=true
    camera.home.yaw=drag.yaw-dx*2*Math.PI/Math.max(host.clientWidth,580)
    camera.home.pitch=T.MathUtils.clamp(drag.pitch+dy*.004,.084,.684)
    dirty=true
  }
  canvas.onpointerup=()=>{drag=null}
  canvas.onpointercancel=()=>{drag=null;moved=true}
  canvas.onclick=e=>{
    if(moved)return
    const target=available(e)
    if(target){clearHover();select(target)}
  }
  canvas.onwheel=e=>{
    if(state.focus)return
    camera.home.zoom=T.MathUtils.clamp(camera.home.zoom*Math.exp(e.deltaY*.001),.64,1.16)
    dirty=true
  }
  function tick(t){
    raf=win.requestAnimationFrame(tick)
    if(!state||doc.hidden||(!dirty&&t-last<32))return
    const dt=last?t-last:0
    last=t
    rest=T.MathUtils.clamp(rest+(activity==='resting'?1:-1)*(motion.matches?1:dt/2460),0,1)
    waiting=T.MathUtils.lerp(waiting,activity==='waiting'?1:0,motion.matches?1:.12)
    const s=camera.frame(t,rest,state.editing)
    if(highlight.visible){
      const center=highlight.box.getCenter(new T.Vector3())
      const size=highlight.box.getSize(new T.Vector3())
      const mobile=roomLayout.width<=680
      const half=Math.tan(T.MathUtils.degToRad(cam.fov/2))
      const radius=Math.max(.6,size.length()/2)
      const distance=radius*1.25/Math.sin(Math.atan(half*Math.min(mobile?.45:1,(roomLayout.width-(mobile?0:340))/roomLayout.height)))
      const yaw=camera.home.yaw
      if(mobile)center.y-=distance*half*.51
      else center.addScaledVector(new T.Vector3(Math.cos(yaw),0,-Math.sin(yaw)),distance*half*340/roomLayout.height)
      cam.position.copy(center).addScaledVector(new T.Vector3(Math.sin(yaw),.28,Math.cos(yaw)).normalize(),distance)
      cam.lookAt(center)
      cam.updateMatrixWorld()
    }
    const screen=roomLayout.screens[state.focus]
    let near=.1
    if(screen&&roomLayout.width>680){
      const center=screen.getWorldPosition(new T.Vector3()).applyMatrix4(cam.matrixWorldInverse)
      near=Math.max(.1,-center.z*.84*s)
    }
    if(cam.near!==near){cam.near=near;cam.updateProjectionMatrix()}
    roomLayout.cutaway(cam)
    if(dirty||s<1)pins()
    dirty=s<1
    const age=t-printed
    const working=activity==='working'&&!motion.matches
    frame(motion.matches?0:t/1000,rest,working,age,waiting,motion.matches,state)
    renderer.render(scene,cam)
  }
  raf=win.requestAnimationFrame(tick)
  signal.addEventListener('abort',()=>{
    clearHover()
    win.removeEventListener('resize',resize)
    win.cancelAnimationFrame(raf);observer.disconnect();canvas.remove()
    release(scene);renderer.dispose();renderer.forceContextLoss()
  },{once:true})
  function describe(){
    scene.updateMatrixWorld()
    const sourceIds=[],geometry=[]
    const parents=new Map(Object.entries(roomLayout.groups).map(([key,group])=>[group,key]))
    const coords=v=>v.toArray().map(n=>Number(n.toFixed(3)))
    const combined=new Map()
    scene.traverse(mesh=>{
      if(!mesh.isMesh)return
      const id=mesh.userData.sourceId||mesh.name
      if(Object.hasOwn(asset.colors,id))sourceIds.push(id)
      let root=mesh
      while(root.parent&&!parents.has(root))root=root.parent
      const owner=parents.get(root)||'room'
      if(owner==='custom'||owner.startsWith('item-')||!mesh.visible)return
      const bounds=new T.Box3().setFromObject(mesh)
      if(bounds.isEmpty())return
      const name=mesh.name.split('_')[0]
      if(owner==='room'||['bot','seat','keys'].includes(name)){
        const key=owner+':'+name
        if(!combined.has(key))combined.set(key,new T.Box3())
        combined.get(key).union(bounds)
      }else geometry.push([owner,name,coords(bounds.min),coords(bounds.max)])
    })
    for(const [key,box] of combined)geometry.push([...key.split(':'),coords(box.min),coords(box.max)])
    return {sourceIds,geometry}
  }
  return {update,describe,reset:()=>{
    resetHome()
    camera.begin('',null,last,motion.matches?0:540)
  }}
}
