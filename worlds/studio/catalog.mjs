import {chromium} from '../../ui/node_modules/playwright/index.mjs'
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  const p=await browser.newPage({viewport:{width:1440,height:600}})
  p.on('pageerror',console.log)
  await p.goto(new URL('./dist/catalog.html',import.meta.url).href)
  await p.waitForFunction(()=>document.title==='done')
  await p.screenshot({fullPage:true,path:'dist/components.png'})
}finally{await browser.close()}
