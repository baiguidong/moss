import * as React from 'react';
import { Box, Activity, Blocks, ChevronDown, ChevronUp, FolderOpen, Globe2, History, ListChecks, ListTree, MessageSquareText, Minus, PanelsTopLeft, Plus, RotateCcw, Settings2 } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { moveTool, toolOrder, toolPreferences, type AuxiliaryView, type SessionTool, type ToolPreferences } from '@/lib/session-tools';
import type { BrowserState } from '@/types';

export const toolLabels = {
  build: '构建与调试', workspace: '工作区', browser: '浏览器', tasks: '会话任务', results: '结果', ask: '侧问', plugins: '插件',
  outline: '会话大纲', recap: '回顾会话', status: '会话状态', settings: '会话设置',
};
export const toolIcons = {
  build: Box, workspace: FolderOpen, browser: Globe2, tasks: ListChecks, results: PanelsTopLeft, ask: MessageSquareText,
  plugins: Blocks, outline: ListTree, recap: History, status: Activity, settings: Settings2,
};

type Tools = {
  prefs: ToolPreferences;
  update: (next: ToolPreferences) => void;
  tasks: number;
  results: number;
  taskVersion: string;
  resultVersion: string;
  seen: Map<string, Partial<Record<SessionTool, string>>>;
  plugins: boolean;
  bound: boolean;
  browserPages?: { id: string; title: string; isBlank?: boolean }[];
  showPage?: (id: string) => void;
  view: SessionTool | 'settings' | 'build' | null;
  select: (view: SessionTool | 'settings' | 'build') => void;
  target: HTMLDivElement | null;
  drafts: Map<string, string>;
  showConversation: () => void;
};
export const SessionToolsContext = React.createContext<Tools | null>(null);

export function useBrowserPages(sessionId?: string) {
  const [current, setCurrent] = React.useState<{ id: string; state: BrowserState }>();
  React.useEffect(() => {
    if (!sessionId || (window.mossWeb && !window.mossWeb.capabilities?.features.nativeBrowser)) return;
    const browser = window.agentDesktop.browser;
    let revision = 0;
    const accept = (state: BrowserState) => {
      setCurrent({ id: sessionId, state });
    };
    const refresh = () => {
      const request = ++revision;
      void browser.getState({ sessionId, existingOnly: true }).then(state => {
        if (request === revision) accept(state);
      }).catch(() => {});
    };
    const off = browser.onState(event => {
      if (event.sessionId !== sessionId) return;
      revision++;
      accept(event.state);
    });
    refresh();
    window.addEventListener('moss:reconnected', refresh);
    return () => { revision++; off(); window.removeEventListener('moss:reconnected', refresh); };
  }, [sessionId]);
  return current && current.id === sessionId ? current.state : undefined;
}

function readPrefs(key: string) {
  try { return toolPreferences(JSON.parse(localStorage.getItem(key) ?? 'null')); }
  catch { return toolPreferences(); }
}

export function useToolPreferences(scope: string) {
  const key = 'moss.sessionTools.v1.' + scope;
  const [stored, setStored] = React.useState(() => ({ key, prefs: readPrefs(key) }));
  React.useEffect(() => {
    const refresh = () => setStored({ key, prefs: readPrefs(key) });
    const sync = (event: StorageEvent) => { if (!event.key || event.key === key) refresh(); };
    refresh();
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [key]);
  const update = (prefs: ToolPreferences) => {
    setStored({ key, prefs });
    try { localStorage.setItem(key, JSON.stringify(prefs)); } catch { /* Keep window-local preferences. */ }
  };
  return { prefs: stored.key === key ? stored.prefs : readPrefs(key), update };
}

export function SessionToolSettings() {
  const tools = React.useContext(SessionToolsContext);
  const drag = React.useRef<number | null>(null);
  const [over, setOver] = React.useState<number | null>(null);
  if (!tools) return null;
  const { prefs, update } = tools;
  const step = 'flex size-7 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-25 focus-visible:ring-2 focus-visible:ring-ring';
  const change = (from: number, to: number) => update(moveTool(prefs, from, to));
  return <section aria-label="右侧工具" className="mx-auto w-full max-w-lg text-sm">
    <div className="mb-2 flex items-center gap-2 border-b border-border pb-2">
      <span className="flex-1">最多显示</span>
      <button type="button" className={step} aria-label="减少一个" disabled={prefs.max <= 1} onClick={() => update({ ...prefs, max: prefs.max - 1 })}><Minus size={15}/></button>
      <output className="tabular-nums">{prefs.max}</output>
      <button type="button" className={step} aria-label="增加一个" disabled={prefs.max >= toolOrder.length} onClick={() => update({ ...prefs, max: prefs.max + 1 })}><Plus size={15}/></button>
    </div>
    {prefs.order.map((id, index) => {
      const Icon = toolIcons[id];
      const title = toolLabels[id];
      return <React.Fragment key={id}>
        {(index === 0 || index === prefs.max) && <div className="my-2 text-xs text-muted-foreground">{index === 0 ? '优先显示' : '收进更多'}</div>}
        <div draggable={index > 0} onDragStart={event => {
          drag.current = index;
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', title);
        }} onDragOver={event => {
          if (!index || !drag.current) return;
          event.preventDefault();
          setOver(index);
        }} onDrop={event => {
          if (index && drag.current) { event.preventDefault(); change(drag.current, index); }
          drag.current = null; setOver(null);
        }} onDragEnd={() => { drag.current = null; setOver(null); }}
          className={cn('flex h-9 items-center gap-2 rounded', index > 0 && 'cursor-grab', index >= prefs.max && 'text-muted-foreground', over === index && 'bg-muted')}>
          <Icon size={15}/><span className="flex-1">{title}</span>
          {index === 0 ? <span className="text-xs text-muted-foreground">固定</span> :
            ([-1, 1] as const).map(delta => <button key={delta} type="button" className={step} disabled={index + delta < 1 || index + delta >= prefs.order.length}
              aria-label={(delta < 0 ? '上移' : '下移') + title} onClick={() => change(index, index + delta)}>
              {delta < 0 ? <ChevronUp size={15}/> : <ChevronDown size={15}/>}
            </button>)}
        </div>
      </React.Fragment>;
    })}
    <button type="button" className="mt-3 inline-flex items-center gap-2 text-xs text-primary hover:underline" onClick={() => update(toolPreferences())}><RotateCcw size={14}/>恢复默认</button>
  </section>;
}

export function ToolShortcut({ id, count, active, unread, onClick }: {
  id: SessionTool; count?: number; active: boolean; unread?: boolean; onClick: () => void;
}) {
  const tools = React.useContext(SessionToolsContext);
  const [list, setList] = React.useState<DOMRect>();
  const Icon = toolIcons[id];
  const name = toolLabels[id] + (count ? ' ' + count + (id === 'browser' ? ' 个标签页' : ' 项') : '') + (unread ? '，有新消息' : '');
  return <><Tooltip><TooltipTrigger asChild>
    <button type="button" onContextMenu={event => {
      if (id !== 'browser' || !tools?.browserPages?.length) return;
      event.preventDefault();
      setList(event.currentTarget.getBoundingClientRect());
    }} aria-label={name} aria-pressed={active} onClick={onClick} className="session-tool-button relative">
      <Icon size={16}/>
      {unread && !count && <span aria-hidden="true" className="pointer-events-none absolute right-0.5 top-0.5 size-1.5 rounded-full bg-primary ring-1 ring-background" />}
      {count != null && count > 0 && (
        <span aria-hidden="true" className="pointer-events-none absolute -top-1 -right-0.5 min-w-3.5 rounded-full bg-primary px-0.5 text-center text-[10px] font-medium leading-[14px] tabular-nums text-primary-foreground ring-1 ring-background">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </button>
  </TooltipTrigger><TooltipContent side="left">{name}</TooltipContent></Tooltip>
    {list && <DropdownMenu open onOpenChange={open => { if (!open) setList(undefined); }}><DropdownMenuTrigger asChild><span style={{ position: 'fixed', left: list.right + 6, top: list.top }} /></DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="start" aria-label="打开的网页">{tools?.browserPages?.map(page => <DropdownMenuItem key={page.id} onSelect={() => tools.showPage?.(page.id)}>{page.title}</DropdownMenuItem>)}</DropdownMenuContent>
    </DropdownMenu>}</>;
}

export function useAuxiliaryViews(scope: string, sessionId: string | null) {
  const seen = React.useMemo(() => new Map<string, Partial<Record<SessionTool, string>>>(), [scope]);
  const drafts = React.useMemo(() => new Map<string, string>(), [scope]);
  const cache = React.useMemo(() => new Map<string, AuxiliaryView[]>(), [scope]);
  const [, refresh] = React.useReducer((n: number) => n + 1, 0);
  const stack = sessionId ? cache.get(sessionId) ?? [] : [];
  const setStack = React.useCallback((next: AuxiliaryView[]) => {
    if (!sessionId) return;
    if (next.length) cache.set(sessionId, next);
    else cache.delete(sessionId);
    refresh();
  }, [sessionId, cache]);
  return { drafts, seen, stack, setStack, current: stack.at(-1) };
}
