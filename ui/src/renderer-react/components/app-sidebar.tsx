"use client";

import { mossIconUrl } from '@/lib/moss-icon';
import { ClientDownloads } from './client-downloads';
import { WorkComputerSelector } from './work-computer-selector';
import * as React from "react";
import {
  Archive,
  ArrowLeft,
  RefreshCw,
  BookOpen,
  Cloud,
  Monitor,
  MessageSquareText,
  Mail,
  MoreHorizontal,
  MoonStar,
  PenSquare,
  Pin,
  LogIn,
  LoaderCircle,
  Search,
  Settings,
  SunMedium,
  Smartphone,
  Trash2,
  UserRound,
  X,
  AlarmClock,
  Bot,
  ChevronDown,
  ChevronRight,
  FolderKanban,
  ChartNoAxesCombined,
  Plug,
  GitFork,
  LogOut,
  Inbox,
  ListFilter,
  FilePenLine,
  Info,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  filterSidebarSessionsByQuery,
  getSessionNodePreview,
  groupProjectSessionTrees,
  groupSessionNodes,
  getSidebarActiveSessionId,
  groupSidebarSessions,
  SIDEBAR_SESSION_GROUP_PREVIEW_LIMIT,
  type SessionGroupId,
} from "@/lib/session-groups";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AppIcon } from "@/components/app-icon";
import { ProjectIcon } from '@/components/projects/project-icon';
import { groupApps } from '@/lib/app-categories';
import { getAppPrimaryEntry } from '@/lib/app-navigation';
import { sessionFilterStatus, sessionStatusLabels, type SessionFilterStatus } from "@/lib/session-status-filter";
import type { Project, StoredApp } from "../types";

export interface SidebarSession {
  id: string;
  title: string;
  preview: string;
  time: string;
  workspaceLabel: string;
  busy: boolean;
  messageCount?: number;
  pendingPlanApproval?: import("../types").PendingPlanApproval | null;
  projectSessionStatus?: import("../types").ProjectTaskStatus | null;
  waitingForInput?: boolean;
  isPinned?: boolean;
  agentMode?: 'local' | 'remote-direct';
  projectId?: string | null;
  projectName?: string | null;
  sessionKind?: 'chat' | 'cron' | 'agent-mail';
  originChannel?: string;
  sourceSessionId?: string | null;
  sourceSessionTitle?: string | null;
  cronTaskId?: string | null;
  isSubAgent?: boolean;
  parentSessionId?: string | null;
  subagentStatus?: 'running' | 'completed' | 'failed' | null;
}

export type MainView = "chat" | "browser" | "pending" | "drafts" | "projects" | "overview" | "mail" | "common" | "skills" | "experts" | "connectors" | "apps" | "enterprise-apps" | "settings" | "about" | "cron" | "embedded-app" | "app-info";

export type SidebarMoreView = Extract<MainView, "overview" | "mail" | "cron" | "drafts">;

export function getSidebarMoreViews({
  agentMailEnabled,
}: {
  agentMailEnabled: boolean;
}): SidebarMoreView[] {
  return [
    "overview",
    "drafts",
    ...(agentMailEnabled ? ["mail" as const] : []),
    "cron",
  ];
}

export function getSidebarMoreApps(apps: StoredApp[]) {
  return apps
    .flatMap((app) => {
      const entry = getAppPrimaryEntry(app);
      if (!entry || entry.location !== 'more' || entry.unavailableReason) return [];
      return [{
        id: app.id || app.name,
        name: app.name,
        title: app.displayName || app.title || app.name,
        ...(app.category ? { category: app.category } : {}),
        icon: app.icon,
        route: entry.route,
      }];
    })
    .sort((left, right) => left.title.localeCompare(right.title, 'zh-CN'));
}

const SIDEBAR_MORE_VIEW_CONFIG: Record<SidebarMoreView, { label: string; icon: typeof BookOpen }> = {
  overview: { label: "概览", icon: ChartNoAxesCombined },
  mail: { label: "协作邮箱", icon: Mail },
  cron: { label: "定时任务", icon: AlarmClock },
  drafts: { label: "草稿箱", icon: FilePenLine },
};

export function MoreNavigationMenu({ children, mobile = false, apps, activeView, agentMailEnabled, onChangeView, onLaunchApp }: {
  children: React.ReactElement;
  mobile?: boolean;
} & Pick<AppSidebarProps, "apps" | "activeView" | "agentMailEnabled" | "onChangeView" | "onLaunchApp">) {
  const moreViews = getSidebarMoreViews({ agentMailEnabled: Boolean(agentMailEnabled) });
  const moreAppGroups = groupApps(getSidebarMoreApps(apps));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent side={mobile ? "bottom" : "right"} align="start" sideOffset={6} className="w-56 max-h-[min(70vh,var(--radix-dropdown-menu-content-available-height))] overflow-y-auto">
        {moreViews.map((view) => {
          const item = SIDEBAR_MORE_VIEW_CONFIG[view];
          const ItemIcon = item.icon;
          return (
            <DropdownMenuItem
              key={view}
              className={cn(activeView === view && "bg-accent text-accent-foreground")}
              onSelect={() => onChangeView(view)}
            >
              <ItemIcon className="h-4 w-4" />
              {item.label}
            </DropdownMenuItem>
          );
        })}
        {moreAppGroups.length > 0 && <DropdownMenuSeparator />}
        {moreAppGroups.map(group => <React.Fragment key={group.id}>
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{group.label} · {group.apps.length}</DropdownMenuLabel>
          {group.apps.map((app) => (
          <DropdownMenuItem
            key={app.id}
            data-app-id={app.id}
            data-app-route={app.route}
            onSelect={() => onLaunchApp(app.name, app.route)}
          >
            <AppIcon icon={app.icon} className="h-4 w-4 rounded-sm" />
            <span className="truncate">{app.title}</span>
          </DropdownMenuItem>
        ))}
        </React.Fragment>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface AppSidebarProps {
  sessions: SidebarSession[];
  sessionListState?: 'loading' | 'ready' | 'error';
  openingSessionId?: string | null;
  restoringApps?: boolean;
  projects?: Project[];
  apps: StoredApp[];
  activeSessionId: string | null;
  activeView: MainView;
  projectsCount: number;
  pendingCount?: number;
  themeMode: "dark" | "light" | "system";
  collapsed: boolean;
  searchQuery: string;
  localEnabled?: boolean;
  agentMailEnabled?: boolean;
  onChangeView: (view: MainView) => void;
  onChangeTheme: (theme: "dark" | "light" | "system") => void;
  onSelectSession: (sessionId: string) => void;
  onLaunchApp: (name: string, route?: string) => void;
  onNewSession: () => void;
  onDeleteSession: (sessionId: string) => void;
  onArchiveSession?: (sessionId: string) => void;
  onRenameSession: (sessionId: string, newTitle: string) => void;
  onTogglePin: (sessionId: string) => void;
  onSearchChange: (query: string) => void;
  onOpenGlobalSearch?: () => void;
  headerActions?: React.ReactNode;
  currentApp?: { title: string; onBack: () => void; onReload: () => void };
  webAccountMenu?: React.ReactNode;
  serverAccount?: { userName: string; userEmail: string } | null;
  serverConfigured?: boolean;
  serverAuthState?: 'idle' | 'loading' | 'success';
  serverAuthError?: string;
  onLoginServer?: () => void | Promise<void>;
  onCloudLoginRequired?: (resume: () => void) => void;
  onLogoutServer?: () => void | Promise<void>;
}

export function SessionActions({ session, onDelete, onArchive, onRename, onTogglePin, mobile = false }: {
  session: SidebarSession;
  onDelete: () => void;
  onArchive?: () => void;
  onRename: () => void;
  onTogglePin: () => void;
  mobile?: boolean;
}) {
  if (session.isSubAgent) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className={cn("shrink-0 rounded-md text-sidebar-foreground/60 hover:text-sidebar-foreground", mobile ? "size-11" : "size-6")}
          onClick={(event) => event.stopPropagation()}
          title="会话设置"
          aria-label={`打开“${session.title}”的会话设置`}
        >
          <MoreHorizontal className="h-3.5 w-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-40"
        onClick={(event) => event.stopPropagation()}
      >
        <DropdownMenuItem onClick={onTogglePin}>
          <Pin className="mr-2 h-4 w-4" />
          {session.isPinned ? "取消置顶" : "置顶会话"}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onRename}>
          <PenSquare className="mr-2 h-4 w-4" />
          重命名
        </DropdownMenuItem>
        {onArchive && session.agentMode !== 'remote-direct' && !session.projectId && <DropdownMenuItem onClick={onArchive}>
          <Archive className="mr-2 h-4 w-4" />归档会话
        </DropdownMenuItem>}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-destructive" onClick={onDelete}>
          <Trash2 className="mr-2 h-4 w-4" />
          删除
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SessionItem({
  session,
  isActive,
  onClick,
  onDelete,
  onArchive,
  onRename,
  onTogglePin,
}: {
  session: SidebarSession;
  isActive: boolean;
  onClick: () => void;
  onDelete: () => void;
  onArchive?: () => void;
  onRename: (newTitle: string) => void;
  onTogglePin: () => void;
}) {
  const [isEditing, setIsEditing] = React.useState(false);
  const [editValue, setEditValue] = React.useState(session.title);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const SessionModeIcon = session.agentMode === 'remote-direct' ? Cloud : Monitor;

  React.useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isEditing]);

  const handleRename = () => {
    setEditValue(session.title);
    setIsEditing(true);
  };

  const handleConfirmRename = () => {
    const trimmed = editValue.trim();
    if (trimmed && trimmed !== session.title) {
      onRename(trimmed);
    }
    setIsEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleConfirmRename();
    } else if (e.key === 'Escape') {
      setIsEditing(false);
      setEditValue(session.title);
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => e.key === 'Enter' && onClick()}
      className={cn(
        "group relative h-8 w-full max-w-full overflow-hidden rounded-lg border px-2 text-left transition-colors",
        isActive
          ? "border-primary/25 bg-primary/10 shadow-[0_8px-24px_-24px_rgba(0,0,0,0.65)]"
          : "border-transparent bg-transparent hover:border-sidebar-border/70 hover:bg-sidebar-accent/80",
      )}
    >
      <div className="flex h-full min-w-0 items-center gap-1 overflow-hidden">
        <SessionModeIcon
          className="h-3.5 w-3.5 shrink-0 text-sidebar-foreground/55"
          aria-label={session.agentMode === 'remote-direct' ? '云端会话' : '本地会话'}
        />
        {session.isPinned && <Pin className="h-3 w-3 shrink-0 text-primary" />}
        {isEditing ? (
          <input
            ref={inputRef}
            type="text"
            value={editValue}
            onChange={(e) => setEditValue(e.target.value)}
            onBlur={handleConfirmRename}
            onKeyDown={handleKeyDown}
            onClick={(e) => e.stopPropagation()}
            className="min-w-0 flex-1 rounded border border-primary/50 bg-background px-1 text-[13px] font-medium leading-5 text-sidebar-foreground outline-none focus:border-primary"
          />
        ) : (
          <span className="block w-0 min-w-0 flex-1 truncate text-[13px] font-medium leading-5 text-sidebar-foreground">
            {session.title}
          </span>
        )}
        <SessionActions session={session} onRename={handleRename} {...{ onDelete, onArchive, onTogglePin }} />
      </div>
    </div>
  );
}

function ThemeButton({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition-colors",
        active
          ? "bg-primary text-primary-foreground"
          : "bg-sidebar-accent text-sidebar-foreground/65 hover:bg-sidebar-accent/80 hover:text-sidebar-foreground",
      )}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

export function PendingWorkButton({ count, active = false, mobile = false, onClick }: {
  count: number; active?: boolean; mobile?: boolean; onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant={active ? "secondary" : "ghost"}
      size="icon-sm"
      className={mobile ? "moss-mobile-round relative" : "relative h-8 w-8 rounded-xl"}
      onClick={onClick}
      title="待处理"
      aria-label={`待处理${count > 0 ? `，${count} 项` : ''}`}
    >
      <Inbox className="h-4 w-4" />
      {count > 0 && <span className="pointer-events-none absolute -right-1 -top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-primary px-0.5 text-[9px] font-semibold leading-none text-primary-foreground">{count > 99 ? '99+' : count}</span>}
    </Button>
  );
}

export function AppSidebar({
  sessions,
  sessionListState = 'ready',
  openingSessionId,
  restoringApps,
  projects = [],
  apps,
  activeSessionId,
  activeView,
  pendingCount = 0,
  themeMode,
  collapsed,
  searchQuery,
  localEnabled = true,
  agentMailEnabled = false,
  onChangeView,
  onChangeTheme,
  onSelectSession,
  onLaunchApp,
  onNewSession,
  onDeleteSession,
  onArchiveSession,
  onRenameSession,
  onTogglePin,
  onSearchChange,
  onOpenGlobalSearch,
  headerActions,
  currentApp,
  webAccountMenu,
  serverAccount,
  serverConfigured = false,
  serverAuthState = 'idle',
  serverAuthError = '',
  onLoginServer,
  onCloudLoginRequired,
  onLogoutServer,
}: AppSidebarProps) {
  const [downloadsOpen, setDownloadsOpen] = React.useState(false);
  const accountTrigger = React.useRef<HTMLButtonElement>(null);
  const [statuses, setStatuses] = React.useState<SessionFilterStatus[]>([]);
  const [isSearchOpen, setIsSearchOpen] = React.useState(Boolean(searchQuery));
  const [expandedSessionGroups, setExpandedSessionGroups] = React.useState<Partial<Record<SessionGroupId, boolean>>>({});
  const [collapsedSessionGroups, setCollapsedSessionGroups] = React.useState<Partial<Record<SessionGroupId, boolean>>>({});
  const [collapsedProjects, setCollapsedProjects] = React.useState<Record<string, boolean>>({});
  const searchInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (searchQuery) setIsSearchOpen(true);
  }, [searchQuery]);

  React.useEffect(() => {
    if (isSearchOpen) searchInputRef.current?.focus();
  }, [isSearchOpen]);

  React.useEffect(() => {
    const navigate = (event: Event) => {
      const view = (event as CustomEvent).detail;
      if (view === 'apps' || view === 'settings' || view === 'about') onChangeView(view);
    };
    window.addEventListener('moss:account-navigate', navigate);
    return () => window.removeEventListener('moss:account-navigate', navigate);
  }, [onChangeView]);

  const historySessions = sessions.filter((session) => !session.isSubAgent);
  const activeHistorySessionId = getSidebarActiveSessionId(sessions, activeSessionId);
  const openingTitle = openingSessionId && sessions.find(session => session.id === openingSessionId)?.title;
  const status = openingSessionId ? (openingTitle ? `正在打开「${openingTitle}」…` : '正在打开会话…')
    : sessionListState === 'loading' ? '正在加载会话列表…'
    : restoringApps ? '正在恢复后台应用…' : '';
  const filteredSessions = filterSidebarSessionsByQuery(historySessions, searchQuery).filter((session) => (
    (session.sessionKind !== 'agent-mail' || agentMailEnabled)
    && (!statuses.length || statuses.some(status => status === sessionFilterStatus(session)))
  ));
  const pinnedSessions = filteredSessions.filter((session) => session.isPinned);
  const unpinnedSessions = filteredSessions.filter((session) => !session.isPinned);
  const sessionGroups = groupSidebarSessions(unpinnedSessions).filter((group) => (
    group.id !== 'project' && (
      group.id !== 'agent-mail' || agentMailEnabled
    )
  ));
  const projectTrees = groupProjectSessionTrees(unpinnedSessions);
  const projectsById = React.useMemo(() => new Map(projects.map(project => [project.id, project])), [projects]);
  const moreViews = getSidebarMoreViews({
    agentMailEnabled,
  });
  const isMoreViewActive = activeView === 'embedded-app' || moreViews.some((view) => view === activeView);
  const sessionGroupIcons = {
    apps: Bot,
    'agent-mail': Mail,
    chat: MessageSquareText,
    cron: AlarmClock,
    project: FolderKanban,
  };
  const visibleSessionGroups = sessionGroups.map((group) => ({
    ...group,
    nodes: groupSessionNodes(group.sessions),
    visibleNodes: collapsedSessionGroups[group.id]
      ? []
      : expandedSessionGroups[group.id]
        ? groupSessionNodes(group.sessions)
        : getSessionNodePreview(groupSessionNodes(group.sessions), activeHistorySessionId),
  }));
  const orderedSessions = [
    ...pinnedSessions,
    ...visibleSessionGroups.flatMap((group) => group.visibleNodes.map((node) => node.session)),
    ...projectTrees.flatMap((project) => project.sessions.map((node) => node.session)),
  ];

  const toggleSessionGroupCollapsed = (groupId: SessionGroupId) => {
    setCollapsedSessionGroups((current) => ({
      ...current,
      [groupId]: !current[groupId],
    }));
  };

  const toggleSessionGroupExpanded = (groupId: SessionGroupId) => {
    setExpandedSessionGroups((current) => ({
      ...current,
      [groupId]: !current[groupId],
    }));
  };

  const handleSearchClick = () => {
    if (onOpenGlobalSearch) {
      onOpenGlobalSearch();
      return;
    }
    if (isSearchOpen) {
      onSearchChange("");
      setIsSearchOpen(false);
      return;
    }
    setIsSearchOpen(true);
  };

  return (
    <div data-sidebar-shell className="flex h-full min-h-0 min-w-0 w-full max-w-full flex-col bg-sidebar/96 text-sidebar-foreground backdrop-blur overflow-hidden">
      <div className={cn(collapsed ? "px-2 py-3" : "px-3 py-3")}>
        <div className={cn("flex items-center", collapsed ? "flex-col gap-2" : "justify-between gap-1")}>
            <div className={cn("min-w-0", !collapsed && "ml-1.5")}>
              <div className="flex items-center gap-1">
                <img src={mossIconUrl} alt="Moss" className="h-5 w-5 rounded-sm object-contain" />
                {!collapsed && <>
                <div className="text-sm font-semibold lowercase tracking-[0.14em] text-sidebar-foreground">
                  moss
                </div>
                {typeof window !== 'undefined' && new URLSearchParams(window.location?.search || '').has('moss-self-test') && (
                  <span className="shrink-0 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">测试实例</span>
                )}
                </>}
              </div>
            </div>
          <div className={cn("flex shrink-0 items-center gap-1", collapsed && "flex-col")}>
            <WorkComputerSelector onLoginRequired={onCloudLoginRequired} />
            <PendingWorkButton count={pendingCount} active={activeView === 'pending'} onClick={() => onChangeView('pending')} />
            {headerActions}
            <Button
              variant="ghost"
              size="icon-sm"
              className="h-8 w-8 rounded-xl"
              onClick={handleSearchClick}
              title={onOpenGlobalSearch ? "搜索所有消息 (⌘/Ctrl+K)" : isSearchOpen ? "关闭搜索" : "搜索会话"}
              aria-label={onOpenGlobalSearch ? "搜索所有消息" : isSearchOpen ? "关闭搜索" : "搜索会话"}
            >
              {isSearchOpen && !onOpenGlobalSearch ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
            </Button>
          </div>
        </div>

        {!collapsed && ((isSearchOpen && !onOpenGlobalSearch) || statuses.length > 0 || searchQuery) ? (
          <div className="relative mt-2">
            <Search className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchInputRef}
              placeholder="搜索会话..."
              value={searchQuery}
              onChange={(event) => onSearchChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Escape') return;
                onSearchChange("");
                setIsSearchOpen(false);
              }}
              className="h-7 rounded-lg border-transparent bg-sidebar-accent/45 pl-7 pr-2 text-[11px] placeholder:text-muted-foreground/55 focus-visible:border-sidebar-border"
            />
          </div>
        ) : null}

        <div className={cn("mt-3 grid grid-cols-1 gap-0.5", collapsed && "justify-items-center")}>
          <div className={cn("flex items-center", collapsed && "flex-col")}>
          <Button
            variant="ghost"
            className={cn("h-8 rounded-lg", collapsed ? "w-8 justify-center px-0" : "flex-1 justify-start !pl-2")}
            onClick={onNewSession}
            title="新会话"
          >
            <PenSquare className="h-4 w-4" />
            {!collapsed && "新会话"}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant={statuses.length ? "secondary" : "ghost"} size="icon-sm" title="按会话状态筛选" aria-label="按会话状态筛选">
                <ListFilter className={cn("size-4", statuses.length > 0 && "text-primary")} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {(Object.keys(sessionStatusLabels) as SessionFilterStatus[]).map(status => <DropdownMenuCheckboxItem
                key={status} checked={statuses.includes(status)} onSelect={e => e.preventDefault()}
                onCheckedChange={checked => setStatuses(current => checked ? [...current, status] : current.filter(s => s !== status))}>
                {sessionStatusLabels[status]}
              </DropdownMenuCheckboxItem>)}
              {statuses.length > 0 && <DropdownMenuItem onSelect={() => setStatuses([])}>清除状态筛选</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
          </div>
          <Button
            variant={activeView === "projects" ? "secondary" : "ghost"}
            className={cn("h-8 rounded-lg", collapsed ? "w-8 justify-center px-0" : "justify-start !pl-2")}
            onClick={() => onChangeView("projects")}
            title="项目"
          >
            <FolderKanban className="h-4 w-4" />
            {!collapsed && "项目"}
          </Button>
          <Button
            variant={activeView === "common" || activeView === "skills" || activeView === "experts" || activeView === "connectors" || activeView === "apps" || activeView === "enterprise-apps" || activeView === "app-info" ? "secondary" : "ghost"}
            className={cn("h-8 rounded-lg", collapsed ? "w-8 justify-center px-0" : "justify-start !pl-2")}
            onClick={() => onChangeView("common")}
            title="插件"
          >
            <Plug className="h-4 w-4" />
            {!collapsed && "插件"}
          </Button>
          <MoreNavigationMenu {...{ apps, activeView, agentMailEnabled, onChangeView, onLaunchApp }}>
              <Button
                variant={isMoreViewActive ? "secondary" : "ghost"}
                className={cn("h-8 rounded-lg", collapsed ? "w-8 justify-center px-0" : "justify-start !pl-2")}
                title="更多"
                aria-label="更多功能"
              >
                <MoreHorizontal className="h-4 w-4" />
                {!collapsed && "更多"}
              </Button>
          </MoreNavigationMenu>
          {currentApp && <div className={cn("mt-1 flex min-w-0 items-center gap-1 border-t border-sidebar-border pt-1", collapsed && "flex-col")}>
            <Button variant="ghost" size="sm" className={cn("h-8 min-w-0 flex-1 justify-start px-2", collapsed && "w-8 flex-none justify-center px-0")}
              aria-label="返回应用详情" title={`返回${currentApp.title}详情`} onClick={currentApp.onBack}>
              <ArrowLeft className="size-4" />{!collapsed && <span className="truncate">{currentApp.title}</span>}
            </Button>
            <Button variant="ghost" size="icon-sm" className="size-8 shrink-0" aria-label="重新加载应用" title="重新加载应用" onClick={currentApp.onReload}>
              <RefreshCw className="size-3.5" />
            </Button>
          </div>}
        </div>
      </div>

      {status && (
        <div role="status" title={status} className={cn("flex items-center gap-2 px-4 py-1.5 text-xs text-muted-foreground", collapsed && "justify-center")}>
          <LoaderCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0 motion-safe:animate-spin" />
          <span className={collapsed ? "sr-only" : "truncate"}>{status}</span>
        </div>
      )}
      {collapsed ? (
        <ScrollArea className="min-h-0 flex-1">
          <div className="flex flex-col items-center gap-1.5 p-2">
            {orderedSessions.map((session) => (
              <button
                key={session.id}
                onClick={() => onSelectSession(session.id)}
                className={cn(
                  "flex h-8 w-8 items-center justify-center rounded-full text-xs font-medium transition-colors",
                  activeHistorySessionId === session.id
                    ? "bg-primary/20 text-primary"
                    : "bg-sidebar-accent/60 text-sidebar-foreground hover:bg-sidebar-accent"
                )}
                title={session.title}
              >
                <span className="relative flex h-4 w-4 items-center justify-center">
                  {session.agentMode === 'remote-direct'
                    ? <Cloud className="h-4 w-4" aria-label="云端会话" />
                    : <Monitor className="h-4 w-4" aria-label="本地会话" />}
                  {session.isPinned && <Pin className="absolute -right-1.5 -top-1.5 h-2.5 w-2.5 text-primary" fill="currentColor" />}
                </span>
              </button>
            ))}
          </div>
        </ScrollArea>
      ) : (
        <>
          <ScrollArea className="min-h-0 flex-1">
            <div className="space-y-3 p-2 max-w-full overflow-hidden">
              {pinnedSessions.length > 0 || sessionGroups.length > 0 || projectTrees.length > 0 ? (
                <>
                {pinnedSessions.length > 0 && (
                  <section aria-label="置顶会话">
                    <div className="mb-1 flex h-7 w-full items-center gap-1.5 rounded-md px-2 text-[11px] font-medium text-sidebar-foreground/55">
                      <Pin className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">置顶会话</span>
                      <span className="shrink-0 tabular-nums">({pinnedSessions.length})</span>
                    </div>
                    <div className="space-y-0.5">
                      {pinnedSessions.map((session) => (
                        <SessionItem
                          key={session.id}
                          session={session}
                          isActive={activeHistorySessionId === session.id}
                          onClick={() => onSelectSession(session.id)}
                          onDelete={() => onDeleteSession(session.id)}
                          onArchive={onArchiveSession ? () => onArchiveSession(session.id) : undefined}
                          onRename={(newTitle) => onRenameSession(session.id, newTitle)}
                          onTogglePin={() => onTogglePin(session.id)}
                        />
                      ))}
                    </div>
                  </section>
                )}
                {visibleSessionGroups.map((group) => {
                  const GroupIcon = sessionGroupIcons[group.id];
                  const isCollapsed = Boolean(collapsedSessionGroups[group.id]);
                  const isExpanded = Boolean(expandedSessionGroups[group.id]);
                  const hasOverflow = group.nodes.length > SIDEBAR_SESSION_GROUP_PREVIEW_LIMIT;
                  return (
                    <section key={group.id}>
                      <div className="mb-1 flex h-7 w-full items-center rounded-md px-1 text-[11px] font-medium text-sidebar-foreground/55">
                        <button
                          type="button"
                          className="flex h-full min-w-0 flex-1 items-center gap-1.5 rounded-md px-1 transition-colors hover:bg-sidebar-accent/70 hover:text-sidebar-foreground"
                          onClick={() => toggleSessionGroupCollapsed(group.id)}
                          aria-expanded={!isCollapsed}
                        >
                          <GroupIcon className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{group.label}</span>
                          <span className="shrink-0 tabular-nums">({group.sessions.length})</span>
                        </button>
                        {!isCollapsed && hasOverflow && (
                          <button
                            type="button"
                            className="h-6 shrink-0 rounded-md px-1.5 text-[10px] text-sidebar-foreground/50 transition-colors hover:bg-sidebar-accent/70 hover:text-sidebar-foreground"
                            onClick={() => toggleSessionGroupExpanded(group.id)}
                          >
                            {isExpanded ? '收起' : '全部'}
                          </button>
                        )}
                        <button
                          type="button"
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-sidebar-accent/70 hover:text-sidebar-foreground"
                          onClick={() => toggleSessionGroupCollapsed(group.id)}
                          aria-label={isCollapsed ? `展开${group.label}` : `折叠${group.label}`}
                        >
                          {isCollapsed ? (
                            <ChevronRight className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                      {!isCollapsed && (
                        <div className="space-y-0.5">
                          {group.visibleNodes.map((node) => (
                            <SessionItem
                              key={node.session.id}
                              session={node.session}
                              isActive={activeHistorySessionId === node.session.id}
                              onClick={() => onSelectSession(node.session.id)}
                              onDelete={() => onDeleteSession(node.session.id)}
                              onArchive={onArchiveSession ? () => onArchiveSession(node.session.id) : undefined}
                              onRename={(newTitle) => onRenameSession(node.session.id, newTitle)}
                              onTogglePin={() => onTogglePin(node.session.id)}
                            />
                          ))}
                        </div>
                      )}
                    </section>
                  );
                })}
                {projectTrees.map((project) => {
                  const isCollapsed = Boolean(collapsedProjects[project.id]);
                  const sessionCount = project.sessions.length;
                  return (
                    <section key={`project-${project.id}`}>
                      <button
                        type="button"
                        className="mb-1 flex h-7 w-full min-w-0 items-center gap-1.5 rounded-md px-2 text-[11px] font-medium text-sidebar-foreground/55 transition-colors hover:bg-sidebar-accent/70 hover:text-sidebar-foreground"
                        onClick={() => setCollapsedProjects((current) => ({
                          ...current,
                          [project.id]: !current[project.id],
                        }))}
                        aria-expanded={!isCollapsed}
                      >
                        <ProjectIcon icon={projectsById.get(project.id)?.icon} badge={false} className="h-3.5 w-3.5" />
                        <span className="min-w-0 flex-1 truncate text-left">{project.label}</span>
                        <span className="shrink-0 tabular-nums">({sessionCount})</span>
                        {isCollapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>
                      {!isCollapsed ? (
                        <div className="space-y-0.5">
                          {project.sessions.map((node) => (
                            <SessionItem
                              key={node.session.id}
                              session={node.session}
                              isActive={activeHistorySessionId === node.session.id}
                              onClick={() => onSelectSession(node.session.id)}
                              onDelete={() => onDeleteSession(node.session.id)}
                              onArchive={onArchiveSession ? () => onArchiveSession(node.session.id) : undefined}
                              onRename={(newTitle) => onRenameSession(node.session.id, newTitle)}
                              onTogglePin={() => onTogglePin(node.session.id)}
                            />
                          ))}
                        </div>
                      ) : null}
                    </section>
                  );
                })}
                </>
              ) : sessionListState === 'ready' ? (
                <div className="rounded-xl border border-dashed border-sidebar-border px-4 py-4 text-sm text-sidebar-foreground/55">
                  {statuses.length || searchQuery ? <div className="space-y-2">
                    <p>没有符合条件的会话</p>
                    <button type="button" className="text-primary" onClick={() => { setStatuses([]); onSearchChange(""); }}>清除筛选</button>
                  </div> : "还没有历史会话"}
                </div>
              ) : null}
            </div>
          </ScrollArea>
        </>
      )}

      <div className={cn("border-t border-sidebar-border py-2.5", collapsed ? "px-2.5" : "px-3")}>
        {typeof window !== 'undefined' && window.mossWeb ? (
          <div id="moss-web-account-slot" data-collapsed={collapsed}>{webAccountMenu}</div>
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button ref={accountTrigger} type="button" className={cn("flex h-10 w-full items-center gap-2 rounded-xl px-1.5 text-left text-xs hover:bg-sidebar-accent", collapsed && "h-8 w-8 justify-center p-0 mx-auto")} aria-label="个人中心" title="个人中心">
                <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sidebar-accent"><UserRound className="h-4 w-4" /><span className={cn('absolute bottom-0 right-0 h-2 w-2 rounded-full border-2 border-sidebar', serverAccount ? 'bg-emerald-500' : 'bg-muted-foreground/45')} aria-hidden="true" /></span>
                {!collapsed && <><span className="min-w-0 flex-1 truncate" title={serverAccount?.userName || serverAccount?.userEmail || '个人中心'}>{serverAccount?.userName || serverAccount?.userEmail || '个人中心'}</span><ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" /></>}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" sideOffset={8} className="w-(--radix-dropdown-menu-trigger-width) min-w-44">
              <DropdownMenuLabel className="space-y-1 text-xs">
                <span role="status" className="block truncate text-sm font-medium" title={serverAccount?.userName || serverAccount?.userEmail || '个人中心'}>
                  {serverAccount?.userName || serverAccount?.userEmail || '个人中心'}<span className="font-normal text-muted-foreground"> {serverAccount ? '已连接' : serverAuthState === 'loading' ? '正在登录 Moss Server…' : serverConfigured ? 'Moss Server 已配置，尚未登录' : '登录以连接你的云电脑'}</span>
                </span>
                {serverAuthError ? <span className="block pt-1 font-normal text-destructive">{serverAuthError}</span> : null}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => onChangeView('settings')}><Settings className="h-4 w-4" />设置</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onChangeView('about')}><Info className="h-4 w-4" />关于</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setDownloadsOpen(true)}><Smartphone className="h-4 w-4" />下载 Android 客户端</DropdownMenuItem>
              {serverAccount ? <DropdownMenuItem disabled={serverAuthState === 'loading'} onSelect={() => void onLogoutServer?.()}>
                <LogOut className="h-4 w-4" />{serverAuthState === 'loading' ? '正在退出 Moss Server…' : '退出登录'}
              </DropdownMenuItem> : <DropdownMenuItem disabled={serverAuthState === 'loading'} onSelect={() => void onLoginServer?.()}>
                <LogIn className="h-4 w-4" />{serverAuthState === 'loading' ? '正在登录 Moss Server…' : '登录 Moss Server'}
              </DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {downloadsOpen && <ClientDownloads androidOnly openDownload={window.agentDesktop.shell.openExternal} onClose={() => {
          setDownloadsOpen(false);
          accountTrigger.current?.focus();
        }} />}
      </div>
    </div>
  );
}
