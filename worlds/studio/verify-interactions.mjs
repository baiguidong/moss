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
  await page.goto((process.env.WORLD_TEST_URL || 'http://127.0.0.1:5273/tests/fixtures/moss-world.html') + '?template=skyline')
  await page.waitForSelector('canvas')
  await phase('waiting')
  await shot('home')
  let inspected=false
  for(const [x,y] of [[350,284],[1122,675],[693,73],[457,676],[54,321],[80,547],[1320,270]]){
    await click(x,y,'')
    if(await page.locator('.world-orbit').count()){
      assert(await page.getByLabel('聚焦物件').inputValue())
      inspected=true
      await press('[title=回到全景]')
      await wait()
    }
  }
  assert(inspected,'click directly on furniture to inspect it')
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
  await click(568,668,'files')
  await page.waitForSelector('[data-station=files] .world-entry')
  assert.equal(await page.locator('[data-station=files] .world-entry').count(),6)
  await back()
  await click(616,540,'')
  for(const name of ['会话','待处理'])assert(await page.getByTitle(name,{exact:true}).isDisabled())
  await press('.world-dock [title=大屏]')
  await wait()
  await click(217,556,'files')
  await back()
  assert.equal(await focus(),'dashboard')
  await shot('empty')
  await back()
  await page.getByLabel('聚焦物件').selectOption('salon')
  await shot('sofa')
  await page.setViewportSize({width:390,height:844})
  await press('[title=在会话中设计]')
  assert.equal(await page.evaluate(()=>window.designContext.focused),'salon')
  assert.equal(await page.evaluate(()=>window.designContext.roomId),'skyline')
  assert.equal(await page.locator('.world-editor').count(),0)
  await shot('mobile')
  assert.deepEqual(errors,[])
  console.log('PASS hit targets, empty state, monitor poses, focus and narrow viewer')
}finally{await browser.close()}
