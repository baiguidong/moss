// Run with Electron and a local Vite renderer. Keep the real preload and host IPC.
import { app } from 'electron';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';

const root = await fs.mkdtemp(path.join(os.tmpdir(),'moss-world-ipc-'));
process.env.MOSS_HOME = process.env.MOSS_CONFIG_DIR = root;
process.env.MOSS_OPEN_DEVTOOLS = 'false';
app.setAppPath(fileURLToPath(new URL('..',import.meta.url)));
app.setPath('userData',path.join(root,'electron'));
let turn = 0;
const gate = Promise.withResolvers();
const server = createServer(async (req,res)=>{
  if (req.method==='GET') { res.end(JSON.stringify({data:[{id:'gpt-5.5'}]})); return; }
  const chunks=[];
  for await(const chunk of req) chunks.push(chunk);
  const body=JSON.parse(Buffer.concat(chunks));
  const item={id:'item-demo',name:'饮料',transform:{support:'executive',x:3,z:.65}};
  const tasks=[
    ['Read',{file_path:'room.json'}],
    ['Write',{file_path:'item-demo.pipe',content:'body=cyl(.15,.42)|move(0,0,.21)|mat(color=(.9,.02,.02))\nlid=cyl(.16,.04)|move(0,0,.44)|mat(color=(1,1,1))'}],
    ['Write',{file_path:'room.json',content:JSON.stringify({layout:{},plant:0,theme:0,items:[item]})}],
  ];
  const task=tasks[turn++];
  if(turn===1)await gate.promise;
  console.log('model test',turn,task?.[0]||'done');
  res.setHeader('Content-Type','text/event-stream');
  const emit=data=>res.write('event: '+data.type+'\ndata: '+JSON.stringify(data)+'\n\n');
  emit({type:'message_start',message:{id:'msg_'+turn,role:'assistant',type:'message',model:body.model,content:[],usage:{input_tokens:12,output_tokens:0}}});
  emit({type:'content_block_start',index:0,content_block:task?{type:'tool_use',id:'tool_'+turn,name:task[0],input:{}}:{type:'text',text:''}});
  emit({type:'content_block_delta',index:0,delta:task?{type:'input_json_delta',partial_json:JSON.stringify(task[1])}:{type:'text_delta',text:'已完成'}});
  emit({type:'content_block_stop',index:0});
  emit({type:'message_delta',delta:{stop_reason:task?'tool_use':'end_turn'},usage:{output_tokens:20}});
  emit({type:'message_stop'});
  res.end();
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const endpoint={model:'gpt-5.5',baseUrl:'http://127.0.0.1:'+server.address().port,apiKey:'mock'};
await fs.writeFile(path.join(root,'settings.json'),JSON.stringify({
  models:{text:{...endpoint,thinking:{mode:'disabled'}}},localModelEnabled:true,
  managedRuntimes:{node:false,python:false,git:false},
}));
const ready = new Promise(resolve=>app.once('browser-window-created',(_,win)=>{
  win.show = win.showInactive = ()=>{};
  win.webContents.setBackgroundThrottling(false);
  win.webContents.once('did-finish-load',()=>resolve(win.webContents));
}));
const deadline = setTimeout(()=>app.exit(1),90000);
async function run(){
  await import('../src/main.mjs');
  const page = await ready;
  page.debugger.attach('1.3');
  const cdp=(method,args)=>page.debugger.sendCommand(method,args);
  const js=async expression=>{
    const {result,exceptionDetails}=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(exceptionDetails)throw Error(exceptionDetails.exception?.description||exceptionDetails.text);
    return result.value;
  };
  for(let i=0;i<60&&!await js('!!document.querySelector("textarea")');i++)await wait(100);
  console.log('CDP',page.getURL());
  const session=await js('window.agentDesktop.createSession({title:"设计测试",skillIds:["bob"]}).then(s=>s.summary)');
  assert(session.workspace.startsWith(await fs.realpath(root)));
  const filePath=path.join(session.workspace,'ROOM.md');
  const payload={sessionId:session.id,filePath,content:'first'};
  const write=content=>js('window.agentDesktop.workspace.writeFile('+JSON.stringify({...payload,content})+')');
  await write('first');
  assert.equal(await fs.readFile(filePath,'utf8'),'first');
  await write('updated');
  assert.equal(await fs.readFile(filePath,'utf8'),'updated');
  const outside=path.join(root,'missing.md');
  await fs.unlink(filePath);
  await fs.symlink(outside,filePath);
  await assert.rejects(write('blocked'),/EEXIST/);
  await assert.rejects(fs.stat(outside),{code:'ENOENT'});
  console.log('PASS CDP create and update ROOM.md');
  const until=async expression=>{
    for(let i=0;i<100;i++){
      const result=await js(expression);
      if(result)return result;
      await wait(120);
    }
    throw Error(expression+' '+await js('document.body.innerText.slice(-700)'));
  };
  const click=async selector=>{
    const {x,y}=await until(`(()=>{const el=${selector};if(!el||el.disabled)return;el.scrollIntoView({block:"nearest"});const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    for(const type of ['mouseMoved','mousePressed','mouseReleased'])
      await cdp('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});
    await wait(300);
  };
  const button=selector=>click('document.querySelector('+JSON.stringify(selector)+')');
  const enterWorld=async()=>{
  if(await js('!!document.querySelector(".world-stage")'))return;
  await button('[aria-label="更多功能"]');
  await click('[...document.querySelectorAll("*")].find(el=>el.childElementCount===0&&el.textContent.trim()==="Moss 世界")||[...document.querySelectorAll("button,[role=menuitem]")].find(el=>el.textContent.trim()==="Moss 世界")');
  await until('!!document.querySelector(".world-stage canvas")');
  };
  await enterWorld();
  await button('[title=布置房间]');
  await button('[aria-label=空间设计需求]');
  await cdp('Input.insertText',{text:'电脑桌上加上一个 蜜雪冰城的饮料'});
  await button('.world-editor fieldset .design-action');
  for(let i=0;i<120 && !turn;i++)await wait(100);
  assert.equal(turn,1,await js('document.body.innerText.slice(-300)'));
  const reload = new Promise(resolve=>page.once('did-finish-load',resolve));
  await cdp('Page.reload');
  await reload;
  await until('!!document.querySelector("textarea") || !!document.querySelector(".world-stage")');
  gate.resolve();
  for(let i=0;i<120 && turn<4;i++)await wait(100);
  assert.equal(turn,4);
  await enterWorld();
  const status=await until('document.querySelector(".world-editor [role=status],.world-editor [role=alert]")?.textContent');
  console.log(status);
  assert.match(status,/已新增/);
  const visible=await js('window.agentDesktop.listSessions()');
  assert(!await js('document.body.innerText.includes("Moss 世界 · 空间设计")'));
  assert.deepEqual(await js('window.agentDesktop.searchSessions({query:"蜜雪冰城"})'),[]);
  assert(!visible.some(row=>row.id.startsWith('world-design-')));
  const ids=(await fs.readdir(path.join(root,'sessions'))).filter(id=>id.startsWith('world-design-'));
  assert.equal(ids.length,1);
  const design = {workspace:path.join(root,'sessions',ids[0],'workspace')};
  console.log('PASS CDP background design survives reload without chat or approval');
  const names=await fs.readdir(design.workspace);
  for(const file of ['room.json','ROOM.md','BOB.md','scenes.md','template.pipe','default.json','scene.json','geometry.json','item-demo.pipe'])
    assert(names.includes(file),file);
  if(process.env.WORLD_CDP_SCREENSHOT){
    await wait(650);
    const {data}=await cdp('Page.captureScreenshot',{format:'png'});
    await fs.writeFile(process.env.WORLD_CDP_SCREENSHOT,Buffer.from(data,'base64'));
  }
  const fillName=async(selector,text)=>{
    await button(selector);
    await js('document.activeElement.select()');
    await cdp('Input.insertText',{text});
    await wait(150);
  };
  await fillName('[aria-label=房间名称]','我的工作间');
  await button('.world-editor>div:last-child .design-action');
  assert.equal(await js('document.querySelector(".world-template span").textContent'),'我的工作间');
  await button('[title=布置房间]');
  assert(await js('!!document.querySelector("option[value=item-demo]")'));
  await js('(()=>{const el=document.querySelector("[aria-label=家具]");el.value="item-demo";el.dispatchEvent(new Event("change",{bubbles:true}))})()');
  await button('[title=移除物件]');
  assert(!await js('!!document.querySelector("option[value=item-demo]")'));
  await click('[...document.querySelectorAll(".world-editor button")].find(el=>el.textContent==="放弃")');
  assert.equal(await js('document.querySelectorAll(".world-template option").length'),3);
  await button('[title=布置房间]');
  assert(await js('!!document.querySelector("option[value=item-demo]")'));
  await button('[title=取消试摆]');
  await button('[title=管理房间]');
  await fillName('[aria-label=重命名房间]','新的工作间');
  await button('.world-room-manager button[type=submit]');
  assert.equal(await js('document.querySelector(".world-template span").textContent'),'新的工作间');
  await button('[title=管理房间]');
  await button('[title=删除房间]');
  await button('.world-room-manager button[type=submit]');
  assert.equal(await js('document.querySelectorAll(".world-template option").length'),2);
  await button('[title=布置房间]');
  assert(!await js('!!document.querySelector("option[value=item-demo]")'));
  console.log('PASS CDP room preview, save, reopen, rename, delete, immutable template');
}
run().then(()=>app.exit(0),error=>{console.error(error);app.exit(1)});
