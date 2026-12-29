import * as T from '../../ui/node_modules/three/build/three.module.js'

function texture(size,draw){
  const tile=document.createElement('canvas')
  tile.width=tile.height=size
  draw(tile.getContext('2d'),size)
  const map=new T.CanvasTexture(tile)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.anisotropy=4
  return map
}
let seed=16
function noise(){return (seed=seed*16807%2147483647)/2147483647}
const timber=texture(512,(c,n)=>{
  const bitmap=c.createImageData(n,n)
  for(let i=0;i<n*n;i++){
    const x=i%n,y=i/n|0
    const vein=y+5*Math.sin(.01227*x+y*.045)+1.6*Math.sin(x*.02454+y*.037)+noise()
    const grain=222+13*Math.sin(vein*.85)+11*Math.sin(vein*.15)+15*noise()-23*Math.pow(Math.cos(vein*1.63),12)
    bitmap.data.set([grain,grain,grain,255],i*4)
  }
  c.putImageData(bitmap,0,0)
})
const fabric=texture(256,(c,n)=>{
  c.fillStyle='#d9d9d9';c.fillRect(0,0,n,n)
  for(let i=0;i<n;i+=3){
    c.fillStyle='#ffffff8f';c.fillRect(i,0,1,n)
    c.fillStyle='#33333342';c.fillRect(0,i,n,1)
  }
})
const wood=new Set('b18b64 ad8264 bc936c ad8761 c79f76 665043 473c32'.split(' '))
const cloth=new Set('a0b8ac 45655f 71948e 527772 c1cba6 edbf61 407b68 739885 26564e 45675f c9784e'.split(' '))
export function surface(o,hex){
  const m=new T.MeshStandardMaterial({color:'#'+hex,roughness:.68})
  if(o.name.startsWith('plants'))m.side=T.DoubleSide
  if(wood.has(hex)||cloth.has(hex)){
    const g=o.geometry
    const p=g.attributes.position,n=g.attributes.normal
    const uv=[]
    const tile=wood.has(hex)?2.63:.55
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
      if(Math.abs(n.getY(i))>.6)uv.push(x/tile,z/tile)
      else uv.push((Math.abs(n.getX(i))>.6?z:x)/tile,y/tile)
    }
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    m.map=wood.has(hex)?timber:fabric
    m.bumpMap=m.map
    m.bumpScale=.008
    m.roughness=wood.has(hex)?.46:.93
  }
  if(['c1884a','cf9351','efbb68'].includes(hex)){
    m.metalness=.35;m.roughness=.33
  }
  if(['f6efdc','0b2026','182730'].includes(hex))m.roughness=.27
  if(['85ffd5','fff09a'].includes(hex))m.emissive.set('#'+hex)
  return m
}
const soft=texture(128,(c,n)=>{
  const g=c.createRadialGradient(64,64,1,64,64,64)
  g.addColorStop(0,'#ffffff');g.addColorStop(.45,'#ffffff8a');g.addColorStop(1,'#ffffff00')
  c.fillStyle=g;c.fillRect(0,0,n,n)
})
export function grounding(scene,office=false){
  function spot(x,y,z,w,d,opacity){
    const mesh=new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({map:soft,transparent:true,depthWrite:false,color:0x1d110c,opacity}))
    mesh.rotation.x=-Math.PI/2
    mesh.position.set(x,y,z)
    mesh.raycast=()=>{}
    scene.add(mesh)
    return mesh
  }
  for(const [x,z,w,d] of office?[[-4.14,-2.45,2.2,1.8],[4.14,-2.45,2.2,1.8]]:[[-6.3,-2.55,5,3.4],[-5.8,.5,4.3,3.18],[6,.29,4.4,3.8],[5.98,3.9,7.35,3.45],[-7.5,2.9,1.84,1.5],[-7.5,5.4,1.9,1.55],[-4.14,-2.45,2.2,1.8],[4.14,-2.45,2.2,1.8]])spot(x,.007,z,w,d,.8)
  for(const [x,z,w,d] of office?[[0,0,8,3.1],[3,0,1.8,3],[-3,0,1.8,3]]:[[0,0,8,3.1],[3,0,1.3,3],[-3,0,1.3,3],[2.18,3.66,2.4,1.68]])spot(x,.069,z,w,d,.62)
  for(const x of [-2.38,0,3,2.25,-2.57])spot(x,1.712,x>2&&x<3||x<-2.4?.55:-.46,x===0?3.65:1.6,1.28,.54)
  for(const x of [-6.32,-5.2,6.36]){
    const o=spot(x,2,-3.45,4.4,6.4,.47)
    o.rotation.x=0
  }
  return spot(0,.077,1.55,3,2.2,.65)
}
// The plane is behind the window frame. Keep the drops in that gap, in room space.
export function rainfall(windowPlane){
  const positions=new Float32Array(560*6)
  const drops=[]
  for(let i=0;i<positions.length;i+=6){
    const depth=Math.random()
    const x=Math.random()*10-5
    positions[i]=x;positions[i+3]=x-.022-.025*depth
    positions[i+2]=positions[i+5]=.1+depth*.89
    drops.push({i,offset:Math.random()*9.2,speed:3.4+depth*2.8,length:.09+.13*depth})
  }
  const geo=new T.BufferGeometry()
  const points=new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage)
  geo.setAttribute('position',points)
  const rain=new T.LineSegments(geo,new T.LineBasicMaterial({
    color:0xd5f5ff,transparent:true,opacity:.48,depthWrite:false,
  }))
  rain.raycast=()=>{}
  rain.frustumCulled=false
  rain.visible=false
  windowPlane.add(rain)
  function frame(time){
    for(const {i,offset,speed,length} of drops){
      positions[i+1]=6-(offset+speed*time)%9.2
      positions[i+4]=positions[i+1]-length
    }
    points.needsUpdate=true
  }
  return {rain,frame}
}

export function view(c,h,night,raining=false){
  seed=4
  const g=c.createLinearGradient(0,70,0,392)
  const sky=night?(raining?['#0c2031','#334d65','#516879']:['#0f1f36','#47617d','#657a91'])
    :(raining?['#607f85','#b5ccca','#d3dfd6']:['#7ab6ac','#f9edbd','#efda95'])
  g.addColorStop(0,sky[0])
  g.addColorStop(.8,sky[1])
  g.addColorStop(1,sky[2])
  c.fillStyle=g;c.fillRect(0,0,1024,h)
  if(!raining){
    if(night)for(let i=0;i<430;i++){c.fillStyle='#ffffffbd';c.fillRect(noise()*1024,noise()*330,1,1)}
    c.shadowColor='#fff6c6';c.shadowBlur=26
    c.fillStyle='#fff9db';c.beginPath();c.arc(571,225,26,0,7);c.fill()
    c.shadowBlur=0
  }
  const layers=night?['#304663','#223952','#102b3c','#0b242d','#081a24']:['#a7c3ae','#8db49c','#63a18b','#387965','#1c514a']
  layers.forEach((color,j)=>{
    c.fillStyle=color
    for(let x=0;x<1024;x++){
      const y=277+j*48+27*Math.sin(j*7+x*.019)+8*Math.cos(x*.058+j)+3*noise()
      c.fillRect(x,y,2,h)
      if(!j||noise()>.24)continue
      const size=(10+noise()*21)*j*(.64+Math.abs(x-512)/199)
      c.fillRect(x,y-size,1.55,size+5)
      for(let k=0;k<42;k++){
        const t=k/42,r=(.019+t*.16)*size*(.45+.55*noise())
        const yy=y-size+t*size
        c.beginPath();c.moveTo(x,yy-3)
        c.lineTo(x-r,yy+r*.65);c.lineTo(x,yy+4);c.lineTo(x+r*noise(),yy+r*.4);c.fill()
      }
    }
  })
  if(raining){c.fillStyle=night?'#22394833':'#47687255';c.fillRect(0,0,1024,h)}
}
