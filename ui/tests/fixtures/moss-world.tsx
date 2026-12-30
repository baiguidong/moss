import * as React from 'react';
import {createRoot} from 'react-dom/client';
import '../../src/renderer-react/globals.css';
import MossWorld from '../../src/renderer-react/components/moss-world';
import {samplePipe} from '../../src/renderer-react/lib/world-design';
import {forestOffice, skyline} from '../../../worlds/studio/templates';
import type { RoomLibrary, WorldContext } from '../../src/renderer-react/lib/world-preferences';

const params = new URLSearchParams(location.search);
const initial = params.get('template') === skyline.id ? skyline : forestOffice;
const account = 'viewer-'+initial.id;
const storageKey = 'fixture.world.'+account;
const library:RoomLibrary = {
  selected:localStorage.getItem(storageKey) || initial.id,
  rooms:params.has('emptyLibrary') ? [] : [
    {id:'saved',name:'林间茶室',templateId:forestOffice.id,version:2,design:{
      layout:{custom:{support:'floor',x:-4.4,z:2.6,angle:0,scale:1}},name:'玉石摆件',pipe:samplePipe,
    }},
    {id:'saved-two',name:'云上书房',templateId:skyline.id,version:1,design:{layout:{},theme:1,pipe:''}},
    {id:'saved-long',name:'这是一个为了检查工具栏能否容纳长房间名称而设置的名字',templateId:forestOffice.id,version:1,design:{layout:{},pipe:''}},
  ],
};
const now = Date.now();
const session = { id:'s',title:'整理渠道数据',createdAt:now,updatedAt:now,messageCount:12 };
const root = createRoot(document.querySelector('#root')!);
const record = (id:string)=>document.body.dataset.action=id;
const listeners = new Set<()=>void>();
window.agentDesktop = {
  worldRooms: async ({action,id})=>{
    if (action==='select') {
      library.selected = id;
      localStorage.setItem(storageKey,id);
    }
    return structuredClone({
      selected:library.selected,
      rooms:library.rooms.map(({design,...room})=>room.id===library.selected ? {...room,design} : room),
    });
  },
  onWorldRoomsChanged:callback=>{listeners.add(callback);return ()=>listeners.delete(callback);},
} as any;

function render(phase:string) {
  (document.querySelector('#phase') as HTMLSelectElement).value=phase;
  if (phase==='exit') return root.unmount();
  const waiting=phase==='waiting';
  const props={
    account,
    sessions: phase==='empty' ? [] : [{...session,busy:phase==='working'},{...session,id:'old',title:'上周会话',createdAt:now-86400000}],
    pending:waiting ? [{id:'q',title:'确认导出文件',source:'question',state:'attention',createdAt:now}] : [],
    notifications:waiting ? [{id:'n',read:false}] : [],
    sessionState:'ready',currentId:'s',notificationCenter:<div>未读消息</div>,
    onSession:record,onNew:()=>record('new'),
    onDesign:async(name:string,context:WorldContext)=>{
      Object.assign(window,{designContext:{name,...context}});
      record('design');
      const status=document.querySelector('output')!;
      status.textContent='模拟会话 · '+name;
    },
    onInbox:()=>record('inbox'),onPending:item=>record(item.id),onResources:()=>record('resources'),
    onRefresh:async()=>{},
  };
  root.render(<MossWorld {...props as any}/>);
}
Object.assign(window,{render,library,notifyLibrary:()=>listeners.forEach(fn=>fn())});
document.querySelector('#phase')!.addEventListener('change',e=>render((e.target as HTMLSelectElement).value));
render('working');
