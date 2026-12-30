import {chromium} from '../../ui/node_modules/playwright/index.mjs'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
process.chdir(import.meta.dirname)
mkdirSync('dist',{recursive:true})
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  const p=await browser.newPage({viewport:{width:1280,height:800}})
  const errors=[]
  const watch=page=>{
    page.on('pageerror',e=>{console.log(e.message);errors.push(e.message)})
    page.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,210));console.log(errors.at(-1))}})
    page.setDefaultTimeout(30000)
  }
  watch(p)
  await p.goto('http://127.0.0.1:5273/tests/fixtures/moss-world.html')
  const shot=async(name,page=p)=>{
    await page.waitForSelector('canvas')
    await page.waitForTimeout(1500)
    await page.screenshot({path:'dist/office-'+name+'.png'})
    console.log(name)
  }
  const dock=async name=>{
    if(name==='成果'){
      await p.getByTitle('更多物件').click()
      return p.locator('.world-entry').filter({hasText:name}).click()
    }
    return p.locator('.world-dock').getByTitle(name,{exact:true}).click()
  }
  async function pixelCheck(){
    const read=()=>p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>{
      const c=document.createElement('canvas')
      c.width=180;c.height=130
      const ctx=c.getContext('2d')
      ctx.drawImage(document.querySelector('canvas'),0,0,180,130)
      const pixels=new Uint32Array(ctx.getImageData(0,0,180,130).data.buffer)
      resolve([new Set(pixels).size,pixels.reduce((sum,p)=>sum+p,0)])
    })))
    const [colors,hash]=await read()
    assert(colors>300)
    await p.waitForTimeout(350)
    assert.notEqual(hash,(await read())[1])
  }
  await shot('day')
  await pixelCheck()
  await p.getByTitle('更多物件').click()
  for(const side of ['right','back','left','front']){
    await p.getByTitle('右转 90°').click()
    await shot(side)
  }
  await p.getByText('返回房间').click()
  const box=await p.locator('canvas').boundingBox()
  for(let i=0;i<2;i++){
    await p.mouse.move(box.x+box.width*.75,box.y+box.height*.5)
    await p.mouse.down()
    await p.mouse.move(box.x+box.width*.25,box.y+box.height*.5,{steps:6})
    await p.mouse.up()
  }
  await shot('drag')
  await p.getByTitle('更多物件').click()
  await p.getByTitle('正面视角').click()
  await p.getByTitle('切换物件标签').click()
  for(const [name,key] of [['项目','projects'],['成果','output']]){
    await dock(name)
    await p.waitForSelector('.world-entry')
    assert.equal(await p.locator('.world-entry').count(),key==='projects'?11:3)
    await shot(key)
    await p.getByText('返回房间').click()
  }
  await p.getByTitle('布置房间').click()
  await p.fill('textarea[aria-label=空间设计需求]','摆一座雕塑')
  await p.getByText('让 Moss 设计').click()
  await p.waitForFunction(()=>document.querySelector('.script').value.includes('torus'))
  await shot('design')
  await p.locator('.world-editor summary').click()
  const script=p.locator('.script')
  const valid=await script.inputValue()
  await script.fill('x = box(1,2,-2)')
  await p.getByText('试摆',{exact:true}).click()
  await p.waitForSelector('.world-editor [role=alert]')
  await script.fill(valid)
  await p.getByText('试摆',{exact:true}).click()
  await p.getByText('保存',{exact:true}).click()
  const child=p.waitForEvent('popup')
  await p.getByTitle('独立窗口').click()
  const popup=await child
  watch(popup)
  await shot('child',popup)
  await p.selectOption('select#phase','waiting')
  await popup.waitForSelector('[data-activity=waiting]')
  await popup.getByTitle('回到主窗口').click()
  await p.waitForSelector('canvas')
  await p.reload()
  await p.waitForSelector('canvas')
  await p.getByTitle('布置房间').click()
  assert.match(await p.locator('.script').inputValue(),/torus/)
  await p.getByTitle('取消试摆').click()
  await p.setViewportSize({width:390,height:844})
  await shot('portrait')
  await pixelCheck()
  await p.getByText('会客区').click()
  await shot('salon')
  await dock('成果')
  await shot('mobile')
  assert.deepEqual(errors,[])
  console.log('PASS')
}finally{await browser.close()}
