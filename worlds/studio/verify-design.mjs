import { chromium } from '../../ui/node_modules/playwright/index.mjs'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { readFrame } from './verify-frame.mjs'

process.chdir(import.meta.dirname)
mkdirSync('dist',{recursive:true})
const url=process.env.WORLD_TEST_URL||'http://127.0.0.1:5273/tests/fixtures/moss-world.html'
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  for(const template of ['forest-studio','skyline']){
    const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'})
    page.setDefaultTimeout(45000)
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    await page.goto(url+'?template='+template)
    const room=page.getByLabel('切换房间',{exact:true})
    await page.waitForSelector('[data-template="'+template+'"] canvas')
    const shot=async name=>{
      const {colors}=await readFrame(page,180,120)
      assert(colors>500,'non-blank scene')
      await page.screenshot({path:'dist/agent-'+template+'-'+name+'.jpg',quality:90})
      console.log(template,name,colors)
    }
    const design=async()=>{
      await page.getByTitle('在会话中设计').click()
      const context=await page.evaluate(()=>window.designContext)
      assert(context.geometry.length>20)
      assert(!Object.hasOwn(context,'projectId'))
      assert.equal(await page.locator('.world-editor,.world-room-manager,[title=保存],[title=删除房间],textarea').count(),0)
      return context
    }
    assert.equal(await room.locator('optgroup[label=内置模板] option').count(),2)
    assert.equal(await room.locator('optgroup[label=我的房间] option').count(),3)
    await shot('home')
    assert.equal((await design()).roomId,template)
    await page.getByLabel('聚焦物件').selectOption('salon')
    await shot('inspect')
    const beforeZoom=await readFrame(page)
    await page.getByTitle('放大',{exact:true}).click()
    assert.notEqual((await readFrame(page)).hash,beforeZoom.hash,'zoom wakes a paused scene')
    assert.equal((await design()).focused,'salon')
    await page.keyboard.press('Escape')
    const front=await readFrame(page)
    await page.getByTitle('更多物件').click()
    await page.getByTitle('右转 90°').click()
    assert.notEqual((await readFrame(page)).hash,front.hash,'rotation wakes a paused scene')
    await page.getByTitle('正面视角').click()
    assert.equal((await readFrame(page)).hash,front.hash,'reset returns to the same front view')
    await page.getByText('返回房间').click()
    await room.selectOption('saved')
    await page.waitForSelector('[data-template=forest-studio] canvas')
    await page.getByLabel('聚焦物件').selectOption('custom')
    const attached=await design()
    assert.equal(attached.version,2)
    assert.equal(attached.roomId,'saved')
    assert.equal(attached.focused,'custom')
    await page.evaluate(()=>{
      window.library.rooms[0].name='会话中的修改'
      window.library.rooms[0].design.name='新摆件'
      window.library.rooms[0].version++
      window.notifyLibrary()
    })
    await page.locator('.world-orbit .world-picker span').filter({hasText:'新摆件'}).waitFor()
    assert.equal((await design()).version,3)
    await page.evaluate(()=>{
      const room=window.library.rooms[0]
      room.design={layout:{},pipe:''}
      room.version++
      window.notifyLibrary()
    })
    await page.locator('.world-template span').filter({hasText:'会话中的修改'}).waitFor()
    assert.equal(await page.locator('.world-orbit').count(),0)
    await page.setViewportSize({width:320,height:700})
    await page.evaluate(()=>document.documentElement.dataset.theme='dark')
    await room.selectOption('saved-long')
    await shot('long')
    assert(await page.locator('.world-tools .world-toolbar').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
    await room.selectOption(template)
    await page.waitForSelector('[data-template="'+template+'"] canvas')
    await page.setViewportSize({width:390,height:844})
    await shot('mobile')
    await page.getByLabel('聚焦物件').selectOption('library')
    await shot('mobile-focus')
    assert(await page.locator('.world-orbit').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
    assert.deepEqual(errors,[])
    await page.close()
  }
  console.log('PASS two built-ins, read-only rooms, context, sync, narrow viewport and rendering')
}finally{await browser.close()}
