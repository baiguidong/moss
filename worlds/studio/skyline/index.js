import * as T from '../../../ui/node_modules/three/build/three.module.js'
import {mountRoom} from '../runtime.js'
import {surface} from '../lighting.js'
import {createRig} from '../motion.js'
import {customParts} from '../placement.js'
import asset from '../studio.asset.json'
import {architecture} from './architecture.js'
import {skylineCamera} from './camera.js'
import {dashboard} from './dashboard.js'
import {desk} from './desk.js'
import {lounge} from './lounge.js'
import {archive} from './archive.js'
import {city} from './city.js'

const anchors={
  dashboard:[0,3.25,.1], projects:[-.3,2.6,.65], output:[0,3.18,.52],
  today:[0,1.54,0], chat:[-1.19,3.61,-.48], work:[1.19,3.61,-.48],
  mail:[-2.92,2.2,.55], files:[-2.03,1.9,.88],
}
const family={dashboard:'board',projects:'library',output:'delivery',today:'table'}

function robot(scene,room,executive){
  const parts=[],keys=[],foliage=[],keep=[]
  const center=new T.Vector3()
  room.traverse(o=>{
    if(!o.isMesh)return
    const id=o.name.split('_')[0]
    const color=asset.colors[o.name]
    o.geometry.boundingBox.getCenter(center)
    o.material.dispose()
    let parent
    if(/^(agents0|seat)/.test(id))parts.push(o)
    else if(id==='keys'||(id==='work'&&center.x>1&&center.z>.6)){
      keys.push(o)
      parent=executive
    }else if(id==='plants'&&Math.abs(Math.abs(center.x)-4.14)<1.05&&center.z< -1.25){
      o.position.x+=Math.sign(center.x)*4.36
      o.position.z-=5.66
      parent=scene
    }else{
      o.geometry.dispose()
      return
    }
    o.material=surface(o,color)
    o.castShadow=o.receiveShadow=true
    if(id.startsWith('seat'))o.material.color.lerp(new T.Color('#302623'),.76)
    if(id==='plants'&&['357553','438357','669142','255e48'].includes(color))foliage.push([o,color])
    if(parent)keep.push([parent,o])
  })
  for(const [parent,o] of keep)parent.add(o)
  const move=createRig(executive,parts)
  return {
    update(data){
      for(const [o,color] of foliage)o.material.color.set('#'+[color,'85af9c','d79355'][data.plant])
    },
    animate(time,rest,working,age,waiting){
      move(time,rest,working,age<2900,waiting)
      for(const i of [7,43])if(keys[i])keys[i].position.y=working&&!rest?-.032*Math.max(0,Math.sin(time*15)*(i===7?1:-1)):0
    },
  }
}

function shadows(scene,groups){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=128
  const ctx=canvas.getContext('2d')
  const ink=ctx.createRadialGradient(64,64,1,64,64,64)
  ink.addColorStop(0,'#241910eb');ink.addColorStop(.5,'#26160d9a');ink.addColorStop(1,'#20150c00')
  ctx.fillStyle=ink;ctx.fillRect(0,0,128,128)
  const map=new T.CanvasTexture(canvas)
  function shadow(parent,x,z,w,d){
    const o=new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}))
    o.position.set(x,.014,z);o.rotation.x=-Math.PI/2;o.raycast=()=>{}
    parent.add(o)
    return o
  }
  for(const side of [-1,1]){
    shadow(groups.executive,side*2.8,0,3.1,4.22)
    shadow(scene,side*8.5,-8.11,2.39,2.16)
  }
  shadow(groups.executive,0,0,11.1,4.15)
  shadow(groups.library,0,0,9.43,3.44)
  shadow(groups.delivery,0,0,6.51,3.34)
  return shadow(groups.executive,0,1.66,3.45,2.6)
}

function luminaires(scene,groups,palette){
  const hemi=new T.HemisphereLight(palette.sky,palette.ground,1.8)
  const sun=new T.DirectionalLight(palette.day,2)
  sun.position.set(13,8,-6)
  sun.castShadow=true
  Object.assign(sun.shadow.camera,{left:-16,right:16,top:12,bottom:-12,far:42})
  sun.shadow.mapSize.set(1536,1536)
  sun.shadow.normalBias=.02
  scene.add(hemi,sun)
  function lamp(parent,pos,reach){
    const bulb=new T.PointLight(palette.lamp,1,reach)
    bulb.position.fromArray(pos)
    parent.add(bulb)
    return bulb
  }
  const reading=lamp(groups.executive,[2.42,2.81,.04],4.3)
  const floor=lamp(groups.salon,[2.85,2.7,-.49],6.6)
  const panel=lamp(groups.board,[0,-1.2,1.2],8)
  panel.color.set(0x75caff)
  return ({night,rain,brightness})=>{
    const dim=brightness/100
    hemi.intensity=(night?.42:rain?1.05:1.29)+dim*.85
    sun.intensity=night?.23:rain?.8:2.12
    sun.color.set(night?palette.night:palette.day)
    reading.intensity=dim*9
    floor.intensity=dim*31
    panel.intensity=night?10:3
  }
}

function build(scene,room,cam,template,renderer){
  const {placement}=template
  const groups={}
  for(const id of Object.keys(placement)){
    groups[id]=new T.Group()
    scene.add(groups[id])
  }
  const shell=architecture(scene,renderer.domElement.ownerDocument)
  const view=city(shell.windows)
  const board=dashboard(groups.board)
  const office=desk(groups.executive)
  const reception=lounge(groups.salon,groups.table)
  const files=archive(groups.library,groups.delivery)
  const moss=robot(scene,room,groups.executive)
  const shade=shadows(scene,groups)
  const light=luminaires(scene,groups,template.light)
  const rootFor=id=>groups[family[id]||'executive']
  const roomLayout={
    groups:{...groups},screens:office.screens,
    cutaway(cam){
      shell.cutaway(cam)
      groups.board.visible=cam.position.z>groups.board.position.z-.1
    },
    point(id,v){return rootFor(id).localToWorld(v)},
    shown(id){return rootFor(id).visible},
  }
  const camera=skylineCamera(cam,roomLayout,groups)
  const tints=new Map()
  function applyLayout(design,previous){
    if(previous?.pipe!==design.pipe){
      customParts(groups.custom,design.pipe)
      tints.delete('custom')
    }
    for(const [id,group] of Object.entries(groups)){
      const base=placement[id],change=design.layout[id]||{}
      group.position.fromArray(base.position)
      group.position.x+=change.x||0;group.position.z+=change.z||0
      group.rotation.y=T.MathUtils.degToRad((base.angle||0)+(change.angle||0))
      group.scale.setScalar((base.scale??1)*(change.scale??1))
      if(previous?.layout[id]?.color===change.color&&id!=='custom')continue
      if(!tints.has(id)){
        const original=new Map()
        group.traverse(o=>{
          const m=o.material
          if(m?.isMeshStandardMaterial&&!o.name.startsWith('bot')&&!o.name.startsWith('seat')&&!m.emissive.getHex())original.set(m,m.color.clone())
        })
        tints.set(id,original)
      }
      for(const [m,color] of tints.get(id)){
        m.color.copy(color)
        if(change.color)m.color.lerp(new T.Color(change.color),.69)
      }
    }
    scene.updateMatrixWorld()
  }
  function updateScene(data,prev){
    if(prev?.design!==data.design)applyLayout(data.design,prev?.design)
    light(data)
    for(const component of [shell,view,office,board,reception,files,moss])component.update(data)
  }
  function frame(time,rest,working,age,waiting,reduced){
    moss.animate(time,rest,working,age,waiting)
    shade.position.set(-.45*rest,.014,1.66+1.38*rest+.57*waiting)
    board.frame(time)
    view.frame(time)
    files.frame(age,reduced)
  }
  function hitTest(item){
    if(item?.object===board.screen)return {dashboard:board.hit(item.uv)}
    return office.hit(item)
  }
  return {camera,roomLayout,anchors,paths:{},updateScene,frame,hitTest}
}

export function mountStudio(host,markers,select,signal,template){
  return mountRoom(host,markers,select,signal,template,build)
}
