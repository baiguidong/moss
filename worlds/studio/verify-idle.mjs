// Run with Electron so software-only headless rendering does not mask an excessive frame rate.
import {app,BrowserWindow} from 'electron'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'

const root=mkdtempSync(join(tmpdir(),'moss-world-idle-'))
app.setPath('userData',root)
const url=process.env.WORLD_TEST_URL||'http://127.0.0.1:5273/tests/fixtures/moss-world.html'

async function run(){
  await app.whenReady()
  const win=new BrowserWindow({width:1000,height:660,show:false,webPreferences:{backgroundThrottling:false}})
  const page=win.webContents
  const js=code=>page.executeJavaScript(code)
  const reduced=on=>page.debugger.sendCommand('Emulation.setEmulatedMedia',{
    features:[{name:'prefers-reduced-motion',value:on?'reduce':'no-preference'}],
  })
  for(const template of ['forest-studio','skyline']){
    await win.loadURL(url+'?emptyLibrary=1&template='+template)
    if(!page.debugger.isAttached())page.debugger.attach('1.3')
    await reduced(false)
    await js(`window.render('done');true`)
    const ready='!!document.querySelector("[data-template='+template+'][data-activity=resting] .world-stage canvas")'
    for(let n=0;n<120&&!await js(ready);n++)await wait(100)
    assert(await js(ready),template+' failed to load')
    await wait(3300)
    // Count color clears on the default framebuffer only. Shadow passes use other framebuffers.
    await js(`(()=>{
      const gl=document.querySelector('.world-stage canvas').getContext('webgl2')
      const clear=gl.clear
      window.frameCount=0
      gl.clear=function(mask){
        if((mask&gl.COLOR_BUFFER_BIT)&&!gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING))window.frameCount++
        return clear.apply(this,arguments)
      }
    })()`)
    async function sample(name,ms=2500){
      const start=await js('window.frameCount=0;performance.now()')
      await wait(ms)
      const {count,end}=await js('({count:window.frameCount,end:performance.now()})')
      const fps=count*1000/(end-start)
      console.log(template,name,count,'frames',fps.toFixed(1),'fps')
      return fps
    }
    const idle=await sample('idle')
    assert(idle>0&&idle<12)
    await reduced(true)
    await wait(350)
    assert.equal(await sample('reduced motion'),0)
    await js('window.render("done");true')
    await wait(250)
    assert.equal(await js('window.frameCount'),0,'identical snapshots should not wake the scene')
    const wake=async action=>{
      await js('window.frameCount=0;'+action+';true')
      for(let n=0;n<40&&!await js('window.frameCount');n++)await wait(50)
      assert(await js('window.frameCount')>0,action)
    }
    await wake('document.querySelector(".world-stage canvas").dispatchEvent(new WheelEvent("wheel",{deltaY:100}))')
    await wake('window.render("waiting")')
    await wake('window.render("done")')
    await reduced(false)
    await wait(250)
    await js(`Object.defineProperty(document,'hidden',{value:true,configurable:true})
      document.dispatchEvent(new Event('visibilitychange'));true`)
    assert.equal(await sample('hidden',900),0)
    await wake('delete document.hidden;document.dispatchEvent(new Event("visibilitychange"))')
    assert(await sample('visible again',900)>0)
    await js('window.render("exit");true')
    await wait(150)
    assert.equal(await sample('unmounted',400),0)
  }
  win.destroy()
  console.log('PASS idle rate, motion preference, input, visibility and unmount')
}
const deadline=setTimeout(()=>app.exit(2),90000)
run().then(()=>finish(0),error=>{console.error(error);finish(1)})
function finish(code){
  clearTimeout(deadline)
  rmSync(root,{recursive:true,force:true,maxRetries:3})
  app.exit(code)
}
