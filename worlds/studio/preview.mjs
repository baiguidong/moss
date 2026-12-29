import {chromium} from '../../ui/node_modules/playwright/index.mjs'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  const p=await browser.newPage({viewport:{width:960,height:600}})
  await p.addInitScript(()=>{window.requestAnimationFrame=fn=>{window.step=fn}})
  await p.goto(new URL('./dist/Moss World.html',import.meta.url).href)
  await p.waitForFunction(()=>window.step,null,{polling:100})
  const encoder=spawn('ffmpeg',['-loglevel','error','-y','-f','image2pipe','-framerate','20','-i','-','-c:v','libx264','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart','dist/work.mp4'],{stdio:['pipe','inherit','inherit']})
  const finished=once(encoder,'close')
  try{
    for(let i=0;i<222;i++){
      const data=await p.evaluate(i=>{
        if(i===16)document.querySelector('footer [title="Moss"]').click()
        if(i===63)document.querySelector('#tools [title="躺下休息"]').click()
        if(i===148)document.querySelector('#tools [title="回到工位"]').click()
        window.step(1000+50*i)
        return document.querySelector('canvas').toDataURL('image/jpeg',.95).split(',')[1]
      },i)
      if(!encoder.stdin.write(Buffer.from(data,'base64')))await once(encoder.stdin,'drain')
      if(i%40===0)console.log('frame',i)
    }
  }finally{
    encoder.stdin.end()
    const [code]=await finished
    if(code)throw Error('ffmpeg exited '+code)
  }
}finally{await browser.close()}
