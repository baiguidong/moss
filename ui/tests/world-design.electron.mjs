// Run with Electron and a local Vite renderer. Keep the real preload and host IPC.
import { app, BrowserWindow } from 'electron';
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
let roomId;
const requests=[];
const server = createServer(async (req,res)=>{
  if (req.method==='GET') { res.end(JSON.stringify({data:[{id:'gpt-5.5'}]})); return; }
  const chunks=[];
  for await(const chunk of req) chunks.push(chunk);
  const body=JSON.parse(Buffer.concat(chunks));
  requests.push(body);
  const item={id:'item-demo',name:'饮料',support:'executive',x:3,z:.65,
    pipe:'body=cyl(.15,.42)|move(0,0,.21)|mat(color=(.9,.02,.02))\nlid=cyl(.16,.04)|move(0,0,.44)|mat(color=(1,1,1))'};
  const tasks=[
    ['WorldList',{}],
    ['WorldQuery',{}],
    ['WorldSave',{roomId:'forest-studio',version:0,name:'林间茶室',items:[item]}],
    null,
    ['WorldQuery',{}],
    ['WorldSave',{roomId,version:1,name:'山间茶室',items:[{id:'item-demo',color:'#2277dd'}]}],
    null,
    ['WorldDelete',{roomId,version:2,name:'山间茶室'}],
    null,
    ['WorldDelete',{roomId,version:2,name:'山间茶室'}],
    null,
    ['WorldDelete',{roomId,version:2,name:'山间茶室'}],
  ];
  const task=tasks[turn++];
  console.log('model test',turn,task?.[0]||'done');
  res.setHeader('Content-Type','text/event-stream');
  const emit=data=>res.write('event: '+data.type+'\ndata: '+JSON.stringify(data)+'\n\n');
  emit({type:'message_start',message:{id:'msg_'+turn,role:'assistant',type:'message',model:body.model,content:[],usage:{input_tokens:12,output_tokens:0}}});
  emit({type:'content_block_start',index:0,content_block:task?{type:'tool_use',id:'tool_'+turn,name:task[0],input:{}}:{type:'text',text:''}});
  const text = JSON.stringify(body.messages.at(-1)).includes('已取消删除') ? '已取消删除，山间茶室已保留。' : '已完成';
  emit({type:'content_block_delta',index:0,delta:task?{type:'input_json_delta',partial_json:JSON.stringify(task[1])}:{type:'text_delta',text}});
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
  console.log('CDP',page.getURL());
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
    await until('!!document.querySelector("[aria-label=更多功能],.world-stage")');
    if(!await js('!!document.querySelector(".world-stage")')){
      await button('[aria-label="更多功能"]');
      await click('[...document.querySelectorAll("*")].find(el=>el.childElementCount===0&&el.textContent.trim()==="Moss 世界")||[...document.querySelectorAll("button,[role=menuitem]")].find(el=>el.textContent.trim()==="Moss 世界")');
    }
    await until('!!document.querySelector(".world-stage canvas")');
  };
  await enterWorld();
  assert.equal(await js('document.querySelectorAll(".world-template option").length'),2);
  assert(!await js('!!document.querySelector(".world-editor,[title=管理房间]")'));
  await button('[title=在会话中设计]');
  await until('!!document.querySelector("[aria-label=返回房间]")');
  const visible=await js('window.agentDesktop.listSessions()');
  const session=visible.find(row=>row.worldRoomName);
  assert(session,'房间设计会话未出现在历史中');
  assert(!session.id.startsWith('world-design-'));
  assert(!session.projectId && !session.projectCreationMode);
  assert(session.skillIds.includes('bob'));
  assert.equal(session.permissionMode,'default');
  assert.equal(session.worldRoomId,'forest-studio');
  assert.equal(session.worldRoomName,'林间办公室');
  await assert.rejects(js('window.agentDesktop.createSession({worldRoom:{roomId:"forest-studio",version:1}})'),/已更新/);
  assert.equal((await js('window.agentDesktop.listSessions()')).length,visible.length);
  assert.equal(turn,0);
  const send=(prompt,sessionId=session.id)=>js('window.agentDesktop.send('+JSON.stringify({sessionId,prompt})+')');
  const result=await send('桌面上放一个饮料杯，取个合适的名字保存');
  assert(result.ok,result.error);
  assert.equal(turn,4);
  const toolNames=requests[0].tools.map(tool=>tool.name);
  for (const name of ['Read','AskUserQuestion','WorldList','WorldQuery','WorldSave','WorldDelete']) assert(toolNames.includes(name),toolNames);
  assert(!toolNames.some(name=>['ProjectPlan','ProjectMemory','ProjectResource','ProjectResult'].includes(name)));
  assert(JSON.stringify(requests[0].system).includes('WorldQuery'));
  assert(JSON.stringify(requests[0].system).includes('bob/SKILL.md'), 'Bob skill is missing from the room context');
  assert(JSON.stringify(requests[2].messages).includes('林间办公室'));
  const savedResult=requests[3].messages.at(-1).content.find(block=>block.type==='tool_result');
  assert(!savedResult.is_error,JSON.stringify(savedResult));
  assert(JSON.stringify(savedResult.content).includes('林间茶室'),JSON.stringify(savedResult));
  console.log('PASS room chat, Bob, native tools, room query and save');
  const capture=async suffix=>{
    if (!process.env.WORLD_CDP_SCREENSHOT) return;
    await wait(550);
    const {data}=await cdp('Page.captureScreenshot',{format:'png'});
    await fs.writeFile(process.env.WORLD_CDP_SCREENSHOT.replace(/\.png$/,suffix+'.png'),Buffer.from(data,'base64'));
  };
  await until('document.body.innerText.includes("保存房间")');
  await until('document.body.innerText.includes("保存房间「林间茶室」 · 饮料")');
  const rebound = (await js('window.agentDesktop.listSessions()')).find(row=>row.id===session.id);
  assert.equal(rebound.title,'Moss 世界 · 林间茶室');
  assert.equal(rebound.worldRoomName,'林间茶室');
  assert.notEqual(rebound.worldRoomId,'forest-studio');
  await capture('-chat');
  await js('window.agentDesktop.worldRooms({action:"select",id:"skyline"})');
  await button('[aria-label=返回房间]');
  await until('document.querySelector(".world-template span")?.textContent==="林间茶室"');
  await until('!!document.querySelector(".world-stage canvas")');
  roomId=await js('document.querySelector(".world-template select").value');
  assert.equal(roomId,rebound.worldRoomId);
  await capture('-saved');
  assert(await js('!!document.querySelector("option[value=item-demo]")'));
  const normal=await js('window.agentDesktop.createSession({title:"其他普通聊天"})');
  const reload = new Promise(resolve=>page.once('did-finish-load',resolve));
  await cdp('Page.reload');
  await reload;
  const historyRow = title => `[...document.querySelectorAll('div[role=button][tabindex="0"] span')].find(el=>el.textContent===${JSON.stringify(title)})`;
  const selectGroup = async label => {
    await button('[title="筛选会话"]');
    const option = `[...document.querySelectorAll('[role=menuitemradio]')].find(el=>el.textContent.startsWith(${JSON.stringify(label)}))`;
    await until(`!!(${option})`);
    assert.equal(await js(`(${option}).textContent`),label+'1');
    if (label==='Moss 世界') await capture('-groups');
    await click(option);
    await until(`document.querySelector('[title="筛选会话"]')?.textContent==='${label}'`);
  };
  await until('!!'+historyRow(normal.summary.title));
  assert(!await js('!!'+historyRow(rebound.title)));
  await selectGroup('普通会话');
  assert(await js('!!'+historyRow(normal.summary.title)));
  assert(!await js('!!'+historyRow(rebound.title)));
  await selectGroup('Moss 世界');
  assert(!await js('!!'+historyRow(normal.summary.title)));
  await click(historyRow(rebound.title));
  await until('!!document.querySelector("[aria-label=返回房间]")');
  await capture('-world-history');
  await button('[aria-label=返回房间]');
  console.log('PASS room history is separate from ordinary and recent chats after reload');
  await until('document.querySelector(".world-template span")?.textContent==="林间茶室"');
  await until('!!document.querySelector("[aria-label=聚焦物件]")');
  await js('(()=>{const el=document.querySelector("[aria-label=聚焦物件]");el.value="item-demo";el.dispatchEvent(new Event("change",{bubbles:true}))})()');
  await until('!!document.querySelector(".world-orbit")');
  await capture('');
  await button('[title=在会话中设计]');
  await until('!!document.querySelector("[aria-label=返回房间]")');
  const sessions=await js('window.agentDesktop.listSessions()');
  const second=sessions.find(row=>row.id!==session.id && row.worldRoomName==='林间茶室');
  assert(second);
  console.log('PASS saved room survives reload and opens as another room chat');
  assert((await send('把这个改成蓝色，房间改名为山间茶室',second.id)).ok);
  assert(JSON.stringify(requests[4].system).includes('item-demo'));
  const library=()=>js('window.agentDesktop.worldRooms({action:"list"})');
  const changed=await library();
  assert.equal(changed.rooms.length,1);
  assert.equal(changed.rooms[0].id,roomId);
  assert.equal(changed.rooms[0].name,'山间茶室');
  assert.equal(changed.rooms[0].design.items[0].transform.color,'#2277dd');
  assert.equal(second.permissionMode,'default');
  const deletion = async (action) => {
    const request = send('删除山间茶室这个房间',second.id);
    const card = 'document.querySelector(\'[role="group"][aria-label="删除自定义房间？"]\')';
    await until('!!'+card);
    assert((await js(card+'.innerText')).includes('山间茶室'));
    await until(`[...document.querySelectorAll('[data-tool-call-chrome] span')].some(el=>el.textContent==='进行中'&&el.clientWidth>0&&el.scrollWidth<=el.clientWidth+1)`);
    assert.equal((await library()).rooms.length,1);
    assert.deepEqual(await js(`[...${card}.querySelectorAll("button")].map(el=>el.textContent.trim())`),['取消','删除房间']);
    if (action==='Escape') {
      await js(card+'.querySelector("button").focus()');
      for (const type of ['keyDown','keyUp']) await cdp('Input.dispatchKeyEvent',{type,key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    } else {
      if (action==='删除房间') await capture('-confirm-delete');
      await click(`[...${card}.querySelectorAll("button")].find(el=>el.textContent.trim()===${JSON.stringify(action)})`);
    }
    assert((await request).ok);
  };
  await deletion('取消');
  await until('document.body.innerText.includes("已取消")');
  assert(!await js('document.body.innerText.includes("roomId")'));
  assert(JSON.stringify(requests[8].messages.at(-1)).includes('已取消删除'));
  assert.equal((await library()).rooms.length,1);
  await deletion('Escape');
  assert.equal((await library()).rooms.length,1);
  await js('window.agentDesktop.setSessionPermissionMode('+JSON.stringify({sessionId:second.id,mode:'bypassPermissions'})+')');
  await deletion('删除房间');
  assert.deepEqual((await library()).rooms,[]);
  assert.equal((await library()).selected,'forest-studio');
  assert.equal((await js('window.agentDesktop.listSessions()')).find(row=>row.id===second.id)?.worldRoomId,'forest-studio');
  assert.equal(normal.summary.permissionMode,'bypassPermissions');
  console.log('PASS default permission for design only and one-time deletion approval even with full access');
  assert((await send('你好',normal.summary.id)).ok);
  assert(!requests.at(-1).tools.some(tool=>tool.name.startsWith('World')));
  console.log('PASS focused item, edit in place, delete and ordinary session isolation');
}
async function finish(code) {
  clearTimeout(deadline);
  server.close();
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) await win.loadURL('about:blank').catch(() => {});
  }
  await fs.rm(root, { recursive: true, force: true, maxRetries: 3 });
  app.exit(code);
}
run().then(()=>finish(0),error=>{console.error(error);return finish(1);})
  .catch(error=>{console.error(error);app.exit(1);});
