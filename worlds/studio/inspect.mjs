import {chromium} from '../../ui/node_modules/playwright/index.mjs'
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  const p=await browser.newPage({viewport:{width:1200,height:750}})
  p.on('pageerror',console.log)
  await p.addInitScript(()=>{window.requestAnimationFrame=fn=>{window.step=fn}})
  await p.goto(new URL('./dist/Moss World.html',import.meta.url).href)
  await p.waitForFunction(()=>window.step,null,{polling:50,timeout:5000})
  for(const id of process.argv.slice(2)){
    await p.evaluate(id=>{
      if(id!=='day'){
        history.replaceState(null,'','#'+id)
        window.onpopstate()
      }
      window.time=(window.time||0)+3200
      window.step(window.time)
    },id)
    await p.waitForTimeout(340)
    await p.screenshot({path:'dist/'+id+'.png'})
  }
}finally{await browser.close()}
