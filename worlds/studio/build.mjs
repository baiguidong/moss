import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'
import {lines,parts} from './studio-source.mjs'
import {execFileSync} from 'node:child_process'
import {existsSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {localBob} from '../../ui/scripts/download-bob.mjs'
process.chdir(import.meta.dir)
mkdirSync('dist',{recursive:true})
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
