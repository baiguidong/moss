import * as React from 'react';
import { forestOffice, type WorldTemplate } from '../../../../worlds/studio/templates';
import { Check, Download, PencilRuler, RotateCcw, Sparkles, Undo2, X } from 'lucide-react';
import { furniture, identity, limits, original, parsePipe, proposeDesign, samplePipe, type Design, type ObjectId } from '../lib/world-design';

const labels = { x:'左右',z:'前后',angle:'转向',scale:'比例' };
export function WorldEditor({initial, template, templates, onTemplateChange, onChange, onFinish}: {
  template: WorldTemplate;
  templates: readonly WorldTemplate[];
  onTemplateChange: (id: string) => void;
  initial: Design; onChange: (next:Design)=>void; onFinish:(save:boolean)=>void;
}) {
  const [id,setId] = React.useState<ObjectId>('library');
  const [draft,setDraft] = React.useState(initial);
  const [script,setScript] = React.useState(initial.pipe);
  const [prompt,setPrompt] = React.useState('');
  const [busy,setBusy] = React.useState(false);
  const [error,setError] = React.useState('');
  const [history,setHistory] = React.useState<Design[]>([]);
  const mounted = React.useRef(true);
  React.useEffect(()=>{ mounted.current=true; return ()=>{ mounted.current=false; }; },[]);
  const item = draft.layout[id] || identity;
  function apply(next: Design, remember=true) {
    if (remember) setHistory(old=>[...old.slice(-29),draft]);
    setDraft(next);
    setScript(next.pipe);
    onChange(next);
    setError('');
  }
  function change(patch: Partial<typeof item>) {
    apply({...draft,layout:{...draft.layout,[id]:{...item,...patch}}});
  }
  function preview() {
    try { parsePipe(script);apply({...draft,pipe:script}); }
    catch (e) { setError((e as Error).message); }
  }
  async function generate() {
    setBusy(true);
    setError('');
    try {
      const next = await proposeDesign(prompt,draft,template);
      if (mounted.current) {
        apply(next);
        if (next.pipe!==draft.pipe) setId('custom');
      }
    } catch (e) { if (mounted.current) setError((e as Error).message); }
    finally { if (mounted.current) setBusy(false); }
  }
  function download() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([draft.pipe],{type:'text/plain'}));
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
          disabled={templates.length < 2 || script !== draft.pipe}
          onChange={event => onTemplateChange(event.target.value)}>
          {templates.map(item => <option key={item.id} value={item.id}>
            {item.name}{item.id === forestOffice.id ? ' · 默认' : ''}
          </option>)}
        </select>
      </div>
      <textarea aria-label="空间设计需求" value={prompt} onChange={e=>setPrompt(e.target.value)} placeholder="在主桌右侧设计一座黄铜与翡翠雕塑" />
      <button className="design-action" onClick={generate} disabled={!prompt.trim()||script!==draft.pipe}><Sparkles/>{busy?'Moss 设计中…':'让 Moss 设计'}</button>
      <div className="flex items-center gap-2">
        <select className="flex-1" aria-label="家具" value={id} onChange={e=>setId(e.target.value as ObjectId)}>
          {Object.entries(furniture).map(([key,name])=><option key={key} value={key}>{name}</option>)}
        </select>
        <input aria-label="主色" title="主色" type="color" value={item.color||'#815639'} onChange={e=>change({color:e.target.value})}/>
        <button title="恢复本件" onClick={()=>change({...identity,color:undefined})}><RotateCcw/></button>
      </div>
      {(Object.keys(limits) as Array<keyof typeof limits>).map(key=><label key={key}>{labels[key]}
        <input type="range" min={limits[key][0]} max={limits[key][1]} step={key==='angle'?1:.05}
          value={item[key]} onChange={e=>change({[key]:Number(e.target.value)})}/>
        <output>{Number(item[key].toFixed(2))}{key==='angle'?'°':key==='scale'?'×':'m'}</output>
      </label>)}
      <details open={id==='custom'||script!==draft.pipe}>
        <summary>Bob 脚本 · {draft.pipe.split('\n').filter(Boolean).length} 行</summary>
        <textarea className="script" aria-label="Bob 脚本" spellCheck={false} value={script} onChange={e=>setScript(e.target.value)} />
        <div className="flex"><button onClick={()=>setScript(samplePipe)}>示例</button>
          <button onClick={preview}><PencilRuler/>试摆</button>
          <button title="导出 .pipe" disabled={!draft.pipe||script!==draft.pipe} onClick={download}><Download/></button></div>
      </details>
    </fieldset>
    {error && <p role="alert">{error}</p>}
    <div className="flex items-center gap-1">
      <button disabled={busy||!history.length} title="撤销" onClick={()=>{apply(history.at(-1)!,false);setHistory(history.slice(0,-1));}}><Undo2/></button>
      <button disabled={busy} title="默认布局" onClick={()=>apply(original)}><RotateCcw/>默认</button>
      <button className="design-action ml-auto" disabled={busy||script!==draft.pipe} onClick={()=>onFinish(true)}><Check/>保存</button>
    </div>
  </section>;
}
