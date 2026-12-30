import * as T from '../../ui/node_modules/three/build/three.module.js'

// Fit the screen inside the part of the viewport left of the inspector.
export function screenPose(cam,layout,id){
  const screen=layout.screens?.[id]
  if(!screen||layout.width<=680)return
  const {width,height}=screen.geometry.parameters
  const scale=screen.getWorldScale(new T.Vector3())
  const half=Math.tan(T.MathUtils.degToRad(cam.fov/2))
  const aspect=(layout.width-438)/layout.height
  const distance=Math.max(width*scale.x/aspect,height*scale.y)/(2*half*.72)
  const center=screen.getWorldPosition(new T.Vector3())
  const normal=screen.getWorldDirection(new T.Vector3())
  const right=new T.Vector3(normal.z,0,-normal.x).normalize()
  const aim=center.addScaledVector(right,distance*half*426/layout.height)
  return {aim,look:aim,eye:aim.clone().addScaledVector(normal,distance)}
}
