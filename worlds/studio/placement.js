import * as T from '../../ui/node_modules/three/build/three.module.js'
import {decorationLimits,decorations,putDecoration,parsePipe} from '../../ui/src/renderer-react/lib/world-design.ts'

export function customParts(parent,source){
  const parts=parsePipe(source)
  for(const obj of [...parent.children]){
    obj.geometry.dispose()
    obj.material.dispose()
    parent.remove(obj)
  }
  for(const part of parts){
    const [a,b,c]=part.size
    let shape
    switch(part.type){
      case 'box':shape=new T.BoxGeometry(a,c,b);break
      case 'cyl':shape=new T.CylinderGeometry(a,a,b,48);break
      case 'sphere':shape=new T.SphereGeometry(a,40,24);break
      case 'cone':shape=new T.CylinderGeometry(b,a,c,48);break
      case 'torus':shape=new T.TorusGeometry(a,b,16,60);shape.rotateX(-Math.PI/2);break
    }
    const mat=new T.MeshStandardMaterial({color:new T.Color(...part.color),roughness:.41})
    const o=new T.Mesh(shape,mat)
    const [x,y,z]=part.position
    const [rx,ry,rz]=part.rotation.map(T.MathUtils.degToRad)
    o.position.set(x,z,-y);o.rotation.set(rx,rz,-ry,'YZX')
    o.name='custom';o.castShadow=o.receiveShadow=true
    parent.add(o)
  }
}

function position(group,base,transform){
  group.position.fromArray(base.position)
  group.position.x+=transform.x
  group.position.z+=transform.z
  group.rotation.y=T.MathUtils.degToRad((base.angle||0)+transform.angle)
  group.scale.setScalar((base.scale||1)*transform.scale)
}

function dispose(group){
  for(const mesh of group.children){
    mesh.geometry.dispose()
    mesh.material.dispose()
  }
  group.removeFromParent()
}

// Existing template pivots own the first (legacy) script. Additional items
// have independent pivots, so moving one never moves its neighbours.
export function syncDecorations(scene,groups,template){
  const extra=new Map()
  return design=>{
    const items=design.items||[]
    for(const [id,group] of extra){
      if(items.some(item=>item.id===id))continue
      dispose(group)
      delete groups[id]
      extra.delete(id)
    }
    for(const item of items){
      let group=extra.get(item.id)
      if(!group){
        group=new T.Group()
        scene.add(group)
        extra.set(item.id,group)
        groups[item.id]=group
      }
      const {pipe,transform}=item
      if(group.userData.pipe!==pipe||group.userData.tint!==transform.color){
        customParts(group,pipe)
        if(transform.color)for(const mesh of group.children)mesh.material.color.lerp(new T.Color(transform.color),.8)
        group.userData={pipe,tint:transform.color}
      }
      position(group,template.placement.custom,transform)
    }
  }
}

function bounds(item,template){
  const group=new T.Group()
  customParts(group,item.pipe)
  position(group,template.placement.custom,item.transform)
  const box=new T.Box3().setFromObject(group,true)
  dispose(group)
  return box
}

export function placeItem(design,id,template,auto=false){
  const items=decorations(design)
  const item=items.find(entry=>entry.id===id)
  if(!item)return design
  const skyline=template.id==='skyline'
  const box=bounds(item,template)
  const room=skyline?new T.Box3(new T.Vector3(-11.4,-.04,-9.9),new T.Vector3(11.4,7.6,9.9)):
    new T.Box3(new T.Vector3(-9,-.04,-6),new T.Vector3(9,6,5))
  const occupied=items.filter(entry=>entry!==item).map(entry=>bounds(entry,template))
  const surfaces={executive:[7.6,1.7,2.4],table:[2.9,.91,1.45],library:[7,2.7,1.3],
    delivery:[4.6,1.5,1.4],salon:[6.1,1.8,2.4]}
  const supports=[]
  for(const [key,[w,h,d]] of Object.entries(surfaces)){
    const root=new T.Group()
    position(root,template.placement[key],{x:0,z:0,angle:0,scale:1,...design.layout[key]})
    root.updateMatrixWorld()
    const surface=new T.Box3(new T.Vector3(-w/2,0,-d/2),new T.Vector3(w/2,h,d/2)).applyMatrix4(root.matrixWorld)
    occupied.push(surface)
    if(key==='table'||key==='executive')supports.push(surface)
  }
  function issue(candidate){
    if(!room.containsBox(candidate))return '物件超出房间边界'
    const center=candidate.getCenter(new T.Vector3())
    if(candidate.min.y>.05&&!supports.some(surface=>Math.abs(candidate.min.y-surface.max.y)<.08&&
      center.x>=surface.min.x&&center.x<=surface.max.x&&center.z>=surface.min.z&&center.z<=surface.max.z))
      return '物件底部未接触地面或桌面'
    const inner=candidate.clone()
    inner.min.y+=.05
    if(occupied.some(other=>other.intersectsBox(inner)))return '物件与已有陈设重叠'
  }
  const error=issue(box)
  if(!auto){
    if(error)throw Error(error+'，请调整位置后重试')
    return design
  }
  const center=box.getCenter(new T.Vector3())
  for(const [x,z] of (skyline?[[-4.2,2.7],[5.55,2.4],[-5.55,2.4],[5.15,.9],[-4.4,1],[-5.9,1],[-3.8,4.25]]:[[-4.4,2.6],[4,1.4],[-2.9,3.3],[2.6,3.7]])){
    const delta=new T.Vector3(x-center.x,0,z-center.z)
    const transform={...item.transform,x:item.transform.x+delta.x,z:item.transform.z+delta.z}
    if(Math.abs(transform.x)<=decorationLimits.x[1]&&Math.abs(transform.z)<=decorationLimits.z[1]&&!issue(box.clone().translate(delta)))
      return putDecoration(design,{...item,transform})
  }
  if(error)throw Error(error+'，请指定其他位置')
  return design
}
