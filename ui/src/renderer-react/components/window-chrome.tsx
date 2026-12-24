import * as React from 'react';
import { ArrowLeft, ArrowRight, Folder, Globe2, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { cn } from '@/lib/utils';

type ToolbarTargets = {
  session: HTMLDivElement | null;
  presentation: HTMLDivElement | null;
  fileActions?: HTMLDivElement | null;
  setFileActions?: (target: HTMLDivElement | null) => void;
  presentationTabbed?: boolean;
  webActions?: boolean;
};

export const WindowToolbarContext = React.createContext<ToolbarTargets>({ session: null, presentation: null });

const SidebarActionsContext = React.createContext<React.ReactNode>(null);

export function WebSidebarActions() {
  return <>{React.useContext(SidebarActionsContext)}</>;
}

export function WindowChrome({ desktop, web = false, isMacOS, sidebarWidth, rightWidth, sessionActive, sessionTabs, sessionToolbarVisible = true, leftCollapsed, rightCollapsed, onToggleLeft, canGoBack, canGoForward, onBack, onForward, onToggleWorkspace, onToggleBrowser, browserActive, notifications, children }: {
  desktop: boolean;
  web?: boolean;
  isMacOS: boolean;
  sidebarWidth: number;
  rightWidth: number;
  sessionActive: boolean;
  sessionTabs?: React.ReactNode;
  sessionToolbarVisible?: boolean;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  onToggleLeft: () => void;
  canGoBack: boolean;
  canGoForward: boolean;
  onBack: () => void;
  onForward: () => void;
  onToggleWorkspace?: () => void;
  onToggleBrowser?: () => void;
  browserActive?: boolean;
  notifications?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [sessionTarget, setSessionTarget] = React.useState<HTMLDivElement | null>(null);
  const [presentationTarget, setPresentationTarget] = React.useState<HTMLDivElement | null>(null);
  const [fileActions, setFileActions] = React.useState<HTMLDivElement | null>(null);
  const nativeMac = desktop && isMacOS;
  const showWorkspace = sessionActive && Boolean(onToggleWorkspace);
  const targets = React.useMemo(() => ({
    fileActions, setFileActions,
    session: desktop && sessionActive && sessionToolbarVisible && !sessionTabs ? sessionTarget : null,
    presentation: desktop && sessionActive && !sessionTabs && !rightCollapsed ? presentationTarget : null,
    webActions: web && !desktop,
    presentationTabbed: sessionActive && Boolean(sessionTabs),
  }), [web, desktop, sessionActive, sessionTabs, sessionToolbarVisible, rightCollapsed, sessionTarget, presentationTarget, fileActions]);
  const showPresentation = sessionActive && !sessionTabs && !rightCollapsed;
  const controlsRight = desktop && !isMacOS ? 144 : 8;
  const controlsWidth = controlsRight + (notifications ? 36 : 0) + (onToggleBrowser ? 32 : 0) + (showWorkspace ? 32 : 0);

  const actions = <>
    {showWorkspace && <button type="button" aria-label="工作区" title="工作区"
      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onClick={onToggleWorkspace}><Folder className="h-3.5 w-3.5" /></button>}
    {onToggleBrowser && <button type="button" aria-label="浏览器" title={browserActive ? '关闭浏览器' : '打开浏览器'} aria-pressed={Boolean(browserActive)}
      className={cn('inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', browserActive && 'bg-muted text-primary')}
      onClick={onToggleBrowser}><Globe2 className="h-3.5 w-3.5" /></button>}
    {notifications}
  </>;

  return <WindowToolbarContext.Provider value={targets}>
    {desktop && <div className={cn('moss-window-chrome relative z-40 flex h-9 shrink-0 items-center', desktop && 'moss-window-drag', desktop && !isMacOS && 'moss-window-chrome-native')}>
      <div className="flex h-full shrink-0 items-center gap-0.5 pr-2" style={{ width: Math.max(sidebarWidth, nativeMac ? 180 : 104), paddingLeft: nativeMac ? 84 : 8 }}>
        <button type="button" className="moss-no-drag flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={onToggleLeft} aria-label={`${leftCollapsed ? '展开' : '收起'}会话侧栏`} title={`${leftCollapsed ? '展开' : '收起'}会话侧栏`}>
          {leftCollapsed ? <PanelLeftOpen size={14} /> : <PanelLeftClose size={14} />}
        </button>
        <button type="button" className="moss-no-drag flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={onBack} disabled={!canGoBack} aria-label="后退" title="后退"><ArrowLeft size={14} /></button>
        <button type="button" className="moss-no-drag flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={onForward} disabled={!canGoForward} aria-label="前进" title="前进"><ArrowRight size={14} /></button>
      </div>
      <div ref={setSessionTarget} data-window-toolbar="session" className={cn('min-w-0 flex-1', sessionTabs && 'hidden')} />
      {sessionTabs && <div className="min-w-0 flex-1">{sessionTabs}</div>}
      {showPresentation && <div
        className="h-full shrink-0 border-l border-border/70"
        style={{ width: rightWidth, paddingRight: controlsWidth }}
      >
        <div ref={setPresentationTarget} data-window-toolbar="presentation" className="h-full min-w-0" />
      </div>}
      {!showPresentation && <div className="h-full shrink-0" style={{ width: controlsWidth }} />}
      <div className="moss-window-actions moss-no-drag absolute top-1 z-50 flex items-center gap-1 rounded-md bg-background" style={{ right: controlsRight }}>{actions}</div>
    </div>}
    <SidebarActionsContext.Provider value={web && !desktop ? actions : null}>{children}</SidebarActionsContext.Provider>
  </WindowToolbarContext.Provider>;
}
