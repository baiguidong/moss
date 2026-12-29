import {chromium} from '../../ui/node_modules/playwright/index.mjs'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
const errors=[]
try{
  const p=await browser.newPage({viewport:{width:1200,height:750}})
  p.setDefaultTimeout(7000)
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(()=>{window.requestAnimationFrame=fn=>{window.step=fn}})
  await p.goto(new URL('./dist/Moss World.html',import.meta.url).href)
  await p.waitForFunction(()=>window.step,null,{polling:50})
  const render=(dt=1300)=>p.evaluate(dt=>{window.clock=(window.clock||0)+dt;window.step(window.clock)},dt)
  const scene=()=>p.evaluate(()=>document.body.dataset.scene)
  const waitFor=id=>p.waitForFunction(id=>document.body.dataset.scene===id,id,{polling:40})
  const click=(label,scope='body')=>p.locator(scope+' [title="'+label+'"]').first().click()
  async function back(){
    await click('返回工作室')
    await waitFor('')
    await render(2700)
  }
  async function image(name){
    await p.waitForTimeout(340)
    await p.screenshot({path:'dist/'+name+'.png'})
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  }
  async function canvas(){
    return p.evaluate(()=>{
      const src=document.querySelector('canvas'),c=document.createElement('canvas')
      c.width=240;c.height=150
      const ctx=c.getContext('2d')
      ctx.drawImage(src,0,0,c.width,c.height)
      const pixels=new Uint32Array(ctx.getImageData(0,0,c.width,c.height).data.buffer)
      return [new Set(pixels).size,pixels.reduce((a,b)=>a+b,0)]
    })
  }
  async function motion(name){
    await render()
    const [count,total]=await canvas()
    assert(count>500)
    await render(280)
    assert.notEqual((await canvas())[1],total)
    console.log(name,count)
    await image(name)
  }
  await motion('day')
  await click('物件标签')
  const targets=[[90,144,'memory'],[128,208,'output'],[130,256,'history'],[179,192,'plants'],[190,107,'light'],[232,158,'work'],[232,203,'files'],[280,145,'chat'],[318,163,'bot'],[330,217,'seat'],[311,78,'window'],[397,139,'light'],[421,257,'notes'],[449,108,'tasks'],[490,185,'cloud'],[556,237,'lounge'],[247,271,'decor'],[380,183,'coffee']]
  const misses=[]
  for(const [x,y,id] of targets){
    await p.mouse.click(x*1200/620,y*750/387)
    const found=await scene()
    if(found!==id)misses.push({x,y,id,found})
    if(found){
      await render(2700)
      if(['bot','seat','plants','memory','tasks','window'].includes(found))await image(found)
      await back()
    }
  }
  console.log('hits',targets.length-misses.length,misses)
  await click('会话','footer')
  await render(758)
  await image('approach')
  await render()
  await image('chat')
  await click('Moss Local')
  await render()
  await click('GPT-5')
  await render()
  await p.fill('input','渠道情况')
  await click('发送')
  assert((await p.locator('.thread').innerText()).includes('68 单'))
  await click('生成销售周报')
  await render()
  const [download]=await Promise.all([p.waitForEvent('download'),click('下载 销售周报.md')])
  assert(readFileSync(await download.path(),'utf8').includes('128 单'))
  await back()
  await click('物件标签')
  await click('昼夜切换')
  await click('雨天')
  await motion('night')
  await p.setViewportSize({width:390,height:844})
  await p.waitForFunction(()=>document.querySelector('canvas').width===390,null,{polling:50})
  await motion('mobile')
  for(const [zone,name] of [['资料区','left'],['阅读区','right'],['主工位','center']]){
    await click(zone,'#zones')
    await render()
    await image(name)
  }
  for(const [label,id] of [['休息','seat'],['会话','chat'],['相关文件','files'],['成果托盘','output'],['Moss','bot']]){
    await click(label,'footer')
    await render(2700)
    assert.equal(await scene(),id)
    assert(await p.evaluate(()=>document.querySelector('#page').scrollWidth<=innerWidth))
    await image('mobile-'+id)
    if(id==='seat'){
      await click('回到工位','#tools')
      await render(1200)
      await image('mobile-return')
      await render(1350)
      assert.equal(await scene(),'bot')
    }
    await back()
  }
  assert.deepEqual(errors,[])
  assert.deepEqual(misses,[])
  console.log('PASS')
}finally{await browser.close()}
