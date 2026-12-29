import {createHash} from 'node:crypto'
import config from './world.json'
import {gzipSync} from 'node:zlib'
import {chair} from './chair.mjs'
import {robot} from './moss.mjs'
import {planter} from './plants.mjs'
import {execFileSync} from 'node:child_process'
import {existsSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {localBob} from '../../ui/scripts/download-bob.mjs'
process.chdir(import.meta.dir)
mkdirSync('dist',{recursive:true})
let seed=17, group='room'
const rand=()=> (seed=seed*16807%2147483647)/2147483647
const lines=[], parts={}
const oak='c79f76', dark='665043', pine='526e66', ink='182730', gold='efbb68', paper='ffebc0', mint='85ffd5'
function part(shape,c,x,y,z,ops=''){
  const id=group+'_'+lines.length
  parts[id]=c
  lines.push(`${id} = ${shape} | move(${x},${-z},${y})${ops}`)
}
function b(c,x,y,z,w,h,d,r=.025){
  r=Math.min(r,w*.48,h*.48,d*.48)
  part(`box(${w},${d},${h})`,c,x,y,z,r?` | bevel(all,${r},${r>.06?5:1})`:'')
}
function ball(c,x,y,z,w,h=w,d=w,angle=0){
  part('sphere(1,segs=16)',c,x,y,z,` `)
  lines[lines.length-1]=lines.at(-1).replace('| move',`| scale(${w},${d},${h}) | rot(0,${angle},0) | move`)
}
function pot(x,y,z,s){
  const before=group
  group="plants"
  planter({part,ball},x,y,z,s)
  group=before
}
group='decor'
for(let i=0;i<27;i++)for(let j=-2;j<=2;j++)b(['b18b64','ad8264','bc936c','ad8761'][Math.floor(rand()*4)],j*6.8+(i%3-1)*2.21,-.1,i*.55-4,6.796,.2,.546,.009)
for(let i=-21;i<=39;i++)if(Math.abs(i)>6)b(i%2?'436f60':'477563',i*.7,3,-3.6,.7,12,.24)
group='window'
for(const x of [-8.1,-4.75,4.75,8.15]){
  b(dark,x,3.1,-3.44,.34,6.2,.32)
  b(oak,x,3.1,-3.23,.22,6.2,.11)
}
b(dark,0,6,-3.27,22,.42,.46)
b(oak,0,5.8,-3.21,20,.075,.63)
b(oak,0,1.33,-3.12,9.5,.135,.92)
b(dark,0,.2,-3.26,23,.36,.22)
b(dark,0,.69,-3.65,12,1.4,.3)
for(let x of [-4.6,-2.8,0,2.8,4.6])b('473c32',x,4,-3.46,.094,9,.24)
for(let y of [1.4,5.28])b(oak,0,y,-3.4,10,.15,.42)
for(let x of [-4.7,4.7,-8,8])b(oak,x,3,-3.3,.24,13,.4)
group='light'
for(let i=0;i<=24;i++){
  const x=i*.39-4.68,y=5.86-.59*Math.abs(Math.sin(i*Math.PI/12))
  if(i%2===0)ball('fff09a',x,y-.09,-3,.06)
  b(dark,x,y,-3,.41,.018,.019)
}
for(let x of [-3.55,3.55]){
  b(ink,x,6,-1,.03,3,.03)
  part('cone(.51,.16,.38)',pine,x,4.45,-1)
  ball('fff09a',x,4.25,-1,.38,.13,.38)
  part('torus(.50,.016)',gold,x,4.26,-1)
  b(gold,x,4.69,-1,.18,.14,.18)
}
group='decor'
for(let i=0;i<4;i++)b([pine,'e3ac63',pine,'a0b8ac'][i],0,.01+i*.012,1.65,8-i*.23,.022,3.8-i*.22,.005)
for(let i=-16;i<=16;i++)b('d5ae72',i*.21,.064,3.11,.11,.01,.1)
group='memory'
const {rows,columns,width,spacing}=config.shelf
if(!Number.isInteger(rows)||rows<1||rows>5||!Number.isInteger(columns)||columns<1||columns>16||width<2||width>3||spacing<.78||spacing>1)throw Error('Invalid shelf dimensions')
const top=.62+rows*spacing
b(dark,-6.36,top/2,-2.8,width+.06,top,.35)
for(let x of [-6.36-width/2,-6.36+width/2])b(oak,x,top/2,-2.5,.14,top+.14,1)
for(let i=0;i<=rows;i++){
  let y=.62+i*spacing
  b(oak,-6.36,y,-2.5,width,.11,1)
  if(i===rows)break
  for(let j=0;j<columns;j++){
    let h=.38+rand()*.32,x=-6.36+(j-(columns-1)/2)*(width-.25)/columns
    b([paper,'b7725d','469898',gold,'788656',ink][Math.floor(rand()*6)],x,y+.06+h/2,-2.38,(width-.25)/columns*.91,h,.59)
    b(gold,x,y+h-.037,-2.076,.171,.018,.01)
    b(paper,x,y+.19,-2.077,.16,.038,.01)
  }
}
pot(-6.95,top+.06,-2.45,.76)
pot(-5.82,top+.06,-2.45,.45)
group='history'
b(pine,-5.79,.76,.56,2.38,1.52,1.55,.1)
for(let x of [-6.36,-5.22])for(let y of [.32,.8,1.28]){
  b('477672',x,y,1.35,1.1,.445,.1)
  b(gold,x,y,1.43,.36,.12,.08)
  b(paper,x,y,1.48,.29,.065,.01)
}
group='output'
b(paper,-5.72,1.94,.52,1.72,.83,1.13,.12)
b(ink,-5.72,1.88,1.08,1.4,.26,.08)
b(ink,-5.72,2.36,.4,1.55,.09,.91)
b(mint,-5.15,2.14,1.09,.12,.06,.03)
b(ink,-5.72,2.51,.16,1.28,.55,.09)
b('f7fbf1',-5.72,2.62,.22,1.08,.68,.03)
b('667572',-5.72,1.76,1.41,1.28,.055,1)
for(let i=0;i<9;i++)b(ink,-6.25+i*.061,2.14,1.09,.025,.09,.02)
group='sheet'
b('fffafa',-5.72,1.82,1.46,1,.03,.8)
for(let j=0;j<5;j++)b(pine,-5.8,1.84,1.3+j*.1,.63,.01,.025)
group='tasks'
b(oak,6.36,3.35,-3.24,3,2.49,.22)
b('a38965',6.36,3.35,-3.1,2.78,2.26,.07)
for(let i=0;i<6;i++){
  let x=5.5+i%3*.84,y=i<3?3.83:2.91
  b([paper,'93dbba','e4a98d'][i%3],x,y,-3,.69,.75,.05)
  ball(dark,x,y+.32,-2.94,.052)
  for(let j=0;j<3;j++)b(oak,x,y+.1-j*.115,-2.96,.39-j*.05,.028,.02)
}
group='cloud'
b(ink,6.05,1.4,.29,2.08,2.8,1.66,.15)
for(let i=0;i<6;i++){
  let y=.37+i*.41
  b('35444a',6.05,y,1.12,1.88,.36,.12)
  for(let j=0;j<10;j++)b('111824',5.34+j*.084,y,1.19,.04,.22,.02)
  for(let j=0;j<3;j++)b(j===2?gold:mint,6.36+j*.15,y,1.2,.08,.08,.03)
}
pot(6.05,2.81,.15,.59)
group='chat'
for(let x of [-3,3]){
  b(dark,x,.79,0,.28,1.58,1.91)
  pot(x*1.38,0,-2.45,1.21)
}
b('45675f',0,1.7,.265,3.66,.018,1.71)
b(dark,0,1.431,0,7.24,.07,2.19,.017)
for(const k of [-1,1]){
  b(gold,k*3.02,.12,0,.33,.138,1.96)
  if(k===1)for(let j=-2;j<=2;j++)b(dark,2.18+.145*j,1.82,-.665,.132,.25,.28)
}
b(oak,0,1.57,0,7.3,.24,2.26,.08)
b(dark,0,1.37,0,6,.21,1)
group='chat'
b(ink,0,1.78,-.52,1.12,.15,.55)
b(ink,0,2,-.55,.26,.6,.23)
b(ink,0,2.82,-.55,3.32,1.79,.22,.105)
// Brass reading light and cup
group='light'
part('cyl(.33,.07)',pine,3,1.73,-.46)
part('cyl(.047,1.13)',gold,3,2.29,-.46)
part('cone(.48,.27,.53)','e8d5a1',3,2.93,-.46)
ball('fff09a',3,2.64,-.46,.19,.12,.19)
group='coffee'
part('pipe(.173,.146,.34)','f8f1dc',2.24,1.87,.52)
part('cyl(.145,.02)','663421',2.24,1.99,.52)
part('torus(.092,.023) | rot(90,0,0)','f8f1dc',2.44,1.88,.52)
group='work'
b(ink,-2.38,1.764,-.47,.59,.093,.48)
b(ink,-2.38,1.88,-.47,.094,.31,.115)
b(ink,-2.38,2.48,-.47,1.17,1.56,.18,.08)
group='files'
b('ece0b9',-2.67,1.727,.58,1.14,.051,.913)
b('678677',-2.57,1.776,.58,1.18,.041,.857)
b('ad6545',-2.57,1.855,.67,.98,.12,.64)
b(gold,-2.28,1.927,.67,.065,.02,.64)
// Reading corner and return wall
group='room'
b('436f60',-8.3,3,1,.3,9,9.5)
for(let z=-3;z<6;z+=.72)b(dark,-8.1,3,z,.14,8,.07)
for(let z of [2.9,5.4])pot(-7.52,0,z,1.12)
b('436f60',8.62,3,1,.28,10,9.5)
for(let z=-3;z<6;z+=.72)b(dark,8.47,3,z,.12,8,.052)
group='lounge'
for(let x of [4.5,5.94,7.38]){
  b('45655f',x,.36,3.81,1.44,.46,1.8,.12)
  b('71948e',x,.77,3.97,1.426,.42,1.49,.17)
  b('a1b9a6',x,.76,4.716,1.2,.018,.012)
  for(const k of [-.5,.5])part('cyl(.068,.2)',dark,x+k,.1,4.44)
  for(const u of [-.29,.29])ball('355952',x+u,1.614,3.32,.043)
  b('527772',x,1.13,3.05,1.44,1.6,.52,.18)
}
for(let x of [3.79,8.11])b('45655f',x,.82,3.82,.42,1.21,1.92,.19)
b('edbf61',4.49,1.34,3.54,.94,.92,.42,.17)
b('c1cba6',7.41,1.35,3.56,1.03,.88,.45,.19)
for(let i=0;i<8;i++){
  b(i%3?'c9784e':'f1c994',5.22+.068*i,1.002,4,.07,.043,1.41)
  b(i%3?'c9784e':'f1c994',5.22+.068*i,.78,4.721,.07,.47,.054)
  b('dfc39e',5.22+.068*i,.485,4.723,.021,.148,.02)
}
group='notes'
part('cyl(1.06,.13)',oak,2.18,.76,3.66)
part('cyl(.32,.72)',dark,2.18,.36,3.66)
b('fff2ca',2.18,.86,3.66,1.26,.065,.83)
b(dark,2.18,.91,3.66,.034,.03,.84)
b(gold,2.52,.94,3.66,.063,.055,.73)
for(let j=0;j<5;j++)b('948170',1.91,.901,3.41+j*.12,.39,.008,.018)
group='work'
// Seat, keyboard and display share the same centerline.
b(ink,0,1.735,.84,1.68,.09,.54)
group="keys"
for(let i=0;i<13;i++)for(let j=0;j<4;j++)b(i===12?gold:paper,(i-6)*.125,1.813,.66+j*.12,.108,.074,.105)
group='work'
ball(paper,1.16,1.755,.76,.12,.09,.17)
chair({b,part,ball,set:key=>{group='seat'+key}})
robot({part,b,ball,set:key=>{group='agents0'+key}})
const bob=process.env.BOB||process.env.MOSS_BOB_PATH||await localBob()
const components=Object.groupBy(lines,line=>line.split('_')[0].replace(/^agents.*/,'moss').replace(/^seat.*/,'seat'))
const engine=createHash('sha256').update(readFileSync(bob)).digest('hex')
function build(name,script){
  const source=script.join('\n')+'\n'
  const hash=createHash('sha256').update(engine).update(source).digest('hex')
  const checkpoint=name+'.sha256'
  writeFileSync(name+'.pipe',source)
  if(existsSync(name+'.glb')&&existsSync(checkpoint)&&readFileSync(checkpoint,'utf8')===hash)return
  console.log('Bob',name)
  execFileSync(bob,['eval',name+'.pipe','-q','--scene','--out',name+'.glb'],{stdio:'inherit'})
  writeFileSync(checkpoint,hash)
}
mkdirSync('dist/components',{recursive:true})
for(const [key,script] of Object.entries(components))build('dist/components/'+key,script)
if(process.argv.includes('--parts')){
  const bundle=await Bun.build({entrypoints:['./catalog.js']})
  const models=Object.fromEntries(Object.keys(components).map(id=>[id,readFileSync('dist/components/'+id+'.glb').toString('base64')]))
  writeFileSync('dist/catalog.html','<body style="margin:0"><script>const models='+JSON.stringify(models)+',colors='+JSON.stringify(parts)+';'+await bundle.outputs[0].text()+'</script>')
  process.exit(0)
}
build('dist/studio',Object.values(components).flat())
if(process.argv.includes('--publish')){
  const model=gzipSync(readFileSync('dist/studio.glb'),{level:9}).toString('base64')
  writeFileSync('studio.asset.json',JSON.stringify({model,colors:parts}))
}
const result=await Bun.build({entrypoints:['./main.js'],minify:true})
if(!result.success)throw result.logs
const model=readFileSync('dist/studio.glb').toString('base64')
const js=(await result.outputs[0].text()).replaceAll('</script','<\\/script')
writeFileSync('dist/Moss World.html',readFileSync('index.html','utf8')+'<script>const colors='+JSON.stringify(parts)+',asset="'+model+'";\n'+js+'</script>')
