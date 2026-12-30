import * as React from 'react';
import {createRoot} from 'react-dom/client';
import '../../src/renderer-react/globals.css';
import MossWorld from '../../src/renderer-react/components/moss-world';
import {samplePipe} from '../../src/renderer-react/lib/world-design';
import {forestOffice, skyline, worldTemplates, type WorldTemplate} from '../../../worlds/studio/templates';
import {roomKey, readRoom} from '../../src/renderer-react/lib/world-preferences';

const templates: WorldTemplate[] = [...worldTemplates];
const preview = new URLSearchParams(location.search).get('template') === skyline.id;
const account = preview ? 'skyline-demo' : undefined;
if (preview) {
  const room = readRoom(account, null, templates);
  localStorage.setItem(roomKey(account, null), JSON.stringify({...room, active:skyline.id}));
}
if (new URLSearchParams(location.search).has('testTemplates')) {
  templates.push({
    ...forestOffice, id:'test-room', name:'测试布局',
    description:'测试布局，书柜在左墙。',
    placement:{...forestOffice.placement, library:{position:[-7.1,0,-1], angle:90}},
    finishes:{...forestOffice.finishes, walnut:'b18b64', green:'334a5e'},
    light:{...forestOffice.light, lamp:0xe7eaff},
    camera:{...forestOffice.camera, zones:forestOffice.camera.zones.map(zone=>({...zone,yaw:.36}))},
  });
}

const now = Date.now();
const project = { id: 'weekly', name: '销售周报', createdAt: now, updatedAt: now, assetCount: 4 };
const portfolio = [project,...['产品规划','财务分析','年度预算','海外市场','渠道合作','团队管理','项目复盘','客户研究','品牌设计','智能办公'].map((name,i)=>({
  id:'project-'+i,name,createdAt:now-86400000,updatedAt:now-i,assetCount:0
}))];
const session = { id: 's', projectId: project.id, title: '整理渠道数据', createdAt: now, updatedAt: now, messageCount: 12 };
const root = createRoot(document.querySelector('#root')!);
const record = (id: string) => document.body.dataset.action = id;
const files = new Map<string,string>();
function updateRoom(sessionId:string, {pipe,...entry}:any) {
  const dir='/sessions/'+sessionId+'/';
  const room=JSON.parse(files.get(dir+'room.json')!);
  const old=room.items.find(row=>row.id===entry.id);
  if(old) old.transform={...old.transform,...entry.transform};
  else room.items.push(entry);
  if(pipe) files.set(dir+entry.id+'.pipe',pipe);
  files.set(dir+'room.json',JSON.stringify(room));
}
Object.assign(window,{files,updateRoom});
window.agentDesktop = {
  worldDesign: async({action,id,request,files:inputs})=>{
    const workspace='/sessions/'+id;
    if(action!=='status'){
      for(const [name,value] of Object.entries(inputs ?? {})) files.set(workspace+'/'+name,value as string);
      const result = await window.agentDesktop.send({sessionId:id,prompt:request});
      if (!result.ok) throw Error('设计失败');
    }
    return {state:'done',workspace};
  },
  readWorkspaceFile:async({filePath})=>({content:files.get(filePath)}),
  send: async({sessionId})=>{
    updateRoom(sessionId,{id:'custom',name:'雕塑',pipe:samplePipe,transform:{support:'floor',x:-4.4,z:2.6}});
    return {ok:true,assistantText:'已完成'};
  },
  listProjectAssets: async () => [
  { id: 'a', name: '订单.csv', createdAt: now, sourceType: 'upload' },
  { id: 'b', name: '渠道销售周报.pdf', createdAt: now, sourceType: 'session_output' },
  { id: 'c', name: '季度收入明细.xlsx', createdAt: now-2, sourceType: 'session_output' },
  { id: 'd', name: '经营会议纪要.md', createdAt: now-3, sourceType: 'session_output' },
] } as any;
function render(phase: string) {
  (document.querySelector('#phase') as HTMLSelectElement).value = phase;
  if (phase === 'exit') return root.unmount();
  const empty = phase === 'empty';
  const waiting = phase === 'waiting';
  const props = {
    templates, account,
    sessions: empty ? [] : [{...session, busy: phase === 'working'}, {...session, id: 'old', title: '上周会话', createdAt: now-86400000, projectId: null}],
    pending: waiting ? [{id:'q', title:'确认导出文件', source:'question', state:'attention', createdAt:now}] : [],
    projects: empty ? [] : portfolio,
    notifications: waiting ? [{id:'n', read:false}] : [],
    sessionState:'ready', refresh:0, currentId:'s', notificationCenter:<div>未读消息</div>,
    onSession:record, onProject:(p,assets)=>record(assets?'assets':p.id), onNew:()=>record('new'),
    onInbox:()=>record('inbox'), onPending:item=>record(item.id), onResources:()=>record('resources'),
    onRefresh:async()=>{},
  };
  root.render(<MossWorld {...props as any}/>);
}
Object.assign(window, {render});
document.querySelector('#phase')!.addEventListener('change',event=>render((event.target as HTMLSelectElement).value));
render('working');
