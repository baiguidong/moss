import {screenPose} from '../framing.js'
import * as T from '../../../ui/node_modules/three/build/three.module.js'

// Each shot is relative to its furniture pivot, including user rotation and scale.
const shots = {
  dashboard: ['board',0,0,.09,10.6,0,0],
  files: ['executive',-2.03,1.72,.88,2.58,0,1.24],
  mail: ['executive',-2.92,1.79,.55,2.64,.16,1.12],
  light: ['executive',2.42,2.42,.04,3.7,-.32,.2],
  bot: ['executive',-.1,2.24,1.52,5.15,-1.28,.24],
  seat: ['executive',-.46,1.85,3,6,.66,.29],
  projects: ['library',-.4,1.87,.4,7.6,0,.18],
  machine: ['library',2.55,.94,.65,3.57,-.13,.21],
  history: ['library',0,1.24,.52,6.35,.1,.28],
  output: ['delivery',0,1.93,.38,5.4,-.09,.29],
  today: ['table',0,.95,0,5.64,-.32,.48],
  pending: ['board',5.46,1.48,.12,4.45,0,0],
  window: [null,11.4,4.38,-2.5,6.3,-1.03,.02],
  plants: [null,-8.44,1.89,-8.12,5.66,.3,.19],
}

const vec = (x,y,z)=>new T.Vector3(x,y,z)
export function skylineCamera(cam,layout,groups){
  const home={zone:0,yaw:0,zoom:1,pitch:.17}
  let active='',last,transition
  function pose(editing){
    const narrow=cam.aspect<.94
    const screen=screenPose(cam,layout,active)
    if(screen)return screen
    const isPanel=shots[active]&&active!=='dashboard'
    const mobile=layout.width<=680
    const inset=editing?340:430
    const margin=(editing||isPanel)&&!mobile?Math.min(.65,inset/layout.width):0
    const aspect=cam.aspect*(1-margin)
    let aim=vec(0,3,0),yaw=home.yaw,pitch=home.pitch
    let distance=14.2*home.zoom
    const shot=shots[active]
    if(shot){
      const [group,x,y,z,r,a,b]=shot
      aim.set(x,y,z)
      const root=groups[group]
      if(root)root.localToWorld(aim)
      yaw=(root?.rotation.y||0)+a
      pitch=b
      const scale=root?.scale.x||1
      distance=r*scale*Math.max(1,1.02/aspect)
      if(active==='dashboard'){
        distance=scale*Math.max(10.85,19.3/aspect)
      }
    }else if(narrow&&home.zone){
      aim.set(home.zone,1.67,home.depth)
      distance=13.1*home.zoom
      pitch+=.09
    }else{
      if(narrow)aim.y=2.92
      const spare=Math.max(0,1.7/Math.max(1.15,aspect)-1)
      distance+=spare*6
      if(editing){distance+=2.7;pitch+=.17}
    }
    if(mobile&&(isPanel||editing))aim.y-=distance*.17
    if(margin){
      const shift=distance*.394*margin*cam.aspect
      aim.x+=Math.cos(yaw)*shift
      aim.z-=Math.sin(yaw)*shift
    }
    const direction=vec(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
    return {aim,eye:aim.clone().addScaledVector(direction,distance)}
  }
  return {
    home,
    begin(id,_,start,duration){
      active=id
      transition=duration&&last?{start,duration,from:last}:null
    },
    frame(time,rest,editing){
      const next=pose(editing)
      const s=transition?T.MathUtils.smoothstep(time-transition.start,0,transition.duration):1
      if(s<1){
        const {from}=transition
        next.aim.lerp(from.aim,1-s)
        next.eye.lerp(from.eye,1-s)
        next.eye.y+=Math.sin(s*Math.PI)*1.48
      }
      last=next
      cam.position.copy(next.eye)
      cam.lookAt(next.aim)
      cam.updateMatrixWorld()
      return s
    },
  }
}
