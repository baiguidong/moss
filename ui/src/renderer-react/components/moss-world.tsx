import * as React from 'react';
import { createPortal } from 'react-dom';
import { CloudRain, RotateCcw, Compass, ExternalLink, Layers, PanelLeftClose, PencilRuler, Presentation, RefreshCw, ZoomIn, ZoomOut, ChevronDown, Scan } from 'lucide-react';
import { decorations, furniture, original, type SceneGeometry } from '../lib/world-design';
import { legacyRooms, readAtmosphere, type Atmosphere, type RoomView, type WorldContext } from '../lib/world-preferences';
import { forestOffice, worldTemplates, type WorldTemplate } from '../../../../worlds/studio/templates';
import { Armchair, ArrowLeft, BookOpen, ChevronRight, ClipboardCheck, Cloud, Folder, Lamp, List, Mail, MessagesSquare, Monitor, Moon, Notebook, Plus, Printer, RotateCw, Sun, Tags } from 'lucide-react';
import { localDay, worldState, type WorldSource } from '../lib/world-state';
import type { PendingWorkItem } from '../lib/pending-work-items';
import './moss-world.css';

const stations = {
  dashboard: ['大屏', Presentation],
  menu: ['更多物件', List],
  chat: ['会话', Monitor], rooms: ['房间', BookOpen], today: ['今日新增', Notebook],
  history: ['会话记录', MessagesSquare], work: ['运行中', List], pending: ['待处理', ClipboardCheck],
  mail: ['通知', Mail], output: ['我的房间', Printer], files: ['物件', Folder], bot: ['Moss', Armchair],
  machine: ['计算资源', Cloud],
} as const;
type Station = keyof typeof stations;
const ids = Object.keys(stations) as Station[];
type Props = WorldSource & {
  templates?: readonly WorldTemplate[];
  account?: string;
  onDetach?: (detached: boolean) => void;
  currentId: string | null;
  sessionState: 'ready' | 'loading' | 'error';
  notificationCenter: React.ReactNode;
  onSession: (id: string) => void;
  onNew: () => void;
  onDesign: (name: string, context: WorldContext) => Promise<void>;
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
  const { sessions, notifications, pending } = props;
  const [focus, setFocus] = React.useState<Station | ''>('');
  const [inspect, setInspect] = React.useState('');
  const [fromDashboard, setFromDashboard] = React.useState(false);
  const [popup, setPopup] = React.useState<Window | null>(null);
  const [notice,setNotice] = React.useState('');
  const [opening,setOpening] = React.useState(false);
  const templates = props.templates ?? worldTemplates;
  const [library,setLibrary] = React.useState<RoomView>();
  const request = React.useRef(0);
  const loadLibrary = React.useCallback(async (id?:string, initial=false)=>{
    const version = ++request.current;
    try {
      const next = await window.agentDesktop.worldRooms(id ? { action:'select',id } :
        { action:'list',legacy:initial ? legacyRooms(props.account) : undefined });
      if (version===request.current) {
        setLibrary(previous => {
          if (previous?.selected !== next.selected || previous.rooms.length !== next.rooms.length) return next;
          const unchanged = next.rooms.every((room, index) =>
            room.id === previous.rooms[index].id && room.version === previous.rooms[index].version);
          return unchanged ? previous : next;
        });
        setNotice('');
      }
    } catch {
      if (version===request.current) setNotice('房间读取失败，请重试');
    }
  },[props.account]);
  React.useEffect(()=>{
    void loadLibrary(undefined,true);
    const off = window.agentDesktop.onWorldRoomsChanged(()=>void loadLibrary());
    return ()=>{request.current++;off();};
  },[loadLibrary]);
  const rooms = library?.rooms ?? [];
  const selected = rooms.find(room=>room.id===library?.selected);
  const template = templates.find(item=>item.id===(selected?.templateId ?? library?.selected)) ?? forestOffice;
  const roomName = selected?.name ?? template.name;
  const currentRoom = selected?.id ?? template.id;
  const design = selected?.design ?? original;
  const choices = [
    ...templates.map(item=>({id:item.id,name:item.name,hint:'内置模板'})),
    ...rooms.map(room=>({id:room.id,name:room.name,hint:'自定义房间'})),
  ];
  React.useEffect(()=>{
    setZone(0);
    setInspect('');
    setFocus('');
    setFromDashboard(false);
    setLabels(false);
  }, [currentRoom]);

  function switchRoom(id:string) {
    void loadLibrary(id);
    setFocus('');
    setFromDashboard(false);
  }

  async function startDesign() {
    if (opening || !library) return;
    setOpening(true);
    setNotice('');
    try {
      await props.onDesign(roomName,{
        roomId:currentRoom, version:selected?.version ?? 0, focused:inspect || undefined,
        geometry:studio.current?.describe().geometry,
      });
      if (popup) window.focus();
    } catch (error) {
      setNotice((error as Error).message || '无法打开会话');
    } finally { setOpening(false); }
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
  const [visiblePanel, setVisiblePanel] = React.useState<Station | ''>('');
  const host = React.useRef<HTMLDivElement>(null);
  const markers = React.useRef<HTMLDivElement>(null);
  const studio = React.useRef<{ reset?:()=>void; zoom:(factor:number)=>void; describe:()=>SceneGeometry; update: (snapshot: unknown) => void } | null>(null);
  const now = useClock();
  const state = React.useMemo(() => worldState({ sessions, notifications, pending }, now),
    [sessions, notifications, pending, now]);
  const allObjects = React.useMemo(() => [
    ...decorations(design).map(row=>({id:row.id,name:row.name})),
    ...Object.entries(furniture).filter(([id])=>id!=='custom').map(([id,name])=>({id,name})),
  ], [design]);
  // Keep the same angle while a chat updates an item in a detached viewer.
  React.useEffect(() => {
    if (inspect && !allObjects.some(item => item.id === inspect)) setInspect('');
  }, [allObjects, inspect]);
  const status = state.activity === 'waiting' ? '等待处理' : state.activity === 'working' ? '工作中' : '休息中';
  const current = state.active[0] || state.sessions.find(s => s.id === props.currentId) || state.sessions[0];
  const counts: Partial<Record<Station, number>> = {
    rooms: choices.length, chat: state.sessions.length, today: state.newSessions.length,
    pending: state.pending.length, mail: state.counts.unread, work: state.active.length,
    files: allObjects.length, output: rooms.length,
  };
  const enabled = {
    dashboard: !!template.dashboard && !fallback, menu: true, machine: true,
    chat: !!state.sessions.length, history: !!state.sessions.length, work: !!state.active.length,
    bot: !!(state.sessions.length || state.pending.length), mail: !!notifications.length,
    pending: !!state.pending.length, rooms: true, today: !!state.newSessions.length,
    files: true, output: true,
  };
  React.useEffect(()=>{
    if (!inspect) return;
    const target=popup || window;
    const escape=(event:KeyboardEvent)=>{if (event.key==='Escape' && !event.defaultPrevented) setInspect('');};
    target.addEventListener('keydown',escape);
    return ()=>target.removeEventListener('keydown',escape);
  },[inspect,popup]);
  const snapshot = {
    ...atmosphere, plant: design.plant ?? 0, theme: design.theme ?? 0, zone, turn,
    focus: focus === 'menu' ? '' : focus, design, enabled, preview: inspect,
    daily: state.daily, sessionCount: state.sessions.length, files: allObjects.length,
    sessionTitles: state.sessions.slice(0, 4).map(session => session.title || '新会话'),
    pendingTitles: state.pending.slice(0, 4).map(item => item.title),
    roomIds: choices.slice(0,18).map(room=>room.id),
    names: choices.slice(0,18).map(room=>room.name), objectNames: allObjects.slice(0,3).map(row=>row.name),
    reports: rooms.slice(0,3).map(room=>({name:room.name,template:templates.find(t=>t.id===room.templateId)?.name ?? ''})),
    resultCount: rooms.length, loading: !library, failures:notice ? 1 : 0,
    rooms: choices.length, today: state.newSessions.length, active: state.active.length,
    pending: state.pending.length, unread: state.counts.unread, status, activity: state.activity,
    roomName, scope: currentRoom, title: current?.title || '新会话',
    messages: current?.messageCount || 0, latest: rooms[0]?.id,
  };
  const latest = React.useRef(snapshot);
  latest.current = snapshot;
  const waitingForLibrary = !library && !notice;
  React.useEffect(() => {
    if (waitingForLibrary) return;
    setReady(false);
    setFallback(false);
    const abort = new AbortController();
    void template.load().then(async ({ mountStudio }) => {
      if (abort.signal.aborted) return;
      const runtime = await mountStudio(host.current, markers.current, (target: Station | {id:string} | {dashboard: Station} | {object:string})=>{
        if (typeof target === 'string') setFocus(target);
        else if ('object' in target) {
          if (!latest.current.focus) setInspect(target.object);
        }
        else if ('dashboard' in target) {
          setFromDashboard(target.dashboard !== 'dashboard');
          setFocus(target.dashboard);
        }
        else switchRoom(target.id);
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
  }, [popup, template, waitingForLibrary]);
  React.useEffect(() => { studio.current?.update(latest.current); });
  React.useEffect(() => {
    setFilter('');
    setVisiblePanel('');
    if (!focus) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented) goBack(); };
    const target=popup||window;
    target.addEventListener('keydown', close);
    const timer = focus === 'dashboard' ? undefined : setTimeout(() => setVisiblePanel(focus),
      focus === 'menu' || fallback || target.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 400);
    return () => { target.removeEventListener('keydown', close); clearTimeout(timer); };
  }, [focus, fallback, popup, fromDashboard]);

  async function refresh() {
    setFailed(false);
    try { await props.onRefresh(); } catch { setFailed(true); }
    await loadLibrary();
  }
  const match = (title: string) => title.toLowerCase().includes(filter.trim().toLowerCase());
  function goBack() {
    setFocus(fromDashboard ? 'dashboard' : '');
    setFromDashboard(false);
  }
  function panel() {
    const search = <input type="search" value={filter} aria-label="搜索" placeholder="搜索" onChange={event => setFilter(event.target.value)} />;
    const noMatches = <p role="status">没有匹配的结果</p>;
    if (focus === 'menu') return <>
      {fallback && <p>此设备无法显示 3D 场景</p>}
      {!fallback && <>
        <div className="world-menu-actions">
          <button title="左转 90°" onClick={()=>setTurn(n=>n-1)}><RotateCcw /></button>
          <button title="正面视角" onClick={()=>{setZone(0);studio.current?.reset?.();}}><Compass/></button>
          <button title="右转 90°" onClick={()=>setTurn(n=>n+1)}><RotateCw /></button>
          <button title="切换物件标签" aria-pressed={labels} onClick={()=>{setLabels(!labels);goBack();}}><Tags /></button>
          <button title="刷新" onClick={refresh}><RefreshCw /></button>
        </div>
        <Environment value={atmosphere} adjust={adjust}/>
      </>}
      <button onClick={() => props.onNew()}><Plus />新建会话</button>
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
    if (focus === 'rooms' || focus === 'output') {
      const list = focus === 'rooms' ? choices : choices.slice(templates.length);
      const matches = list.filter(row=>match(row.name));
      return <>
        {search}
        {matches.map(row=><Entry key={row.id} title={row.name}
          hint={currentRoom===row.id?'当前房间':row.hint} onClick={()=>switchRoom(row.id)}/>)}
        {!list.length ? <p>暂无自定义房间</p> : !matches.length && noMatches}
      </>;
    }
    if (focus === 'files') {
      const matches = allObjects.filter(row=>match(row.name));
      return <>
        {search}
        {matches.map(row=><Entry key={row.id} title={row.name} onClick={()=>{
          setFocus(''); setFromDashboard(false); setInspect(row.id);
        }}/>)}
        {!matches.length && noMatches}
      </>;
    }
    if (focus === 'machine') return <button onClick={props.onResources}><Cloud />打开资源概览</button>;
    const list = focus === 'today' ? state.newSessions : focus === 'work' ? state.active : state.sessions;
    const matches = list.filter(s => match(s.title || '未命名会话'));
    return <>
      {focus === 'bot' && <p>{status} · {state.active.length} 个会话运行中</p>}
      {focus === 'bot' && state.pending.length > 0 && <button onClick={() => setFocus('pending')}><ClipboardCheck />查看待处理</button>}
      <button onClick={() => props.onNew()}><Plus />新建会话</button>
      {search}
      {matches.map(s => <Entry key={s.id} title={s.title || '未命名会话'}
        hint={s.busy ? '运行中' : s.messageCount + ' 条消息'} onClick={() => props.onSession(s.id)} />)}
      {!list.length ? <p>{props.sessionState==='loading' ? '正在加载会话' : props.sessionState==='error' ? '会话读取失败' :
        focus === 'today' ? '今天暂无新增会话' : focus === 'work' ? '暂无运行中的会话' : '暂无会话'}</p> : !matches.length && noMatches}
    </>;
  }

  const designButton = <button title="在会话中设计" disabled={opening||!library||(!ready&&!fallback)} onClick={startDesign}>
    <PencilRuler/><span>{opening?'打开中…':'设计'}</span>
  </button>;
  const picker = <label className="world-picker" title="聚焦物件">
    <Scan/><span>{inspect ? allObjects.find(row=>row.id===inspect)?.name : '物件'}</span><ChevronDown/>
    <select value={inspect} aria-label="聚焦物件" onChange={e=>setInspect(e.target.value)}>
      <option value="" disabled>聚焦物件</option>
      {allObjects.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
    </select>
  </label>;
  const view = <div className="moss-world" data-activity={state.activity} data-template={template.id} data-focus={focus}
    style={popup ? { position: 'fixed', inset: 0 } : undefined}>
    <div ref={host} className="world-stage" />
    <div className="world-hover" aria-hidden="true" />
    {!ready && !fallback && <div className="world-loading">正在打开房间…</div>}
    {!inspect && <div className="world-tools">
    <div className="world-toolbar">
      {focus ? <button onClick={goBack}><ArrowLeft />{fromDashboard ? '返回大屏' : '返回房间'}</button> : null}
      {!focus && <label className="world-template" title="切换房间">
        <Layers /><span title={roomName}>{roomName}</span><ChevronDown/>
        <select aria-label="切换房间" value={currentRoom} onChange={e=>switchRoom(e.target.value)}>
          <optgroup label="内置模板">
            {templates.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
          </optgroup>
          {rooms.length>0 && <optgroup label="我的房间">
            {rooms.filter(row=>templates.some(t=>t.id===row.templateId)).map(row=>
              <option key={row.id} value={row.id}>{row.name}</option>)}
          </optgroup>}
        </select>
      </label>}
      {!focus && ready && picker}
      {!focus && designButton}
      <button title={popup?'回到主窗口':'独立窗口'} onClick={()=>popup?popup.close():detach()}>
        {popup?<PanelLeftClose/>:<ExternalLink/>}
      </button>
    </div>
    </div>}
    {notice && <button className="world-retry" role="alert" onClick={()=>void loadLibrary(undefined,true)}>{notice}</button>}
    {inspect && <div className="world-orbit">
      <button title="回到全景" onClick={()=>setInspect('')}><ArrowLeft/>全景</button>
      {picker}
      <button title="缩小" onClick={()=>studio.current?.zoom(1.2)}><ZoomOut/></button>
      <button title="放大" onClick={()=>studio.current?.zoom(1/1.2)}><ZoomIn/></button>
      {designButton}
    </div>}
    {!notice && (failed || props.sessionState === 'error') && <button className="world-retry" onClick={refresh}>读取失败，重试</button>}
    <div ref={markers} hidden={!ready || !!focus || !!inspect || !labels}>
      {ids.map(id => {
        const [text, Icon] = stations[id];
        return <button key={id} hidden disabled={!enabled[id]} className="world-pin" data-pin={id} onClick={() => setFocus(id)}><Icon />{text} {counts[id]}</button>;
      })}
    </div>
    {(!focus || focus === 'dashboard') && !inspect && <div className="world-dock">
      {!state.sessions.length && props.sessionState==='ready' &&
        <button className="world-new" onClick={()=>props.onNew()}><Plus/>新建会话</button>}
      {((enabled.dashboard ? ['dashboard','chat','rooms','pending'] : ['chat','rooms','pending']) as Station[]).map(id => {
        const [name, Icon] = stations[id];
        return <button key={id} disabled={!enabled[id]} title={name} aria-label={name} aria-pressed={id === focus} onClick={() => {
          setFromDashboard(focus === 'dashboard' && id !== 'dashboard');
          setFocus(id === focus ? '' : id);
        }}><Icon /><span>{name}</span>{id === 'pending' && !!state.pending.length && <b>{state.pending.length}</b>}</button>;
      })}
      <button title="更多物件" aria-label="更多物件" onClick={() => { setFromDashboard(focus === 'dashboard'); setFocus('menu'); }}><List /></button>
    </div>}
    {!focus && !inspect && !fallback && <div className="world-zones">
      {template.camera.zones.map(({x, name}) => <button key={x} aria-pressed={zone === x} onClick={() => setZone(x)}>{name}</button>)}
    </div>}
    {focus === 'dashboard' && <div className="world-dashboard-links">
      {(['chat','rooms','today','work','pending','mail','files','output','history','machine','bot'] as Station[]).map(id => {
        const [name, Icon] = stations[id];
        return <button key={id} disabled={!enabled[id]} onClick={() => { setFromDashboard(true); setFocus(id); }}>
          <Icon size={17}/>{name}<span>{id === 'bot' ? status : counts[id]}</span>
        </button>;
      })}
    </div>}
    {focus && focus !== 'dashboard' && visiblePanel === focus && <section className="world-detail" data-station={focus} aria-label={stations[focus][0]}>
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
