import {chromium} from '../../ui/node_modules/playwright/index.mjs'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {readFrame} from './verify-frame.mjs'

process.chdir(import.meta.dirname)
mkdirSync('dist',{recursive:true})
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  const p=await browser.newPage({viewport:{width:1440,height:850}})
  const errors=[]
  p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
  p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log(m.text().slice(0,400))}})
  p.setDefaultTimeout(35000)
  const loaded=()=>p.waitForSelector('.world-stage canvas')
  const shot=async label=>{
    await loaded()
    await p.waitForTimeout(1400)
    await p.screenshot({path:'dist/skyline-'+label+'.png'})
    console.log(label)
  }
  async function moving(){
    const {colors,hash}=await readFrame(p)
    console.log('canvas',colors)
    assert(colors>500)
    await p.waitForTimeout(400)
    assert.notEqual(hash,(await readFrame(p)).hash)
  }
  const dock=name=>p.locator('.world-dock').getByTitle(name,{exact:true}).click()
  const text=name=>p.getByText(name,{exact:true}).click()
  const title=name=>p.getByTitle(name,{exact:true}).click()
  await p.goto((process.env.WORLD_TEST_URL || 'http://127.0.0.1:5273/tests/fixtures/moss-world.html') + '?template=skyline')
  await shot('day')
  await moving()
  await dock('大屏')
  await shot('dashboard')
  const box=await p.locator('canvas').boundingBox()
  // All rooms on the left of the wall screen, then saved rooms on its right.
  for(const [x,id,count] of [[.18,'rooms',5],[.82,'output',3]]){
    const mounts=await p.evaluateHandle(()=>{
      const nodes=[]
      const observer=new MutationObserver(records=>{
        for(const record of records)for(const node of record.addedNodes){
          if(node.matches?.('.world-detail'))nodes.push(node)
        }
      })
      observer.observe(document.querySelector('.moss-world'),{childList:true})
      return {nodes,observer}
    })
    await p.mouse.click(box.x+x*box.width,box.y+box.height*.49)
    await p.waitForSelector('[data-station='+id+'] .world-entry')
    assert.equal(await p.locator('.world-entry').count(),count)
    await shot(id)
    assert.equal(await mounts.evaluate(({nodes,observer})=>{observer.disconnect();return nodes.length}),1,'panel should open only once')
    await mounts.dispose()
    await text('返回大屏')
    await p.waitForTimeout(1350)
  }
  await text('返回房间')
  await p.selectOption('#phase','waiting')
  await title('更多物件')
  await title('昼夜切换')
  await title('雨天')
  await shot('night')
  await title('昼夜切换')
  await title('雨天')
  await p.selectOption('#phase','working')
  await title('右转 90°')
  await shot('lounge')
  await title('左转 90°')
  await title('左转 90°')
  await shot('city')
  await title('正面视角')
  await text('返回房间')
  await p.setViewportSize({width:390,height:844})
  await shot('portrait')
  await moving()
  await dock('大屏')
  await shot('mobile-screen')
  await p.locator('.world-dashboard-links').getByText('我的房间',{exact:false}).click()
  await p.waitForSelector('[data-station=output] .world-entry')
  await text('返回大屏')
  await text('返回房间')
  await text('档案区')
  await shot('mobile-archive')
  const select=p.getByLabel('切换房间')
  for(const id of ['forest-studio','skyline']){
    await select.selectOption(id)
    await p.waitForSelector('[data-template='+id+'] .world-stage canvas')
    await p.waitForTimeout(900)
    assert.equal(await p.locator('.world-stage canvas').count(),1)
    assert((await readFrame(p)).colors>500)
  }
  assert.deepEqual(errors,[])
  console.log('PASS Skyline dashboard, live state, mobile and template switching')
}finally{await browser.close()}
