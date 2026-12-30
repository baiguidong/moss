import {syncDecorations} from './placement.js'
import {createInspection} from './inspection.js'
import * as T from '../../ui/node_modules/three/build/three.module.js'
import {GLTFLoader} from '../../ui/node_modules/three/examples/jsm/loaders/GLTFLoader.js'
import asset from './studio.asset.json'

const actions={rooms:'rooms',tasks:'pending',memory:'rooms',cloud:'machine',notes:'today',sheet:'output',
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
  const inspection=createInspection(cam,roomLayout,scene)
  function resetHome(zone=0){
    const pose=defaults.zones.find(item=>item.x===zone)
    Object.assign(camera.home,{zone,depth:pose?.z??0,yaw:pose?.yaw??defaults.yaw,pitch:defaults.pitch,zoom:defaults.zoom})
  }
  for(const pin of markers.querySelectorAll('[data-pin]'))pin.hidden=true
  const markers3d=Object.entries(anchors).map(([id,xyz])=>[markers.querySelector('[data-pin="'+id+'"]'),new T.Vector3(...xyz)])
  const pos=new T.Vector3()
  let state,snapshotKey,rest=0,last=0,printed=-5000,activity='',drag=null,dirty=true,moved=false
  let waiting=0,raf=null,timer=null,hasSize=false
  function suspend(){
    if(raf!==null)win.cancelAnimationFrame(raf)
    if(timer!==null)win.clearTimeout(timer)
    raf=timer=null
  }
  function requestFrame(){
    timer=null
    if(state&&hasSize&&!doc.hidden&&!signal.aborted&&raf===null)raf=win.requestAnimationFrame(tick)
  }
  // A gesture or a scene change always preempts the slower ambient animation.
  function invalidate(){
    dirty=true
    if(timer!==null)win.clearTimeout(timer)
    requestFrame()
  }
  function visibility(){
    if(doc.hidden)suspend()
    else invalidate()
  }
  function motionChanged(){
    if(motion.matches&&state){
      const id=state.focus==='bot'&&activity==='resting'?'seat':state.focus
      camera.begin(paths[id]||id,null,win.performance.now(),0)
      printed=-5000
    }
    invalidate()
  }
  // The portal's viewport and pixel ratio can differ from the main window's.
  function resize(){
    const w=host.clientWidth,h=host.clientHeight
    if(!w||!h){hasSize=false;suspend();return}
    const ratio=Math.min(win.devicePixelRatio,1.5)
    if(hasSize&&w===roomLayout.width&&h===roomLayout.height&&ratio===renderer.getPixelRatio())return
    hasSize=true
    roomLayout.width=w;roomLayout.height=h
    cam.aspect=w/h;cam.updateProjectionMatrix()
    renderer.setDrawingBufferSize(w,h,ratio)
    invalidate()
  }
  resize()
  host.append(canvas)
  const observer=new win.ResizeObserver(resize)
  observer.observe(host)
  win.addEventListener('resize',resize)
  doc.addEventListener('visibilitychange',visibility)
  motion.addEventListener('change',motionChanged)
  canvas.addEventListener('webglcontextrestored',invalidate)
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
    // The large, immutable room design is compared by identity, outside the UI snapshot.
    const {design,...summary}=next
    const key=JSON.stringify(summary)
    if(prev&&design===prev.design&&key===snapshotKey)return
    snapshotKey=key
    const now=win.performance.now()
    state=next
    updateScene(next,prev)
    if(next.design!==prev?.design)sync(next.design)
    if(next.preview!==prev?.preview||next.design!==prev?.design)inspection.select(next.preview)
    if(!motion.matches&&prev&&next.latest&&next.latest!==prev.latest&&prev.scope===next.scope)printed=now
    activity=next.activity
    if(prev&&next.turn!==prev.turn){
      camera.home.yaw+=(next.turn-prev.turn)*Math.PI/2
      camera.begin('',null,now,motion.matches?0:490)
    }
    if(prev?.focus!==next.focus||prev?.zone!==next.zone||(next.focus==='bot'&&prev?.activity!==activity)){
      if(!next.focus&&prev?.zone!==next.zone){
        resetHome(next.zone)
      }
      const id=next.focus==='bot'&&activity==='resting'?'seat':next.focus
      camera.begin(paths[id]||id,null,now,!prev||motion.matches?0:790)
    }
    invalidate()
  }
  const ray=new T.Raycaster()
  function hit(e){
    const rect=canvas.getBoundingClientRect()
    ray.setFromCamera(new T.Vector2((e.clientX-rect.left)*2/rect.width-1,1-(e.clientY-rect.top)*2/rect.height),cam)
    const item=ray.intersectObjects(scene.children,true).find(r=>{if(!r.object.isMesh)return false;for(let o=r.object;o;o=o.parent)if(!o.visible)return false;return true})
    if(state.preview||item?.object.name==='custom'){
      const object=inspection.pick(item?.object)
      return object ? {object} : undefined
    }
    const target=hitTest?.(item,state)
    if(target)return target
    if(state.focus==='dashboard')return
    const index=item?.object.userData.roomIndex
    if(index!=null&&state.roomIds[index])return {id:state.roomIds[index]}
    const id=item?.object.name.split('_')[0]
    if(actions[id])return actions[id]
    const object=inspection.pick(item?.object)
    return object ? {object} : undefined
  }
  function available(e){
    if(state.focus&&state.focus!=='dashboard')return
    const result=hit(e)
    if(!result)return
    if(result.id||result.object)return result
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
  const pointers=new Map()
  const span=()=>{
    const [a,b]=pointers.values()
    return Math.hypot(a.x-b.x,a.y-b.y)
  }
  function zoom(factor){
    if(inspection.target)inspection.zoom(factor)
    else camera.home.zoom=T.MathUtils.clamp(camera.home.zoom*factor,.64,1.16)
    invalidate()
  }
  canvas.onpointerleave=clearHover
  canvas.onpointerdown=e=>{
    clearHover()
    if(state.focus)return
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY})
    moved=pointers.size>1
    const orbit=inspection.target ? inspection.orbit : camera.home
    drag={x:e.clientX,y:e.clientY,orbit,yaw:orbit.yaw,pitch:orbit.pitch}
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
        markers.parentElement.dataset.hover=target?.object||target?.dashboard||target?.id&&'rooms'||target||''
      })
      return
    }
    if(!pointers.has(e.pointerId))return
    if(pointers.size===2){
      const previous=span()
      pointers.set(e.pointerId,{x:e.clientX,y:e.clientY})
      const distance=span()
      if(distance&&previous)zoom(previous/distance)
      return
    }
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY})
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y
    if(!moved&&Math.hypot(dx,dy)<(e.pointerType==='touch'?8:3))return
    moved=true
    drag.orbit.yaw=drag.yaw-dx*2*Math.PI/Math.max(host.clientWidth,580)
    drag.orbit.pitch=T.MathUtils.clamp(drag.pitch+dy*.004,.055,inspection.target?1.4:.684)
    invalidate()
  }
  canvas.onpointerup=canvas.onpointercancel=e=>{
    if(e.type==='pointercancel')moved=true
    pointers.delete(e.pointerId)
    const [finger]=pointers.values()
    if(finger&&drag)Object.assign(drag,finger,{yaw:drag.orbit.yaw,pitch:drag.orbit.pitch})
    else drag=null
  }
  canvas.onclick=e=>{
    if(moved)return
    const target=available(e)
    if(target){clearHover();select(target)}
  }
  canvas.onwheel=e=>{
    if(state.focus)return
    e.preventDefault()
    zoom(Math.exp(e.deltaY*.001))
  }
  function tick(t){
    raf=null
    if(!state||doc.hidden||!hasSize||signal.aborted)return
    const dt=last?t-last:0
    last=t
    const resting=activity==='resting'?1:0
    const pending=activity==='waiting'?1:0
    rest=motion.matches?resting:T.MathUtils.clamp(rest+(resting?1:-1)*dt/2460,0,1)
    waiting=motion.matches?pending:T.MathUtils.lerp(waiting,pending,1-Math.exp(-dt/250))
    if(Math.abs(waiting-pending)<.002)waiting=pending
    const s=camera.frame(t,rest,false)
    const screen=roomLayout.screens[state.focus]
    let near=inspection.frame()??.1
    if(screen&&roomLayout.width>680){
      const center=screen.getWorldPosition(new T.Vector3()).applyMatrix4(cam.matrixWorldInverse)
      near=Math.max(.1,-center.z*.84*s)
    }
    if(cam.near!==near){cam.near=near;cam.updateProjectionMatrix()}
    roomLayout.cutaway(cam)
    if(inspection.target)inspection.target.visible=true
    if(dirty||s<1)pins()
    dirty=s<1
    const age=t-printed
    const working=activity==='working'&&!motion.matches
    frame(motion.matches?0:t/1000,rest,working,age,waiting,motion.matches,state)
    renderer.render(scene,cam)
    if(motion.matches)return
    if(s<1){requestFrame();return}
    const animating=rest!==resting||waiting!==pending||age<2900
    const fps=animating?30:working||state.rain?15:8
    const delay=1000/fps-(win.performance.now()-t)-8
    if(delay>0)timer=win.setTimeout(requestFrame,delay)
    else requestFrame()
  }
  signal.addEventListener('abort',()=>{
    suspend()
    clearHover()
    win.removeEventListener('resize',resize)
    doc.removeEventListener('visibilitychange',visibility)
    motion.removeEventListener('change',motionChanged)
    canvas.removeEventListener('webglcontextrestored',invalidate)
    observer.disconnect();canvas.remove()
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
  return {update,describe,zoom,reset:()=>{
    resetHome()
    camera.begin('',null,win.performance.now(),motion.matches?0:540)
    invalidate()
  }}
}
