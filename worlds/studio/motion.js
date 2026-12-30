import * as T from '../../ui/node_modules/three/build/three.module.js'

export function createRig(scene,meshes){
  const parts={}
  function pivot(name,parent,x=0,y=0,z=0){
    const joint=new T.Group()
    joint.userData.origin=new T.Vector3(x,y,z)
    joint.position.copy(joint.userData.origin).sub(parent.userData.origin||new T.Vector3())
    parent.add(joint)
    parts[name]=joint
    return joint
  }
  const chair=pivot('base',scene)
  const back=pivot('back',chair,0,1.39,-.435)
  const legRest=pivot('support',chair,0,1.123,.57)
  const root=pivot('pelvis',chair)
  root.scale.setScalar(1.36)
  root.position.set(0,1.33,0)
  const trunk=pivot('body',root,0,.22,0)
  const head=pivot('head',trunk,0,.72,0)
  pivot('sprout',head,0,1.56,0)
  pivot('eyes',head,0,1.128,.52)
  pivot('sleep',head)
  for(const [side,k] of [['L',-1],['R',1]]){
    const arm=pivot('arm'+side,trunk,.415*k,.55,0)
    pivot('hand'+side,arm,.46*k,.31,0)
    const leg=pivot('leg'+side,root,k*.2,.21,.10)
    pivot('boot'+side,leg,k*.2,.18,.423)
  }
  for(const mesh of meshes){
    const name=mesh.name.split('_')[0]
    const joint=parts[name.replace(/^(seat|agents0)/,'')]
    joint.add(mesh)
    mesh.position.sub(joint.userData.origin)
    mesh.userData.sourceId=mesh.name
    mesh.name=name.startsWith('seat')?'seat_frame':'bot_shell'
  }
  const step=T.MathUtils.smoothstep
  return (time,rest,working,print,waiting=0)=>{
    const fold=step(rest,.54,1),turn=step(rest,.26,.68)
    const free=Math.max(step(rest,.03,.34),waiting)
    const breath=Math.sin(time*1.93)
    const typing=working&&!print?1-free:0
    chair.position.set(-.45*turn,0,1.66+1.38*step(rest,.04,.45)+.57*waiting*(1-turn))
    chair.rotation.y=Math.PI+turn*2.68+waiting*(1-turn)*2.83
    back.rotation.x=-.85*fold
    back.position.z=-.435-.19*fold
    trunk.rotation.x=-.88*fold+.019*breath
    trunk.position.y=.22+.009*breath
    legRest.rotation.x=1.49-1.58*fold
    legRest.position.y=1.12+.17*fold
    head.rotation.set(.07+typing*(.108+.14*Math.cos(time*3.8))+.053*breath,
      (print?1.05:.124*Math.sin(time*1.74))*(1-free)-.065*fold,.063*fold)
    parts.sprout.rotation.z=.084*Math.sin(time*3)+.052*Math.sin(time*6)*typing
    parts.sleep.visible=fold>.87
    parts.eyes.visible=!parts.sleep.visible
    parts.eyes.scale.y=1-.96*step(Math.sin(time*1.5),.988,1)
    for(const [side,k] of [['L',-1],['R',1]]){
      const stroke=k*Math.sin(time*15)*typing
      const arm=parts['arm'+side]
      arm.rotation.x=-.92+.72*free+.36*fold+.12*stroke
      arm.rotation.z=k*(.03-.14*free)
      parts['hand'+side].rotation.x=-.55+.18*free-.82*fold+.055*stroke
      parts['hand'+side].rotation.z=-k*(.17+.24*free)
      parts['leg'+side].rotation.x=-.065-.014*breath
      parts['boot'+side].rotation.x=-.03-1.04*fold
    }
  }
}
