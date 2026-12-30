import * as T from '../../ui/node_modules/three/build/three.module.js'

// Inspection shares the room camera but keeps its own orbit and zoom.
export function createInspection(camera,layout,scene){
  const orbit={yaw:0,pitch:.32,zoom:1}
  const box=new T.Box3(),part=new T.Box3()
  const center=new T.Vector3(),halfSize=new T.Vector3()
  const direction=new T.Vector3()
  let active
  function select(id){
    const group=layout.groups[id]
    if(!group){active=null;return}
    group.updateWorldMatrix(true,true)
    box.makeEmpty()
    group.traverse(mesh=>{
      if(!mesh.isMesh||!mesh.visible||mesh.material?.depthWrite===false)return
      if(mesh.isInstancedMesh&&!mesh.count)return
      const shape=mesh.isInstancedMesh ? mesh : mesh.geometry
      if(!shape.boundingBox)shape.computeBoundingBox()
      part.copy(shape.boundingBox).applyMatrix4(mesh.matrixWorld)
      box.union(part)
    })
    if(box.isEmpty()){active=null;return}
    if(group!==active){
      orbit.yaw=group.rotation.y
      orbit.pitch=id==='board'?.1:id==='table'?.58:.32
      orbit.zoom=1
    }
    active=group
    box.getCenter(center)
    box.getSize(halfSize).multiplyScalar(.5)
  }
  function pick(mesh){
    if(!mesh)return
    while(mesh.parent&&mesh.parent!==scene)mesh=mesh.parent
    return Object.keys(layout.groups).find(id=>layout.groups[id]===mesh)
  }
  function zoom(factor){
    orbit.zoom=T.MathUtils.clamp(orbit.zoom*factor,.4,2.5)
  }
  function frame(){
    if(!active){
      if(camera.view?.enabled)camera.clearViewOffset()
      return
    }
    const {width,height}=layout
    const top=56,visibleH=height-top
    const {yaw,pitch}=orbit
    const cos=Math.abs(Math.cos(yaw)),sin=Math.abs(Math.sin(yaw))
    const x=halfSize.x*cos+halfSize.z*sin,z=halfSize.x*sin+halfSize.z*cos
    const y=halfSize.y*Math.cos(pitch)+z*Math.sin(pitch)
    const depth=halfSize.y*Math.sin(pitch)+z*Math.cos(pitch)
    const f=height/(2*Math.tan(T.MathUtils.degToRad(camera.fov/2)))
    const fit=f*Math.max(x/Math.max(1,width),y/Math.max(1,visibleH))*2.35
    const distance=Math.max(.15,depth+fit*orbit.zoom)
    direction.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
    camera.position.copy(center).addScaledVector(direction,distance)
    camera.lookAt(center)
    camera.setViewOffset(width,height,0,-top/2,width,height)
    camera.updateMatrixWorld()
    // Keep the floor below the furniture in view, including on tall viewports.
    return Math.max(.01,(distance-depth)*.42)
  }
  return {select,pick,frame,zoom,orbit,get target(){return active}}
}
