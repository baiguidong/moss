import {chromium} from '../../ui/node_modules/playwright/index.mjs'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'

process.chdir(import.meta.dirname)
mkdirSync('dist',{recursive:true})
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  const p=await browser.newPage({viewport:{width:1100,height:700}})
  const errors=[]
  p.on('pageerror',error=>errors.push(error.message))
  p.setDefaultTimeout(30000)
  const click=name=>p.getByTitle(name,{exact:true}).click()
  const text=name=>p.getByText(name,{exact:true}).click()
  const loaded=()=>p.waitForSelector('.world-stage canvas')
  const photo=async name=>{
    await loaded()
    await p.waitForTimeout(1200)
    await p.screenshot({path:'dist/office-'+name+'.png'})
  }
  // Sample the WebGL canvas without DOM overlays. The top middle is entirely outside the moving robot.
  const pixels=async()=>p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>{
    const source=document.querySelector('canvas')
    const c=document.createElement('canvas')
    c.width=480;c.height=300
    const ctx=c.getContext('2d')
    ctx.drawImage(source,0,0,c.width,c.height)
    const sample=(x,y,w,h)=>{
      const pixels=ctx.getImageData(x,y,w,h).data
      let sum=0
      for(let i=0;i<pixels.length;i+=4)sum+=pixels[i]+pixels[i+1]+pixels[i+2]
      return sum/(w*h*3)
    }
    resolve({window:sample(188,53,110,35),room:sample(0,0,480,300)})
  })))
  await p.goto('http://127.0.0.1:5273/tests/fixtures/moss-world.html?testTemplates=1')
  await loaded()
  await click('更多物件')
  await click('昼夜切换')
  await click('雨天')
  await click('调节灯光')
  await text('熄灯')
  await p.waitForTimeout(550)
  const dark=await pixels()
  await text('明亮')
  await photo('rain-night')
  const bright=await pixels()
  console.log('canvas',dark,bright)
  assert(bright.room>dark.room+1)
  assert.notEqual(bright.window,dark.window)
  const slider=p.getByLabel('灯光亮度')
  await slider.press('ArrowLeft')
  assert.equal(await slider.inputValue(),'99')
  await p.keyboard.press('Escape')
  await click('更多物件')
  await photo('window')
  assert.equal(await p.getByTitle('雨天').getAttribute('aria-pressed'),'true')
  await text('返回房间')
  await click('布置房间')
  const template=p.getByLabel('房间模板')
  const x=p.locator('.world-editor input[type=range]').first()
  await x.press('ArrowRight')
  await template.selectOption('test-room')
  await loaded()
  assert.equal(await x.inputValue(),'0')
  await x.press('ArrowLeft')
  await template.selectOption('forest-studio')
  assert.equal(await x.inputValue(),'0.05')
  await template.selectOption('test-room')
  assert.equal(await x.inputValue(),'-0.05')
  await loaded()
  await text('保存')
  await p.reload()
  await loaded()
  assert.equal(await p.locator('.moss-world').getAttribute('data-template'),'test-room')
  await click('布置房间')
  assert.equal(await x.inputValue(),'-0.05')
  await template.selectOption('forest-studio')
  assert.equal(await x.inputValue(),'0') // Saving the other template doesn't publish this trial.
  await click('取消试摆')
  await loaded()
  await click('更多物件')
  assert.equal(await p.locator('.moss-world').getAttribute('data-template'),'test-room')
  assert.equal(await p.getByTitle('雨天').getAttribute('aria-pressed'),'true')
  assert.equal(await p.getByTitle('昼夜切换').getAttribute('aria-pressed'),'true')
  await click('调节灯光')
  assert.equal(await slider.inputValue(),'99')
  await p.setViewportSize({width:390,height:844})
  await photo('light-mobile')
  assert.deepEqual(errors,[])
  console.log('PASS rain, dimmer, template isolation, reload and cancel')
}finally{await browser.close()}
