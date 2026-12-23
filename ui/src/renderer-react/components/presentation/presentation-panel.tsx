import { DirectoryControl } from './workspace-split';
import { CreationStatus, type CreationInfo } from './creation-status';
import * as React from 'react';
import { PanelRightClose } from 'lucide-react';
import { countResults } from '@/lib/session-tools';
import { createPortal } from 'react-dom';
import { WindowToolbarContext } from '@/components/window-chrome';
import { FolderOpen, Globe2, PanelsTopLeft, ListChecks, ChevronDown, MoreHorizontal, Blocks } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import './presentation-panel.css';
import { PreviewDrawer } from '@/components/preview-drawer';
import { TurnChangeCard } from '@/components/chat/turn-change-card';
import { conversationView } from '@/lib/app-conversation-workbench';
import type { PresentationResource, PresentationSnapshot, SessionTask, WorkspacePreviewData } from '@/types';

type Action = (action: { type: string; id?: string; value?: boolean }) => void;
type PresentationToolbarProps = {
  onCollapse?: () => void;
  snapshot: PresentationSnapshot | null;
  action: Action;
  sessionTasks?: SessionTask[];
  browserInTitleBar?: boolean;
  tasksActive?: boolean;
  pluginsAvailable?: boolean;
  pluginsActive?: boolean;
  onSelectTasks?: () => void;
  onSelectPlugins?: () => void;
  onSelectPresentation?: () => void;
};


export function PresentationToolbar({
  onCollapse,
  snapshot,
  action,
  sessionTasks = [],
  browserInTitleBar = false,
  tasksActive = false,
  pluginsAvailable = false,
  pluginsActive = false,
  onSelectTasks,
  onSelectPlugins,
  onSelectPresentation,
}: PresentationToolbarProps) {
  const { presentation: toolbarTarget } = React.useContext(WindowToolbarContext);
  const state = snapshot?.state;
  const activeResource = snapshot?.resources.find(item => item.id === state?.activeId);
  const activeView = tasksActive ? 'tasks' : pluginsActive ? 'plugins' : !state || state.activeId === 'workspace' ? 'workspace'
    : state?.activeId === 'browser' || activeResource?.source.type === 'browser-tab' ? 'browser' : 'results';
  const resultCount = countResults(snapshot);
  const browserHasContent = Boolean(snapshot?.resources.some(item => item.source.type === 'browser-tab'
    && item.availability !== 'expired' && item.availability !== 'unavailable'));
  const browserView = { id: 'browser', title: '浏览器', icon: Globe2, count: 0 };
  const views = [
    ...(sessionTasks.length ? [{ id: 'tasks', title: '会话任务', icon: ListChecks, count: sessionTasks.length }] : []),
    ...(pluginsAvailable ? [{ id: 'plugins', title: '插件', icon: Blocks, count: 0 }] : []),
    { id: 'workspace', title: '工作区', icon: FolderOpen, count: 0 },
    { id: 'results', title: '结果', icon: PanelsTopLeft, count: resultCount },
    ...(browserInTitleBar ? [] : [browserView]),
  ];
  const visibleViews = views.filter(view => view.id === 'workspace'
    || view.id === activeView
    || (view.id === 'tasks' && sessionTasks.length > 0)
    || (view.id === 'plugins' && pluginsAvailable)
    || (view.id === 'results' && resultCount > 0)
    || (view.id === 'browser' && browserHasContent));
  const hiddenViews = views.filter(view => !visibleViews.some(visible => visible.id === view.id));
  const selected = activeView === 'browser' ? browserView : views.find(view => view.id === activeView) || views[0];
  const selectView = (id: string) => {
    if (id === 'tasks') { onSelectTasks?.(); return; }
    if (id === 'plugins') { onSelectPresentation?.(); onSelectPlugins?.(); return; }
    onSelectPresentation?.();
    action({ type: 'select', id });
  };
  const iconButton = 'flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40';

  const toolbar = <div className={cn('presentation-navigation min-w-0 shrink-0', toolbarTarget ? 'presentation-navigation-chrome h-9' : 'border-b border-border/70')} aria-label="内容导航">
    <div className={cn('presentation-navigation-row flex min-w-0 items-center gap-1 px-2 text-xs', toolbarTarget ? 'h-full' : 'py-1.5', sessionTasks.length > 0 && 'has-tasks')}>
      {onCollapse ? <span className="min-w-0 flex-1 truncate">{selected.title}</span> : <>
      <div className="presentation-navigation-tabs min-w-0 flex-1 items-center gap-0.5">
        {visibleViews.map(({ id, title, icon: Icon, count }) => <button key={id} type="button"
          className={cn('flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', activeView === id && 'bg-muted text-primary')}
          aria-label={count ? `${title} ${count} 项` : title} aria-pressed={activeView === id} onClick={() => selectView(id)}>
          <Icon size={13}/><span>{title}</span>{count > 0 && <span className="text-muted-foreground tabular-nums">{count}</span>}
        </button>)}
      </div>
      <div className="presentation-navigation-select min-w-0 flex-1">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="切换右侧视图" className="flex h-7 w-full min-w-0 items-center gap-1.5 rounded bg-muted px-2 text-left text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <selected.icon size={13} className="shrink-0"/><span className="truncate">{selected.title}</span>
              {selected.count > 0 && <span className="text-muted-foreground tabular-nums">{selected.count}</span>}
              <ChevronDown size={13} className="ml-auto shrink-0"/>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-44" aria-label="右侧视图">
            <DropdownMenuRadioGroup value={activeView} onValueChange={selectView}>
              {views.map(({ id, title, icon: Icon, count }) => <DropdownMenuRadioItem key={id} value={id} className="text-xs">
                <Icon size={13}/><span>{title}</span>{count > 0 && <span className="ml-auto text-muted-foreground tabular-nums">{count}</span>}
              </DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      </>}
      {hiddenViews.length > 0 && <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label="右栏更多操作" title="更多操作" className={iconButton}>
            <MoreHorizontal size={15}/>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44" aria-label="右栏更多操作">
          {!onCollapse && hiddenViews.length > 0 && <>
            <DropdownMenuRadioGroup value={activeView} onValueChange={selectView}>
              {hiddenViews.map(({ id, title, icon: Icon }) => <DropdownMenuRadioItem key={id} value={id} className="text-xs">
                <Icon size={13}/><span>{title}</span>
              </DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator/>
          </>}
        </DropdownMenuContent>
      </DropdownMenu>}
      {onCollapse && <button type="button" className={iconButton} aria-label="收起右侧栏" title="收起右侧栏" onClick={onCollapse}><PanelRightClose size={15}/></button>}
    </div>
  </div>;
  return toolbarTarget ? createPortal(toolbar, toolbarTarget) : toolbar;
}

function ResourceNavigation({ resource, snapshot, action }: { resource: PresentationResource; snapshot: PresentationSnapshot; action: Action }) {
  const directory = React.useContext(DirectoryControl);
  const { presentationTabbed } = React.useContext(WindowToolbarContext);
  const openedIds = new Set([...snapshot.state.openedIds, resource.id]);
  const items = snapshot.resources.filter(item => openedIds.has(item.id));
  const selector = items.length < 2 ? <span title={resource.title} className="block truncate px-2 text-xs">{resource.title}</span> : <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <button type="button" aria-label="切换已打开内容" title={resource.title} className="flex h-7 min-w-0 items-center gap-2 rounded px-2 text-left text-xs hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="min-w-0 flex-1 truncate">{presentationTabbed ? `已打开 ${items.length} 项` : resource.title}</span><ChevronDown size={13} className="shrink-0"/>
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start" className="w-72 max-w-[calc(100vw-24px)]" aria-label="已打开内容">
      <DropdownMenuRadioGroup value={resource.id} onValueChange={id => action({ type: 'select', id })}>
        {items.map(item => <DropdownMenuRadioItem key={item.id} value={item.id} textValue={item.title} title={item.source.path || item.title} className="text-xs">
          <span className="min-w-0">
            <span className="block truncate">{item.title}</span>
            {item.source.path && <span className="block truncate text-muted-foreground">{item.source.path}</span>}
          </span>
        </DropdownMenuRadioItem>)}
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  </DropdownMenu>;
  return directory || (window.document.documentElement.classList.contains('moss-mobile') ? selector : null);
}

type RendererProps = { resource: PresentationResource; snapshot: PresentationSnapshot; action: Action; onReady: () => void; onError: (message: string) => void };
type Renderer = { id: string; priority: number; supports: (resource: PresentationResource) => boolean; component: React.ComponentType<RendererProps> };
const renderers: Renderer[] = [];
export function registerPresentationRenderer(renderer: Renderer) {
  if (renderers.some(entry => entry.id === renderer.id)) throw new Error('Duplicate presentation renderer: ' + renderer.id);
  renderers.push(renderer); renderers.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
}

function Results({ snapshot, action, resource, onReady }: Partial<RendererProps> & { snapshot: PresentationSnapshot; action: Action }) {
  React.useEffect(() => { onReady?.(); }, [onReady]);
  const members = resource?.source.memberIds;
  const resources = snapshot.resources.filter(item => item.kind !== 'collection' && item.source.type !== 'browser-tab'
    && (members ? members.includes(item.id) : item.isResult !== false)).sort((a,b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const days = new Map<string, PresentationResource[]>();
  const today = new Date().toLocaleDateString();
  const seen = new Set<string>();
  for (const item of resources) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const day = item.updatedAt ? new Date(item.updatedAt).toLocaleDateString() : '更早';
    if (!days.has(day)) days.set(day, []);
    days.get(day)!.push(item);
  }
  const [error, setError] = React.useState('');
  return <div className="h-full overflow-auto px-4 pb-4" aria-label="结果列表">
    {error && <p role="alert" className="py-2 text-xs text-destructive">{error}</p>}
    {[...days].map(([day, items]) => <section key={day}>
      <h3 className="pb-1 pt-4 text-xs text-muted-foreground">{day === today ? '今天' : day}</h3>
      {items.map(item => <div key={item.id} className="flex items-center gap-1 border-b border-border/60 text-xs">
        <button type="button" className="flex min-w-0 flex-1 items-center gap-2 py-3 text-left hover:text-primary"
          title={item.source.path || item.title} onClick={() => action({ type: 'select', id: item.id })}>
          <PanelsTopLeft size={14} className="shrink-0"/><span className="flex-1 truncate">{item.title}</span>
          {item.updatedAt && <time className="text-muted-foreground">{new Date(item.updatedAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</time>}
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><button className="rounded p-2 hover:bg-muted" aria-label={item.title + ' 操作'}><MoreHorizontal size={14}/></button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => action({ type:'select', id:item.id })}>打开</DropdownMenuItem>
            {item.source.path && <DropdownMenuItem onSelect={() => void navigator.clipboard.writeText(item.source.path!).catch(reason => setError(String(reason)))}>复制路径</DropdownMenuItem>}
            {item.capabilities.popout && <DropdownMenuItem onSelect={() => void window.agentDesktop.presentation.popout({sessionId:snapshot.sessionId,artifactId:item.id}).catch(reason => setError(String(reason)))}>在独立窗口打开</DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>)}
    </section>)}
    {!days.size && <p className="pt-4 text-xs text-muted-foreground">暂无结果</p>}
  </div>;
}

function FileResource({ resource, snapshot, action, onReady, onError }: RendererProps) {
  const [file, setFile] = React.useState<WorkspacePreviewData | null>(null), [error, setError] = React.useState('');
  const loadKey = JSON.stringify([snapshot.epoch, resource.id, resource.revision, resource.view, resource.location, resource.sequence]);
  const [loadedKey, setLoadedKey] = React.useState('');
  const fileRef = React.useRef(file); fileRef.current = file;
  React.useEffect(() => {
    let active = true;
    void window.agentDesktop.presentation.load({ sessionId: snapshot.sessionId, artifactId: resource.id }).then(result => {
      if (!active) return;
      if (fileRef.current?.metadata?.dirty) { setError('文件已在外部更新，当前草稿已保留。'); return; }
      setFile(result.file); setLoadedKey(loadKey); setError('');
    }).catch(reason => { if (active) { setError(String(reason)); onError(String(reason)); } });
    return () => { active = false; };
  }, [snapshot.sessionId, loadKey, file?.metadata?.dirty, onError]);
  if (!file) return <div className="p-4 text-sm text-muted-foreground">{error || '正在加载内容…'}</div>;
  const loadedCreation = file.metadata?.creation as CreationInfo | undefined;
  // Status-only changes must not reload the PDF or reset its scroll/annotation state.
  const creation = loadedCreation?.quality?.state === 'stale' ? loadedCreation : (resource.creation as CreationInfo | undefined) || loadedCreation;
  const compactOffice = !file.metadata?.documentComparison && ['excel', 'word', 'ppt'].includes(file.contentType);
  const compactPresentation = compactOffice || file.metadata?.interactiveVisualization === true;
  return <div className="flex h-full min-h-0 flex-col">
    {error && <div role="status" className="px-3 py-2 text-xs text-amber-600">{error}</div>}
    {creation && !file.metadata?.documentComparison && !compactPresentation && <CreationStatus creation={creation} sessionId={snapshot.sessionId} source={typeof file.metadata?.resourceUri === 'string' ? file.metadata.resourceUri : file.path} onError={setError} />}
    <div className="min-h-0 flex-1"><PreviewDrawer
      workspacePath={resource.source.workspacePath}
      readingKey={JSON.stringify(['moss-reading', snapshot.sessionId, snapshot.epoch, resource.id])}
      otherOpenPaths={snapshot.resources.filter(item => item.id !== resource.id && snapshot.state.openedIds.includes(item.id)
        && item.kind === 'file' && item.source.type === 'file' && !item.source.remote && item.source.path).map(item => item.source.path!)}
      navigation={<ResourceNavigation resource={resource} snapshot={snapshot} action={action}/>}
      headerStatus={creation && compactPresentation ? <CreationStatus compact creation={creation} sessionId={snapshot.sessionId} source={typeof file.metadata?.resourceUri === 'string' ? file.metadata.resourceUri : file.path} onError={setError} /> : undefined}
      onPopout={() => void window.agentDesktop.presentation.popout({ sessionId: snapshot.sessionId, artifactId: resource.id }).catch(reason => setError(String(reason)))}
      onReady={loadedKey === loadKey ? onReady : undefined} onError={loadedKey === loadKey ? onError : undefined} visible tabs={[file]} activePath={file.path} standalone onActivate={() => {}} onUpdateTab={(_path, patch) => { setFile(current => ({ ...current, ...patch })); if (file.metadata?.remote && typeof patch.metadata?.dirty === 'boolean') action({ type: 'dirty', id: resource.id, value: patch.metadata.dirty }); }} onCloseTab={() => action({ type: 'dismiss', id: resource.id })} onCloseOthers={() => {}} onCloseAll={() => action({ type: 'dismiss', id: resource.id })} onCloseDrawer={() => action({ type: 'dismiss', id: resource.id })}/></div>
  </div>;
}

function AppResource({ resource, snapshot }: RendererProps) {
  const [available, setAvailable] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    let active = true;
    const refresh = () => void window.agentDesktop.listApps().then(apps => { if (active) setAvailable(apps.some(app => (app.id || app.name) === resource.source.appId && conversationView(app))); }).catch(() => { if (active) setAvailable(false); });
    refresh(); const off = window.agentDesktop.onAppsChanged(refresh);
    return () => { active = false; off(); };
  }, [resource.source.appId]);
  return <div className="p-4"><h3 className="mb-2 text-sm font-medium">{resource.title}</h3><p className="mb-3 text-xs text-muted-foreground">{available === false ? 'App 工作台当前不可用，请检查安装状态和权限。' : '在 App 工作台中查看和操作此结果。'}</p><button disabled={!available} className="rounded border px-3 py-2 text-xs hover:bg-muted disabled:opacity-50" onClick={() => window.dispatchEvent(new CustomEvent('moss:open-app-workbench', { detail: { sessionId: snapshot.sessionId, appId: resource.source.appId, route: resource.source.route } }))}>打开工作台</button></div>;
}

function DirectoryResource({ resource, snapshot, onReady, onError }: RendererProps) {
  const [items, setItems] = React.useState<Array<{ path: string; name: string; type: string }> | null>(null);
  const [error, setError] = React.useState('');
  React.useEffect(() => {
    let active = true;
    void window.agentDesktop.listWorkspaceDir({ sessionId: snapshot.sessionId, dirPath: resource.source.workspacePath || resource.source.path }).then(value => { if (active) { setItems(value.items); onReady(); } }).catch(reason => { if (active) { setError(String(reason)); onError(String(reason)); } });
    return () => { active = false; };
  }, [snapshot.sessionId, resource.id, resource.revision, onReady, onError]);
  return <div data-presentation-directory className="h-full overflow-auto p-3"><div className="mb-2 break-all text-xs text-muted-foreground">{resource.source.path}</div>{error || (items ? items.length ? items.map(item => <button data-directory-entry={item.path} key={item.path} className="flex w-full items-center gap-2 rounded px-2 py-2 text-left text-sm hover:bg-muted" onClick={() => void window.agentDesktop.presentation.open({ sessionId: snapshot.sessionId, input: { items: [{ path: item.path }] } }).then(result => { if (!result.ok) setError(result.error || '内容不可用'); })}><FolderOpen size={14}/>{item.name}</button>) : '文件夹为空' : '正在读取文件夹…')}</div>;
}

function ResourceUnavailable({ resource, onError }: RendererProps) {
  React.useEffect(() => { onError('内容不可用或暂不支持嵌入预览'); }, [onError]);
  return <div className="p-4 text-sm text-muted-foreground">{resource.title} 当前不可用或暂不支持嵌入预览。</div>;
}
function TurnDiffResource({ resource, snapshot, onReady, onError }: RendererProps) {
  const [payload, setPayload] = React.useState<Awaited<ReturnType<Window['agentDesktop']['getTurnChanges']>> | null>(null);
  React.useEffect(() => {
    let active = true;
    void window.agentDesktop.getTurnChanges({ sessionId: snapshot.sessionId }).then(value => { if (active) { setPayload(value); if (value.turns.some(turn => turn.observationId === resource.source.observationId)) onReady(); else onError('这份历史变更已不可用'); } }).catch(reason => { if (active) onError(String(reason)); });
    return () => { active = false; };
  }, [snapshot.sessionId, resource.id, resource.revision, onReady, onError]);
  const change = payload?.turns.find(turn => turn.observationId === resource.source.observationId);
  const renderable = change && (change.coverage === 'complete' || change.coverage === 'partial')
    && change.files.length > 0 && change.stats.filesChanged > 0;
  const unavailableReason = change?.observationNote?.split('；').filter(Boolean).join('；') || '本轮没有可核实的文件变化。';
  return <div className="h-full overflow-auto p-2">{renderable ? <TurnChangeCard sessionId={snapshot.sessionId} change={change} rewindSupported={payload!.rewind.supported} rewindDisabledReason={payload!.rewind.reason} initiallyExpanded inset={false}/>
    : change ? <div role="status" className="m-2 rounded-lg border border-border/70 bg-muted/20 p-4 text-sm text-muted-foreground"><p>本轮文件观察不可用</p><p className="mt-1 text-xs">{unavailableReason}</p></div>
      : <p className="p-3 text-xs text-muted-foreground">{payload ? '这份历史变更已不可用。' : '正在读取变更…'}</p>}</div>;
}
registerPresentationRenderer({ id: 'files', priority: 10, supports: r => r.kind === 'file', component: FileResource });
registerPresentationRenderer({ id: 'directories', priority: 10, supports: r => r.kind === 'directory', component: DirectoryResource });
registerPresentationRenderer({ id: 'diffs', priority: 10, supports: r => r.source.type === 'turn-diff', component: TurnDiffResource });
registerPresentationRenderer({ id: 'collections', priority: 10, supports: r => r.source.type === 'collection', component: Results });
registerPresentationRenderer({ id: 'apps', priority: 10, supports: r => r.source.type === 'app-view', component: AppResource });

class ResourceBoundary extends React.Component<{ children: React.ReactNode; revision: string; onError: (message: string) => void }, { error: string }> {
  state = { error: '' };
  static getDerivedStateFromError(error: Error) { return { error: error.message }; }
  componentDidUpdate(previous: { revision: string }) { if (this.state.error && previous.revision !== this.props.revision) this.setState({ error: '' }); }
  componentDidCatch(error: Error) { this.props.onError(error.message); }
  render() { return this.state.error ? <div role="alert" className="p-4 text-sm">无法显示内容：{this.state.error}</div> : this.props.children; }
}

export function PresentationContent({ snapshot, action }: { snapshot: PresentationSnapshot; action: Action }) {
  const resource = snapshot.resources.find(item => item.id === snapshot.state.activeId);
  const request = snapshot.request?.artifactId === resource?.id && snapshot.request?.revision === resource?.revision ? snapshot.request : null;
  const onReady = React.useCallback(() => { if (request) void window.agentDesktop.presentation.acknowledge({ sessionId: snapshot.sessionId, ...request, state: 'shown' }).catch(() => {}); }, [snapshot.sessionId, request?.requestId]);
  const onError = React.useCallback((error: string) => { if (request) void window.agentDesktop.presentation.acknowledge({ sessionId: snapshot.sessionId, ...request, state: 'error', error }).catch(() => {}); }, [snapshot.sessionId, request?.requestId]);
  if (!resource || snapshot.state.activeId === 'results') return <Results snapshot={snapshot} action={action}/>;
  if (resource.availability === 'expired' || resource.availability === 'unavailable') return <ResourceUnavailable resource={resource} snapshot={snapshot} action={action} onReady={onReady} onError={onError}/>;
  const Component = renderers.find(entry => entry.supports(resource))?.component || ResourceUnavailable;
  return <ResourceBoundary key={resource.id} revision={resource.revision} onError={onError}><Component resource={resource} snapshot={snapshot} action={action} onReady={onReady} onError={onError}/></ResourceBoundary>;
}
