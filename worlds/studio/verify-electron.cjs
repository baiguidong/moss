const {app,BrowserWindow}=require('electron')
const assert=require('node:assert/strict')
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function wait(page,js){
  for(let n=0;n<80;n++){
    if(await page.executeJavaScript(js))return
    await delay(200)
  }
  throw Error(js)
}
function measure(view=window){
  const canvas=view.document.querySelector('.world-stage canvas')
  const rect=canvas.getBoundingClientRect()
  const ratio=Math.min(view.devicePixelRatio,1.5)
  const {innerWidth,innerHeight}=view
  return {
    viewport:[innerWidth,innerHeight],
    frame:[rect.x,rect.y,rect.width,rect.height],
    buffer:[canvas.width,canvas.height],
    expected:[Math.floor(innerWidth*ratio),Math.floor(innerHeight*ratio)],
  }
}
function checkFrame(label,frame){
  console.log(label,frame)
  assert.deepEqual(frame.frame,[0,0,...frame.viewport],label)
  assert.deepEqual(frame.buffer,frame.expected,label)
}
async function resize(child,width,height){
  await child.webContents.executeJavaScript(`
    window.afterResize=null
    window.addEventListener('resize',()=>requestAnimationFrame(()=>{
      window.afterResize=(${measure})()
    }),{once:true})
    true
  `)
  child.setContentSize(width,height)
  await wait(child.webContents,'!!window.afterResize')
  const frame=await child.webContents.executeJavaScript('window.afterResize')
  checkFrame('resize',frame)
}
app.whenReady().then(async()=>{
  const main=new BrowserWindow({width:1100,height:760,show:false,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:false,backgroundThrottling:false,partition:'world-test'}})
  await main.loadURL('http://127.0.0.1:5273/tests/fixtures/moss-world.html')
  await wait(main.webContents,'!!document.querySelector("canvas")')
  await main.webContents.executeJavaScript(`
    const openPopup=window.open.bind(window)
    window.open=(...args)=>{
      const popup=openPopup(...args)
      const observer=new popup.MutationObserver(()=>{
        if(!popup.document.querySelector('.world-stage canvas'))return
        observer.disconnect()
        popup.firstFrame=(${measure})(popup)
      })
      observer.observe(popup.document,{childList:true,subtree:true})
      return popup
    }
    document.querySelector('[title=独立窗口]').click()
  `,true)
  const child=BrowserWindow.getAllWindows().find(w=>w!==main)
  assert(child)
  await wait(child.webContents,'!!window.firstFrame')
  checkFrame('mount',await child.webContents.executeJavaScript('window.firstFrame'))
  await resize(child,760,520)
  await resize(child,1140,730)
  await main.webContents.executeJavaScript('window.render("waiting")')
  await wait(child.webContents,'!!document.querySelector("[data-activity=waiting]")')
  child.close()
  await wait(main.webContents,'!!document.querySelector("canvas")')
  console.log('PASS Electron popup, live state, reattach')
  app.exit(0)
}).catch(error=>{console.error(error);app.exit(1)})
