import {office} from './office.js'
import config from './world.json'
import * as T from '../../ui/node_modules/three/build/three.module.js'
import {mountRoom} from './runtime.js'
import {createRig} from './motion.js'
import {grounding,rainfall,surface,view} from './lighting.js'
import {film} from './camera.js'
import asset from './studio.asset.json'

const anchors={
  chat:[0,3.94,-.43],work:[-2.37,3.39,-.42],projects:[-6.3,4.06,-2],
  pending:[6.32,4.62,-3],output:[-4.78,3.34,1],mail:[1.4,2.18,.7],today:[2.18,1.31,3.7],
  files:[-2.52,2.05,.68],history:[-5.81,1.23,1.57],
}
const paths={projects:'memory',mail:'coffee',pending:'tasks',today:'notes',machine:'cloud'}
function display(scene,id,x,y,z,w,h){
  const canvas=document.createElement('canvas')
  canvas.width=id==='window'?1024:768
  canvas.height=Math.round(canvas.width*h/w)
  const context=canvas.getContext('2d')
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  const mesh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}))
  mesh.position.set(x,y,z)
  mesh.name=id
  scene.add(mesh)
  return {mesh,paint(draw){draw(context,canvas.height);map.needsUpdate=true}}
}

function stack(scene,id,count,size,layout){
  const mesh=new T.InstancedMesh(new T.BoxGeometry(...size),new T.MeshStandardMaterial(),count)
  const group=new T.Object3D()
  mesh.name=id
  mesh.castShadow=true
  mesh.frustumCulled=false
  for(let i=0;i<count;i++){
    const [x,y,z,color]=layout(i)
    group.position.set(x,y,z)
    group.updateMatrix()
    mesh.setMatrixAt(i,group.matrix)
    mesh.setColorAt(i,new T.Color('#'+color))
  }
  mesh.count=0
  scene.add(mesh)
  const setCount=n=>{
    const next=Math.min(count,n)
    if(mesh.count!==next){
      mesh.count=next
      mesh.boundingSphere=null
    }
  }
  setCount.mesh=mesh
  return setCount
}

export function mountStudio(host,markers,select,signal,template){
  return mountRoom(host,markers,select,signal,template,buildForest)
}

function buildForest(scene,room,cam,template){
  const {light}=template
  const hemi=new T.HemisphereLight(light.sky,light.ground,1.55)
  const sun=new T.DirectionalLight(light.day,2.25)
  sun.position.set(-6,9,5)
  sun.castShadow=true
  Object.assign(sun.shadow.camera,{left:-11,right:11,top:10,bottom:-10})
  sun.shadow.mapSize.set(1024,1024)
  sun.shadow.normalBias=.025
  scene.add(room,hemi,sun)
  const lamps=[-3.55,3.55,3].map(x=>{
    const lamp=new T.PointLight(light.lamp,9,6)
    lamp.position.set(x,x===3?2.52:4,x===3?-.46:-2.46)
    scene.add(lamp)
    return lamp
  })
  const sky=display(scene,'window',0,3,-5,19,12)
  const weather=rainfall(sky.mesh)
  const screen=display(scene,'chat',0,2.82,-.425,3.13,1.59)
  const side=display(scene,'work',-2.38,2.48,-.37,1.03,1.41)
  const parts=[],keys=[],pages=[],decor=[]
  room.traverse(o=>{
    if(!o.isMesh)return
    const id=o.name.split('_')[0]
    const color=asset.colors[o.name]
    o.material.dispose()
    o.material=surface(o,color)
    o.castShadow=o.receiveShadow=true
    if(/^(agents0|seat)/.test(id))parts.push(o)
    if(id==='keys')keys.push(o)
    if(id==='sheet')pages.push(o)
    if(id==='tasks'&&color!=='c79f76'&&color!=='a38965')o.visible=false
    if(id==='tasks'&&color==='c79f76'&&o.geometry.boundingBox.max.z> -3)o.visible=false
    if(id==='memory'&&color!=='c79f76'&&color!=='665043')o.visible=false
    if(['plants','light','room','decor'].includes(id))decor.push([o,color])
  })
  const shade=grounding(scene,true)
  const roomLayout=office(scene,template)
  const bulbs=[]
  scene.traverse(o=>{
    if(o.material?.emissive?.getHex()===0xfff09a)bulbs.push(o.material)
  })
  roomLayout.screens={chat:screen.mesh,work:side.mesh}
  const camera=film(cam,roomLayout)
  roomLayout.parent.add(shade,lamps[2])
  const move=createRig(roomLayout.parent,parts)
  const mail=stack(scene,'mail',config.capacity.letters,[.72,.04,.43],i=>[1.4,1.825+i*.047,.16+i*.012,i%2?'ffeac5':'d1ebd7'])
  const tray=stack(scene,'mail',1,[.87,.083,.62],()=>[1.4,1.755,.17,'976242'])
  tray(1)
  const records=stack(scene,'notes',config.capacity.records,[.41,.016,.52],i=>[1.94,.93+i*.022,3.63+.013*i,i%2?'ffda94':'fff3ce'])
  roomLayout.parent.add(mail.mesh,tray.mesh)
  roomLayout.attach(records.mesh,'table')
  for(const page of pages)roomLayout.attach(page,"delivery")
  let screenKey=''
  function updateScene(next,prev){
    if(prev?.night!==next.night||prev?.rain!==next.rain){
      sky.paint((c,h)=>view(c,h,next.night,next.rain))
      weather.rain.visible=next.rain
      if(next.rain)weather.frame(0)
      hemi.intensity=next.night?.57:next.rain?1.23:1.55
      sun.intensity=next.night?(next.rain?.2:.38):next.rain?.91:2.25
      sun.color.set(next.night?light.night:light.day)
    }
    if(prev?.brightness!==next.brightness){
      for(const lamp of lamps)lamp.intensity=21*next.brightness/100
      for(const material of bulbs)material.emissiveIntensity=2*next.brightness/100
    }
    if(prev?.theme!==next.theme||prev?.plant!==next.plant){
      for(const [mesh,base] of decor){
        if(['436f60','477563','a0b8ac'].includes(base))mesh.material.color.set('#'+[base,'78905d','568587'][next.theme])
        if(['357553','438357','669142','255e48'].includes(base))mesh.material.color.set('#'+[base,'85af9c','d79355'][next.plant])
      }
    }
    roomLayout.update(next);mail(next.unread);records(next.today)
    for(const page of pages)page.visible=!!next.latest
    const key=JSON.stringify([next.title,next.status,next.messages,next.active,next.pending,next.unread,next.project])
    if(key!==screenKey){
      screenKey=key
      screen.paint(c=>{
        c.fillStyle='#103832';c.fillRect(0,0,768,420)
        c.fillStyle='#b9fad3';c.font='bold 36px system-ui';c.fillText(next.project.slice(0,17),44,71,677)
        c.font='bold 53px system-ui';c.fillStyle='#fff9e2';c.fillText(next.title.slice(0,14),44,194,676)
        c.font='36px system-ui';c.fillStyle='#97edcd';c.fillText(next.status+'   ·   '+next.messages+' 条消息',44,316)
      })
      side.paint(c=>{
        c.fillStyle='#222d38';c.fillRect(0,0,768,1100)
        c.font='bold 102px system-ui'
        ;['MOSS','执行 '+next.active,'待办 '+next.pending,'未读 '+next.unread].forEach((label,i)=>{
          c.fillStyle=i===2&&next.pending?'#ffcc8d':'#b2f7da';c.fillText(label,64,185+i*234,640)
        })
      })
    }
  }
  function frame(time,rest,working,age,waiting,reduced,state){
    if(state.rain&&!reduced)weather.frame(time)
    shade.position.z=1.66+1.38*rest
    shade.position.x=-.45*rest
    move(time,rest,working,age<2900,waiting)
    roomLayout.print.visible=!!state.latest
    roomLayout.print.position.z=1.511-(reduced?0:.82*(1-T.MathUtils.clamp(age/2000,0,1)))
    for(const page of pages)page.position.z=reduced?0:-.82*(1-T.MathUtils.clamp(age/2000,0,1))
    keys.forEach((key,i)=>{if(i===7||i===43)key.position.y=working&&!rest?-.032*Math.max(0,Math.sin(time*15)*(i===7?1:-1)):0})
  }
  function hitTest(item){
    if(item?.object===screen.mesh)return 'chat'
    if(item?.object===side.mesh)return item.uv.y<.23?'mail':item.uv.y<.46?'pending':'work'
  }
  return {camera,roomLayout,anchors,paths,updateScene,frame,hitTest}
}
