import {chromium} from '../../ui/node_modules/playwright/index.mjs'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'

process.chdir(import.meta.dirname)
mkdirSync('dist',{recursive:true})
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({viewport:{width:1440,height:810},reducedMotion:'reduce'})
  const cdp=await page.context().newCDPSession(page)
  const errors=[]
  page.on('pageerror',error=>{errors.push(error.message);console.error(error.message)})
  const wait=async()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
  const focus=()=>page.locator('.moss-world').getAttribute('data-focus')
  const shot=async name=>{
    await wait()
    const {data}=await cdp.send('Page.captureScreenshot',{format:'jpeg',quality:90})
    writeFileSync('dist/interaction-'+name+'.jpg',Buffer.from(data,'base64'))
    console.log(name,await focus())
  }
  const press=selector=>page.locator(selector).evaluate(el=>el.click())
  const phase=async value=>{
    await page.evaluate(value=>window.render(value),value)
    await wait()
  }
  const click=async(x,y,id)=>{
    await page.mouse.click(x,y)
    await wait()
    assert.equal(await focus(),id,'at '+x+','+y)
  }
  const back=async()=>{
    await press('.world-tools .world-toolbar button:first-child')
    await wait()
  }
  await page.goto('http://127.0.0.1:5273/tests/fixtures/moss-world.html?template=skyline')
  await page.waitForSelector('canvas')
  await phase('waiting')
  await shot('home')
  for(const [x,y] of [[350,284],[1122,675],[693,73],[457,676],[54,321],[80,547],[1320,270]])
    await click(x,y,'')
  for(const activity of ['waiting','working','done']){
    await phase(activity)
    await click(616,540,'chat')
    await shot(activity)
    await back()
  }
  await phase('working')
  await press('.world-dock [title=更多物件]')
  await page.locator('.world-entry').filter({hasText:'运行中'}).evaluate(el=>el.click())
  await shot('work')
  await back()
  await phase('empty')
  await click(568,668,'')
  await click(616,540,'')
  for(const name of ['会话','项目','待处理'])assert(await page.getByTitle(name,{exact:true}).isDisabled())
  await press('.world-dock [title=大屏]')
  await wait()
  await click(217,556,'dashboard')
  await shot('empty')
  await back()
  await press('[title=布置房间]')
  const generate=async(request,reply)=>{
    if(reply)await page.evaluate(value=>{
      window.agentDesktop.send=async({sessionId})=>{
        window.updateRoom(sessionId,{...value,id:value.target||'item-orb'})
        return {ok:true,assistantText:'已完成'}
      }
    },reply)
    await page.getByLabel('空间设计需求').fill(request)
    await press('.world-editor fieldset .design-action')
    await page.waitForSelector('.world-editor :is([role=status],[role=alert])')
    assert.deepEqual(await page.locator('.world-editor [role=alert]').allInnerTexts(),[])
  }
  await generate('新增一个雕塑')
  await generate('再加个球',{op:'add',name:'球',pipe:'orb=sphere(.38)|move(0,0,.38)|mat(color=(1,.2,.1))',transform:{support:'floor',x:5.55,z:2.4}})
  const id=await page.getByLabel('家具').inputValue()
  assert.match(id,/^item-/)
  await generate('只改球的颜色',{op:'edit',target:id,transform:{color:'#3089ff'}})
  await shot('edit')
  await press('[title=移除物件]')
  assert.equal(await page.getByLabel('家具').locator('option[value="'+id+'"]').count(),0)
  await press('[title=撤销]')
  await press('.world-editor>div:last-child .design-action')
  await page.reload()
  await page.waitForSelector('canvas')
  await shot('reload')
  await page.setViewportSize({width:390,height:844})
  await press('[title=布置房间]')
  await page.getByLabel('家具').selectOption(id)
  assert.equal(await page.getByLabel('主色').inputValue(),'#3089ff')
  assert.equal(await page.getByLabel('家具').locator('option[value=custom]').count(),1)
  const panel=await page.locator('.world-editor').boundingBox()
  const reset=await page.locator('.world-orbit').boundingBox()
  assert(reset.y+reset.height<panel.y)
  await shot('mobile')
  assert.deepEqual(errors,[])
  console.log('PASS hit targets, empty state, monitor poses, add/edit/remove/undo, reload and narrow editor')
}finally{await browser.close()}
