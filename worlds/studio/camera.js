import {screenPose} from './framing.js'
import * as T from '../../ui/node_modules/three/build/three.module.js'
const v=(...a)=>new T.Vector3(...a)
const path={
  chat:[0,2.82,-.43,1.49,0,0],model:[0,2.82,-.43,1.55,0,0],
  history:[-5.79,.78,1.4,3.3,.08,.14],memory:[-6.36,2.96,-1.95,3.6,.06,.1],
  notes:[2.18,.89,3.66,1.57,0,1.46],files:[-2.57,1.86,.67,1.44,0,1.22],
  output:[-5.72,1.88,1.26,2.83,-.16,.43],work:[-2.38,2.47,-.37,1.99,0,0],
  tasks:[6.36,3.35,-3,3.62,0,.04],cloud:[6.05,1.48,1.2,3.45,-.1,.12],
  bot:[-.1,2.38,1.19,5.45,-1.14,.275],seat:[-.46,1.94,3,6.37,.58,.3],
  lounge:[5.9,1.16,3.66,5.8,-.25,.32],window:[.95,3.8,-3.6,3.86,0,.025],
  light:[3,2.82,-.46,4.18,-.5,.09],plants:[-4.16,1.4,-2.45,4.4,.06,.17],
  decor:[0,1.92,1.08,16,.21,.46],coffee:[2.25,1.92,.54,1.45,-.16,.45]
}
export function film(cam,office){
  const home={zone:0,yaw:-.29,pitch:.405,zoom:1}
  let transit,previous='',active='',focus
  function shot(editing=false){
    const screen=office&&screenPose(cam,office,active)
    if(screen)return screen
    const narrow=cam.aspect<.85
    let [x,y,z,r,a,b]=path[active]||[narrow?(home.zone||-.1):-.32,1.95,narrow&&home.zone?(home.zone<0?-.42:1.78):.92,home.zoom*(narrow?12:Math.max(13.2,27/cam.aspect)),home.yaw,home.pitch]
    if(focus&&['plants','light'].includes(active)){
      ;({x,y,z}=focus)
      r=active==='light'?3.19:4.33
    }
    if(active&&narrow)r*=active==='seat'||active==='bot'?1.83:1.28
    if(office){
      const narrow=cam.aspect<.91
      if(!active||!path[active]||office.screens[active]){
        x=narrow?home.zone:0
        y=1.97;z=narrow?(home.depth??0):0
        a=home.yaw
        b=home.pitch
        r=home.zoom*(narrow?13.9:Math.max(14.9,28.3/cam.aspect))
      }
      if(active==='window'){x=1.26;y=3.12;z=-5.9;r=4.74}
      if(active==='memory'){x=-6.36;y=3.11;z=-2.18;r=narrow?6.3:5.1;a=0;b=.10}
      if(active==='output'){x=-4.81;y=2.21;z=1.04;r=narrow?9.6:6.1;a=-.09;b=.32}
      if(active==='cloud'){x=-3.31;y=.77;z=1.19;r=3.46}
      if(active==='history'){x=-5.79;y=.74;z=1.22;r=4}
      if(active==='notes'){x=2.18;y=.89;z=3.66;r=3.9}
      const aim=office.point(active,v(x,y,z))
      x=aim.x;y=aim.y;z=aim.z
      a+=office.angle(active)
      r*=office.scale(active)
      if((path[active]&&!office.screens[active])||editing){
        if(office.width<=680)y-=r*.139
        else {
          const width=editing?334:430
          const shift=r*.354*width/office.height
          x+=Math.cos(a)*shift;z-=Math.sin(a)*shift
          if(editing)r*=1.15
        }
      }
    }
    const look=v(x,y,z),eye=v(Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b)).multiplyScalar(r).add(look)
    return {eye,look}
  }
  let last=shot()
  function begin(id,point,t,duration){
    previous=active
    active=id
    focus=point
    transit={start:t,duration,from:last}
  }
  function frame(t,recline,editing){
    const dest=shot(editing)
    if(!office&&active==='bot'&&recline>0){
      const end=path.seat
      dest.look.lerp(v(end[0],end[1],end[2]),recline)
      const angle=T.MathUtils.lerp(-1.14,.58,recline)
      const distance=T.MathUtils.lerp(5.45,6.37,recline)*(cam.aspect<.85?1.83:1)
      dest.eye.copy(dest.look).addScaledVector(v(Math.sin(angle)*.96,.306,Math.cos(angle)*.96),distance)
    }
    const s=transit&&transit.duration?T.MathUtils.smoothstep(t-transit.start,0,transit.duration):1
    if(s<1){
      const origin=transit.from
      dest.eye.lerp(origin.eye,1-s)
      dest.look.lerp(origin.look,1-s)
      const overDesk=['chat','model','work','window'].includes(active||previous)
      dest.eye.y+=Math.sin(Math.PI*s)*(overDesk?2.81:1.15)
      if(overDesk)dest.eye.x-=Math.sin(Math.PI*s)*1.33
    }
    last=dest
    cam.position.copy(dest.eye);cam.lookAt(dest.look);cam.updateMatrixWorld()
    return s
  }
  return {home,begin,frame}
}
