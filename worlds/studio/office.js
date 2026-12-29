import * as T from '../../ui/node_modules/three/build/three.module.js'
import {parsePipe} from '../../ui/src/renderer-react/lib/world-design.ts'
import {surface} from './lighting.js'

// Pivot coordinates are in room space. Each group carries its own labels and camera targets.
const locations={
  executive:[0,0,0],library:[-6.36,0,-2.5],delivery:[-5.79,0,.56],
  board:[6.36,3.35,-3.24],salon:[5.94,0,3.81],table:[2.18,0,3.66],custom:[0,0,0],
}
const family={
  chat:'executive',work:'executive',files:'executive',coffee:'executive',mail:'executive',keys:'executive',bot:'executive',seat:'executive',
  tasks:'board',pending:'board',lounge:'salon',notes:'table',today:'table',history:'delivery',output:'delivery',sheet:'delivery',
  memory:'library',projects:'library',cloud:'delivery',machine:'delivery',custom:'custom'
}
function picture(parent,id,w,h,x,y,z,ratio=640){
  const canvas=document.createElement('canvas')
  canvas.width=ratio;canvas.height=Math.round(ratio*h/w)
  const ctx=canvas.getContext('2d')
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  const face=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}))
  face.name=id;face.position.set(x,y,z)
  parent.add(face)
  return {face,draw(fn){fn(ctx,canvas.width,canvas.height);map.needsUpdate=true}}
}
function piece(parent,id,c,x,y,z,w,h,d){
  const box=new T.Mesh(new T.BoxGeometry(w,h,d))
  box.name=id;box.position.set(x,y,z)
  box.material=surface(box,c)
  box.castShadow=box.receiveShadow=true
  parent.add(box)
  return box
}
function boxShadow(parent,x,z,w,d){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=128
  const ctx=canvas.getContext('2d')
  const g=ctx.createRadialGradient(64,64,1,64,64,64)
  g.addColorStop(0,'#000b');g.addColorStop(.65,'#0005');g.addColorStop(1,'#0000')
  ctx.fillStyle=g;ctx.fillRect(0,0,128,128)
  const sheet=new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false}))
  sheet.rotation.x=-Math.PI/2;sheet.position.set(x,.071,z);sheet.raycast=()=>{}
  parent.add(sheet)
}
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
export function office(scene,template){
  const {placement,finishes}=template
  const groups={}
  const items={}
  const orientation={}
  for(const id of Object.keys(locations)){
    const root=new T.Group(),item=new T.Group()
    groups[id]=root;items[id]=item
    scene.add(root);root.add(item)
    item.position.fromArray(locations[id]).negate()
  }
  function own(mesh,id){
    items[id].add(mesh)
    return mesh
  }
  const meshes=[]
  scene.traverse(o=>{if(o.isMesh&&!o.parent.isInstancedMesh)meshes.push(o)})
  const computer=new T.Group()
  computer.position.set(-4.044,0,.75)
  computer.scale.setScalar(.48)
  const towers=new T.Group()
  towers.position.set(-6.05,0,-.29);computer.add(towers)
  items.delivery.add(computer)
  for(const mesh of meshes){
    const id=mesh.name.split('_')[0]
    if(id==='bot'||id==='seat'||id==='sheet'||mesh.name==='output_paper')continue
    if(id==='cloud'){towers.add(mesh);continue}
    if(id==='plants'){
      const center=new T.Box3().setFromObject(mesh).getCenter(new T.Vector3())
      if(center.y>2.78&&center.x>5)towers.add(mesh)
      else if(center.y>4&&center.x< -5)own(mesh,'library')
      else if(center.z>2.1&&center.x< -6)mesh.visible=false
      continue
    }
    if(id==='light'&&mesh.geometry.boundingBox?.min.x>2&&mesh.geometry.boundingBox?.max.y<3.5)own(mesh,'executive')
    if(family[id])own(mesh,family[id])
  }
  // Walnut and brass joinery, paired project bays and a lower closed cabinet.
  const {walnut,brass,green}=finishes
  const desk=items.executive
  for(const k of [-1,1]){
    piece(desk,'chat',walnut,k*2.92,.762,.07,1.28,1.42,1.94)
    for(let j=0;j<3;j++){
      piece(desk,'history',green,k*2.92,.34+.424*j,1.052,1.19,.396,.047)
      piece(desk,'history',brass,k*2.92,.385+.424*j,1.091,.36,.036,.061)
    }
    piece(desk,'chat',brass,k*2.92,.098,0,1.31,.066,1.98)
  }
  piece(desk,'chat',brass,0,1.511,1.134,7.12,.022,.021)
  piece(desk,'chat',walnut,0,.93,-.76,5.96,.98,.087)
  const shelf=items.library
  piece(shelf,'memory',green,-6.36,.762,-1.934,2.87,1.45,.144)
  for(const k of [-1,1]){
    piece(shelf,'memory',walnut,-6.36+k*.71,.768,-1.85,1.38,1.385,.041)
    piece(shelf,'memory',brass,-6.36+k*.084,.81,-1.811,.022,.352,.044)
  }
  for(let i=0;i<3;i++){
    piece(shelf,'memory','fff09a',-6.36,3.918-i*.85,-2.063,2.682,.026,.037)
  }
  const books=[]
  for(let i=0;i<18;i++){
    const x=-6.36+(i%6-2.5)*.432,y=3.578-Math.floor(i/6)*.85
    const cover=piece(shelf,'memory','31685a',x,y,-2.272,.402,.646,.495)
    const label=picture(shelf,'memory',.402,.646,x,y,-2.02,192)
    for(const m of [cover,label.face])m.userData.projectIndex=i
    books.push({cover,label})
  }
  const station=items.delivery
  piece(station,'output',walnut,-4.8,1.485,.54,4.58,.124,1.73)
  piece(station,'output',brass,-4.8,1.452,1.41,4.58,.042,.027)
  piece(station,'output',green,-3.498,.75,.45,1.893,1.455,1.48)
  computer.position.set(-3.31,.056,.86)
  for(let j=0;j<5;j++)piece(station,'output',walnut,-4.28+j*.079,.744,1.229,.048,1.34,.081)
  const folio=new T.Group()
  station.add(folio)
  folio.position.set(-3.866,2.416,.823);folio.rotation.x=-.27
  piece(folio,'output',green,0,0,0,1.413,1.781,.087)
  piece(folio,'output',brass,0,.835,.046,1.317,.021,.032)
  const page=picture(folio,'output',1.267,1.608,0,0,.046)
  const print=picture(station,'output',.997,.692,-5.72,1.856,1.511)
  print.face.rotation.x=-Math.PI/2
  const stack=[]
  for(let j=0;j<5;j++)stack.push(piece(station,'output','fff4db',-5.72,1.798-j*.007,1.487-j*.018,1.026,.006,.778))
  boxShadow(station,-4.8,.45,6.84,3.12)
  boxShadow(shelf,-6.36,-2.45,4.91,2.59)
  boxShadow(items.salon,5.94,3.78,6.64,3.4)
  boxShadow(items.table,2.18,3.66,2.62,1.91)
  // Clear the camera-facing wall and leave the other three as the backdrop.
  const walls=[new T.Group(),new T.Group(),new T.Group(),new T.Group()]
  for(const wall of walls)scene.add(wall)
  for(const mesh of meshes){
    const id=mesh.name.split('_')[0]
    if(mesh.parent!==scene&&mesh.parent.name!=='Scene'&&mesh.parent.type!=='Group')continue
    if(!['decor','window','room','light'].includes(id)||mesh.parent===desk)continue
    const bounds=new T.Box3().setFromObject(mesh)
    const c=bounds.getCenter(new T.Vector3())
    if(id==='room'){walls[c.x<0?1:3].add(mesh);continue}
    if(id==='window'||(id==='decor'&&c.z< -3&&c.y>1)||(id==='light'&&c.z< -2.8)){
      walls[0].add(mesh)
    }
  }
  walls[0].position.z=-2.47
  for(const lamp of meshes){
    if(lamp.name.startsWith('light')&&lamp.parent!==desk&&lamp.parent!==walls[0])lamp.position.z-=1.46
  }
  // The rear entrance, credenza, brass inlay and foliage are visible from the desk.
  const rear=walls[2]
  for(const sign of [-1,1]){
    const wall=walls[sign<0?1:3]
    piece(wall,'decor','20483b',sign*8.51,3,-4.44,.24,8,3.36)
    for(let j=0;j<4;j++)piece(wall,'decor',walnut,sign*8.31,3,-3.68-.7*j,.14,8,.055)
    piece(wall,'decor',walnut,sign*8.16,.27,0,.095,.52,12.1)
    piece(wall,'decor',brass,sign*8.11,.54,0,.033,.017,12.1)
    for(let j=0;j<4;j++){
      const x=sign*(2.29+j*1.68)
      piece(rear,'decor','224238',x,3.45,5.96,1.675,7.22,.16)
      piece(rear,'decor',walnut,x-.815,3,5.83,.074,7,.096)
      piece(rear,'decor',brass,x-.789,3,5.772,.015,7,.009)
    }
    piece(rear,'projects',walnut,sign*.74,2.5,5.89,1.45,4.99,.16)
    piece(rear,'projects','25483f',sign*.74,2.64,5.78,1.22,4.23,.066)
    piece(rear,'projects',brass,sign*.142,2.45,5.69,.046,1.07,.087)
    piece(rear,'decor',walnut,sign*4.9,.69,5.35,4.72,1.34,.92)
    for(let i=-1;i<=1;i++){
      piece(rear,'history',green,sign*4.9+i*1.52,.709,4.876,1.489,1.15,.065)
      piece(rear,'history',brass,sign*4.9+i*1.52,.883,4.82,.38,.038,.073)
    }
    const painting=picture(rear,'decor',3.45,2.21,sign*4.96,3.49,5.704)
    painting.face.rotation.y=Math.PI
    piece(rear,'decor',brass,sign*4.96,3.49,5.768,3.61,2.37,.086)
    painting.draw((ctx,w,h)=>{
      ctx.fillStyle='#ede2c5';ctx.fillRect(0,0,w,h)
      ctx.fillStyle='#d69556';ctx.beginPath();ctx.arc(w*(sign>0?.31:.72),124,58,0,7);ctx.fill()
      for(let i=0;i<6;i++){
        ctx.fillStyle=['#afbd9d','#849e86','#628872','#3c6559','#1f453f','#143832'][i]
        ctx.beginPath();ctx.moveTo(0,h)
        for(let x=0;x<=w;x++)ctx.lineTo(x,161+i*47+49*Math.sin(.009*x+i+sign)+18*Math.sin(.027*x+sign*i)+4*Math.sin(x*.3))
        ctx.lineTo(w,h);ctx.fill()
      }
    })
  }
  piece(rear,'decor',walnut,0,5.95,5.92,3.02,1.95,.2)
  piece(rear,'decor',brass,0,5.16,5.791,3.08,.082,.068)
  for(let i=0;i<5;i++)piece(scene,'decor',i%2?'ad8264':'b18b64',0,-.1,-4.55-i*.55,22,.2,.546)
  const brief=picture(items.board,'tasks',2.735,2.165,6.36,3.35,-3.027)
  let briefKey
  const currentColors=new Map()
  let previous,booksKey,reportsKey
  function layout(design){
    if(previous===design)return
    if(previous?.pipe!==design.pipe)customParts(items.custom,design.pipe)
    for(const [id,root] of Object.entries(groups)){
      const change=design.layout[id]||{}
      const base=placement[id]
      root.position.fromArray(base.position)
      root.position.x+=change.x||0;root.position.z+=change.z||0
      root.rotation.y=T.MathUtils.degToRad((base.angle??0)+(change.angle??0))
      orientation[id]=root.rotation.y
      root.scale.setScalar((change.scale??1)*(base.scale??1))
      if(previous?.layout[id]?.color!==change.color||id==='custom'){
        if(id==='custom')currentColors.delete(id)
        if(!currentColors.has(id)){
          const list=[]
          root.traverse(o=>{
            if(o.isMesh&&o.material.isMeshStandardMaterial&&
              (id==='custom'||o.material.map||['20483b','31685a','477672','a38965','c8ab83'].includes(o.material.color.getHexString())))list.push([o,o.material.color.clone()])
          })
          currentColors.set(id,list)
        }
        for(const [mesh,base] of currentColors.get(id)){
          mesh.material.color.copy(base)
          if(change.color)mesh.material.color.lerp(new T.Color(change.color),.82)
        }
      }
    }
    scene.updateMatrixWorld()
    previous=design
  }
  function update(data){
    layout(data.design)
    const nextBrief=JSON.stringify([data.today,data.pending,data.active,data.resultCount])
    if(briefKey!==nextBrief){
      briefKey=nextBrief
      brief.draw((c,w,h)=>{
        c.fillStyle='#183d34';c.fillRect(0,0,w,h)
        c.fillStyle='#ebd69e';c.font='bold 36px system-ui';c.fillText('今日简报',35,65)
        c.fillStyle='#8ebba2';c.fillRect(36,92,w-72,2)
        const stats=[['新增会话',data.today],['运行中',data.active],['待处理',data.pending],['项目成果',data.resultCount]]
        stats.forEach(([title,count],i)=>{
          const x=44+(i%2)*290,y=164+Math.floor(i/2)*166
          c.fillStyle='#c1dac2';c.font='31px system-ui';c.fillText(title,x,y)
          c.fillStyle='#fff1cd';c.font='bold 68px system-ui';c.fillText(String(count),x,y+77)
        })
      })
    }
    const palette=finishes.books
    const names=JSON.stringify(data.names)
    if(names!==booksKey){
      booksKey=names
      books.forEach(({cover,label},i)=>{
        const title=data.names[i]
        cover.visible=label.face.visible=!!title
        if(!title)return
        label.draw((c,w,h)=>{
          c.fillStyle=palette[i%palette.length];c.fillRect(0,0,w,h)
          c.strokeStyle='#e3c17d';c.lineWidth=3;c.strokeRect(11,12,w-22,h-24)
          c.fillStyle='#f8d792';c.font='bold 23px system-ui';c.textAlign='center';c.fillText(String(i+1).padStart(2,'0'),w/2,46)
          c.font='bold 33px system-ui';c.fillStyle='#fff2d4'
          const text=Array.from(title)
          text.slice(0,6).forEach((v,j)=>c.fillText(j===5&&text.length>6?'…':v,w/2,94+j*35))
        })
      })
    }
    const key=JSON.stringify([data.reports,data.resultCount,data.loading,data.failures])
    if(reportsKey===key)return
    reportsKey=key
    const file=data.reports[0]
    page.draw((c,w,h)=>{
      c.fillStyle='#fff6dd';c.fillRect(0,0,w,h)
      c.fillStyle='#184b40';c.fillRect(0,0,w,131)
      c.fillStyle='#fff7df';c.font='bold 48px system-ui';c.fillText('项目成果    /    '+data.resultCount,42,83)
      c.fillStyle='#1d4236';c.font='bold 43px system-ui'
      if(!file)c.fillText(data.loading?'读取中':data.failures?'暂未读取':'暂无交付文件',42,260)
      data.reports.forEach((f,i)=>{
        c.fillStyle='#214d43';c.font='bold 38px system-ui';c.fillText(f.name.slice(0,20),42,223+181*i,556)
        c.font='32px system-ui';c.fillStyle='#786341';c.fillText(f.project.slice(0,21),42,275+181*i,556)
        c.fillStyle='#ccbd9d';c.fillRect(42,308+181*i,556,2)
      })
    })
    print.face.visible=!!file
    if(file)print.draw((c,w,h)=>{
      c.fillStyle='#fff9eb';c.fillRect(0,0,w,h)
      c.fillStyle='#25584e';c.fillRect(28,30,9,80)
      c.font='bold 40px system-ui';c.fillText(file.name,60,90,w-95)
      c.font='32px system-ui';c.fillText(file.project,60,161,w-100)
      for(let i=0;i<6;i++)c.fillRect(60,225+i*26,i===5?290:492,5)
    })
    stack.forEach((o,i)=>{o.visible=data.resultCount>i+1})
  }
  return {
    cutaway(cam){
      const {x,z}=cam.position
      walls[0].visible=z> -5.33
      groups.library.visible=z> -4.6 || groups.library.position.z> -2.5
      groups.board.visible=z> -5.1 || groups.board.position.z> -3.5
      for(const o of walls[0].children)if(o.name==='window_screen')o.visible=true
      walls[1].visible=x> -7.8
      walls[2].visible=z<4.72
      walls[3].visible=x<7.8
    },
    attach:own,update,print:print.face,
    parent:items.executive,
    shown(id){return groups[family[id]]?.visible!==false},
    point(id,position){
      const group=items[family[id]]
      return group?position.applyMatrix4(group.matrixWorld):position
    },
    angle(id){return orientation[family[id]]||0},
    scale(id){return groups[family[id]]?.scale.x||1}
  }
}
