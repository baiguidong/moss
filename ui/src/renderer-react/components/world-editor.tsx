import * as React from 'react';
import { forestOffice, type WorldTemplate } from '../../../../worlds/studio/templates';
import { placeItem } from '../../../../worlds/studio/placement.js';
import { Check, Trash2, LocateFixed, Download, PencilRuler, RotateCcw, Sparkles, Undo2, X } from 'lucide-react';
import { decorationLimits, decorations, putDecoration, furniture, identity, limits, original, parsePipe, proposeDesign, samplePipe, type Design, type ObjectId } from '../lib/world-design';

const labels = { x:'左右',z:'前后',angle:'转向',scale:'比例' };
export function WorldEditor({onPreview, describe, initial, template, templates, onTemplateChange, onChange, onFinish}: {
  describe: ()=>import('../lib/world-design').SceneGeometry;
  onPreview: (id:string)=>void;
  template: WorldTemplate;
  templates: readonly WorldTemplate[];
  onTemplateChange: (id: string) => void;
  initial: Design; onChange: (next:Design)=>void; onFinish:(save:boolean)=>void;
}) {
  const [id,setId] = React.useState('library');
  const [draft,setDraft] = React.useState(initial);
  const baseline = React.useRef(initial);
  const [script,setScript] = React.useState(initial.pipe);
  const [prompt,setPrompt] = React.useState('');
  const [busy,setBusy] = React.useState(false);
  const [error,setError] = React.useState('');
  const [history,setHistory] = React.useState<Design[]>([]);
  const mounted = React.useRef(true);
  React.useEffect(()=>{ mounted.current=true; return ()=>{ mounted.current=false; }; },[]);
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
    setDraft(next);
    choose(key,next);
    onChange(next);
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
    setBusy(true);
    setError('');
    try {
      const scene = describe();
      if (!scene) throw Error('房间正在加载，稍后重试');
      const next = await proposeDesign(prompt,draft,template,id,scene);
      if (!mounted.current) return;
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
    } catch (e) { if (mounted.current) setError((e as Error).message); }
    finally { if (mounted.current) setBusy(false); }
  }
  function download() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([source],{type:'text/plain'}));
    a.download = 'office.pipe';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  }
  return <section className="world-detail world-editor" aria-label="布置房间">
    <div className="flex items-center justify-between"><strong>布置房间</strong>
      <button title="取消试摆" onClick={()=>onFinish(false)}><X /></button></div>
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
      <textarea aria-label="空间设计需求" value={prompt} onChange={e=>setPrompt(e.target.value)} placeholder="描述你想怎样布置房间" />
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
    <div className="flex items-center gap-1">
      <button disabled={busy||dirty||!history.length} title="撤销" onClick={()=>{apply(history.at(-1)!,false);setHistory(history.slice(0,-1));}}><Undo2/></button>
      <button disabled={busy||dirty} title="默认布局" onClick={()=>apply(original,true,'library')}><RotateCcw/>默认</button>
      <button className="design-action ml-auto" disabled={busy||dirty} onClick={save}><Check/>保存</button>
    </div>
  </section>;
}
