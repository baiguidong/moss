import {chromium} from '../../ui/node_modules/playwright/index.mjs'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'

process.chdir(import.meta.dirname)
mkdirSync('dist',{recursive:true})
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
const pipe=[
  'body=cone(.125,.16,.43)|move(0,0,1.915)|mat(color=(.86,.02,.02))',
  'band=cyl(.156,.095)|move(0,0,1.96)|mat(color=(1,1,1))',
  'lid=cyl(.17,.043)|move(0,0,2.15)|mat(color=(1,1,1))',
  'straw=cyl(.016,.25)|move(.04,0,2.28)|mat(color=(.95,.75,.2))',
].join('\n')
try{
  for(const template of ['skyline','forest-studio']){
    const page=await browser.newPage({viewport:{width:1200,height:760}})
    const pixels=async()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>{
      const c=document.createElement('canvas')
      const ctx=c.getContext('2d')
      ctx.drawImage(document.querySelector('.world-stage canvas'),0,0,300,150)
      const data=new Uint32Array(ctx.getImageData(0,0,300,150).data.buffer)
      resolve([new Set(data).size,data.reduce((sum,n)=>sum+n,0)])
    })))
    const check=async()=>{
      const [colors,hash]=await pixels()
      assert(colors>500)
      await page.waitForTimeout(400)
      assert.notEqual((await pixels())[1],hash)
    }
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto('http://127.0.0.1:5273/tests/fixtures/moss-world.html?template='+template)
    await page.waitForSelector('.world-stage canvas')
    await check()
    await page.evaluate(pipe=>{
      window.prompts=[]
      window.agentDesktop.send=async({prompt,sessionId})=>{
        window.prompts.push({prompt,sessionId})
        const n=window.prompts.length
        window.updateRoom(sessionId,n<3?
          {id:'custom',name:'饮料',pipe,transform:{support:'executive',x:n===1?8:3,z:.65}}:
          {id:'item-extra',name:'摆件',pipe:'m=box(.18,.18,.3)',transform:{support:'executive',x:3.35,z:.65}})
        return {ok:true,assistantText:'已完成'}
      }
    },pipe)
    await page.getByTitle('布置房间').click()
    const generate=async request=>{
      await page.getByLabel('空间设计需求').fill(request)
      await page.getByText('让 Moss 设计').click()
      await page.waitForSelector('.world-editor :is([role=status],[role=alert])')
      assert.deepEqual(await page.locator('[role=alert]').allInnerTexts(),[])
    }
    await generate('电脑桌上加上一个 蜜雪冰城的饮料')
    await page.waitForTimeout(700)
    await page.screenshot({path:'dist/design-'+template+'.jpg'})
    await generate('在旁边加个摆件')
    const stats=await page.evaluate(pipe=>{
      const [first,retry,second]=window.prompts
      const load=name=>window.files.get('/sessions/'+second.sessionId+'/'+name)
      return {length:first.prompt.length,lines:load('template.pipe').split('\n').length,
        retry:retry.prompt.includes('边界')&&first.sessionId===retry.sessionId,
        isolated:first.sessionId!==second.sessionId,geometry:JSON.parse(load('geometry.json')).length,
        complete:load('custom.pipe')===pipe}
    },pipe)
    console.log(template,stats)
    assert(stats.length<100&&stats.retry&&stats.isolated&&stats.complete&&stats.geometry>20&&stats.lines>100)
    await page.getByTitle('默认布局').click()
    assert.equal(await page.locator('[title="移除物件"]').count(),0)
    await page.getByTitle('撤销').click()
    assert.equal(await page.getByLabel('家具').locator('option[value="item-extra"]').count(),1)
    await page.getByText('保存',{exact:true}).click()
    await page.reload()
    await page.waitForSelector('.world-stage canvas')
    await page.setViewportSize({width:390,height:844})
    await check()
    await page.getByTitle('布置房间').click()
    await page.getByLabel('家具').selectOption('custom')
    assert.equal(await page.getByLabel('Bob 脚本').inputValue(),pipe)
    await page.waitForTimeout(600)
    await page.screenshot({path:'dist/design-mobile-'+template+'.jpg'})
    assert.deepEqual(errors,[])
    await page.close()
  }
}finally{await browser.close()}
