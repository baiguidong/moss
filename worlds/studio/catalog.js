import * as T from '../../ui/node_modules/three/build/three.module.js'
import {GLTFLoader} from '../../ui/node_modules/three/examples/jsm/loaders/GLTFLoader.js'
const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
renderer.setSize(360,300)
const loader=new GLTFLoader()
async function render(){
  for(const [name,asset] of Object.entries(models)){
    const scene=new T.Scene()
    const cam=new T.PerspectiveCamera(32,1.2,.01,200)
    const {scene:group}=await loader.parseAsync(Uint8Array.from(atob(asset),c=>c.charCodeAt(0)).buffer,'')
    scene.background=new T.Color(0xe2eee8)
    const key=new T.DirectionalLight(0xfff1dd,2.1)
    key.position.set(3,7,5)
    scene.add(key,new T.HemisphereLight(0xffffff,0xc8b8a4,1.86),group)
    group.traverse(o=>{
      if(!o.isMesh)return
      if(o.name.startsWith('agents0sleep'))o.visible=false
      o.material=new T.MeshStandardMaterial({color:'#'+colors[o.name],side:T.DoubleSide})
    })
    if(name==='plants')group.children.slice(44).forEach(o=>group.remove(o))
    if(name==='light')group.children.splice(group.children.length/2)
    const box=new T.Box3().setFromObject(group),center=box.getCenter(new T.Vector3())
    const size=box.getSize(new T.Vector3())
    cam.position.set(.57,.54,1).normalize().multiplyScalar(Math.max(size.x*.86,size.y,size.z)*2.36).add(center)
    cam.lookAt(center)
    renderer.render(scene,cam)
    const tile=document.createElement('canvas')
    tile.width=360;tile.height=300
    const c=tile.getContext('2d')
    c.drawImage(renderer.domElement,0,0)
    c.fillStyle='#194534';c.font='bold 18px system-ui'
    c.fillText(name,14,282)
    document.body.append(tile)
  }
  document.title='done'
}
render()
