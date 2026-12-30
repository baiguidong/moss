import * as React from 'react';
import { forestOffice, type WorldTemplate } from '../../../../worlds/studio/templates';
import { placeItem } from '../../../../worlds/studio/placement.js';
import type { Draft } from '../lib/world-preferences';
import { Check, Trash2, LocateFixed, Download, PencilRuler, RotateCcw, Sparkles, Undo2, X } from 'lucide-react';
import { decorationLimits, decorations, putDecoration, furniture, identity, limits, original, parsePipe, samplePipe, type Design, type ObjectId } from '../lib/world-design';

const labels = { x:'左右',z:'前后',angle:'转向',scale:'比例' };
export function WorldEditor({onPreview, describe, trial, template, templates, onTemplateChange, onChange, onFinish, onHide, legacy}: {
  describe: ()=>import('../lib/world-design').SceneGeometry;
  onPreview: (id:string)=>void;
  template: WorldTemplate;
  templates: readonly WorldTemplate[];
  onTemplateChange: (id: string) => void;
  trial: Draft; onChange: (patch:Partial<Draft>)=>void; onFinish:(save:boolean)=>void;
  onHide: ()=>void;
  legacy?: { id:string; workspace:string }[];
}) {
  const [id,setId] = React.useState(trial.preview || 'library');
  const draft = trial.design;
  const baseline = React.useRef(draft);
  const [script,setScript] = React.useState(()=>decorations(draft).find(row=>row.id===id)?.pipe ?? draft.pipe);
  const [prompt,setPrompt] = React.useState(trial.request || '');
  const [starting,setStarting] = React.useState(false);
  const busy = !!trial.task || starting;
  const [error,setError] = React.useState('');
  const [history,setHistory] = React.useState<Design[]>([]);
  const [recovery,setRecovery] = React.useState<Design>();
  const [message,setMessage] = React.useState('');
  const objects = decorations(draft);
  const selected = objects.find(row=>row.id===id);
  const item = selected?.transform || draft.layout[id] || identity;
  const source = selected?.pipe ?? draft.pipe;
  const dirty = script !== source;
  const ranges = item.support === 'executive' ? {...limits,x:[-3.8,3.8],z:[-1.2,1.2]} :
    id === 'custom' || selected ? decorationLimits : limits;
  function choose(key:string, design=draft) {
    const object = decorations(design).find(row=>row.id===key);
    setId(object || Object.hasOwn(furniture,key) ? key : 'library');
    setScript(object?.pipe ?? design.pipe);
    onPreview(object?.id || '');
  }
  function apply(next:Design, remember=true, key=id, status='') {
    if (remember && JSON.stringify(next) !== JSON.stringify(draft)) setHistory(old=>[...old.slice(-29),draft]);
    choose(key,next);
    onChange({design:next,preview:key,task:undefined,request:undefined});
    setError('');
    setMessage(status);
  }
  function change(patch: Partial<typeof identity> & {color?:string}) {
    const transform = {...item,...patch};
    const next = selected ? putDecoration(draft,{...selected,transform}) :
      {...draft,layout:{...draft.layout,[id]:transform}};
    apply(next);
    if (selected) {
      try { placeItem(next,id,template); }
      catch(e) { setError((e as Error).message); }
    }
  }
  function remove() {
    if (!selected) return;
    const next = {...draft};
    if (id === 'custom') {
      next.pipe = '';
      delete next.name;
      next.layout = {...draft.layout};
      delete next.layout.custom;
    } else next.items = draft.items.filter(row=>row.id!==id);
    apply(next,true,'library','已移除「'+selected.name+'」');
  }
  function preview() {
    try {
      if (!parsePipe(script).length) throw Error('请输入有效的物件脚本');
      const next = selected ? putDecoration(draft,{...selected,pipe:script}) : {...draft,pipe:script};
      const key = selected?.id || 'custom';
      apply(placeItem(next,key,template,!selected && !draft.pipe),true,key,'已试摆');
    } catch (e) { setError((e as Error).message); }
  }
  function save() {
    try {
      for (const object of objects) {
        const before = decorations(baseline.current).find(row=>row.id===object.id);
        if (JSON.stringify(before)!==JSON.stringify(object)) placeItem(draft,object.id,template);
      }
      onFinish(true);
    } catch (e) { setError((e as Error).message); }
  }
  async function generate() {
    setMessage('');
    setStarting(true);
    setError('');
    try {
      const scene = describe();
      if (!scene) throw Error('房间正在加载，稍后重试');
      const { startDesign } = await import('../lib/world-design-workspace');
      const task = 'world-design-'+crypto.randomUUID();
      onChange({task,request:prompt});
      await startDesign(task,prompt,draft,template,id,scene);
    } catch (e) {
      onChange({task:undefined});
      setError((e as Error).message);
    } finally { setStarting(false); }
  }
  React.useEffect(()=>{
    if (!trial.task || starting) return;
    const controller = new AbortController();
    const {signal} = controller;
    const task = trial.task;
    void import('../lib/world-design-workspace').then(api=>api.awaitDesign(task,draft,template,signal)).then(next=>{
      if (signal.aborted) return;
      const changes = decorations(next).filter(row=>JSON.stringify(row)!==JSON.stringify(objects.find(old=>old.id===row.id)));
      const changed = changes.at(-1);
      if (changed) {
        const added = !objects.some(old=>old.id===changed.id);
        apply(next,true,changed.id,changes.length>1 ? '已更新 '+changes.length+' 件陈设' :
          (added?'已新增':'已修改')+'「'+changed.name+'」');
      } else {
        const key = (Object.keys(furniture) as ObjectId[]).find(key=>JSON.stringify(next.layout[key])!==JSON.stringify(draft.layout[key]));
        if (key) apply(next,true,key,'已修改「'+furniture[key]+'」');
        else if (next.theme!==draft.theme || next.plant!==draft.plant) apply(next,true,id,'已更新房间配色');
        else throw Error('方案没有产生变化，已保留原布局');
      }
      setPrompt('');
    }).catch(e=>{
      if (signal.aborted) return;
      onChange({task:undefined});
      setError(e.message);
    });
    return ()=>controller.abort();
  },[trial.task,starting]);
  React.useEffect(()=>{
    if (!legacy?.length || busy || history.length) return;
    let disposed = false;
    void import('../lib/world-design-workspace').then(async api=>{
      for (const session of legacy) {
        if (disposed) return;
        try {
          const next = await api.recoverDesign(draft,template,session.id,session.workspace);
          if (next && !disposed) { setRecovery(next); break; }
        } catch { /* Skip incomplete or incompatible workspaces. */ }
      }
    });
    return ()=>{ disposed=true; };
  },[busy,legacy,history.length]);
  function download() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([source],{type:'text/plain'}));
    a.download = 'office.pipe';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  }
  return <section className="world-detail world-editor" aria-label="布置房间">
    <div className="flex items-center justify-between"><strong>布置房间</strong>
      <button title={busy?'后台继续设计':'取消试摆'} onClick={()=>busy?onHide():onFinish(false)}><X /></button></div>
    {busy && <p>离开后仍会继续设计</p>}
    <fieldset disabled={busy}>
      <div className="flex items-center gap-2">模板
        <select className="min-w-0 flex-1" aria-label="房间模板" value={template.id}
          disabled={templates.length < 2 || dirty}
          onChange={event => onTemplateChange(event.target.value)}>
          {templates.map(item => <option key={item.id} value={item.id}>
            {item.name}{item.id === forestOffice.id ? ' · 默认' : ''}
          </option>)}
        </select>
      </div>
      <div className="world-finish">
        <select aria-label="房间配色" disabled={dirty} value={draft.theme ?? 0} onChange={e=>apply({...draft,theme:Number(e.target.value)})}>
          {['松林','青苔','桉树'].map((name,i)=><option key={i} value={i}>配色 · {name}</option>)}
        </select>
        <select aria-label="绿植" disabled={dirty} value={draft.plant ?? 0} onChange={e=>apply({...draft,plant:Number(e.target.value)})}>
          {['苔绿','银叶','秋枫'].map((name,i)=><option key={i} value={i}>绿植 · {name}</option>)}
        </select>
      </div>
      {recovery && !history.length && !dirty && <button onClick={()=>{
        apply(recovery,true,decorations(recovery).at(-1)?.id,'已恢复试摆');
        setRecovery(undefined);
      }}><RotateCcw/>恢复试摆 · {decorations(recovery).at(-1)?.name}</button>}
      <textarea maxLength={4000} aria-label="空间设计需求" value={prompt} onChange={e=>setPrompt(e.target.value)} placeholder="描述你想怎样布置房间" />
      <button className="design-action" onClick={generate} disabled={!prompt.trim()||dirty}><Sparkles/>{busy?'Moss 设计中…':'让 Moss 设计'}</button>
      {message && !error && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={dirty}>
      <div className="flex items-center gap-2">
        <select className="min-w-0 flex-1" aria-label="家具" value={id} onChange={e=>choose(e.target.value)}>
          {objects.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
          {Object.entries(furniture).filter(([key])=>key!=='custom' || !draft.pipe).map(([key,name])=><option key={key} value={key}>{name}</option>)}
        </select>
        {selected && <>
          <button title="定位物件" onClick={()=>onPreview(id)}><LocateFixed/></button>
          <button title="移除物件" onClick={remove}><Trash2/></button>
        </>}
        <input aria-label="主色" title="主色" type="color" value={item.color||'#815639'} onChange={e=>change({color:e.target.value})}/>
        <button title="恢复本件" onClick={()=>change(item.support === 'executive' ?
          {angle:0,scale:1,color:undefined} : {...identity,color:undefined})}><RotateCcw/></button>
      </div>
      {(Object.keys(limits) as Array<keyof typeof limits>).map(key=><label key={key}>{labels[key]}
        <input type="range" min={ranges[key][0]} max={ranges[key][1]} step={key==='angle'?1:.05}
          value={item[key]} onChange={e=>change({[key]:Number(e.target.value)})}/>
        <output>{Number(item[key].toFixed(2))}{key==='angle'?'°':key==='scale'?'×':'m'}</output>
      </label>)}
      </fieldset>
      <details hidden={!selected && !!draft.pipe}>
        <summary>Bob 脚本 · {source.split('\n').filter(Boolean).length} 行</summary>
        <textarea className="script" aria-label="Bob 脚本" spellCheck={false} value={script} onChange={e=>setScript(e.target.value)} />
        <div className="flex"><button onClick={()=>setScript(samplePipe)}>示例</button>
          {dirty && <button onClick={()=>{setScript(source);setError('');}}>取消</button>}
          <button onClick={preview}><PencilRuler/>试摆</button>
          <button title="导出 .pipe" disabled={!source||dirty} onClick={download}><Download/></button></div>
      </details>
    </fieldset>
    <div className="world-room-name flex items-center gap-2">另存为
      <input className="min-w-0 flex-1" type="text" aria-label="房间名称" placeholder="房间名称" maxLength={32}
        value={trial.name} disabled={busy} onChange={event=>onChange({name:event.target.value})}/>
    </div>
    <div className="flex items-center gap-1">
      <button disabled={busy||dirty||!history.length} title="撤销" onClick={()=>{apply(history.at(-1)!,false);setHistory(history.slice(0,-1));}}><Undo2/></button>
      <button disabled={busy||dirty} title="默认布局" onClick={()=>apply(original,true,'library')}><RotateCcw/>默认</button>
      <button className="ml-auto" onClick={()=>busy?onHide():onFinish(false)}>{busy?'收起':'放弃'}</button>
      <button className="design-action" disabled={busy||dirty||!trial.name.trim()} onClick={save}><Check/>保存</button>
    </div>
  </section>;
}
