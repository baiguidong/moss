import * as React from 'react';
import { createPortal } from 'react-dom';
import { Ellipsis, Trash2, Check, X, CloudRain, RotateCcw, Compass, ExternalLink, Layers, PanelLeftClose, PencilRuler, Presentation } from 'lucide-react';
import { WorldEditor } from './world-editor';
import { original, type SceneGeometry } from '../lib/world-design';
import { nextRoomName, saveRoom, type Draft, type Room, readRoom, readAtmosphere, roomKey, type Atmosphere } from '../lib/world-preferences';
import { forestOffice, worldTemplates, type WorldTemplate } from '../../../../worlds/studio/templates';
import { Armchair, ArrowLeft, BookOpen, ChevronRight, ClipboardCheck, Cloud, Folder, House, Lamp, List, Mail, MessagesSquare, Monitor, Moon, Notebook, Plus, Printer, RotateCw, Sun, Tags } from 'lucide-react';
import { loadWorldAssets, localDay, worldState, type WorldAsset, type WorldSource } from '../lib/world-state';
import type { PendingWorkItem } from '../lib/pending-work-items';
import type { Project } from '../types';
import './moss-world.css';

const stations = {
  dashboard: ['大屏', Presentation],
  menu: ['更多物件', List],
  chat: ['会话', Monitor], projects: ['项目', BookOpen], today: ['今日新增', Notebook],
  history: ['会话记录', MessagesSquare], work: ['运行中', List], pending: ['待处理', ClipboardCheck],
  mail: ['通知', Mail], output: ['成果', Printer], files: ['资料', Folder], bot: ['Moss', Armchair],
  machine: ['计算资源', Cloud],
} as const;
type Station = keyof typeof stations;
const ids = Object.keys(stations) as Station[];
type Props = WorldSource & {
  templates?: readonly WorldTemplate[];
  refresh: number;
  account?: string;
  onDetach?: (detached: boolean) => void;
  currentId: string | null;
  sessionState: 'ready' | 'loading' | 'error';
  notificationCenter: React.ReactNode;
  onSession: (id: string) => void;
  onNew: (project?: Project) => void;
  onProject: (project: Project, assets?: boolean) => void;
  onPending: (item: PendingWorkItem) => void;
  onInbox: () => void;
  onResources: () => void;
  onRefresh: () => Promise<void>;
};

function useClock() {
  const [now, setNow] = React.useState(Date.now);
  React.useEffect(() => {
    const update = () => setNow(Date.now());
    const timeout = setTimeout(update, Math.max(1, localDay(now).end - Date.now() + 25));
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [now]);
  return now;
}

function useFiles(projects: Project[], refresh: number) {
  const [result, setResult] = React.useState<{ files: WorldAsset[]; failures: number; loading: boolean }>({ files: [], failures: 0, loading: true });
  React.useEffect(() => {
    const abort = new AbortController();
    const timer = window.setTimeout(async () => {
      const data = await loadWorldAssets(projects, projectId => window.agentDesktop.listProjectAssets({ projectId }), abort.signal);
      if (!abort.signal.aborted) setResult({ ...data, loading: false });
    }, 180);
    return () => { abort.abort(); window.clearTimeout(timer); };
  }, [projects, refresh]);
  return result;
}

function Entry({ title, hint, onClick }: { title: string; hint?: string; onClick: () => void }) {
  return <button className="world-entry" onClick={onClick}>
    <span className="min-w-0 flex-1 truncate">{title}</span>
    {hint && <small className="max-w-[38%] truncate">{hint}</small>}
    <ChevronRight size={16} />
  </button>;
}

type EnvironmentProps = { value: Atmosphere; adjust: (patch: Partial<Atmosphere>) => void };

function Weather({ value: { night, rain }, adjust }: EnvironmentProps) {
  return <>
    <button title="昼夜切换" aria-pressed={night} onClick={() => adjust({ night: !night })}>
      {night ? <Moon /> : <Sun />}<span>{night ? '夜晚' : '白天'}</span>
    </button>
    <button title="雨天" aria-pressed={rain} onClick={() => adjust({ rain: !rain })}>
      <CloudRain /><span>雨天</span>
    </button>
  </>;
}

function Lighting({ value: { brightness }, adjust }: EnvironmentProps) {
  return <div className="world-lighting">
    <label>亮度<input type="range" min={0} max={100} value={brightness} aria-label="灯光亮度"
      onChange={event => adjust({ brightness: event.target.valueAsNumber })} />
      <output>{brightness}%</output>
    </label>
    <div role="group" aria-label="照明模式">
      {([0, 45, 100]).map((level, index) => <button key={level} aria-pressed={brightness === level}
        onClick={() => adjust({ brightness: level })}>{['熄灯', '柔和', '明亮'][index]}</button>)}
    </div>
  </div>;
}

function Environment(props: EnvironmentProps) {
  const [open, setOpen] = React.useState(false);
  const controls = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const doc = controls.current!.ownerDocument;
    const close = (event: PointerEvent) => {
      if (!controls.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    doc.addEventListener('pointerdown', close);
    doc.addEventListener('keydown', escape);
    return () => {
      doc.removeEventListener('pointerdown', close);
      doc.removeEventListener('keydown', escape);
    };
  }, [open]);
  return <div ref={controls} className="world-toolbar world-environment">
    <Weather {...props} />
    <button title="调节灯光" aria-expanded={open} onClick={() => setOpen(!open)}><Lamp /><span>灯光</span></button>
    {open && <Lighting {...props} />}
  </div>;
}

export default function MossWorld(props: Props) {
  const { projects, sessions, notifications, pending } = props;
  const [projectId, setProjectId] = React.useState<string | null>(null);
  const [focus, setFocus] = React.useState<Station | ''>('');
  const [fromDashboard, setFromDashboard] = React.useState(false);
  const [popup, setPopup] = React.useState<Window | null>(null);

  const [notice,setNotice] = React.useState('');
  const templates = props.templates ?? worldTemplates;
  const storageKey = roomKey(props.account, projectId);
  const [room, setRoom] = React.useState(() => readRoom(props.account, projectId, templates));
  const alternatives = React.useRef(new Map<string,Draft>());
  const [editing,setEditing] = React.useState(!!room.draft);
  const [manage,setManage] = React.useState<'rename'|'delete'>();
  const [name,setName] = React.useState('');
  const selected = room.rooms.find(item=>item.id===room.selected);
  const trial = editing ? room.draft : undefined;
  const template = templates.find(item => item.id === (trial?.templateId ?? room.active)) ?? forestOffice;
  const design = trial?.design ?? selected?.design ?? original;
  const legacy = React.useMemo(()=>projectId ? [] : sessions.flatMap(session=>
    session.title==='Moss 世界 · 空间设计' && !session.projectId && session.workspace && !session.busy
      ? [{id:session.id,workspace:session.workspace}] : []),[projectId,sessions]);
  React.useEffect(() => {
    const stored = readRoom(props.account, projectId, templates);
    alternatives.current.clear();
    setRoom(stored);
    setEditing(!!stored.draft);
    setPreview(stored.draft?.preview || '');
    setManage(undefined);
    setNotice('');
  }, [props.account, projectId, templates]);
  React.useEffect(() => {
    setZone(0);
    setFocus('');
    setFromDashboard(false);
    setLabels(false);
  }, [template]);
  function persist(next: Room) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setRoom(next);
      setNotice('');
      return true;
    } catch {
      setNotice('无法保存房间，请检查本地存储空间');
      return false;
    }
  }
  function switchRoom(id: string) {
    const target = room.rooms.find(item=>item.id===id);
    persist({...room,active:target?.templateId ?? id,selected:target?.id});
    setManage(undefined);
  }
  function editRoom() {
    if (!room.draft) {
      alternatives.current.clear();
      setRoom({...room,draft:{templateId:template.id,design,name:nextRoomName(room,template)}});
    }
    setZone(0);
    setPreview(room.draft?.preview || '');
    setManage(undefined);
    setEditing(true);
  }
  function finish(save:boolean){
    try {
      if (persist(save ? saveRoom(room,crypto.randomUUID()) : {...room,draft:undefined})) setEditing(false);
    } catch (e) { setNotice((e as Error).message); }
  }
  function updateRoom() {
    if (!selected) return;
    if (manage==='delete') {
      if (persist({...room,selected:undefined,rooms:room.rooms.filter(item=>item.id!==selected.id)})) setManage(undefined);
      return;
    }
    if (room.rooms.some(item=>item.id!==selected.id && item.name===name.trim())) {
      setNotice('已有同名房间，请换个名称');
      return;
    }
    if (persist({...room,rooms:room.rooms.map(item=>item.id===selected.id ? {...item,name:name.trim()} : item)})) setManage(undefined);
  }
  function detach(){
    const child=window.open('about:blank','_blank','popup,width=1270,height=795,resizable=yes');
    if(!child){setNotice('请允许此页打开独立窗口');return;}
    const target=child.document;
    target.title='Moss 世界';
    document.querySelectorAll('style,link[rel=stylesheet]').forEach(node=>target.head.append(node.cloneNode(true)));
    target.documentElement.lang='zh-CN';
    target.documentElement.style.cssText=document.documentElement.style.cssText;
    target.documentElement.dataset.theme=document.documentElement.dataset.theme || '';
    target.body.style.cssText='height:100dvh;margin:0;overflow:hidden';
    setNotice('');
    setPopup(child);
    props.onDetach?.(true);
  }
  React.useEffect(()=>{
    if(!popup)return;
    const close=()=>{setPopup(null);props.onDetach?.(false);};
    const closeChild=()=>popup.close();
    popup.addEventListener('pagehide',close);
    window.addEventListener('pagehide',closeChild);
    const poll=setInterval(()=>{if(popup.closed)close();},500);
    return ()=>{
      clearInterval(poll);
      window.removeEventListener('pagehide',closeChild);
      popup.removeEventListener('pagehide',close);
      if(!popup.closed)popup.close();
    };
  },[popup]);
  const [ready, setReady] = React.useState(false);
  const [turn,setTurn] = React.useState(0);
  const [zone, setZone] = React.useState(0);
  const atmosphereKey = JSON.stringify(['moss.atmosphere.v1',props.account]);
  const [atmosphere, setAtmosphere] = React.useState(() => readAtmosphere(atmosphereKey));
  React.useEffect(() => setAtmosphere(readAtmosphere(atmosphereKey)), [atmosphereKey]);
  function adjust(patch: Partial<Atmosphere>) {
    const next = { ...atmosphere, ...patch };
    setAtmosphere(next);
    try { localStorage.setItem(atmosphereKey, JSON.stringify(next)); }
    catch { setNotice('环境设置只在本次打开时生效'); }
  }
  const [labels, setLabels] = React.useState(false);
  const [fallback, setFallback] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [filter, setFilter] = React.useState('');
  const [showPanel, setShowPanel] = React.useState(false);
  const [revision, setRevision] = React.useState(0);
  const host = React.useRef<HTMLDivElement>(null);
  const markers = React.useRef<HTMLDivElement>(null);
  const studio = React.useRef<{ reset?:()=>void; describe:()=>SceneGeometry; update: (snapshot: unknown) => void } | null>(null);
  const now = useClock();
  const state = React.useMemo(() => worldState({ projects, sessions, notifications, pending }, projectId, now),
    [projects, sessions, notifications, pending, projectId, now]);
  const assets = useFiles(projects, props.refresh + revision);
  const files = React.useMemo(() => {
    const allowed = new Set((state.project ? [state.project] : state.projects).map(p => p.id));
    return assets.files.filter(file => allowed.has(file.project.id));
  }, [assets.files, state]);
  const results = files.filter(row => row.asset.sourceType === 'session_output');
  const uploads = files.filter(row => row.asset.sourceType !== 'session_output');
  const status = state.activity === 'waiting' ? '等待处理' : state.activity === 'working' ? '工作中' : '休息中';
  const current = state.active[0] || state.sessions.find(s => s.id === props.currentId) || state.sessions[0];
  const project = state.project;
  const counts: Partial<Record<Station, number>> = {
    projects: state.projects.length, chat: state.sessions.length, today: state.newSessions.length,
    pending: state.pending.length, mail: state.counts.unread, work: state.active.length,
    files: uploads.length, output: results.length,
  };
  const enabled = {
    dashboard: !!template.dashboard && !fallback, menu: true, machine: true,
    chat: !!state.sessions.length, history: !!state.sessions.length, work: !!state.active.length,
    bot: !!(state.sessions.length || state.pending.length), mail: !!notifications.length,
    pending: !!state.pending.length, projects: !!state.projects.length, today: !!state.newSessions.length,
    files: !!uploads.length, output: !!results.length,
  };
  const [preview, setPreview] = React.useState('');
  const snapshot = {
    ...atmosphere, plant: design.plant ?? 0, theme: design.theme ?? 0, zone, turn,
    focus: focus === 'menu' ? '' : focus, design, editing, enabled, preview: editing ? preview : '',
    daily: state.daily, sessionCount: state.sessions.length, files: uploads.length,
    sessionTitles: state.sessions.slice(0, 4).map(session => session.title || '新会话'),
    pendingTitles: state.pending.slice(0, 4).map(item => item.title),
    projectIds: state.projects.slice(0,18).map(p=>p.id),
    names: state.projects.slice(0,44).map(p=>p.name),
    reports: results.slice(0,3).map(({project,asset})=>({name:asset.name||asset.fileName,project:project.name})),
    resultCount: results.length, loading: assets.loading, failures:assets.failures,
    projects: state.projects.length, today: state.newSessions.length, active: state.active.length,
    pending: state.pending.length, unread: state.counts.unread, status, activity: state.activity,
    project: project?.name || 'Moss', scope: project?.id, title: current?.title || '新会话',
    messages: current?.messageCount || 0, latest: results[0]?.asset.id,
  };
  const latest = React.useRef(snapshot);
  latest.current = snapshot;
  React.useEffect(() => {
    setReady(false);
    setFallback(false);
    const abort = new AbortController();
    void template.load().then(async ({ mountStudio }) => {
      if (abort.signal.aborted) return;
      const runtime = await mountStudio(host.current, markers.current, (target: Station | {id:string} | {dashboard: Station})=>{
        if (typeof target === 'string') setFocus(target);
        else if ('dashboard' in target) {
          setFromDashboard(target.dashboard !== 'dashboard');
          setFocus(target.dashboard);
        }
        else goRoom(target.id);
      }, abort.signal, template);
      if (!runtime || abort.signal.aborted) return;
      studio.current = runtime;
      runtime.update(latest.current);
      setReady(true);
    }).catch(error => {
      if (!abort.signal.aborted) {
        console.error('Moss World', error);
        setFallback(true);
        setFocus('menu');
      }
    });
    return () => { abort.abort(); studio.current = null; };
  }, [popup, template]);
  React.useEffect(() => { studio.current?.update(latest.current); });
  React.useEffect(() => {
    setFilter('');
    setShowPanel(false);
    if (!focus) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented) goBack(); };
    const target=popup||window;
    target.addEventListener('keydown', close);
    const timer = setTimeout(() => setShowPanel(true), focus === 'menu' || fallback || matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 400);
    return () => { target.removeEventListener('keydown', close); clearTimeout(timer); };
  }, [focus, fallback, popup, fromDashboard]);
  React.useEffect(() => { if (projectId && !project) setProjectId(null); }, [projectId, project]);

  async function refresh() {
    setFailed(false);
    try { await props.onRefresh(); } catch { setFailed(true); }
    setRevision(n => n + 1);
  }
  const match = (title: string) => title.toLowerCase().includes(filter.trim().toLowerCase());
  function goBack() {
    setFocus(fromDashboard ? 'dashboard' : '');
    setFromDashboard(false);
  }
  const goRoom = (id: string | null) => { setProjectId(id); setFocus(''); setZone(0); setFromDashboard(false); };
  function panel() {
    const search = <input type="search" value={filter} placeholder="搜索" onChange={event => setFilter(event.target.value)} />;
    if (focus === 'menu') return <>
      {fallback && <p>此设备无法显示 3D 场景</p>}
      {!fallback && <>
        <div className="world-menu-actions">
          <button title="左转 90°" onClick={()=>setTurn(n=>n-1)}><RotateCcw /></button>
          <button title="正面视角" onClick={()=>{setZone(0);studio.current?.reset?.();}}><Compass/></button>
          <button title="右转 90°" onClick={()=>setTurn(n=>n+1)}><RotateCw /></button>
          <button title="切换物件标签" aria-pressed={labels} onClick={()=>{setLabels(!labels);goBack();}}><Tags /></button>
          <button title="刷新" onClick={refresh}><RotateCw /></button>
        </div>
        <Environment value={atmosphere} adjust={adjust}/>
      </>}
      <button onClick={() => props.onNew(project)}><Plus />新建会话</button>
      {ids.filter(id => id !== 'menu' && enabled[id]).map(id => {
        const [label, Icon] = stations[id];
        return <button key={id} className="world-entry" onClick={() => setFocus(id)}>
          <Icon /><span className="flex-1 text-left">{label}</span>{counts[id]}<ChevronRight />
        </button>;
      })}
    </>;
    if (focus === 'mail') return props.notificationCenter;
    if (focus === 'pending') return <>
      <button onClick={props.onInbox}><ClipboardCheck />全部待处理与通知 · {state.counts.total}</button>
      {state.pending.map(item => <Entry key={item.id} title={item.title} hint={item.context} onClick={() => props.onPending(item)} />)}
      {!state.pending.length && <p>暂无待处理事项</p>}
    </>;
    if (focus === 'projects') return <>
      {search}
      {project && <button onClick={() => props.onProject(project)}><Folder />打开当前项目</button>}
      {state.projects.filter(p => match(p.name)).map(p => <Entry key={p.id} title={p.name} hint={state.today(p) ? '今日新增' : '进入项目空间'} onClick={() => goRoom(p.id)} />)}
      {!state.projects.length && <p>暂无项目</p>}
    </>;
    if (focus === 'output' || focus === 'files') {
      const list = focus === 'output' ? results : uploads;
      return <>
        {search}
        {assets.failures > 0 && <button onClick={refresh}><RotateCw />有 {assets.failures} 个项目未能读取，重试</button>}
        {assets.loading ? <p>正在读取项目文件</p> : !list.length && <p>暂无{stations[focus][0]}</p>}
        {list.filter(f => match(f.asset.name || f.asset.fileName)).map(({ project, asset }) =>
          <Entry key={project.id + ':' + asset.id} title={asset.name || asset.fileName} hint={project.name} onClick={() => props.onProject(project, true)} />)}
      </>;
    }
    if (focus === 'machine') return <button onClick={props.onResources}><Cloud />打开资源概览</button>;
    const list = focus === 'today' ? state.newSessions : focus === 'work' ? state.active : state.sessions;
    return <>
      {focus === 'bot' && <p>{status} · {state.active.length} 个会话运行中</p>}
      {focus === 'bot' && state.pending.length > 0 && <button onClick={() => setFocus('pending')}><ClipboardCheck />查看待处理</button>}
      <button onClick={() => props.onNew(project)}><Plus />新建会话</button>
      {search}
      {list.filter(s => match(s.title)).map(s => <Entry key={s.id} title={s.title || '未命名会话'}
        hint={s.busy ? '运行中' : s.messageCount + ' 条消息'} onClick={() => props.onSession(s.id)} />)}
      {!list.length && <p>{focus === 'today' ? '今天暂无新增会话' : '暂无会话'}</p>}
    </>;
  }

  const view = <div className="moss-world" data-activity={state.activity} data-template={template.id} data-focus={focus}
    style={popup ? { position: 'fixed', inset: 0 } : undefined}>
    <div ref={host} className="world-stage" />
    <div className="world-hover" aria-hidden="true" />
    {!ready && !fallback && <div className="world-loading">正在布置工作室…</div>}
    {!editing && <div className="world-tools">
    <div className="world-toolbar">
      {focus ? <button onClick={goBack}><ArrowLeft />{fromDashboard ? '返回大屏' : '返回房间'}</button> : <>
        {project && <button title="返回主工作室" onClick={() => goRoom(null)}><House /></button>}
        {project && <button className="world-project" onClick={() => props.onProject(project)}><span className="truncate">{project.name}</span></button>}
      </>}
      {!focus && (templates.length > 1 || room.rooms.length > 0) && <label className="world-template" title="切换房间模板">
        <Layers /><span>{selected?.name ?? template.name}</span>
        <select aria-label="切换房间模板" value={selected?.id ?? template.id} onChange={e=>switchRoom(e.target.value)}>
          <optgroup label="内置模板">
            {templates.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
          </optgroup>
          {room.rooms.length>0 && <optgroup label="我的房间">
            {room.rooms.filter(row=>templates.some(t=>t.id===row.templateId)).map(row=>
              <option key={row.id} value={row.id}>{row.name}</option>)}
          </optgroup>}
        </select>
      </label>}
      {!focus && selected && <button title="管理房间" aria-expanded={!!manage} onClick={()=>{
        setName(selected.name); setManage(manage ? undefined : 'rename'); setNotice('');
      }}><Ellipsis/></button>}
      {!focus && <button title={room.draft?'继续试摆':'布置房间'} onClick={editRoom}><PencilRuler /><span>{room.draft?'继续试摆':'布置'}</span></button>}
      <button title={popup?'回到主窗口':'独立窗口'} onClick={()=>popup?popup.close():detach()}>
        {popup?<PanelLeftClose/>:<ExternalLink/>}
      </button>
    </div>
    </div>}
    {!focus && !editing && selected && manage && <form className="world-detail world-room-manager" aria-label="管理房间"
      onSubmit={e=>{e.preventDefault();updateRoom();}} onKeyDown={e=>{if(e.key==='Escape')setManage(undefined);}}>
      {manage==='delete' ? <strong>确认删除「{selected.name}」？</strong> :
        <input type="text" aria-label="重命名房间" maxLength={32} value={name} autoFocus onChange={e=>setName(e.target.value)}/>}
      <div className="flex gap-2">
        {manage==='rename' && <button type="button" title="删除房间" onClick={()=>setManage('delete')}><Trash2/></button>}
        <button className="ml-auto" type="button" onClick={()=>{setManage(undefined);setNotice('');}}><X/>取消</button>
        <button type="submit" disabled={manage==='rename' && !name.trim()}><Check/>{manage==='delete'?'确认删除':'重命名'}</button>
      </div>
    </form>}
    {notice && <div role="alert" className="world-retry">{notice}</div>}
    {trial && <WorldEditor onPreview={setPreview} describe={()=>studio.current?.describe()} key={storageKey+template.id}
      trial={trial} template={template} templates={templates} legacy={legacy}
      onTemplateChange={active => {
        const target = templates.find(t=>t.id===active)!;
        alternatives.current.set(template.id,trial);
        const next = alternatives.current.get(active) ?? {templateId:active,design:original,name:nextRoomName(room,target)};
        setPreview(next.preview || '');
        persist({...room,draft:next});
      }}
      onChange={patch=>{
        if (!persist({...room,draft:{...trial,...patch}}) && patch.task) throw Error('无法保留设计任务，请检查本地存储空间');
      }}
      onHide={()=>setEditing(false)} onFinish={finish}/>}
    {editing && <div className="world-orbit">
      <button title="回到全景" onClick={()=>{setPreview('');studio.current?.reset?.();}}><Compass/></button>
    </div>}
    {(failed || assets.failures > 0 || props.sessionState === 'error') && <button className="world-retry" onClick={refresh}>读取失败，重试</button>}
    <div ref={markers} hidden={!ready || !!focus || editing || !labels}>
      {ids.map(id => {
        const [text, Icon] = stations[id];
        return <button key={id} hidden disabled={!enabled[id]} className="world-pin" data-pin={id} onClick={() => setFocus(id)}><Icon />{text} {counts[id]}</button>;
      })}
    </div>
    {(!focus || focus === 'dashboard') && !editing && <div className="world-dock">
      {((enabled.dashboard ? ['dashboard','chat','projects','pending'] : ['chat','projects','pending']) as Station[]).map(id => {
        const [name, Icon] = stations[id];
        return <button key={id} disabled={!enabled[id]} title={name} aria-label={name} aria-pressed={id === focus} onClick={() => {
          setFromDashboard(focus === 'dashboard' && id !== 'dashboard');
          setFocus(id === focus ? '' : id);
        }}><Icon /><span>{name}</span>{id === 'pending' && !!state.pending.length && <b>{state.pending.length}</b>}</button>;
      })}
      <button title="更多物件" aria-label="更多物件" onClick={() => { setFromDashboard(focus === 'dashboard'); setFocus('menu'); }}><List /></button>
    </div>}
    {!focus && !editing && !fallback && <div className="world-zones">
      {template.camera.zones.map(({x, name}) => <button key={x} aria-pressed={zone === x} onClick={() => setZone(x)}>{name}</button>)}
    </div>}
    {focus === 'dashboard' && <div className="world-dashboard-links">
      {(['chat','projects','today','work','pending','mail','files','output','history','machine','bot'] as Station[]).map(id => {
        const [name, Icon] = stations[id];
        return <button key={id} disabled={!enabled[id]} onClick={() => { setFromDashboard(true); setFocus(id); }}>
          <Icon size={17}/>{name}<span>{id === 'bot' ? status : counts[id]}</span>
        </button>;
      })}
    </div>}
    {focus && focus !== 'dashboard' && showPanel && <section className="world-detail" data-station={focus} aria-label={stations[focus][0]}>
      <h3>{stations[focus][0]}</h3>{panel()}
    </section>}
  </div>;
  return popup ? <>
    {createPortal(view,popup.document.body)}
    <div className="world-placeholder">
      <button onClick={()=>popup.focus()}><ExternalLink/>显示独立窗口</button>
      <button onClick={()=>popup.close()}><PanelLeftClose/>回到主窗口</button>
    </div>
  </> : view;
}
