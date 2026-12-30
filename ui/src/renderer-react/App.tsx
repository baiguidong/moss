import satisfies from 'semver/functions/satisfies';
import { confirmAppViewLeave } from '@/lib/app-view-guard';
import { connectorIdFromApp } from '../../../packages/app-sdk/src/discovery.mjs';
import { appendSessionRuntimeEvent } from '../shared/assistant-usage-reconcile.mjs';
import { AppToolSelectionContext, canSelectToolApp, toolAppId, getAppToolServices, parseAppServiceKey } from '@/lib/app-tool-selection';
import { useWorkModes, WorkModePicker } from './components/work-modes';
import * as React from 'react';
import { ArrowLeft, Search, X } from 'lucide-react';
import { SessionToolsContext, SessionToolSettings, toolLabels, useAuxiliaryViews, useToolPreferences } from '@/components/session-tools';
import { countResults, hasBoundPlugins, type SessionTool } from '@/lib/session-tools';
import { Button } from '@/components/ui/button';
import { MobileSessions } from '@/components/mobile-sessions';
import { subscribeNotificationState } from '../client/notification-sync.mjs';
import { WebInteractions } from '@/components/web-interactions';
import { WebAppPreviews } from '@/components/web-app-previews';
import { WebAuthorizations } from '@/components/web-authorizations';
import { WebComposerDraft } from '@/components/web-composer-draft';
import { adjacentLocalSessions } from '@/lib/conversation-step';
import { latestSessionInteractions, type InteractionKind, type InteractionDetails, type SessionInteraction } from '@/lib/session-interactions';
import { composerIsEmpty, messageFromDraft, reconcileQueuedMessages, recoverQueuedMessages, stopQueuedMessages, withdrawMessage,
  type ComposerAttachment, type ComposerChoices, type ComposerDraft, type QueuedMessage } from '@/lib/composer-queue';
import { HostConfirmations } from '@/components/host-confirmations';
import { ComputerUseControl } from '@/components/computer-use';
import { AppSidebar, PendingWorkButton, type MainView } from '@/components/app-sidebar';
import { AppsPanel, type AppListPosition } from '@/components/apps-panel';
import { getAppKind } from '@/lib/app-discovery';
import { authorizeAppConnector } from '@/lib/connector-auth-flow';
import { appPageUnavailableReason, getAppPrimaryEntry, getAppSettingsEntries, isAppSharedSettingsRoute } from '@/lib/app-navigation';
import { CronView } from '@/components/cron-view';
import { toolCallPolicyKey } from '../../../packages/app-runtime/src/tool-call-policy/identity.mjs';
import { OverviewView } from '@/components/overview-view';
import { AgentMailView } from '@/components/agent-mail-view';
import { ChatArea } from '@/components/chat-area';
import { ComposerResourceSelectionArea } from '@/components/composer-resource-selection-area';
import type { InstalledSkillOption } from '@/components/skill-selection-area';
import { WebSidebarActions, WindowChrome } from '@/components/window-chrome';
import { PanelResizeHandle } from '@/components/panel-resize-handle';
import { MIN_PRESENTATION_WIDTH, useSessionPanelLayout, type SessionPanelLayout } from '@/lib/use-session-panel-layout';
import { useNavigationHistory, type NavigationEntry } from '@/lib/use-navigation-history';
import { deriveContextUsage, getRemoteModelContext } from '@/lib/context-usage';
import { buildSessionInfo } from '@/lib/session-info';
import { createWorkspaceDirectoryLoader } from '@/lib/workspace-directory-loader';
import { firstMessageTitle, historyWithPendingFirstMessage, type PendingFirstMessage } from '@/lib/pending-first-message';
import { initializeHomeResourceUsage, recordHomeResourceUse } from '@/lib/home-resource-usage';
import { LiveSessionInfo } from '@/components/session-info';
import { GlobalSessionSearch } from '@/components/global-session-search';
import {
  resolveToolDisplayMode,
  ToolDisplaySettingsProvider,
  type ToolDisplayMode,
} from '@/components/chat/tool-display-settings';
import { AppComposerContext, InstalledAppsContext, resourceContext, type AppComposerResource } from '@/lib/app-composer';
import { normalizeVisualizationAnnotation, type VisualizationAnnotation } from '../shared/visualization-annotation.mjs';
import { reconcileComposerIntent, restoreComposerIntent, type ComposerIntent, type ComposerIntentState } from '@/lib/composer-intent';
import { EmbeddedAppView } from '@/components/embedded-app-view';
import { AppDetailsView } from '@/components/app-details-view';
import { AppWorkspaceView } from '@/components/app-workspace-view';
import { EnterpriseAppsPanel } from '@/components/enterprise-apps-panel';
import { ResourceHubView } from '@/components/resource-hub-view';
import { previewIpc } from '@/ipc/preview.ipc';
import { AboutView } from '@/components/about-view';
import { UpdateModal } from '@/components/update-modal';
import { TaskPanel, SessionTasks } from '@/components/task-panel';
import { usePresentation } from '@/lib/use-presentation';
import { useBrowserPages } from '@/components/session-tools';
import { ContentTabs } from '@/components/presentation/content-tabs';
import { PresentationToolbar, PresentationContent } from '@/components/presentation/presentation-panel';
import { SessionPluginsPanel, hasSessionPlugins } from '@/components/session-plugins-panel';
import { startSessionTaskPolling } from '../session-tasks.mjs';
import { AppWidgetHost } from '@/components/app-widget-host';
import { SettingsView } from '@/components/settings-view';
import { WebSessionControls } from './web-interface';
import { getServerAccountMode, isServerAccountSignedIn } from '../shared/server-account-mode.mjs';
import { ServerLoginDialog } from '@/components/server-login-dialog';
import { useServerAuthentication } from '@/lib/server-authentication';
import { UserAvatarContext } from '@/components/user-avatar';
import { getChatAppearanceStyle } from '@/components/chat/chat-appearance';
import { ProjectWorkspace } from '@/components/projects/project-workspace';
import { ProjectCreationDraftCard } from '@/components/projects/project-creation-draft-card';
import { BrowserPanel, openBrowserPanelUrl } from '@/components/browser-panel';
import { NotificationCenter, NotificationToast } from '@/components/notification-center';
import { PendingWorkPanel } from '@/components/pending-work-panel';
import { useMarketNotices } from '@/components/market-notices';
import type { MarketNotice } from './types';
import { buildPendingWorkItems, inboxCounts, type PendingWorkItem } from '@/lib/pending-work-items';
import {
  buildMainChatRenderMessagesFromHistory,
  createStreamingTranscript,
  isStreamingDelta,
} from '@/lib/agent-transcript';
import { DEFAULT_APPEARANCE, normalizeAppearance } from '../appearance-settings.mjs';
import { DEFAULT_NEW_SESSION_PERMISSION_MODE } from '../permission-modes.mjs';
import { applyAppearanceTheme, readCachedAppearance } from '@/theme/appearance';
import { setStoredThemeId } from '@/theme/cssTheme';
import {
  appendAppNotification,
  cleanIpcErrorMessage,
  getErrorMessage,
  isResizeObserverLoopError,
  saveAppNotifications,
  type AppNotification,
  type AppNotificationSeverity,
  type NewAppNotification,
} from '@/lib/app-notifications';
import {
  excludeRemovedSessions,
  isSessionAlreadyRemovedError,
} from '@/lib/session-removal';
import type {
  AskUserQuestionAnnotations,
  AskUserQuestionRequest,
  AgentEvent,
  AgentTeamsSessionState,
  BackgroundTaskInfo,
  ComposerResourceRef,
  DesktopAgentDefinition,
  DesktopSettings,
  FileTreeNode,
  InstalledAssistant,
  ModelContextInfo,
  PermissionMode,
  Project,
  ProjectCreationDraft,
  SessionDetail,
  SessionSearchResult,
  SessionSummary,
  StoredApp,
  WorkspacePreviewData,
} from './types';
import type { OperationDraft } from './lib/operation-drafts';

function formatRelativeTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return '刚刚';
  if (diff < hour) return `${Math.floor(diff / minute)}分钟前`;
  if (diff < day) return `${Math.floor(diff / hour)}小时前`;
  return `${Math.floor(diff / day)}天前`;
}

function formatSidebarPreview(preview: string): string {
  const raw = String(preview || '').trim();
  if (!raw) return '';

  const withoutFence = raw.includes('```') ? raw.split('```')[0] : raw;
  const singleLine = withoutFence.replace(/\s+/g, ' ').trim();
  if (!singleLine) return '';

  return singleLine.length > 48 ? `${singleLine.slice(0, 48)}...` : singleLine;
}

function displaySessionTitle(session: Pick<SessionSummary, 'title' | 'sessionKind'>): string {
  return session.sessionKind === 'agent-mail' && session.title === 'Agent Mail'
    ? '协作邮箱'
    : session.title;
}

function basename(filePath: string): string {
  if (!filePath) return '';
  const normalized = filePath.replace(/[\\/]+$/, '');
  const parts = normalized.split(/[\\/]/);
  return parts[parts.length - 1] || normalized;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function loadPanelLayout(sidebar: typeof DESKTOP_SIDEBAR_WIDTH): LayoutState {
  const defaults = { ...DEFAULT_LAYOUT, leftWidth: sidebar.initial };
  try {
    const raw = localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      leftWidth: clamp(Number(parsed.leftWidth) || sidebar.initial, sidebar.min, MAX_SIDEBAR_WIDTH),
      rightWidth: Number.isFinite(parsed.rightWidth) ? Math.max(parsed.rightWidth, MIN_PRESENTATION_WIDTH) : DEFAULT_LAYOUT.rightWidth,
      leftCollapsed: Boolean(parsed.leftCollapsed),
      rightCollapsed: Boolean(parsed.rightCollapsed),
      rightExpanded: Boolean(parsed.rightExpanded),
    };
  } catch {
    return defaults;
  }
}

function toSidebarSessions(summaries: SessionSummary[], pinnedIds: Set<string>) {
  return summaries.map(session => ({
    ...session,
    preview: formatSidebarPreview(session.preview),
    time: formatRelativeTime(session.updatedAt),
    workspaceLabel: basename(session.workspace),
    isPinned: pinnedIds.has(session.id),
    // 使用后端返回的 agentMode，如果没有则默认为 local
    agentMode: session.agentMode || 'local',
  }));
}

type ThemeMode = 'dark' | 'light' | 'system';
type LayoutState = SessionPanelLayout & {
  leftWidth: number;
  leftCollapsed: boolean;
};

type PreviewTabMetadata = Record<string, unknown> & {
  sessionId?: string;
  workspace?: string;
  originalContent?: string;
  dirty?: boolean;
  lastSavedAt?: number;
  previewEditable?: boolean;
  previewSaveable?: boolean;
  previewReason?: string;
  ofvText?: boolean;
};

const MossWorld = React.lazy(() => import('./components/moss-world'));
const LAYOUT_STORAGE_KEY = 'ui.panelLayout.v1';
const DESKTOP_SIDEBAR_WIDTH = { initial: 224, min: 210 };
const WEB_SIDEBAR_WIDTH = { initial: 280, min: 272 };
const MAX_SIDEBAR_WIDTH = 420;
// Keep collapsed navigation usable while scaling it down on smaller desktop windows.
const COLLAPSED_SIDEBAR_WIDTH = 'clamp(48px, 3vw, 56px)';
const COLLAPSED_SIDEBAR_MIN_WIDTH = 48;
const COLLAPSED_SIDEBAR_MAX_WIDTH = 56;
const DEFAULT_LAYOUT = {
  rightWidth: 320,
  leftCollapsed: false,
  rightCollapsed: false,
  rightExpanded: false,
};

function getResponsiveSidebarWidth(viewportWidth: number, webToolbar: boolean) {
  const base = webToolbar ? WEB_SIDEBAR_WIDTH : DESKTOP_SIDEBAR_WIDTH;
  const scale = clamp(viewportWidth / 1440, 0.82, 1.12);
  return {
    initial: Math.round(base.initial * scale),
    min: Math.round(base.min * scale),
  };
}

function getCollapsedSidebarWidth(viewportWidth: number): number {
  return clamp(viewportWidth * 0.03, COLLAPSED_SIDEBAR_MIN_WIDTH, COLLAPSED_SIDEBAR_MAX_WIDTH);
}

function canEditPreviewType(contentType: WorkspacePreviewData['contentType']): boolean {
  return ['markdown', 'html', 'text', 'code', 'diff', 'url', 'unsupported'].includes(contentType);
}

function getPreviewTabMetadata(file: WorkspacePreviewData | null | undefined): PreviewTabMetadata {
  return ((file?.metadata as PreviewTabMetadata | undefined) || {}) as PreviewTabMetadata;
}

function enrichWorkspacePreviewFile(
  file: WorkspacePreviewData,
  sessionId: string | null,
  workspace: string | null | undefined,
  existing?: WorkspacePreviewData | null
): WorkspacePreviewData {
  if (file.path.startsWith('preview:')) {
    return file;
  }

  const existingMetadata = getPreviewTabMetadata(existing);
  const existingDirty = Boolean(existingMetadata.dirty);
  const content = existingDirty ? existing?.content || file.content : file.content;
  const fileMetadata = getPreviewTabMetadata(file);
  const editableContent = canEditPreviewType(file.contentType)
    || (file.contentType === 'ofv' && fileMetadata.ofvText === true);

  return {
    ...file,
    content,
    metadata: {
      ...(file.metadata || {}),
      ...(existingDirty ? existingMetadata : {}),
      sessionId: sessionId || existingMetadata.sessionId,
      workspace: workspace || existingMetadata.workspace,
      originalContent: editableContent
        ? file.content
        : existingMetadata.originalContent,
      dirty: existingDirty ? true : false,
    },
  };
}

function upsertSummary(list: SessionSummary[], summary: SessionSummary) {
  const next = list.some((entry) => entry.id === summary.id)
    ? list.map((entry) => (entry.id === summary.id ? summary : entry))
    : [summary, ...list];
  return next.sort((a, b) => b.updatedAt - a.updatedAt);
}

function extractHistoryText(event: AgentEvent): string {
  if (typeof event?.prompt === 'string') return event.prompt;
  const content = event?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((block: any) => {
        if (block?.type === 'text' && typeof block.text === 'string') return block.text;
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }
  if (typeof event?.content === 'string') return event.content;
  if (typeof event?.result === 'string') return event.result;
  return '';
}

function hasAssistantTextEvent(event: AgentEvent): boolean {
  if (event?.type !== 'assistant') return false;
  return extractHistoryText(event).trim().length > 0;
}

function isVisibleUserTextEvent(event: AgentEvent): boolean {
  if (event?.type !== 'user') return false;
  if (
    event.isMeta === true ||
    event.isSynthetic === true ||
    event.isVisibleInTranscriptOnly === true
  ) return false;
  const text = extractHistoryText(event).trim();
  if (!text) return false;
  if (text.startsWith('<local-command-caveat>') || text.startsWith('<command-name>')) return false;
  return true;
}

function historyCompletenessScore(history: AgentEvent[] | undefined | null): number {
  if (!Array.isArray(history)) return 0;
  return history.reduce((score, event) => {
    if (isVisibleUserTextEvent(event) || hasAssistantTextEvent(event)) return score + 1;
    return score;
  }, 0);
}

function mergeSessionHistorySnapshot(
  current: AgentEvent[] | undefined,
  incoming: AgentEvent[] | undefined,
): AgentEvent[] | undefined {
  if (!Array.isArray(incoming)) return current;
  if (!Array.isArray(current) || current.length === 0) return incoming;
  return historyCompletenessScore(incoming) >= historyCompletenessScore(current)
    ? incoming
    : current;
}

function filterVisibleNodes(items: any[], query: string, cache: Map<string, any>, expandedDirs: Set<string>): FileTreeNode[] {
  const lower = query.trim().toLowerCase();
  return items
    .map((item) => {
      if (!item || typeof item.name !== 'string') return null;
      const cached = cache.get(item.path);
      const children = item.type === 'directory' && expandedDirs.has(item.path) && cached?.items
        ? filterVisibleNodes(cached.items, query, cache, expandedDirs)
        : undefined;

      const selfMatch =
        !lower ||
        item.name.toLowerCase().includes(lower) ||
        String(item.relativePath || '').toLowerCase().includes(lower);

      if (!selfMatch && item.type === 'directory' && (!children || children.length === 0)) {
        return null;
      }
      if (!selfMatch && item.type === 'file') {
        return null;
      }

      return {
        id: item.path,
        name: item.name,
        type: item.type === 'directory' ? 'folder' : 'file',
        path: item.path,
        children,
      } satisfies FileTreeNode;
    })
    .filter(Boolean) as FileTreeNode[];
}

export default function App() {
  const isMacOS =
    typeof navigator !== 'undefined' &&
    /(Mac|iPhone|iPad|iPod)/i.test(`${navigator.platform} ${navigator.userAgent}`);
  const [bootError, setBootError] = React.useState('');
  const [permissionNotice, setPermissionNotice] = React.useState('');
  const [permissionNoticeSeverity, setPermissionNoticeSeverity] = React.useState<AppNotificationSeverity>('info');
  const permissionNoticeTimerRef = React.useRef<number | null>(null);
  const [appNotifications, setAppNotifications] = React.useState<AppNotification[]>([]);
  const [operationDrafts, setOperationDrafts] = React.useState<OperationDraft[]>([]);
  const [operationError, setOperationError] = React.useState('');
  const [focusTool, setFocusTool] = React.useState<string>();
  const mobile = document.documentElement.classList.contains('moss-mobile');
  const webToolbar = Boolean(window.mossWeb) && !window.mossDesktopShell?.getPresentation && !mobile;
  const [viewportWidth, setViewportWidth] = React.useState(() => window.innerWidth);
  const compactViewport = viewportWidth < 720;
  const sidebarWidth = React.useMemo(() => getResponsiveSidebarWidth(viewportWidth, webToolbar), [viewportWidth, webToolbar]);
  const collapsedSidebarWidth = React.useMemo(() => getCollapsedSidebarWidth(viewportWidth), [viewportWidth]);
  const [showMobileSessions, setShowMobileSessions] = React.useState(mobile);
  const [mobileSearch, setMobileSearch] = React.useState<string | null>(null);
  const searchToggle = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (!showMobileSessions) setMobileSearch(null);
  }, [showMobileSessions]);
  const mobileShell = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const viewport = window.visualViewport;
    const shell = mobileShell.current;
    if (!mobile || !viewport || !shell) return;
    const resize = () => {
      if (viewport.scale === 1) shell.style.setProperty('--moss-mobile-height', `${viewport.height}px`);
      else shell.style.removeProperty('--moss-mobile-height');
    };
    resize();
    viewport.addEventListener('resize', resize);
    return () => viewport.removeEventListener('resize', resize);
  }, [mobile]);
  const [activeView, setActiveViewRaw] = React.useState<MainView>('chat');
  const [worldDetached, setWorldDetached] = React.useState(false);
  const [marketTarget, setMarketTarget] = React.useState<{ item: MarketNotice; from: MainView }>();
  const marketPosition = React.useRef<{ filtered: boolean; top: number } | null>(null);
  const [marketListKey, setMarketListKey] = React.useState(0);
  const openSessionRequestIdRef = React.useRef(0);
  const [openingSessionId, setOpeningSessionId] = React.useState<string | null>(null);
  const showMobileDetail = React.useCallback(() => {
    if (!mobile) return;
    // The Android shell treats the exact /m path as its server-settings shortcut.
    // Both paths serve the same document; give the open view one Back entry.
    if (!history.state?.mossMobileDetail) {
      history.pushState({ ...history.state, mossMobileDetail: true }, '', '/m/' + location.search + location.hash);
    }
    setShowMobileSessions(false);
  }, [mobile]);
  const setActiveView = React.useCallback((view: MainView) => {
    if (!confirmAppViewLeave()) return;
    openSessionRequestIdRef.current++;
    setOpeningSessionId(null);
    setActiveViewRaw(view);
    showMobileDetail();
  }, [showMobileDetail]);
  React.useEffect(() => {
    if (!mobile) return;
    const navigate = (event: Event) => {
      const view = (event as CustomEvent).detail;
      if (view === 'settings' || view === 'about') setActiveView(view);
    };
    window.addEventListener('moss:account-navigate', navigate);
    return () => window.removeEventListener('moss:account-navigate', navigate);
  }, [mobile, setActiveView]);
  const [settingsInitialSection, setSettingsInitialSection] = React.useState<'basic-info' | 'model' | 'permission' | 'agents'>('basic-info');
  const [settingsInitialAppId, setSettingsInitialAppId] = React.useState<string | null>(null);
  const [toolFocusTarget, setToolFocusTarget] = React.useState<{
    sessionId: string;
    toolUseId: string;
    requestId: number;
  } | null>(null);
  const toolFocusRequestIdRef = React.useRef(0);
  const getSystemTheme = (): 'dark' | 'light' => {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  };

  const resolveTheme = (pref: ThemeMode): 'dark' | 'light' => {
    return pref === 'system' ? getSystemTheme() : pref;
  };

  const dismissPermissionNotice = React.useCallback(() => {
    if (permissionNoticeTimerRef.current) {
      window.clearTimeout(permissionNoticeTimerRef.current);
      permissionNoticeTimerRef.current = null;
    }
    setPermissionNotice('');
    setPermissionNoticeSeverity('info');
  }, []);

  const showPermissionNotice = React.useCallback((
    message: string,
    severity: AppNotificationSeverity = 'info',
    durationMs = 4000,
  ) => {
    if (permissionNoticeTimerRef.current) {
      window.clearTimeout(permissionNoticeTimerRef.current);
    }
    setPermissionNotice(message);
    setPermissionNoticeSeverity(severity);
    permissionNoticeTimerRef.current = durationMs > 0
      ? window.setTimeout(() => {
          setPermissionNotice('');
          setPermissionNoticeSeverity('info');
          permissionNoticeTimerRef.current = null;
        }, durationMs)
      : null;
  }, []);

  React.useEffect(() => {
    const showToast = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: unknown; severity?: unknown; durationMs?: unknown }>).detail;
      if (!detail || typeof detail.message !== 'string' || !detail.message.trim()) return;
      const severity: AppNotificationSeverity = detail.severity === 'error'
        ? 'error'
        : detail.severity === 'warning' ? 'warning' : 'info';
      const durationMs = Number(detail.durationMs);
      showPermissionNotice(detail.message, severity, Number.isFinite(durationMs) ? durationMs : 5000);
    };
    window.addEventListener('moss:toast', showToast);
    return () => window.removeEventListener('moss:toast', showToast);
  }, [showPermissionNotice]);

  const pushAppNotification = React.useCallback((notification: NewAppNotification) => {
    void window.agentDesktop.notifications.create(notification).catch(() => {
      setAppNotifications((current) => appendAppNotification(current, notification));
    });
  }, []);

  const [startupAppearance] = React.useState(readCachedAppearance);
  const [themeMode, setThemeMode] = React.useState<ThemeMode>(startupAppearance.themeMode);
  const [cssThemeId, setCssThemeId] = React.useState(startupAppearance.cssThemeId);
  const appearanceRef = React.useRef<DesktopSettings['appearance']>(startupAppearance);
  const committedAppearanceRef = React.useRef(appearanceRef.current);
  const appearanceSaveRequestRef = React.useRef(0);
  const settingsRevisionRef = React.useRef<number | null>(null);
  const [sessionSearchQuery, setSessionSearchQuery] = React.useState('');
  const [globalSearchOpen, setGlobalSearchOpen] = React.useState(false);
  const [messageFocusTarget, setMessageFocusTarget] = React.useState<{
    sessionId: string;
    messageId: string;
    requestId: number;
  } | null>(null);
  const [layout, setLayout] = React.useState<LayoutState>(() => loadPanelLayout(sidebarWidth));
  const effectiveLeftCollapsed = layout.leftCollapsed || compactViewport;

  React.useEffect(() => {
    const updateViewport = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', updateViewport);
    return () => window.removeEventListener('resize', updateViewport);
  }, []);

  React.useEffect(() => {
    if (effectiveLeftCollapsed) return;
    setLayout(previous => ({ ...previous, leftWidth: clamp(previous.leftWidth, sidebarWidth.min, MAX_SIDEBAR_WIDTH) }));
  }, [effectiveLeftCollapsed, sidebarWidth.min]);

  const [browserSessionId, setBrowserSessionId] = React.useState<string | null>(null);
  const browserReturnView = React.useRef<MainView>('chat');
  React.useLayoutEffect(() => {
    if (activeView !== 'browser') browserReturnView.current = activeView;
  }, [activeView]);
  const [globalBrowserOpen, setGlobalBrowserOpen] = React.useState(false);
  const [workspaceOpenSignal, setWorkspaceOpenSignal] = React.useState(0);
  const [browserOpenSignal, setBrowserOpenSignal] = React.useState(0);
  const [summaries, setSummaries] = React.useState<SessionSummary[]>([]);
  const [sessionListState, setSessionListState] = React.useState<'loading' | 'ready' | 'error'>('loading');
  const [restoringApps, setRestoringApps] = React.useState(false);
  const removedSessionIdsRef = React.useRef<Set<string>>(new Set());
  const deletingSessionIdsRef = React.useRef<Set<string>>(new Set());
  const [projects, setProjects] = React.useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = React.useState<string | null>(null);
  const [projectRefreshSignal, setProjectRefreshSignal] = React.useState(0);
  const [apps, setApps] = React.useState<StoredApp[]>([]);
  const [appsLoaded, setAppsLoaded] = React.useState(false);
  const [appHubTab, setAppHubTab] = React.useState<'marketplace' | 'installed'>();
  const [connectorTab, setConnectorTab] = React.useState<'marketplace' | 'installed'>();
  const appListPosition = React.useRef<AppListPosition | undefined>(undefined);
  const [appSelection, setAppSelection] = React.useState<AppComposerResource | null>(null);
  // An untouched home can recover its draft folder. A fresh chat explicitly uses the default.
  const [homeWorkspaceChoice, setHomeWorkspaceChoice] = React.useState<string | null>();
  const appDraftWorkspace = homeWorkspaceChoice ?? undefined;
  const [embeddedAppName, setEmbeddedAppName] = React.useState('');
  React.useEffect(() => {
    if (activeView !== 'app-info') setFocusTool(undefined);
  }, [activeView]);
  const [appInfoName, setAppInfoName] = React.useState('');
  const [appInfoSettings, setAppInfoSettings] = React.useState(false);
  const [embeddedAppRoute, setEmbeddedAppRoute] = React.useState('');
  const appDetailsReturnView = React.useRef<MainView>('common');
  const [embeddedAppRevision, setEmbeddedAppRevision] = React.useState(0);
  const [composerIntent, setComposerIntent] = React.useState<ComposerIntent>('chat');
  const composerIntentStatesRef = React.useRef(new Map<string, ComposerIntentState>());
  const [newSessionAgentMode, setNewSessionAgentMode] = React.useState<'local' | 'remote-direct'>('local');
  // Model selected on the home composer is a draft for the next session.
  // It is sent with createSession and never changes the desktop-wide default.
  const [newSessionModel, setNewSessionModel] = React.useState<string | null>(null);
  const [installedAssistants, setInstalledAssistants] = React.useState<InstalledAssistant[]>([]);
  const [selectedAssistant, setSelectedAssistant] = React.useState<InstalledAssistant | null>(null);
  const assistantRefreshRequestIdRef = React.useRef(0);
  const [draftAppIds, setDraftAppIds] = React.useState<string[]>([]);
  const [draftAppServiceIds, setDraftAppServiceIds] = React.useState<string[]>([]);
  const [appSelectionPending, setAppSelectionPending] = React.useState(false);
  const appSelectionQueue = React.useRef<Promise<unknown>>(Promise.resolve());
  const [activeSessionId, setActiveSessionId] = React.useState<string | null>(null);
  const [forkingSessionId, setForkingSessionId] = React.useState<string | null>(null);
  const forkSessionRequestRef = React.useRef(false);
  const [toolDisplaySettingSessionId, setToolDisplaySettingSessionId] = React.useState<string | null>(null);
  const toolDisplaySettingRequestRef = React.useRef<string | null>(null);
  const [activeDetail, setActiveDetail] = React.useState<SessionDetail | null>(null);
  const [pendingSendRequests, setPendingSendRequests] = React.useState<Map<string, symbol>>(() => new Map());
  const [pendingFirstMessage, setPendingFirstMessage] = React.useState<PendingFirstMessage | null>(null);
  const [preparingNewSession, setPreparingNewSession] = React.useState(false);
  const [draftProject, setDraftProject] = React.useState<Project | null>(null);
  const [projectCreationDraft, setProjectCreationDraft] = React.useState<ProjectCreationDraft | null>(null);
  const [projectCreationBusy, setProjectCreationBusy] = React.useState(false);
  const [projectCreationInput, setProjectCreationInput] = React.useState('');
  const [projectCreationWorkspace, setProjectCreationWorkspace] = React.useState<string | undefined>(undefined);
  const [projectCreationModel, setProjectCreationModel] = React.useState<string | null>(null);
  const [projectCreationSkillIds, setProjectCreationSkillIds] = React.useState<string[]>([]);
  const [projectCreationExpertIds, setProjectCreationExpertIds] = React.useState<string[]>([]);
  const [projectCreationAppIds, setProjectCreationAppIds] = React.useState<string[]>([]);
  const [projectCreationAppServiceIds, setProjectCreationAppServiceIds] = React.useState<string[]>([]);
  const [projectCreationSkills, setProjectCreationSkills] = React.useState<InstalledSkillOption[]>([]);
  const [creatingProjectSession, setCreatingProjectSession] = React.useState(false);
  const projectCreationEntryLock = React.useRef(false);
  const projectCreationReturnSessionRef = React.useRef<string | null>(null);
  const { modes: workModes, error: workModesError } = useWorkModes(activeView === 'chat' && !activeSessionId && !draftProject);
  const [preferredModeId, setPreferredModeId] = React.useState<string>();
  const workMode = workModes.find(mode => mode.id === preferredModeId);
  const [homeComposerMode, setHomeComposerMode] = React.useState<'chat' | 'project-create'>('chat');
  const selectedWorkModeId = preferredModeId === 'conversation' ? 'conversation' : workMode?.id ?? 'work';
  const plainConversation = activeSessionId ? activeDetail?.workModeId === 'conversation'
    : !draftProject && homeComposerMode === 'chat' && selectedWorkModeId === 'conversation';
  const [newSessionPermissionMode, setNewSessionPermissionMode] = React.useState<PermissionMode>();
  const [permissionModeSettingSessionId, setPermissionModeSettingSessionId] = React.useState<string | null>(null);
  const permissionModeSettingRequestRef = React.useRef<string | null>(null);
  const [agentTeamsBySession, setAgentTeamsBySession] = React.useState<Record<string, AgentTeamsSessionState>>({});
  const [input, setInput] = React.useState('');
  const [backgroundTasks, setBackgroundTasks] = React.useState<Record<string, BackgroundTaskInfo[]>>({});
  const [unavailableBackgroundSession, setUnavailableBackgroundSession] = React.useState<string | null>(null);
  const backgroundRevision = React.useRef(0);
  const [queuedMessages, setQueuedMessages] = React.useState<Record<string, QueuedMessage[]>>({});
  const [questionRequests, setQuestionRequests] = React.useState<AskUserQuestionRequest[]>([]);
  const [composerAttachments, setComposerAttachments] = React.useState<ComposerAttachment[]>([]);
  const [composerChoices, setComposerChoices] = React.useState<ComposerChoices>({ skills: [], agent: null });
  const composerChoicesRef = React.useRef(composerChoices); composerChoicesRef.current = composerChoices;
  const queueEpochs = React.useRef(new Map<string, number>());
  // Ref mirrors state so event handlers (registered once) and abort can read
  // and mutate the queue synchronously, ahead of React's re-render.
  const queuedMessagesRef = React.useRef<Record<string, QueuedMessage[]>>({});
  const questionRequestsRef = React.useRef<AskUserQuestionRequest[]>([]);
  const updateQueue = React.useCallback((sessionId: string, updater: (prev: QueuedMessage[]) => QueuedMessage[]) => {
    const next = updater(queuedMessagesRef.current[sessionId] ?? []);
    queuedMessagesRef.current = { ...queuedMessagesRef.current, [sessionId]: next };
    setQueuedMessages(queuedMessagesRef.current);
  }, []);
  const acknowledgeQueuedMessages = React.useCallback((sessionId: string, history: AgentEvent[]) => {
    const queue = queuedMessagesRef.current[sessionId] ?? [];
    const remaining = reconcileQueuedMessages(queue, history);
    if (remaining !== queue) updateQueue(sessionId, () => remaining);
  }, [updateQueue]);
  // Draft restoration and reconnect snapshots may arrive in either order.
  React.useEffect(() => {
    if (activeSessionId && activeDetail?.id === activeSessionId) {
      acknowledgeQueuedMessages(activeSessionId, activeDetail.history);
    }
  }, [activeSessionId, activeDetail?.id, activeDetail?.history, queuedMessages, acknowledgeQueuedMessages]);
  const updateQuestionRequests = React.useCallback((updater: (prev: AskUserQuestionRequest[]) => AskUserQuestionRequest[]) => {
    const next = updater(questionRequestsRef.current);
    questionRequestsRef.current = next;
    setQuestionRequests(next);
  }, []);
  const [pinnedIds, setPinnedIds] = React.useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem('ui.pinnedSessions');
      return new Set(raw ? JSON.parse(raw) : []);
    } catch {
      return new Set();
    }
  });

  // Map sessionId -> agentMode ('local' | 'remote-direct')
  const [sessionAgentModes, setSessionAgentModes] = React.useState<Map<string, 'local' | 'remote-direct'>>(() => {
    try {
      const raw = localStorage.getItem('ui.sessionAgentModes');
      if (!raw) return new Map();
      const obj = JSON.parse(raw);
      return new Map(Object.entries(obj));
    } catch {
      return new Map();
    }
  });

  const persistSessionAgentModes = React.useCallback((map: Map<string, 'local' | 'remote-direct'>) => {
    setSessionAgentModes(map);
    const obj = Object.fromEntries(map.entries());
    localStorage.setItem('ui.sessionAgentModes', JSON.stringify(obj));
  }, []);
  const [workspaceQuery, setWorkspaceQuery] = React.useState('');
  const [expandedDirs, setExpandedDirs] = React.useState<Set<string>>(new Set());
  const [directoryCache, setDirectoryCache] = React.useState<Map<string, any>>(new Map());
  const [selectedFilePath, setSelectedFilePath] = React.useState<string | null>(null);
  const [previewTabs, setPreviewTabs] = React.useState<WorkspacePreviewData[]>([]);
  const [desktopSettings, setDesktopSettings] = React.useState<DesktopSettings | null>(null);
  // A server-issued model key is usable only while this desktop has a live
  // Moss login. This prevents a stale runtimeModel snapshot from surviving a
  // logout or an expired account token in the renderer.
  const accountMode = getServerAccountMode(window.mossWeb);
  const tunnelMode = accountMode === 'tunnel';
  const hostSignedIn = desktopSettings?.serverSignedIn ?? Boolean(desktopSettings?.enterpriseAccountAccessToken);
  const [serverAccount, setServerAccount] = React.useState<{ userName: string; userEmail: string } | null>(null);
  const enterpriseSignedIn = isServerAccountSignedIn(accountMode, desktopSettings, serverAccount);
  const isLocalRuntimeModel = desktopSettings?.runtimeModel?.managed === false;
  const runtimeModel = enterpriseSignedIn || isLocalRuntimeModel
    ? (desktopSettings?.runtimeModel || desktopSettings)
    : desktopSettings?.localModelEnabled === true ? desktopSettings : undefined;
  const waitingForServerModel = Boolean(enterpriseSignedIn && desktopSettings && !desktopSettings.localModelEnabled && !runtimeModel?.model);
  const modelSettings = runtimeModel ? {
    model: runtimeModel.model,
    availableModels: runtimeModel.availableModels,
    followModelCatalog: isLocalRuntimeModel && desktopSettings?.modelListMode === 'auto' && Boolean(runtimeModel.url?.trim()),
  } : undefined;
  const modelForCurrentSource = (model?: string | null) =>
    desktopSettings?.localModelEnabled === undefined || runtimeModel?.availableModels?.includes(model || '') ? model : null;
  const draftModel = modelForCurrentSource(newSessionModel) || null;
  const draftProjectModel = modelForCurrentSource(projectCreationModel) || null;
  const [serverLogoutState, setServerLogoutState] = React.useState<'idle' | 'loading'>('idle');
  const [serverLogoutError, setServerLogoutError] = React.useState('');
  React.useEffect(() => {
    if (accountMode === 'web-session' || !desktopSettings?.enterpriseAccountServerUrl || !hostSignedIn) {
      setServerAccount(null);
      return;
    }
    let cancelled = false;
    let generation = 0;
    const refresh = async () => {
      const current = ++generation;
      const identity = await window.agentDesktop.getRemoteServerIdentity().catch(() => null);
      if (!cancelled && current === generation) setServerAccount(identity?.userName || identity?.userEmail ? identity : null);
    };
    void refresh();
    if (tunnelMode) {
      window.addEventListener('focus', refresh);
      window.addEventListener('moss:reconnected', refresh);
    }
    return () => {
      cancelled = true;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('moss:reconnected', refresh);
    };
  }, [accountMode, tunnelMode, hostSignedIn, desktopSettings?.enterpriseAccountServerUrl, desktopSettings?.enterpriseAccountAccessToken, desktopSettings?.enterpriseAccountUserName, desktopSettings?.enterpriseAccountUserEmail, desktopSettings?.enterpriseAccountUserPassword]);
  const desktopSettingsRef = React.useRef<DesktopSettings | null>(null);
  const [settingsDraft, setSettingsDraft] = React.useState<DesktopSettings | null>(null);
  const [settingsNotice, setSettingsNotice] = React.useState('');
  const agentMailEnabled = enterpriseSignedIn;
  const [planDecisionBusy, setPlanDecisionBusy] = React.useState(false);
  const workspaceRefreshRequestIdRef = React.useRef(0);
  const layoutRef = React.useRef(layout);
  const toolScope = JSON.stringify([accountMode, window.mossWeb?.identity?.hostId || desktopSettings?.enterpriseAccountServerUrl,
    window.mossWeb?.identity?.userId || (hostSignedIn && (desktopSettings?.enterpriseAccountUserEmail || desktopSettings?.enterpriseAccountUserName)) || 'local']);
  React.useEffect(() => {
    let request = 0;
    const api = window.agentDesktop.operationDrafts;
    setOperationDrafts([]);
    setOperationError('');
    const refresh = async () => {
      const current = ++request;
      try {
        const value = await api.list();
        if (current === request) { setOperationDrafts(value); setOperationError(''); }
      } catch (cause) {
        if (current === request) setOperationError(cleanIpcErrorMessage(String(cause)));
      }
    };
    void refresh();
    const off = api.onChanged(refresh);
    const timer = window.setInterval(refresh, 30_000);
    return () => { request++; off(); window.clearInterval(timer); };
  }, [toolScope]);
  const toolPreferences = useToolPreferences(toolScope);
  const toolsState = useAuxiliaryViews(toolScope, activeSessionId);
  const [toolTarget, setToolTarget] = React.useState<HTMLDivElement | null>(null);
  const presentation = usePresentation(activeSessionId, activeDetail?.workspace, activeView === 'chat', origin => {
    if (origin === 'auto' && mobile) return;
    setLayout(previous => ({ ...previous, rightCollapsed: false, rightWidth: previous.rightCollapsed ? Math.max(previous.rightWidth, 440) : previous.rightWidth }));
    sessionPanel.selectTab('presentation');
  });
  // The Host keeps presentation visibility per session. A new session starts closed,
  // including when the previous session left the shared panel layout expanded.
  const activeAuxiliary = (['tasks', 'ask', 'outline', 'recap', 'status', 'settings', 'build'] as const)
    .find(id => presentation.snapshot?.state.visible && presentation.snapshot.state.activeId === id);
  const auxiliary = { ...toolsState, current: activeAuxiliary };
  const rightCollapsed = !presentation.snapshot?.state.visible;
  const updateSessionPanelLayout = React.useCallback((patch: Partial<SessionPanelLayout>) => {
    if (patch.rightCollapsed) { presentation.action({ type: 'close' }); }
    else if (patch.rightCollapsed === false && rightCollapsed) presentation.action({ type: 'select', id: presentation.snapshot?.state.activeId || 'workspace' });
    setLayout(previous => ({ ...previous, ...patch }));
  }, [presentation.action, presentation.snapshot?.state.activeId, rightCollapsed]);
  const sessionPanel = useSessionPanelLayout({ enabled: activeView === 'chat' && Boolean(activeSessionId), singlePane: mobile, layout: { ...layout, rightCollapsed }, onChange: updateSessionPanelLayout });
  const selectSessionTab = sessionPanel.selectTab;
  React.useLayoutEffect(() => {
    if (mobile) selectSessionTab('conversation');
  }, [activeSessionId, mobile, selectSessionTab]);
  const activeSessionIdRef = React.useRef<string | null>(null);
  const activeDetailRef = React.useRef<SessionDetail | null>(null);
  const expandedDirsRef = React.useRef<Set<string>>(new Set());
  const previewTabsRef = React.useRef<WorkspacePreviewData[]>([]);
  const workspaceDirectoryLoader = React.useMemo(() => createWorkspaceDirectoryLoader({
    getScope: () => {
      const detail = activeDetailRef.current;
      return detail?.id === activeSessionIdRef.current
        ? { sessionId: detail.id, workspace: detail.workspace }
        : null;
    },
    readDirectory: (payload) => window.agentDesktop.listWorkspaceDir(payload),
    applyDirectory: (dirPath, data) => setDirectoryCache((previous) => new Map(previous).set(dirPath, data)),
  }), []);

  React.useEffect(() => {
    if (!activeSessionId) {
      setNewSessionPermissionMode(desktopSettings?.permissionMode);
    }
  }, [activeSessionId, desktopSettings?.permissionMode]);
  // Guards against creating a second session (and a second workspace dir) when
  // submitPrompt re-enters before the first createAndOpenSession has set
  // activeSessionId — e.g. a fast double-send, or a retry after an errored
  // first turn. Holds the id of the session created in-flight.
  const creatingSessionRef = React.useRef<Promise<string | undefined> | null>(null);
  const clearSessionWorkspaceState = React.useCallback(() => {
    workspaceDirectoryLoader.reset();
    workspaceRefreshRequestIdRef.current++;
    expandedDirsRef.current = new Set();
    previewTabsRef.current = [];
    setDirectoryCache(new Map());
    setExpandedDirs(new Set());
    setSelectedFilePath(null);
    setPreviewTabs([]);
    setWorkspaceQuery('');
  }, [workspaceDirectoryLoader]);

  const persistPinned = React.useCallback((next: Set<string>) => {
    setPinnedIds(next);
    localStorage.setItem('ui.pinnedSessions', JSON.stringify(Array.from(next)));
  }, []);

  const refreshSummaries = React.useCallback(async () => {
    const list = await window.agentDesktop.listSessions();
    const visible = excludeRemovedSessions(list, removedSessionIdsRef.current);
    initializeHomeResourceUsage(visible);
    setSummaries(visible);
    setSessionListState('ready');
    return visible;
  }, []);

  const refreshProjects = React.useCallback(async () => {
    const list = await window.agentDesktop.listProjects();
    setProjects(list);
    return list;
  }, []);

  const refreshProjectWorkspace = React.useCallback(async () => {
    await Promise.all([
      refreshProjects(),
      refreshSummaries(),
    ]);
  }, [refreshProjects, refreshSummaries]);

  // Apply catalog reads in order so a startup snapshot cannot overwrite a later App change.
  const [serverApps, setServerApps] = React.useState<StoredApp[]>([]);
  const selectableApps = React.useMemo(() => [...apps, ...serverApps], [apps, serverApps]);
  const [serverAppsLoading, setServerAppsLoading] = React.useState(false);
  const [serverAppsError, setServerAppsError] = React.useState('');
  const directoryRead = React.useRef(0);
  const directoryPending = React.useRef(false);
  const directoryUpdated = React.useRef(0);
  const refreshServerApps = React.useCallback(async () => {
    if (directoryPending.current) return;
    const generation = ++directoryRead.current;
    if (!enterpriseSignedIn) {
      setServerApps([]);
      setServerAppsError('');
      setServerAppsLoading(false);
      return;
    }
    directoryPending.current = true;
    setServerAppsLoading(true);
    try {
      const rows = await window.agentDesktop.listServerApps();
      if (generation === directoryRead.current) {
        directoryUpdated.current = performance.now();
        setServerApps(rows);
        setServerAppsError('');
      }
    } catch (error) {
      if (generation === directoryRead.current) {
        setServerApps([]);
        const message = error instanceof Error ? error.message : String(error);
        setServerAppsError(/登录|401/.test(message) ? '请先在设置中登录 Moss Server，再读取企业应用。' :
          /403/.test(message) ? '当前账号没有访问企业应用的权限，请联系企业管理员。' : '无法读取企业应用，请检查企业连接后重试。');
      }
    } finally {
      if (generation === directoryRead.current) {
        directoryPending.current = false;
        setServerAppsLoading(false);
      }
    }
  }, [enterpriseSignedIn]);
  React.useEffect(() => {
    directoryPending.current = false;
    directoryUpdated.current = 0;
    setServerApps([]);
    setServerAppsError('');
    void refreshServerApps();
    const onFocus = () => {
      if (!directoryUpdated.current || performance.now() - directoryUpdated.current > 15000) void refreshServerApps();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshServerApps, desktopSettings?.enterpriseAccountServerUrl, desktopSettings?.enterpriseAccountAccessToken]);
  React.useEffect(() => {
    if (activeView === 'enterprise-apps') void refreshServerApps();
  }, [activeView, refreshServerApps]);
  const appReads = React.useRef<Promise<unknown>>(Promise.resolve());
  const readApps = React.useCallback((appId?: string) => {
    const read = appReads.current.then(async () => {
      const rows = await window.agentDesktop.listApps(appId ? { appId } : undefined);
      if (appId) {
        setApps(previous => [...previous.filter(app => (app.id || app.name) !== appId), ...rows]
          .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)));
      } else {
        setApps(rows);
        setAppsLoaded(true);
      }
      return rows;
    });
    appReads.current = read.catch(() => {});
    return read;
  }, []);
  const refreshApps = React.useCallback(() => readApps(), [readApps]);

  const refreshAssistants = React.useCallback(async (mode?: 'local' | 'remote-direct') => {
    const requestId = ++assistantRefreshRequestIdRef.current;
    const agentMode = mode ?? desktopSettingsRef.current?.agentMode ?? 'local';
    if (agentMode === 'remote-direct') {
      setInstalledAssistants([]);
      setSelectedAssistant(null);
      return [];
    }
    const result = await window.agentDesktop.getInstalledAssistants();
    if (requestId !== assistantRefreshRequestIdRef.current) return [];
    const assistants = result?.data ?? result ?? [];
    setInstalledAssistants(Array.isArray(assistants) ? assistants : []);
    return assistants;
  }, []);

  React.useEffect(() => {
    if (activeView !== 'projects') return;
    let active = true;
    void window.agentDesktop.getInstalledSkills().then(result => {
      const entries = result?.success ? result.data : result;
      if (active && Array.isArray(entries)) setProjectCreationSkills(entries as InstalledSkillOption[]);
    }).catch(() => {});
    return () => { active = false; };
  }, [activeView]);


  React.useEffect(() => {
    if (!activeSessionId) return;
    const assistantName = activeDetail?.assistantName?.trim();
    if (!assistantName) {
      setSelectedAssistant(null);
      return;
    }
    setSelectedAssistant(
      installedAssistants.find((assistant) => assistant.name === assistantName) ?? null,
    );
  }, [activeDetail?.assistantName, activeSessionId, installedAssistants]);

  const loadAppVersions = React.useCallback(async (name: string) => {
    const versions = await window.agentDesktop.listAppVersions({ name });
    return versions;
  }, []);

  const applyAppearance = React.useCallback((appearance: DesktopSettings['appearance']) => {
    appearanceRef.current = appearance;
    committedAppearanceRef.current = appearance;
    setThemeMode(appearance.themeMode);
    setCssThemeId(appearance.cssThemeId);
  }, []);

  const applyAppearanceOptimistically = React.useCallback((appearance: DesktopSettings['appearance']) => {
    appearanceRef.current = appearance;
    setThemeMode(appearance.themeMode);
    setCssThemeId(appearance.cssThemeId);
    if (desktopSettingsRef.current) {
      desktopSettingsRef.current = { ...desktopSettingsRef.current, appearance };
    }
    setDesktopSettings((prev) => {
      const next = prev ? { ...prev, appearance } : prev;
      if (next) desktopSettingsRef.current = next;
      return next;
    });
    setSettingsDraft((prev) => (prev ? { ...prev, appearance } : prev));
  }, []);

  const applyDesktopSettings = React.useCallback((next: DesktopSettings) => {
    const revision = next.settingsRevision;
    if (typeof revision === 'number' && Number.isFinite(revision)) {
      if (settingsRevisionRef.current !== null && revision < settingsRevisionRef.current) return;
      settingsRevisionRef.current = revision;
    }
    setDesktopSettings((prev) => {
      const merged = prev ? { ...prev, ...next } : next;
      desktopSettingsRef.current = merged;
      return merged;
    });
    setSettingsDraft((prev) => (prev ? { ...prev, ...next } : next));
    if (next.appearance) applyAppearance(next.appearance);
  }, [applyAppearance]);

  // Per-session composer drafts: text + attachments survive session switches
  // (borrowed from sudowork's useSendBoxDraft). Snapshotted on switch, so live
  // edits stay in normal state and send-clearing works untouched.
  const composerDraftsRef = React.useRef<Record<string, ComposerDraft>>({});
  const draftSessionKeyRef = React.useRef<string>('home');
  const [hydratedComposerKey, setHydratedComposerKey] = React.useState('home');
  const appSelectionDraftRef = React.useRef<AppComposerResource | null>(null);
  appSelectionDraftRef.current = appSelection;
  const inputDraftRef = React.useRef('');
  inputDraftRef.current = input;
  const composerAttachmentsRef = React.useRef<ComposerAttachment[]>([]);
  composerAttachmentsRef.current = composerAttachments;

  React.useEffect(() => {
    const prevKey = draftSessionKeyRef.current;
    const nextKey = activeSessionId ?? 'home';
    if (prevKey === nextKey) return;
    composerDraftsRef.current[prevKey] = {
      text: inputDraftRef.current,
      files: composerAttachmentsRef.current,
      appSelection: appSelectionDraftRef.current,
      choices: composerChoicesRef.current,
    };
    draftSessionKeyRef.current = nextKey; setHydratedComposerKey(nextKey);
    const draft = composerDraftsRef.current[nextKey];
    setInput(draft?.text ?? '');
    setAppSelection(draft?.appSelection || null);
    setComposerAttachments(draft?.files ?? []);
    setComposerChoices(draft?.choices ?? { skills: [], agent: null });
  }, [activeSessionId]);

  const watchBackground = !!activeSessionId && (unavailableBackgroundSession === activeSessionId ||
    backgroundTasks[activeSessionId]?.some(task => task.managed && !task.endTime && !task.orphaned));
  React.useEffect(() => {
    if (!activeSessionId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    let retryMs = 2000;
    const refresh = async () => {
      const revision = backgroundRevision.current;
      try {
        const { tasks, unavailable } = await window.agentDesktop.listBackgroundTasks({ sessionId: activeSessionId });
        if (cancelled) return;
        if (revision === backgroundRevision.current) {
          setBackgroundTasks(previous => ({ ...previous, [activeSessionId]: tasks ?? [] }));
          setUnavailableBackgroundSession(unavailable ? activeSessionId : null);
        }
        if (!unavailable && !tasks.some(task => task.managed && !task.endTime && !task.orphaned)) return;
        retryMs = unavailable ? Math.min(15000, retryMs * 2) : 2000;
      } catch {
        if (cancelled || revision !== backgroundRevision.current) return;
        setUnavailableBackgroundSession(activeSessionId);
        retryMs = Math.min(15000, retryMs * 2);
        setBackgroundTasks(previous => ({ ...previous, [activeSessionId]: (previous[activeSessionId] || []).map(task =>
          task.managed && !task.endTime ? { ...task, status: 'unknown', error: '暂时无法核验后台任务状态' } : task) }));
      }
      timer = setTimeout(refresh, retryMs);
    };
    void refresh();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [activeSessionId, watchBackground]);

  const [contextCapacity, setContextCapacity] = React.useState<{
    sessionId: string;
    settings: DesktopSettings;
    value: ModelContextInfo | null;
  } | null>(null);
  const contextSessionId = activeDetail?.id;
  const contextAgentMode = activeDetail?.agentMode;
  React.useEffect(() => {
    if (!contextSessionId || !desktopSettings || contextAgentMode === 'remote-direct') return;
    let cancelled = false;
    const run = () => {
      if (cancelled) return;
      void window.agentDesktop.getModelContext({ sessionId: contextSessionId })
        .catch(() => null)
        .then((value) => {
          if (!cancelled) setContextCapacity({ sessionId: contextSessionId, settings: desktopSettings, value });
        });
    };
    // Context capacity is secondary information. Let the session render and
    // make the composer usable before importing the local runtime on a cold start.
    const idle = window.requestIdleCallback?.(run, { timeout: 800 });
    const timer = idle === undefined ? window.setTimeout(run, 400) : undefined;
    return () => {
      cancelled = true;
      if (idle !== undefined) window.cancelIdleCallback?.(idle);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [contextSessionId, contextAgentMode, desktopSettings, activeDetail?.busy]);

  // Usage details are secondary to streaming text. Defer the history snapshot
  // used by these full-history folds so a large transcript cannot block the
  // urgent render on every streamed event.
  const metricsSnapshot = React.useMemo(
    () => ({ sessionId: activeDetail?.id, history: activeDetail?.history }),
    [activeDetail?.id, activeDetail?.history],
  );
  const deferredMetricsSnapshot = React.useDeferredValue(metricsSnapshot);
  const metricsHistory = deferredMetricsSnapshot.sessionId === activeDetail?.id
    ? deferredMetricsSnapshot.history
    : activeDetail?.history;

  const contextUsage = React.useMemo(() => {
    const remote = contextAgentMode === 'remote-direct';
    const resolved = contextCapacity?.sessionId === contextSessionId && contextCapacity?.settings === desktopSettings;
    return deriveContextUsage(
      metricsHistory,
      remote ? getRemoteModelContext(metricsHistory) : resolved ? contextCapacity!.value : null,
      !remote && !resolved,
    );
  }, [metricsHistory, contextSessionId, contextAgentMode, contextCapacity, desktopSettings]);

  const sessionUsage = React.useMemo(() => {
    const history = metricsHistory;
    if (!Array.isArray(history)) return null;
    const info = buildSessionInfo(history);
    const totals = info.historyUsage?.totals;
    if (!totals && info.tools.total === 0) return null;
    return {
      promptTokens: (totals?.inputTokens ?? 0) + (totals?.cacheReadTokens ?? 0) + (totals?.cacheWriteTokens ?? 0),
      outputTokens: totals?.outputTokens ?? 0,
      cacheTokens: (totals?.cacheReadTokens ?? 0) + (totals?.cacheWriteTokens ?? 0),
      requestCount: totals?.requestCount ?? 0,
      toolCalls: info.tools.total,
      toolSuccess: info.tools.success,
      toolErrors: info.tools.error,
      toolUnknown: info.tools.unknown,
    };
  }, [metricsHistory]);

  // Cumulative output tokens produced since the last human prompt — mirrors the
  // REPL's live "↓ N tokens" counter shown while a turn is in flight.
  const turnTokens = React.useMemo(() => {
    const history = activeDetail?.history;
    if (!Array.isArray(history)) return 0;
    let start = 0;
    for (let i = history.length - 1; i >= 0; i -= 1) {
      if (isVisibleUserTextEvent(history[i])) {
        start = i;
        break;
      }
    }
    let out = 0;
    for (let i = start; i < history.length; i += 1) {
      const ev = history[i] as any;
      if (ev?.type === 'assistant' && ev?.parent_tool_use_id == null) {
        const tokens = ev?.message?.usage?.output_tokens;
        if (typeof tokens === 'number') out += tokens;
      }
    }
    return out;
  }, [activeDetail?.history]);

  const navigateToHome = React.useCallback((options?: { resetInput?: boolean; preserveIntent?: boolean; preserveAgentMode?: boolean; forceDiscardDirty?: boolean }) => {
    if (!confirmAppViewLeave()) return false;
    setActiveView('chat');
    setHomeComposerMode('chat');
    setDraftProject(null);
    activeSessionIdRef.current = null;
    activeDetailRef.current = null;
    setActiveSessionId(null);
    setActiveDetail(null);
    setNewSessionModel(null);
    if (!options?.preserveAgentMode) { setNewSessionAgentMode('local'); void refreshAssistants('local'); }
    clearSessionWorkspaceState();
    if (!options?.preserveIntent) {
      setComposerIntent('chat');
    }
    if (options?.resetInput) {
      setPreferredModeId('work');
      setPreferredModeId(undefined);
      setInput('');
      setHomeWorkspaceChoice(null);
      composerDraftsRef.current['home'] = { text: '', files: [] };
    }
    return true;
  }, [clearSessionWorkspaceState, refreshAssistants]);

  const openSession = React.useCallback(async (sessionId: string, signal?: AbortSignal) => {
    if (signal?.aborted || !confirmAppViewLeave()) return false;
    const requestId = ++openSessionRequestIdRef.current;
    const isCurrent = () => !signal?.aborted && requestId === openSessionRequestIdRef.current;
    setOpeningSessionId(sessionId);
    try {
      const [detail, context] = await Promise.all([
        window.agentDesktop.getSession({ sessionId }),
        window.agentDesktop.getAppAuthoringContext?.(sessionId).catch(() => null),
      ]);
      if (!isCurrent()) return false;
      if (context) {
        const previous = composerDraftsRef.current[sessionId] || { text: '', files: [] };
        composerDraftsRef.current[sessionId] = { ...previous, appSelection: { ...context, appId: context.providerId.split('/')[0], title: 'App 项目' } };
      }
      const workspaceChanged = activeDetailRef.current?.id !== sessionId
        || activeDetailRef.current?.workspace !== detail.workspace;
      setActiveViewRaw('chat');
      showMobileDetail();
      activeSessionIdRef.current = sessionId;
      activeDetailRef.current = detail;
      setActiveSessionId(sessionId);
      setComposerIntent(reconcileComposerIntent(detail, composerIntentStatesRef.current));
      setActiveDetail(detail);
      if (workspaceChanged) clearSessionWorkspaceState();
      return true;
    } catch (error) {
      if (isCurrent()) showPermissionNotice(`会话打开失败：${cleanIpcErrorMessage(error)}`, 'error', 6000);
      return false;
    } finally {
      if (requestId === openSessionRequestIdRef.current) setOpeningSessionId(null);
    }
  }, [clearSessionWorkspaceState, showMobileDetail, showPermissionNotice]);

  const handleOpenSearchResult = React.useCallback(async (result: SessionSearchResult) => {
    setGlobalSearchOpen(false);
    setMessageFocusTarget(null);
    const opened = await openSession(result.sessionId);
    if (opened && result.messageId) {
      setMessageFocusTarget({
        sessionId: result.sessionId,
        messageId: result.messageId,
        requestId: Date.now(),
      });
    }
  }, [openSession]);

  React.useEffect(() => {
    const handleGlobalSearchShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase() === 'k') {
        event.preventDefault();
        setGlobalSearchOpen(true);
      }
    };
    window.addEventListener('keydown', handleGlobalSearchShortcut);
    return () => window.removeEventListener('keydown', handleGlobalSearchShortcut);
  }, []);

  const createAndOpenSession = React.useCallback(async (
    title?: string,
    workspace?: string,
    assistantName?: string,
    permissionMode?: PermissionMode,
    agentMode: 'local' | 'remote-direct' = 'local',
    appIds: string[] = [],
    appServiceIds: string[] = [],
    onCreated?: (sessionId: string) => void,
    sessionOptions?: { workModeId?: string; projectId?: string; mode?: 'chat' | 'boss'; skillIds?: string[]; projectCreationMode?: boolean; worldRoom?: import('./lib/world-preferences').WorldContext },
    model?: string | null,
  ) => {
    const payload: { title?: string; workspace?: string; assistant_name?: string; appIds?: string[]; appServiceIds?: string[]; permissionMode?: PermissionMode; agentMode: 'local' | 'remote-direct'; model?: string } = { agentMode };
    if (workspace) payload.workspace = workspace;
    if (title) payload.title = title;
    if (assistantName || sessionOptions) payload.assistant_name = assistantName || '';
    payload.appIds = agentMode === 'local' ? appIds : appIds.filter(id => connectorIdFromApp(apps.find(app => (app.id || app.name) === id))); if (agentMode === 'local') payload.appServiceIds = appServiceIds;
    if (permissionMode) payload.permissionMode = permissionMode;
    if (model?.trim()) payload.model = model.trim();
    const created = await window.agentDesktop.createSession({ ...payload, ...sessionOptions });
    setSummaries((prev) => upsertSummary(prev, created.summary));
    activeSessionIdRef.current = created.summary.id;
    activeDetailRef.current = created.detail;
    setActiveView('chat');
    setDraftProject(null);
    setActiveSessionId(created.summary.id);
    setComposerIntent(restoreComposerIntent(created.detail));
    setActiveDetail(created.detail);
    onCreated?.(created.summary.id);
    clearSessionWorkspaceState();
    // Record the mode selected for this new session.
    const mode = created.summary.agentMode ?? agentMode;
    persistSessionAgentModes(new Map(sessionAgentModes).set(created.summary.id, mode));
    await openSession(created.summary.id);
    return created.summary.id;
  }, [apps, clearSessionWorkspaceState, openSession, sessionAgentModes, persistSessionAgentModes]);

  const handleAuthorizeApp = React.useCallback(async (app: StoredApp) => {
    const result = await authorizeAppConnector({ app, createSession: title => createAndOpenSession(title), api: window.agentDesktop });
    if (projectCreationReturnSessionRef.current && result?.auth?.status === 'authenticated') {
      const sessionId = projectCreationReturnSessionRef.current;
      projectCreationReturnSessionRef.current = null;
      await openSession(sessionId);
    }
    return result;
  }, [createAndOpenSession, openSession]);

  const handleProjectCreationConfirm = React.useCallback(async () => {
    const draft = projectCreationDraft;
    if (!draft || projectCreationBusy) return;
    setProjectCreationBusy(true);
    try {
      const result = await window.agentDesktop.projectCreation.confirm({ draftId: draft.id, version: draft.version });
      if (result.draft && activeSessionIdRef.current === draft.sessionId) setProjectCreationDraft(result.draft);
      if (result.project) {
        await refreshProjectWorkspace();
        if (activeSessionIdRef.current === draft.sessionId) {
          setActiveProjectId(result.project.id);
          setActiveView('projects');
        }
      }
    } catch (error) {
      showPermissionNotice(cleanIpcErrorMessage(error), 'error', 6000);
      const latest = await window.agentDesktop.projectCreation.getDraft({ draftId: draft.id }).catch(() => null);
      if (latest && activeSessionIdRef.current === draft.sessionId) setProjectCreationDraft(latest);
    } finally { setProjectCreationBusy(false); }
  }, [projectCreationBusy, projectCreationDraft, refreshProjectWorkspace, showPermissionNotice]);

  const handleProjectCreationCancel = React.useCallback(async () => {
    const draft = projectCreationDraft;
    if (!draft || projectCreationBusy) return;
    setProjectCreationBusy(true);
    try {
      const result = await window.agentDesktop.projectCreation.cancel({ draftId: draft.id, version: draft.version });
      if (result.draft && activeSessionIdRef.current === draft.sessionId) setProjectCreationDraft(result.draft);
    } catch (error) { showPermissionNotice(cleanIpcErrorMessage(error), 'error', 6000); }
    finally { setProjectCreationBusy(false); }
  }, [projectCreationDraft, projectCreationBusy, showPermissionNotice]);

  const handleProjectCreationSave = React.useCallback(async (patch: Parameters<Window['agentDesktop']['projectCreation']['updateDraft']>[0]['patch']) => {
    const draft = projectCreationDraft;
    if (!draft) return;
    const next = await window.agentDesktop.projectCreation.updateDraft({ draftId: draft.id, version: draft.version, patch });
    if (activeSessionIdRef.current === draft.sessionId) setProjectCreationDraft(next);
  }, [projectCreationDraft]);

  const handleProjectCreationApp = React.useCallback(async (id: string) => {
    try {
      const entries = await refreshApps();
      const app = entries.find(entry => (entry.id || entry.name) === id);
      if (!app) throw new Error('请先完成 App 安装，再配置或授权。');
      projectCreationReturnSessionRef.current = projectCreationDraft?.sessionId || null;
      appDetailsReturnView.current = 'chat';
      setAppInfoName(app.name); setAppInfoSettings(true); setActiveView('app-info');
    } catch (error) { showPermissionNotice(cleanIpcErrorMessage(error), 'error', 6000); }
  }, [refreshApps, projectCreationDraft, showPermissionNotice]);

  const ensureRootDirectory = React.useCallback(async (sessionId: string, workspace: string) => {
    try {
      await workspaceDirectoryLoader.load({ sessionId, workspace }, workspace);
    } catch {
      /* 忽略目录加载失败 */
    }
  }, [workspaceDirectoryLoader]);

  React.useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);

  React.useEffect(() => {
    if (!activeSessionId) return;
    let cancelled = false;
    void window.agentDesktop.agentTeams.list({ sessionId: activeSessionId })
      .then((state) => {
        if (!cancelled) {
          setAgentTeamsBySession((previous) => ({ ...previous, [state.sessionId]: state }));
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [activeSessionId]);

  React.useEffect(() => {
    layoutRef.current = layout;
    localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout));
  }, [layout]);

  React.useEffect(() => {
    const apply = (value: { panelLayout?: string | null }) => {
      if (typeof value.panelLayout !== 'string') return;
      localStorage.setItem(LAYOUT_STORAGE_KEY, value.panelLayout);
      setLayout(loadPanelLayout(sidebarWidth));
    };
    const listener = (event: Event) => apply((event as CustomEvent).detail);
    window.addEventListener('moss:desktop-presentation', listener);
    const handler = !window.mossWeb ? window.agentDesktop.ipcOn('desktop:presentation', apply) : null;
    return () => {
      window.removeEventListener('moss:desktop-presentation', listener);
      if (handler) window.agentDesktop.ipcOff('desktop:presentation', handler);
    };
  }, [sidebarWidth]);

  React.useEffect(() => {
    activeDetailRef.current = activeDetail;
  }, [activeDetail]);

  React.useEffect(() => {
    // SQLite is authoritative. Re-importing this retired cache after a database
    // clear would resurrect notifications the user already removed.
    saveAppNotifications([], window.localStorage);
    return subscribeNotificationState({
      api: window.agentDesktop.notifications,
      onChanged: notifications => {
        const relevant = notifications.filter(item => {
          if (item.source !== '界面运行时' || !isResizeObserverLoopError(item.message)) return true;
          void window.agentDesktop.notifications.remove(item.id).catch(() => {});
          return false;
        });
        setAppNotifications(relevant);
      },
      reconnectTarget: window.mossWeb ? window : undefined,
    });
  }, []);

  React.useEffect(() => () => {
    if (permissionNoticeTimerRef.current) {
      window.clearTimeout(permissionNoticeTimerRef.current);
      permissionNoticeTimerRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    const handleWindowError = (event: ErrorEvent) => {
      // Chromium reports this layout warning through window.onerror even when
      // the document remains healthy. It is not an application failure.
      if (isResizeObserverLoopError(event.error || event.message)) {
        event.preventDefault();
        return;
      }
      const message = getErrorMessage(event.error || event.message);
      const location = event.filename
        ? `${event.filename}${event.lineno ? `:${event.lineno}:${event.colno || 0}` : ''}`
        : '';
      pushAppNotification({
        severity: 'error',
        source: '界面运行时',
        title: '界面发生未处理异常',
        message,
        details: [event.error instanceof Error ? event.error.stack : '', location].filter(Boolean).join('\n'),
      });
    };
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      if (isResizeObserverLoopError(event.reason)) {
        event.preventDefault();
        return;
      }
      const message = getErrorMessage(event.reason);
      pushAppNotification({
        severity: 'error',
        source: '界面运行时',
        title: '异步操作未处理',
        message,
        details: event.reason instanceof Error ? event.reason.stack : '',
      });
    };
    window.addEventListener('error', handleWindowError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);
    return () => {
      window.removeEventListener('error', handleWindowError);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    };
  }, [pushAppNotification]);

  React.useEffect(() => {
    if (!bootError) return;
    pushAppNotification({
      severity: 'error',
      source: '应用启动',
      title: 'Moss 启动检查失败',
      message: bootError,
    });
  }, [bootError, pushAppNotification]);

  React.useEffect(() => {
    expandedDirsRef.current = expandedDirs;
  }, [expandedDirs]);

  React.useEffect(() => {
    previewTabsRef.current = previewTabs;
  }, [previewTabs]);

  React.useEffect(() => {
    const root = document.documentElement;
    const resolved = resolveTheme(themeMode);
    root.setAttribute('data-theme', resolved);
    root.style.colorScheme = resolved;
    // Synchronous startup cache; ~/.moss/settings.json is the persisted source of truth.
    localStorage.setItem('ui.themeMode', themeMode);
  }, [themeMode]);

  // Listen for system theme changes when in system mode
  React.useEffect(() => {
    if (themeMode !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => {
      const root = document.documentElement;
      const resolved = resolveTheme('system');
      root.setAttribute('data-theme', resolved);
      root.style.colorScheme = resolved;
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [themeMode]);


  React.useEffect(() => {
    const appearance = normalizeAppearance(desktopSettings?.appearance || appearanceRef.current);
    applyAppearanceTheme(appearance);
    try { localStorage.setItem('ui.appearance', JSON.stringify(appearance)); } catch {}
    setStoredThemeId(cssThemeId);
  }, [cssThemeId, desktopSettings?.appearance]);

  React.useEffect(() => {
    return () => {
      document.body.classList.remove('layout-resizing');
    };
  }, []);

  React.useEffect(() => {
    if (appsLoaded && activeView === 'app-info' && !apps.some(app => app.name === appInfoName)) {
      setActiveView(appDetailsReturnView.current === 'connectors' ? 'connectors' : 'apps');
    }
  }, [appsLoaded, apps, activeView, appInfoName]);

  React.useEffect(() => {
    if (embeddedAppName && !apps.some((entry) => entry.name === embeddedAppName || entry.id === embeddedAppName)) {
      setEmbeddedAppName('');
      if (activeView === 'embedded-app') {
        setActiveView('apps');
      }
    }
  }, [activeView, apps, embeddedAppName]);


  React.useEffect(() => {
    workspaceDirectoryLoader.reset();
    setDirectoryCache(new Map());
    if (!activeDetail?.workspace || !activeSessionId) {
      return;
    }
    void ensureRootDirectory(activeSessionId, activeDetail.workspace);
  }, [activeDetail?.workspace, activeSessionId, ensureRootDirectory, workspaceDirectoryLoader]);

  const refreshWorkspaceSnapshot = React.useCallback(async () => {
    const sessionId = activeSessionIdRef.current;
    const detail = activeDetailRef.current;
    if (!sessionId || detail?.id !== sessionId || !detail.workspace) return;
    const requestId = ++workspaceRefreshRequestIdRef.current;
    const isCurrent = () => requestId === workspaceRefreshRequestIdRef.current
      && activeSessionIdRef.current === sessionId
      && activeDetailRef.current?.workspace === detail.workspace;

    const validExpandedDirs = Array.from(expandedDirsRef.current).filter((p) =>
      p.startsWith(`${detail.workspace.replace(/[\\/]+$/, '')}/`)
      || p.startsWith(`${detail.workspace.replace(/[\\/]+$/, '')}\\`)
    );
    const pathsToRefresh = [detail.workspace, ...validExpandedDirs];
    await Promise.all(
      pathsToRefresh.map((dirPath) => workspaceDirectoryLoader
        .load({ sessionId, workspace: detail.workspace }, dirPath)
        .catch(() => undefined))
    );

    if (!isCurrent() || previewTabsRef.current.length === 0) return;

    const originalTabs = previewTabsRef.current;
    const refreshedTabs = await Promise.all(
      originalTabs.map(async (tab) => {
        const metadata = getPreviewTabMetadata(tab);
        if (metadata.dirty) {
          return tab;
        }
        try {
          const refreshed = await window.agentDesktop.readWorkspaceFile({
            sessionId,
            filePath: tab.path,
          });
          return enrichWorkspacePreviewFile(refreshed, sessionId, detail.workspace, tab);
        } catch {
          return tab;
        }
      })
    );

    if (!isCurrent()) return;
    const updates = new Map(originalTabs.map((tab, index) => [tab, refreshedTabs[index]]));
    const nextTabs = previewTabsRef.current.map((tab) => updates.get(tab) ?? tab);
    previewTabsRef.current = nextTabs;
    setPreviewTabs(nextTabs);
    void previewIpc.sync({ files: nextTabs }).catch(() => undefined);
    setSelectedFilePath((prev) => (prev && nextTabs.some((tab) => tab.path === prev) ? prev : null));
  }, [workspaceDirectoryLoader]);

  React.useEffect(() => {
    let timer: number | null = null;
    let running = false;
    let pending = false;
    let disposed = false;
    const scheduleRefresh = () => {
      // Bound the delay even while a tool continuously writes files.
      if (disposed) return;
      if (running) {
        pending = true;
        return;
      }
      if (timer !== null) return;
      timer = window.setTimeout(async () => {
        timer = null;
        running = true;
        try {
          await refreshWorkspaceSnapshot();
        } finally {
          running = false;
          if (pending) {
            pending = false;
            scheduleRefresh();
          }
        }
      }, 120);
    };
    const unsubscribe = window.agentDesktop.onWorkspaceChanged((payload) => {
      if (payload?.sessionId === activeSessionIdRef.current) scheduleRefresh();
    });
    window.addEventListener('focus', scheduleRefresh);
    return () => {
      disposed = true;
      if (timer !== null) window.clearTimeout(timer);
      unsubscribe();
      window.removeEventListener('focus', scheduleRefresh);
    };
  }, [refreshWorkspaceSnapshot]);

  React.useEffect(() => {
    let cancelled = false;
    const reportError = (error: unknown) => {
      if (!cancelled) setBootError(cleanIpcErrorMessage(error));
    };
    let sessionsLoaded = true;
    void refreshSummaries().catch(error => {
      sessionsLoaded = false;
      if (!cancelled) setSessionListState('error');
      reportError(error);
    }).then(() => {
      if (cancelled || window.mossWeb) return;
      requestAnimationFrame(() => {
        if (cancelled) return;
        setRestoringApps(true);
        void window.agentDesktop.ipcInvoke('host:renderer-ready', {
          sessionsLoaded,
          firstPaintMs: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
          rendererMs: performance.now(),
        }).catch(reportError).finally(() => {
          if (!cancelled) setRestoringApps(false);
        });
      });
    });
    void refreshApps().then(initialApps => {
      if (!cancelled && !window.mossWeb && !initialApps.length && openSessionRequestIdRef.current === 0) setActiveView('apps');
    }).catch(reportError);
    void refreshProjects().catch(reportError);
    void refreshAssistants('local').catch(reportError);
    void window.agentDesktop.getStatus().then(status => {
      if (!cancelled && !status.sdkReady) setBootError('缺少嵌入式代码会话运行时，请重新构建或安装 Moss。');
    }).catch(reportError);
    void window.agentDesktop.getSettings().then(async nextSettings => {
      if (cancelled) return;
      if (!nextSettings.appearancePersisted) {
        nextSettings = await window.agentDesktop.updateSettings({ appearance: appearanceRef.current });
      }
      if (!cancelled) applyDesktopSettings(nextSettings);
    }).catch(reportError);

    return () => {
      cancelled = true;
    };
  }, [applyDesktopSettings, refreshApps, refreshSummaries, refreshProjects, refreshAssistants, setActiveView]);

  React.useEffect(() => {
    if (!window.mossWeb) return;
    const restore = () => {
      const snapshot = window.mossWeb?.snapshot;
      if (Array.isArray(snapshot?.questions)) {
        questionRequestsRef.current = snapshot.questions;
        setQuestionRequests(snapshot.questions);
      }
      void refreshSummaries().catch(() => {});
      const sessionId = activeSessionIdRef.current;
      if (sessionId) void openSession(sessionId).catch(() => {});
    };
    restore();
    const onReconnect = () => {
      restore();
      void refreshApps().catch(error => console.error('App 目录刷新失败', error));
    };
    window.addEventListener('moss:reconnected', onReconnect);
    return () => window.removeEventListener('moss:reconnected', onReconnect);
  }, [refreshSummaries, openSession, refreshApps]);

  React.useEffect(() => {
    if (activeView !== 'chat' || !activeSessionId || activeDetail?.id !== activeSessionId || activeDetail.agentMode !== 'remote-direct') return;
    return startSessionTaskPolling(() => window.agentDesktop.listSessionTasks({ sessionId: activeSessionId }));
  }, [activeView, activeSessionId, activeDetail?.id, activeDetail?.agentMode]);

  React.useEffect(() => {

    let frame: number | undefined, timeout: number | undefined;
    let pending: AgentEvent[] = [];
    let pendingSession: string | undefined;
    const flushDeltas = () => {
      if (!pending.length) return;
      if (frame !== undefined) cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
      const events = pending;
      const sessionId = pendingSession;
      pending = [];
      if (activeSessionIdRef.current !== sessionId) return;
      setActiveDetail(prev => {
        if (!prev || prev.id !== sessionId) return prev;
        const next = { ...prev, history: prev.history.concat(events) };
        activeDetailRef.current = next;
        return next;
      });
    };
    const offEvent = window.agentDesktop.onEvent((payload) => {
      if (removedSessionIdsRef.current.has(payload.sessionId)) return;
      if (isStreamingDelta(payload.payload)) {
        if (payload.sessionId !== activeSessionIdRef.current) return;
        if (pendingSession !== payload.sessionId) flushDeltas();
        pendingSession = payload.sessionId;
        pending.push(payload.payload);
        if (pending.length === 1) {
          frame = requestAnimationFrame(flushDeltas);
          timeout = window.setTimeout(flushDeltas, 80);
        }
        return;
      }
      flushDeltas();
      // A queued send is delivered before send() resolves at turn completion.
      // Handle receipts even when the user is viewing a different session.
      acknowledgeQueuedMessages(payload.sessionId, [payload.payload]);
      if (payload.sessionId !== activeSessionIdRef.current) return;
      setActiveDetail((prev) => {
        if (!prev || prev.id !== payload.sessionId) return prev;
        const next = { ...prev, history: appendSessionRuntimeEvent(prev.history, payload.payload) };
        activeDetailRef.current = next;
        return next;
      });
    });

    const offState = window.agentDesktop.onState((payload) => {
      flushDeltas();
      const eventSessionId = payload?.sessionId || payload?.summary?.id;
      if (eventSessionId && removedSessionIdsRef.current.has(eventSessionId)) return;
      if (eventSessionId && Array.isArray(payload.history)) acknowledgeQueuedMessages(eventSessionId, payload.history);
      if (eventSessionId && payload?.busy === true) {
        setPendingSendRequests((previous) => {
          if (!previous.has(eventSessionId)) return previous;
          const next = new Map(previous);
          next.delete(eventSessionId);
          return next;
        });
      }
      const hasSessionTasksPayload = Array.isArray(payload?.tasks);
      if (payload?.summary) {
        setSummaries((prev) => upsertSummary(prev, payload.summary));
        if (payload.summary.id === activeSessionIdRef.current) {
          setComposerIntent(reconcileComposerIntent(payload.summary, composerIntentStatesRef.current));
          setActiveDetail((prev) => {
            if (!prev) return prev;
            const nextHistory = mergeSessionHistorySnapshot(
              prev.history,
              Array.isArray(payload.history) ? payload.history : undefined,
            );
            const next = {
              ...prev,
              ...payload.summary,
              ...(Array.isArray(nextHistory) ? { history: nextHistory } : {}),
              ...(hasSessionTasksPayload ? { tasks: payload.tasks } : {}),
            };
            activeDetailRef.current = next;
            return next;
          });
        }
      }
      if (!payload?.summary && hasSessionTasksPayload && payload?.sessionId === activeSessionIdRef.current) {
        setActiveDetail((prev) => {
          if (!prev) return prev;
          const next = { ...prev, tasks: payload.tasks };
          activeDetailRef.current = next;
          return next;
        });
      } else if (eventSessionId === activeSessionIdRef.current && typeof payload?.busy === 'boolean') {
        // Some runtime updates only carry the busy bit. Keep the synchronous
        // detail ref in step with the host so a send made in the same frame is
        // queued instead of racing the foreground send IPC guard.
        setActiveDetail((prev) => {
          if (!prev) return prev;
          const next = { ...prev, busy: payload.busy };
          activeDetailRef.current = next;
          return next;
        });
      }
      if (payload?.busy === false && payload?.sessionId) {
        if (!stoppingSessions.current.has(payload.sessionId)) {
          flushQueuedMessagesRef.current(payload.sessionId);
        }
      }
    });

    const offBackgroundTasks = window.agentDesktop.onBackgroundTasks((payload) => {
      if (!payload?.sessionId) return;
      if (removedSessionIdsRef.current.has(payload.sessionId)) return;
      if (payload.sessionId === activeSessionIdRef.current) {
        backgroundRevision.current++;
        setUnavailableBackgroundSession(payload.unavailable ? payload.sessionId : null);
      }
      setBackgroundTasks((prev) => ({ ...prev, [payload.sessionId]: payload.tasks ?? [] }));
    });

    const offAgentTeamsChanged = window.agentDesktop.agentTeams.onChanged((payload) => {
      if (!payload?.sessionId) return;
      if (removedSessionIdsRef.current.has(payload.sessionId)) return;
      setAgentTeamsBySession((previous) => ({ ...previous, [payload.sessionId]: payload }));
    });

    let snapshotChanges: Set<string> | null = window.mossWeb ? null : new Set();
    const offQuestionRequest = window.agentDesktop.onQuestionRequest((payload) => {
      if (!payload?.requestId || !payload?.sessionId) return;
      if (removedSessionIdsRef.current.has(payload.sessionId)) return;
      snapshotChanges?.add(payload.requestId);
      updateQuestionRequests((prev) => [
        ...prev.filter((entry) => entry.requestId !== payload.requestId),
        payload,
      ]);
      if (payload.sessionId !== activeSessionIdRef.current) {
        showPermissionNotice('另一个会话正在等待你回答问题', 'info', 0);
      }
    });

    const offQuestionResolved = window.agentDesktop.onQuestionResolved((payload) => {
      if (!payload?.requestId) return;
      snapshotChanges?.add(payload.requestId);
      updateQuestionRequests((prev) => {
        const next = prev.filter((entry) => entry.requestId !== payload.requestId);
        if (next.length === 0) dismissPermissionNotice();
        return next;
      });
    });
    if (!window.mossWeb) {
      void window.agentDesktop.ipcInvoke('agent:list-pending-questions').then((questions: AskUserQuestionRequest[]) => {
        const changes = snapshotChanges;
        if (changes) updateQuestionRequests(prev => [
          ...questions.filter(q => !changes.has(q.requestId)),
          ...prev.filter(q => changes.has(q.requestId)),
        ]);
      }).catch(() => {}).finally(() => { snapshotChanges = null; });
    }


    const offMeta = window.agentDesktop.onSessionMeta((summary) => {
      if (removedSessionIdsRef.current.has(summary.id) || summary.archivedAt) return;
      setSummaries((prev) => upsertSummary(prev, summary));
      if (summary.id === activeSessionIdRef.current) {
        setComposerIntent(reconcileComposerIntent(summary, composerIntentStatesRef.current));
        setActiveDetail((prev) => {
          if (!prev) return prev;
          const next = { ...prev, ...summary };
          activeDetailRef.current = next;
          return next;
        });
      }
    });

    const offSessionHistory = window.agentDesktop.onSessionHistory((payload) => {
      if (!payload?.sessionId || !Array.isArray(payload.history)) return;
      if (removedSessionIdsRef.current.has(payload.sessionId)) return;
      if (payload.summary?.archivedAt) return;
      acknowledgeQueuedMessages(payload.sessionId, payload.history);
      if (payload.summary) {
        setSummaries((prev) => upsertSummary(prev, payload.summary!));
      }
      if (payload.sessionId === activeSessionIdRef.current) {
        if (payload.summary) {
          setComposerIntent(reconcileComposerIntent(payload.summary, composerIntentStatesRef.current));
        }
        setActiveDetail((prev) => {
          if (!prev) return prev;
          const nextHistory = payload.replaceHistory
            ? payload.history
            : mergeSessionHistorySnapshot(prev.history, payload.history);
          const next = {
            ...prev,
            ...(payload.summary || {}),
            history: nextHistory || prev.history || [],
            ...(Array.isArray(payload.tasks) ? { tasks: payload.tasks } : {}),
          };
          activeDetailRef.current = next;
          return next;
        });
      }
    });

    const offRemoved = window.agentDesktop.onSessionRemoved(({ sessionId }) => {
      removedSessionIdsRef.current.add(sessionId);
      composerIntentStatesRef.current.delete(sessionId);
      updateQueue(sessionId, () => []);
      setSummaries((prev) => prev.filter((entry) => entry.id !== sessionId));
      setAgentTeamsBySession((previous) => {
        const next = { ...previous };
        delete next[sessionId];
        return next;
      });
      updateQuestionRequests((prev) => prev.filter((entry) => entry.sessionId !== sessionId));
      if (sessionId === activeSessionIdRef.current) {
        navigateToHome();
      }
    });

    const offArchives = window.agentDesktop.storage.onArchivesChanged(({ ids, archived }) => {
      if (archived) {
        setSummaries(previous => previous.filter(entry => !ids.includes(entry.id)));
        if (ids.includes(activeSessionIdRef.current)) navigateToHome();
      }
      void refreshSummaries();
    });

    const offAppsChanged = window.agentDesktop.onAppsChanged((payload) => {
      const changedName = payload?.appId || payload?.app?.id || payload?.app?.name;
      if (payload?.action === 'runtime') return;
      if (changedName && changedName === embeddedAppName && payload?.action !== 'runtime') {
        setEmbeddedAppRevision((value) => value + 1);
      }
      void readApps(changedName).catch(error => console.error('App 目录刷新失败', error));
    });

    const offSettingsChanged = window.agentDesktop.onSettingsChanged((payload) => {
      applyDesktopSettings(payload);
    });

    const offProjectsChanged = window.agentDesktop.onProjectsChanged(() => {
      setProjectRefreshSignal((value) => value + 1);
      void refreshProjects();
      void refreshSummaries();
    });

    const offProjectCreation = window.agentDesktop.projectCreation?.onChanged((draft) => {
      if (draft.sessionId === activeSessionIdRef.current) setProjectCreationDraft(current => current?.id === draft.id && current.updatedAt > draft.updatedAt ? current : draft);
    });

    const offAssistantsChanged = window.agentDesktop.onAssistantsChanged(() => {
      void refreshAssistants();
    });


    return () => {
      flushDeltas();
      offEvent();
      offState();
      offBackgroundTasks();
      offAgentTeamsChanged();
      offQuestionRequest();
      snapshotChanges = null;
      offQuestionResolved();
      offMeta();
      offSessionHistory();
      offRemoved();
      offArchives();
      offAppsChanged();
      offSettingsChanged();
      offProjectsChanged();
      offProjectCreation?.();
      offAssistantsChanged();
    };
  }, [acknowledgeQueuedMessages, applyDesktopSettings, dismissPermissionNotice, embeddedAppName, loadAppVersions, navigateToHome, readApps, refreshAssistants, refreshProjects, refreshSummaries, selectedAssistant, showPermissionNotice, updateQuestionRequests]);

  React.useEffect(() => {
    if (!activeSessionId || !activeDetail?.projectCreationMode) {
      setProjectCreationDraft(null);
      return;
    }
    let disposed = false;
    const restoreDraft = () => void window.agentDesktop.projectCreation.getDraft({ sessionId: activeSessionId }).then(draft => {
      if (!disposed) setProjectCreationDraft(current => current?.sessionId === activeSessionId && draft && current.id === draft.id && current.updatedAt > draft.updatedAt ? current : draft);
    }).catch(error => { if (!disposed) showPermissionNotice(cleanIpcErrorMessage(error), 'error', 6000); });
    setProjectCreationDraft(current => current?.sessionId === activeSessionId ? current : null);
    restoreDraft();
    window.addEventListener('moss:reconnected', restoreDraft);
    return () => { disposed = true; window.removeEventListener('moss:reconnected', restoreDraft); };
  }, [activeDetail?.projectCreationMode, activeSessionId, showPermissionNotice]);

  const baseSidebarSessions = React.useMemo(
    () => toSidebarSessions(summaries, pinnedIds),
    [summaries, pinnedIds, sessionAgentModes]
  );
  const sessionNavigation = React.useMemo(() => {
    const neighbors = adjacentLocalSessions(summaries, activeSessionId);
    if (!neighbors) return;
    const { previous, next } = neighbors;
    return {
      previous: previous ? () => { void openSession(previous); } : undefined,
      next: next ? () => { void openSession(next); } : undefined,
    };
  }, [summaries, activeSessionId, openSession]);
  const activeChildSessions = React.useMemo(
    () => activeSessionId
      ? summaries.filter((session) => session.parentSessionId === activeSessionId && session.isSubAgent)
      : [],
    [activeSessionId, summaries],
  );
  // Show the first submitted message while the Host prepares its receipt.
  // Once that receipt arrives, session history is authoritative.
  // The coordinator agent produces its own formatted summary in the history;
  // the UI must not generate its own summary on top of it.
  // Subagent status is rendered from persisted child session summaries.
  const renderHistory = React.useMemo(() => activeDetail?.busy
    ? createStreamingTranscript() : buildMainChatRenderMessagesFromHistory, [activeSessionId, activeDetail?.busy]);
  const chatMessages = React.useMemo(() => {
    const messages = renderHistory(
      historyWithPendingFirstMessage(activeDetail?.history || [], pendingFirstMessage, activeSessionId),
    );
    // Orphaned tool calls: an aborted turn may end without a result event, so
    // running/pending tools would spin forever. Once the session is idle,
    // mark them as interrupted.
    if (!activeDetail?.busy) {
      for (const message of messages) {
        if (message.type === 'tool_use' && (message.status === 'running' || message.status === 'pending')) {
          message.status = 'error';
          message.statusText = '已中断';
        }
        if ((message.type === 'assistant_text' || message.type === 'thinking') && message.streaming) {
          message.streaming = false;
        }
      }
    }
    return messages;
  }, [activeDetail?.history, activeDetail?.busy, activeSessionId, pendingFirstMessage, renderHistory]);

  const globalToolDisplayMode = desktopSettings?.appearance.toolDisplayMode ?? DEFAULT_APPEARANCE.toolDisplayMode;
  const activeToolDisplayMode = resolveToolDisplayMode(
    activeDetail?.toolDisplayMode,
    globalToolDisplayMode,
  );

  const forkDisabledReason = React.useMemo(() => {
    if (!activeDetail) return '会话尚未加载完成';
    if (activeDetail.busy) return '请等待当前回复完成后再分叉';
    if (activeDetail.isSubAgent) return '子会话不能继续分叉';
    if (activeDetail.sessionKind === 'cron') return '定时任务会话不能分叉';
    if (activeDetail.messageCount === 0) return '空会话不能分叉';
    return null;
  }, [activeDetail]);

  const sidebarSessions = React.useMemo(
    () => baseSidebarSessions.map((session) => {
      const pendingCount = questionRequests.filter((request) => request.sessionId === session.id).length;
      return {
        ...session,
        title: displaySessionTitle(session),
        ...(pendingCount > 0 ? { preview: `等待你处理 ${pendingCount}` } : {}),
      };
    }),
    [baseSidebarSessions, questionRequests],
  );

  const [desktopUpdate, setDesktopUpdate] = React.useState<{ version: string; detectedAt: number; ready: boolean }>();
  const onPendingVersionChange = React.useCallback((version?: string, ready = false) => {
    setDesktopUpdate(previous => version ? { version, ready, detectedAt: previous?.version === version ? previous.detectedAt : Date.now() } : undefined);
  }, []);
  const openMarketNotice = React.useCallback((item?: MarketNotice) => {
    if (!item) {
      marketPosition.current = { filtered: true, top: 0 };
      setMarketListKey(value => value + 1);
      setActiveView('pending');
      return;
    }
    setActiveView('apps');
    setMarketTarget({ item, from: marketTarget?.from ?? activeView });
  }, [activeView, marketTarget, setActiveView]);
  const market = useMarketNotices(openMarketNotice, showPermissionNotice);
  React.useEffect(() => {
    if (activeView !== 'apps') setMarketTarget(undefined);
  }, [activeView]);
  const pendingWorkItems = React.useMemo(
    () => buildPendingWorkItems({
      questions: questionRequests,
      notifications: appNotifications,
      sessions: summaries,
      operationDrafts,
      desktopUpdate,
      marketNotices: market.items,
      agentMailEnabled,
    }),
    [agentMailEnabled, appNotifications, desktopUpdate, market.items, operationDrafts, questionRequests, summaries],
  );
  const { total: pendingWorkCount, unread: unreadMessages } = React.useMemo(
    () => inboxCounts(pendingWorkItems, appNotifications), [pendingWorkItems, appNotifications]);

  const handleOpenPendingWork = React.useCallback(async (item: PendingWorkItem) => {
    if (item.marketNotice) return openMarketNotice(item.marketNotice);
    if (item.source === 'update') {
      window.dispatchEvent(new Event('moss:open-update-modal'));
      return;
    }
    if (item.sessionId) {
      if (item.source === 'question' || item.source === 'approval') {
        updateQuestionRequests(requests => {
          const selected = requests.find(request => request.requestId === item.actionRef);
          return selected ? [selected, ...requests.filter(request => request !== selected)] : requests;
        });
      }
      await openSession(item.sessionId);
    }
    if (item.notificationId) {
      void window.agentDesktop.notifications.markRead(item.notificationId);
      window.dispatchEvent(new CustomEvent('moss:show-notification', { detail: item.notificationId }));
    }
    if (item.actionRef && item.source === 'approval') {
      const pending = await window.agentDesktop.confirmations.list().catch(() => null);
      if (pending?.requests.some(request => request.id === item.actionRef)) {
        window.dispatchEvent(new CustomEvent('moss:show-confirmation', { detail: item.actionRef }));
      }
    }
  }, [openMarketNotice, openSession, updateQuestionRequests]);

  const activeSessionQuestionRequest = React.useMemo(() => (
    questionRequests.find((request) => (
      request.sessionId === activeSessionId
    )) || null
  ), [activeSessionId, questionRequests]);

  const activeToolPermissionRequest = React.useMemo(() => {
    if (activeSessionQuestionRequest?.input?.metadata?.source !== 'session:tool-permission') return null;
    return activeSessionQuestionRequest;
  }, [activeSessionQuestionRequest]);

  const activeQuestionRequest = React.useMemo(() => {
    return activeSessionQuestionRequest?.input?.metadata?.source === 'session:tool-permission'
      ? null
      : activeSessionQuestionRequest;
  }, [activeSessionQuestionRequest]);

  const workspaceTree = React.useMemo(() => {
    if (!activeDetail?.workspace) return [];
    const root = directoryCache.get(activeDetail.workspace);
    if (!root?.items) return [];
    return filterVisibleNodes(root.items, workspaceQuery, directoryCache, expandedDirs);
  }, [activeDetail?.workspace, directoryCache, expandedDirs, workspaceQuery]);

  const openPreviewWindow = React.useCallback((file: WorkspacePreviewData) => {
    setSelectedFilePath(file.path);
    if (!activeSessionId) return;
    void window.agentDesktop.presentation.open({ sessionId: activeSessionId, input: { items: [{ path: file.path }] } }).catch((error) => {
      console.warn('[preview] failed to open preview window:', error instanceof Error ? error.message : error);
    });
  }, [activeDetail?.workspace, activeSessionId]);

  const openRightBrowser = React.useCallback(async (payload: {
    url?: string;
    sessionId?: string | null;
    connectorAuth?: {
      connectorId: string;
      serverName: string;
      displayName?: string;
      tokenParam?: string;
      allowedHosts?: string[];
    } | null;
    mcpAuth?: {
      serverName: string;
      displayName?: string;
    } | null;
    alreadyOpened?: boolean;
  }) => {
    if (!payload?.url) return;
    const payloadSessionId = typeof payload.sessionId === 'string' && payload.sessionId
      ? payload.sessionId
      : null;
    // Unscoped authorization belongs to a new session, even when a project
    // conversation remains selected behind Apps or Settings.
    const unscopedAuth = !payloadSessionId && Boolean(payload.connectorAuth || payload.mcpAuth);
    let targetSessionId = payloadSessionId || (unscopedAuth || payload.alreadyOpened ? null : activeSessionIdRef.current);
    if (payloadSessionId && payloadSessionId !== activeSessionIdRef.current) {
      const opened = await openSession(payloadSessionId);
      if (!opened) return;
      targetSessionId = payloadSessionId;
    }
    if (!targetSessionId && !payload.alreadyOpened && (unscopedAuth || window.mossWeb)) {
      const name = payload.connectorAuth?.displayName || payload.mcpAuth?.displayName;
      const created = await window.agentDesktop.createSession({ title: name ? `${name}授权` : '浏览器授权', agentMode: 'local' });
      setSummaries((previous) => upsertSummary(previous, created.summary));
      const opened = await openSession(created.summary.id);
      if (!opened) return;
      targetSessionId = created.summary.id;
    }

    if (!payload.alreadyOpened) {
      void openBrowserPanelUrl(targetSessionId, payload.url, payload.connectorAuth || null, payload.mcpAuth || null)
        .catch((error: unknown) => {
          console.warn('[browser] failed to open tab:', error instanceof Error ? error.message : error);
          showPermissionNotice('授权页面打开失败，请重试。', 'error', 6000);
        });
    }
    if (!window.mossWeb && !targetSessionId) {
      setBrowserSessionId(null);
      setActiveView('browser');
    } else if (targetSessionId) {
      void window.agentDesktop.presentation.action({ sessionId: targetSessionId, action: { type: 'select', id: 'browser' } });
      setActiveView('chat');
      setLayout((prev) => ({
        ...prev,
        rightCollapsed: false,
        rightWidth: Math.max(prev.rightWidth || DEFAULT_LAYOUT.rightWidth, 440),
      }));
      setBrowserOpenSignal((value) => value + 1);
    }
  }, [openSession, showPermissionNotice]);

  React.useEffect(() => {
    const unsubscribe = window.agentDesktop.browser.onOpen((payload) => {
      void openRightBrowser(payload).catch(() => showPermissionNotice('授权页面打开失败，请重试。', 'error', 6000));
    });
    return unsubscribe;
  }, [openRightBrowser, showPermissionNotice]);

  const toggleSidebar = React.useCallback((side: 'left' | 'right') => {
    if (side === 'right') presentation.action(rightCollapsed
      ? { type: 'select', id: presentation.snapshot?.state.activeId || 'workspace' }
      : { type: 'close' });
    setLayout((prev) => (
      side === 'left'
        ? { ...prev, leftCollapsed: !prev.leftCollapsed }
        : { ...prev, rightCollapsed: !rightCollapsed }
    ));
  }, [presentation.action, presentation.snapshot?.state.activeId, rightCollapsed]);

  const startResize = React.useCallback((clientX: number) => {
    if (compactViewport) return;
    const start = layoutRef.current;
    const startsCollapsed = start.leftCollapsed || effectiveLeftCollapsed;
    const startWidth = startsCollapsed ? collapsedSidebarWidth : start.leftWidth;

    document.body.classList.add('layout-resizing');

    const onMouseMove = (event: MouseEvent) => {
      const delta = event.clientX - clientX;
      const nextWidth = startWidth + delta;
      if (startsCollapsed) {
        if (nextWidth < sidebarWidth.min) return;
        setLayout(prev => ({ ...prev, leftCollapsed: false, leftWidth: clamp(nextWidth, sidebarWidth.min, MAX_SIDEBAR_WIDTH) }));
        return;
      }
      if (delta < 0 && nextWidth <= sidebarWidth.min) {
        setLayout(prev => ({ ...prev, leftCollapsed: true }));
        return;
      }
      setLayout(prev => ({ ...prev, leftWidth: clamp(nextWidth, sidebarWidth.min, MAX_SIDEBAR_WIDTH) }));
    };

    const onMouseUp = () => {
      document.body.classList.remove('layout-resizing');
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }, [collapsedSidebarWidth, compactViewport, effectiveLeftCollapsed, sidebarWidth]);

  const handleNewProjectSession = React.useCallback(async (project: Project) => {
    try {
      const [current, assistants] = await Promise.all([
        window.agentDesktop.getProject({ projectId: project.id }), refreshAssistants('local'),
      ]);
      const assistantName = current.composerDefaults?.assistantName ?? current.assistantName ?? (current.expertIds.length === 1 ? current.expertIds[0] : null);
      const assistant = (Array.isArray(assistants) ? assistants : []).find(item => item.name === assistantName && item.enabled !== false);
      if (assistantName && !assistant) throw new Error(`项目默认助手 ${assistantName} 未安装或已停用，请在项目设置中调整。`);
      navigateToHome({ resetInput: true });
      setDraftProject(current);
      setNewSessionAgentMode('local');
      setNewSessionPermissionMode(desktopSettingsRef.current?.permissionMode);
      setComposerIntent(current.mode || 'boss');
      setHomeWorkspaceChoice(current.defaultWorkspace || current.workspaces?.[0] || current.workspace || null);
      // Connector selections now come from Apps; preserve legacy project data in storage only.
      setDraftAppIds(current.appIds || []); setDraftAppServiceIds(current.appServiceIds || []);
      setSelectedAssistant(assistant || null);
      const choices = { skills: current.composerDefaults?.skills || current.skillIds.map(name => ({ name })), agent: null };
      composerDraftsRef.current.home = { text: '', files: [], choices };
      setComposerChoices(choices);
    } catch (error) { showPermissionNotice(error instanceof Error ? error.message : String(error), 'error', 6000); }
  }, [navigateToHome, refreshAssistants, showPermissionNotice]);

  const handleNewSession = React.useCallback(async () => {
    navigateToHome({ resetInput: true });
    setHomeComposerMode('chat');
  }, [navigateToHome]);

  const handleSelectSession = React.useCallback(async (sessionId: string) => {
    setToolFocusTarget(null);
    setMessageFocusTarget(null);
    await openSession(sessionId);
  }, [openSession]);

  const handleForkSession = React.useCallback(async () => {
    const sourceSessionId = activeSessionIdRef.current;
    if (!sourceSessionId || forkSessionRequestRef.current) return;
    forkSessionRequestRef.current = true;
    setForkingSessionId(sourceSessionId);
    try {
      const created = await window.agentDesktop.forkSession({ sessionId: sourceSessionId });
      setSummaries((prev) => upsertSummary(prev, created.summary));
      const sourceMode = sessionAgentModes.get(sourceSessionId)
        ?? created.summary.agentMode
        ?? 'local';
      persistSessionAgentModes(
        new Map(sessionAgentModes).set(created.summary.id, sourceMode),
      );
      await openSession(created.summary.id);
      showPermissionNotice(`已创建会话分支：${created.summary.title}`, 'info', 3500);
    } catch (error) {
      showPermissionNotice(
        error instanceof Error ? error.message : String(error),
        'error',
        6000,
      );
    } finally {
      forkSessionRequestRef.current = false;
      setForkingSessionId(null);
    }
  }, [openSession, persistSessionAgentModes, sessionAgentModes, showPermissionNotice]);

  const handleShareSession = React.useCallback(async () => {
    const sourceSessionId = activeSessionIdRef.current;
    if (!sourceSessionId) throw new Error('当前没有活动会话。');
    const result = await window.agentDesktop.createSessionShare({ sessionId: sourceSessionId });
    if (!result?.url) throw new Error('分享服务未返回链接。');
    return result.url;
  }, []);

  const handleSessionToolDisplayModeChange = React.useCallback(async (mode: ToolDisplayMode | null) => {
    const sessionId = activeSessionIdRef.current;
    const detail = activeDetailRef.current;
    if (!sessionId || !detail || toolDisplaySettingRequestRef.current) return;

    toolDisplaySettingRequestRef.current = sessionId;
    setToolDisplaySettingSessionId(sessionId);
    try {
      const summary = await window.agentDesktop.setSessionToolDisplayMode({ sessionId, mode });
      setSummaries((prev) => upsertSummary(prev, summary));
      if (activeSessionIdRef.current === sessionId) {
        setActiveDetail((current) => {
          if (!current || current.id !== sessionId) return current;
          const next = { ...current, ...summary };
          activeDetailRef.current = next;
          return next;
        });
      }
    } catch (error) {
      showPermissionNotice(
        error instanceof Error ? error.message : String(error),
        'error',
        6000,
      );
    } finally {
      if (toolDisplaySettingRequestRef.current === sessionId) {
        toolDisplaySettingRequestRef.current = null;
      }
      setToolDisplaySettingSessionId((current) => current === sessionId ? null : current);
    }
  }, [showPermissionNotice]);

  const handleSessionPermissionModeChange = React.useCallback(async (mode: PermissionMode) => {
    const sessionId = activeSessionIdRef.current;
    const detail = activeDetailRef.current;
    if (!sessionId || !detail || permissionModeSettingRequestRef.current) return false;

    permissionModeSettingRequestRef.current = sessionId;
    setPermissionModeSettingSessionId(sessionId);
    try {
      const summary = await window.agentDesktop.setSessionPermissionMode({ sessionId, mode });
      setSummaries((prev) => upsertSummary(prev, summary));
      if (activeSessionIdRef.current === sessionId) {
        setActiveDetail((current) => {
          if (!current || current.id !== sessionId) return current;
          const next = { ...current, ...summary };
          activeDetailRef.current = next;
          return next;
        });
      }
      return summary.permissionMode === mode;
    } catch (error) {
      showPermissionNotice(
        error instanceof Error ? error.message : String(error),
        'error',
        6000,
      );
      return false;
    } finally {
      if (permissionModeSettingRequestRef.current === sessionId) {
        permissionModeSettingRequestRef.current = null;
      }
      setPermissionModeSettingSessionId((current) => current === sessionId ? null : current);
    }
  }, [showPermissionNotice]);

  const handleComposerIntentChange = React.useCallback((intent: ComposerIntent) => {
    if (activeSessionIdRef.current) {
      composerIntentStatesRef.current.set(activeSessionIdRef.current, {
        ...composerIntentStatesRef.current.get(activeSessionIdRef.current),
        selected: intent,
      });
    }
    setComposerIntent(intent);
  }, [showPermissionNotice]);

  const handleDeleteSession = React.useCallback(async (sessionId: string) => {
    if (deletingSessionIdsRef.current.has(sessionId)) return;
    deletingSessionIdsRef.current.add(sessionId);

    let result: { ok?: boolean; removedCronTasks?: number } | undefined;
    try {
      result = await window.agentDesktop.deleteSession({ sessionId }) as
        typeof result;
      if (result?.ok !== true) throw new Error('会话删除未完成，请重试。');
    } catch (err) {
      if (!isSessionAlreadyRemovedError(err)) {
        removedSessionIdsRef.current.delete(sessionId);
        await refreshSummaries().catch(() => undefined);
        showPermissionNotice(err instanceof Error ? err.message : String(err), 'error', 6000);
        return;
      }
    } finally {
      deletingSessionIdsRef.current.delete(sessionId);
    }

    removedSessionIdsRef.current.add(sessionId);
    setSummaries((prev) => prev.filter((entry) => entry.id !== sessionId));
    if (result?.removedCronTasks) {
      const notice = `会话已删除，同时清理了 ${result.removedCronTasks} 个定时任务`;
      showPermissionNotice(notice, 'info', 5000);
    }
    if (activeSessionIdRef.current === sessionId) {
      navigateToHome({ forceDiscardDirty: true });
    }
    const nextModes = new Map(sessionAgentModes);
    nextModes.delete(sessionId);
    persistSessionAgentModes(nextModes);
    await refreshSummaries().catch(() => undefined);
  }, [navigateToHome, refreshSummaries, sessionAgentModes, persistSessionAgentModes, showPermissionNotice]);

  const handleArchiveSession = async (sessionId: string) => {
    try { await window.agentDesktop.storage.setArchived({ sessionId, archived: true }); }
    catch (error) { showPermissionNotice(error instanceof Error ? error.message : String(error), 'error', 6000); }
  };

  const handleRenameSession = React.useCallback(async (sessionId: string, newTitle: string) => {
    if (!newTitle.trim()) return;
    try {
      await window.agentDesktop.updateSession({ sessionId, title: newTitle });
    } catch (e) {
      void window.agentDesktop.logWrite({
        level: 'error',
        category: 'renderer',
        message: 'Rename session failed',
        data: {
          sessionId,
          title: newTitle,
          error: e instanceof Error ? e.message : String(e),
        },
      });
      showPermissionNotice('重命名失败，请重试。', 'error', 5000);
      return;
    }
    setSummaries((prev) => prev.map((entry) =>
      entry.id === sessionId ? { ...entry, title: newTitle } : entry
    ));
    if (activeSessionId === sessionId) {
      setActiveDetail((prev) => (prev ? { ...prev, title: newTitle } : prev));
    }
  }, [activeSessionId, showPermissionNotice]);

  const handleTogglePin = React.useCallback((sessionId: string) => {
    const next = new Set(pinnedIds);
    if (next.has(sessionId)) next.delete(sessionId);
    else next.add(sessionId);
    persistPinned(next);
  }, [persistPinned, pinnedIds]);

  const dispatchToSession = React.useCallback(async (
    sessionId: string,
    prompt: string,
    intent: ComposerIntent,
    files?: ComposerAttachment[],
    skills?: Array<{ name: string; displayName?: string; source?: string }>,
    agentType?: string,
    selectedResource?: AppComposerResource | null,
    visualizationAnnotation?: VisualizationAnnotation,
    clientMessageId?: string,
  ) => {
    // Show activity during IPC/runtime startup, before the first busy event.
    const request = Symbol();
    const epoch = queueEpochs.current.get(sessionId) ?? 0;
    setPendingSendRequests(previous => new Map(previous).set(sessionId, request));
    try {
      const paths = files?.filter(file => !file.resource).map(file => file.path) ?? [];
      if (paths.length) {
        const detail = await window.agentDesktop.getSessionState({ sessionId });
        if (detail.agentMode === 'local') {
          const resolved = await window.agentDesktop.preview.resolveFiles({ sessionId, paths });
          const missing = resolved.filter(item => !('file' in item));
          if (missing.length) throw new Error(`附件已失效，请重新选择：${missing.map(item => item.inputPath).join('、')}`);
        }
      }
      if (epoch !== (queueEpochs.current.get(sessionId) ?? 0)) throw new Error('发送已停止，草稿已保留。');
      const queuedItem = clientMessageId
        ? queuedMessagesRef.current[sessionId]?.find(item => item.id === clientMessageId)
        : undefined;
      // Direct composer sends carry an ID for transcript receipts but have no
      // queue entry. Only enforce the dispatching guard for actual queue items.
      if (queuedItem && queuedItem.status !== 'dispatching') return;
      const result = await window.agentDesktop.send({
        sessionId,
        clientMessageId,
        prompt,
        appContext: selectedResource ? resourceContext(selectedResource) : undefined,
        visualizationAnnotation,
        skills,
        agentType,
        mode: intent,
        files: files?.filter((file) => !file.resource).map((file) => file.path),
        resources: files?.flatMap((file) => file.resource ? [file.resource] : []),
      });
      if (result?.ok && 'summary' in result) recordHomeResourceUse(result.summary, skills, clientMessageId);
    } finally {
      setPendingSendRequests(previous => {
        if (previous.get(sessionId) !== request) return previous;
        const next = new Map(previous);
        next.delete(sessionId);
        return next;
      });
    }
  }, [selectedAssistant]);

  const handleSessionCommand = React.useCallback(async (prompt: string) => {
    if (!activeSessionId) return;
    try {
      await dispatchToSession(activeSessionId, prompt, 'chat');
    } catch (error) {
      const reason = cleanIpcErrorMessage(error);
      showPermissionNotice(`会话操作失败：${reason}`, 'error', 6000);
      pushAppNotification({
        severity: 'error',
        source: '会话操作',
        title: '会话操作失败',
        message: reason,
        details: getErrorMessage(error),
      });
    }
  }, [activeSessionId, dispatchToSession, getErrorMessage, pushAppNotification, showPermissionNotice]);

  const handleRetryReply = async (sessionId: string, replyId: string) => {
    if (activeSessionIdRef.current !== sessionId || activeDetailRef.current?.busy
      || queuedMessagesRef.current[sessionId]?.length || stoppingSessions.current.has(sessionId)) return;
    try {
      await window.agentDesktop.send({ sessionId, retryReplyId: replyId });
    } catch (error) {
      showPermissionNotice(cleanIpcErrorMessage(error), 'error', 6000);
    }
  };

  const handleSessionModelChange = React.useCallback(async (model: string, failedReplyId?: string) => {
    const nextModel = model.trim();
    if (!activeSessionId) {
      setNewSessionModel(nextModel && nextModel !== 'default' ? nextModel : null);
      showPermissionNotice(nextModel && nextModel !== 'default' ? `新会话将使用模型：${nextModel}` : '新会话将使用默认模型', 'info', 3500);
      return;
    }
    const override = nextModel && nextModel !== 'default' ? nextModel : null;
    const detail = await window.agentDesktop.setSessionModel({ sessionId: activeSessionId, model: override, failedReplyId });
    if (activeSessionIdRef.current === detail.id) {
      activeDetailRef.current = detail;
      setActiveDetail(detail);
      showPermissionNotice(`已切换模型：${detail.model}`, 'info', 3500);
    }
    setSummaries(previous => previous.map(summary => summary.id === detail.id
      ? { ...summary, model: detail.model, modelOverride: detail.modelOverride, updatedAt: detail.updatedAt }
      : summary));
  }, [activeSessionId, showPermissionNotice]);

  const handleCreateProjectConversation = React.useCallback(async (prompt: string) => {
    if (!prompt.trim() || projectCreationEntryLock.current) return;
    if (!confirmAppViewLeave()) return;
    projectCreationEntryLock.current = true;
    setCreatingProjectSession(true);
    let sessionId: string | null = null;
    const firstMessageId = crypto.randomUUID();
    try {
      const createdId = await createAndOpenSession(
        firstMessageTitle(prompt), projectCreationWorkspace, projectCreationExpertIds[0], 'default', 'local', projectCreationAppIds, projectCreationAppServiceIds,
        id => {
          sessionId = id;
          setPendingFirstMessage({ id: firstMessageId, sessionId: id, prompt, files: [], submittedAt: Date.now() });
        },
        { projectCreationMode: true, mode: 'chat', skillIds: projectCreationSkillIds },
        draftProjectModel,
      );
      setProjectCreationInput(current => current.trim() === prompt ? '' : current);
      // The choices are copied into the creation session before this point;
      // clear the entry draft so a later project starts without stale choices.
      setProjectCreationWorkspace(undefined);
      setProjectCreationModel(null);
      setProjectCreationSkillIds([]);
      setProjectCreationExpertIds([]);
      setProjectCreationAppIds([]);
      setProjectCreationAppServiceIds([]);
      await dispatchToSession(createdId, prompt, 'chat');
    } catch (error) {
      if (!sessionId) throw error; // Keep the project-page input if session creation failed.
      // A send rejection may still have reached the Host. Keep a draft in that
      // session for review instead of starting another project conversation.
      updateQueue(sessionId, items => [...items, { id: crypto.randomUUID(), prompt, intent: 'chat', status: 'draft',
        notice: `发送未确认，请先核对会话记录。${cleanIpcErrorMessage(error)}` }]);
      showPermissionNotice(cleanIpcErrorMessage(error), 'error', 6000);
    } finally {
      setPendingFirstMessage(current => current?.id === firstMessageId ? null : current);
      projectCreationEntryLock.current = false;
      setCreatingProjectSession(false);
    }
  }, [createAndOpenSession, dispatchToSession, projectCreationAppIds, projectCreationAppServiceIds, projectCreationExpertIds, draftProjectModel, projectCreationSkillIds, projectCreationWorkspace, updateQueue, showPermissionNotice]);

  // Dispatch the next queued message when a turn ends. Kept in a ref so the
  // once-registered agent:state listener always calls the latest version.
  const flushQueuedMessagesRef = React.useRef<(sessionId: string) => void>(() => {});
  const immediateQueues = React.useRef(new Map<string, number>());
  const flushingQueues = React.useRef(new Set<string>());
  const stoppingSessions = React.useRef(new Set<string>());
  React.useEffect(() => {
    flushQueuedMessagesRef.current = (sessionId: string) => {
      if (stoppingSessions.current.has(sessionId)) {
        return;
      }
      if (flushingQueues.current.has(sessionId) || immediateQueues.current.has(sessionId)) return;
      const queue = queuedMessagesRef.current[sessionId] ?? [];
      const next = queue.find(item => !item.status || item.status === 'queued');
      if (!next) return;
      flushingQueues.current.add(sessionId);
      const epoch = queueEpochs.current.get(sessionId) ?? 0;
      updateQueue(sessionId, items => items.map(item => item.id === next.id ? { ...item, status: 'dispatching' } : item));
      void (async () => {
        try {
          const detail = await window.agentDesktop.getSession({ sessionId });
          updateQueue(sessionId, items => reconcileQueuedMessages(items, detail.history ?? []));
          if (!queuedMessagesRef.current[sessionId]?.some(item => item.id === next.id && item.status === 'dispatching')) return;
          if (epoch !== (queueEpochs.current.get(sessionId) ?? 0)) {
            updateQueue(sessionId, stopQueuedMessages);
            return;
          }
          if (detail.busy) {
            updateQueue(sessionId, items => items.map(item => item.id === next.id ? { ...item, status: 'queued' } : item));
            return;
          }
          if (next.workspace !== undefined && next.workspace !== detail.workspace) throw new Error('工作区已变化，请切回原工作区后编辑。');
          await dispatchToSession(sessionId, next.prompt, next.intent, next.files, next.skills, next.agentType, next.appSelection, next.visualizationAnnotation, next.id);
          if (epoch !== (queueEpochs.current.get(sessionId) ?? 0) || stoppingSessions.current.has(sessionId)) {
            updateQueue(sessionId, stopQueuedMessages);
          } else {
            updateQueue(sessionId, items => items.filter(item => item.id !== next.id));
          }
        } catch (err) {
          // A transport rejection does not prove that the Host never accepted
          // the message. Preserve it for review, never enqueue an automatic replay.
          if (epoch !== (queueEpochs.current.get(sessionId) ?? 0) || stoppingSessions.current.has(sessionId)) {
            updateQueue(sessionId, stopQueuedMessages);
          } else {
            updateQueue(sessionId, items => items.map(item => item.id === next.id ? { ...item, status: 'draft',
              notice: `发送未确认，请先核对会话记录。${cleanIpcErrorMessage(err)}` } : item));
          }
        } finally {
          flushingQueues.current.delete(sessionId);
          // turn-end can arrive before send() resolves. Reconcile once after
          // releasing the lock so that event ordering cannot strand the queue.
          if (!stoppingSessions.current.has(sessionId) && !removedSessionIdsRef.current.has(sessionId)) {
            void window.agentDesktop.getSessionState({ sessionId }).then(detail => {
              if (!detail.busy) flushQueuedMessagesRef.current(sessionId);
            }).catch(() => {});
          }
        }
      })();
    };
  }, [dispatchToSession, updateQueue]);

  const submitPrompt = React.useCallback(async (
    intent: ComposerIntent,
    files?: ComposerAttachment[],
    workspace?: string,
    skills?: Array<{ name: string; displayName?: string; source?: string }>,
    agent?: DesktopAgentDefinition,
  ) => {
    if (plainConversation) {
      intent = 'chat';
      files = undefined;
      skills = undefined;
      agent = undefined;
    }
    const hasText = input.trim().length > 0;
    const hasFiles = files && files.length > 0;
    if (!hasText && !hasFiles) return;
    if (planDecisionBusy) return;

    const prompt = hasText ? input : '';
    const clientMessageId = crypto.randomUUID();
    const selection = plainConversation ? null : appSelection;
    const messageWorkspace = activeSessionId ? activeDetail?.workspace : workspace || appDraftWorkspace;

    // Session is busy: queue the message; it is dispatched automatically when
    // the current turn ends (same as typing while the CLI REPL is running).
    // Claim it before asynchronous App preparation so Stop/turn-end can see it.
    // The Host resolves and validates App resources again when dispatching.
    const activeSessionBusy = Boolean(activeSessionId && (
      activeDetail?.busy
      || activeDetailRef.current?.busy
      || pendingSendRequests.has(activeSessionId) || immediateQueues.current.has(activeSessionId)
    ));
    if (activeSessionBusy && activeSessionId) {
      const queued: QueuedMessage = {
        id: clientMessageId,
        prompt,
        skills,
        files,
        intent,
        agentType: agent?.agentType,
        agent,
        appSelection: selection,
        workspace: messageWorkspace,
        status: 'queued',
      };
      updateQueue(activeSessionId, (prev) => [...prev, queued]);
      setInput('');
      setAppSelection(null);
      return;
    }

    let sessionId = activeSessionId;
    let filesToSend = files;
    let sendAttempted = false;
    let pendingFirstMessageId: string | null = null;
    const submitEpoch = activeSessionId ? queueEpochs.current.get(activeSessionId) ?? 0 : 0;
    setInput('');
    setAppSelection(current => current === selection ? null : current);
    try {
      if (selection && (activeSessionId ? activeDetail?.agentMode : newSessionAgentMode) === 'remote-direct') throw new Error('工作流需要本地会话，请先切换工作电脑');
      if (selection) await window.agentDesktop.prepareAppResource({ context: resourceContext(selection), sessionId: activeSessionId || undefined, workspace: workspace || appDraftWorkspace });
      let sessionJustCreated = false;
      if (!sessionId) {
        // Reuse an in-flight creation so a re-entrant submit (double-send or a
        // retry after an errored first turn) binds to the SAME session/workspace
        // instead of spawning a second directory.
        if (!creatingSessionRef.current) {
          setPreparingNewSession(true);
          creatingSessionRef.current = createAndOpenSession(
            firstMessageTitle(prompt),
            plainConversation ? undefined : workspace || appDraftWorkspace,
            plainConversation ? undefined : selectedAssistant?.name,
            newSessionPermissionMode,
            newSessionAgentMode,
            plainConversation ? [] : draftAppIds,
            plainConversation ? [] : draftAppServiceIds,
            (createdId) => {
              pendingFirstMessageId = crypto.randomUUID();
              setPendingFirstMessage({
                id: pendingFirstMessageId,
                sessionId: createdId,
                prompt,
                files: [...(files ?? [])],
                submittedAt: Date.now(),
              });
            },
            draftProject
              ? { projectId: draftProject.id, mode: intent, skillIds: (skills || []).map(skill => skill.name) }
              : homeComposerMode === 'project-create'
                ? { projectCreationMode: true, mode: 'chat', skillIds: [] }
                : { workModeId: selectedWorkModeId },
            draftModel,
          ).finally(() => {
            creatingSessionRef.current = null;
            setPreparingNewSession(false);
          });
          sessionJustCreated = true;
        }
        sessionId = await creatingSessionRef.current;
        if (sessionJustCreated) { setDraftAppIds([]); setDraftAppServiceIds([]); }
      }
      if (!sessionId) return;

      const copyFirstAttachments = sessionJustCreated && (!draftProject || newSessionAgentMode === 'remote-direct');
      if (hasFiles && (copyFirstAttachments || files.some(file => file.pendingWorkspaceCopy))) {
        // Keep completed copies in the draft if a later attachment fails.
        filesToSend = [...files];
        for (const [index, file] of files.entries()) {
          if (file.resource || (!copyFirstAttachments && !file.pendingWorkspaceCopy)) continue;
          const result = await window.agentDesktop.copyFileToWorkspace({
            sessionId,
            sourcePath: file.path,
            fileName: file.name,
          }) as { path: string } | { error: string };
          if ('path' in result) {
            filesToSend[index] = { name: file.name, path: result.path };
          } else {
            throw new Error(`附件复制失败：${file.name}。${result.error}`);
          }
        }
        if (pendingFirstMessageId) {
          const newFiles = filesToSend;
          setPendingFirstMessage(current => current?.id === pendingFirstMessageId
            ? { ...current, files: newFiles } : current);
        }
      }

      if (submitEpoch !== (queueEpochs.current.get(sessionId) ?? 0)) throw new Error('发送已停止，草稿已保留。');
      sendAttempted = true;
      await dispatchToSession(sessionId, prompt, intent, filesToSend, skills, agent?.agentType, selection, undefined, clientMessageId);
    } catch(error) {
      const current: ComposerDraft = { text: inputDraftRef.current, files: composerAttachmentsRef.current,
        choices: composerChoicesRef.current, appSelection: appSelectionDraftRef.current };
      if (activeSessionIdRef.current === sessionId && composerIsEmpty(current) &&
        (messageWorkspace === undefined || messageWorkspace === (sessionId ? activeDetailRef.current?.workspace : appDraftWorkspace))) {
        setInput(prompt); setComposerAttachments(filesToSend ?? []);
        setComposerChoices({ skills: skills ?? [], agent: agent ?? null });
        setAppSelection(selection);
        handleComposerIntentChange(intent);
      } else {
        updateQueue(sessionId || 'home', items => [...items, { id: clientMessageId, prompt, intent, files: filesToSend,
          skills, agent, agentType: agent?.agentType, appSelection: selection, workspace: messageWorkspace,
          status: 'draft', notice: sendAttempted ? '发送未确认，请先核对会话记录。' : `发送准备失败，内容已保留。${cleanIpcErrorMessage(error)}` }]);
      }
      throw error;
    } finally {
      if (pendingFirstMessageId) {
        setPendingFirstMessage(current => current?.id === pendingFirstMessageId ? null : current);
      }
    }
  }, [plainConversation, selectedWorkModeId, draftProject, homeComposerMode, appSelection, appDraftWorkspace, activeDetail?.busy, activeDetail?.workspace, activeDetail?.agentMode, activeSessionId, createAndOpenSession, dispatchToSession, draftAppIds, draftAppServiceIds, input, newSessionAgentMode, draftModel, newSessionPermissionMode, pendingSendRequests, planDecisionBusy, selectedAssistant, updateQueue, handleComposerIntentChange]);

  const handleSend = React.useCallback(async (
    files?: ComposerAttachment[],
    workspace?: string,
    skills?: Array<{ name: string; displayName?: string; source?: string }>,
    agent?: DesktopAgentDefinition,
  ) => {
    try {
      await submitPrompt(composerIntent, files, workspace, skills, agent);
    } catch (error) {
      const reason = cleanIpcErrorMessage(error);
      showPermissionNotice(`消息发送失败：${reason}`, 'error', 6000);
      pushAppNotification({
        severity: 'error',
        source: '会话',
        title: '消息发送失败',
        message: reason,
        details: getErrorMessage(error),
      });
    }
  }, [composerIntent, submitPrompt, showPermissionNotice, pushAppNotification]);

  const interactionRequests = React.useRef(new Map<string, { id: string; kind: InteractionKind; prompt: string; details?: InteractionDetails }>());
  const handleSessionInteraction = React.useCallback(async (kind: InteractionKind, prompt: string, details?: InteractionDetails) => {
    const sessionId = activeSessionId;
    if (!sessionId) throw new Error('请先打开主会话。');
    const originalInput = inputDraftRef.current;
    const usageSession = activeDetailRef.current;
    const epoch = queueEpochs.current.get(sessionId) ?? 0;
    const key = `${sessionId}:${kind}`;
    const previous = interactionRequests.current.get(key);
    const request = previous?.prompt === prompt && JSON.stringify(previous.details) === JSON.stringify(details)
      ? previous : { id: crypto.randomUUID(), kind, prompt, details };
    interactionRequests.current.set(key, request);
    const result = await window.agentDesktop.sessionInteraction({ sessionId, action: kind, id: request.id, prompt, details });
    if (result.status === 'unknown') throw new Error('上次请求状态未确认，请先核对会话记录。');
    if (kind === 'steer' && result.status === 'cancelled') throw new Error('这条补充已取消，内容已保留。');
    if (kind === 'steer' && ['not_running', 'unsupported', 'deferred'].includes(result.status)) {
      if (epoch !== (queueEpochs.current.get(sessionId) ?? 0)) throw new Error('发送已停止，内容已保留。');
      const queued: QueuedMessage = { ...details, id: request.id, prompt, intent: details?.intent || composerIntent,
        workspace: details?.workspace || activeDetail?.workspace, status: 'queued' };
      updateQueue(sessionId, items => items.some(item => item.id === request.id) ? items : [...items, queued]);
      // Only an explicit non-acceptance can use the ordinary send path. Lost
      // transport receipts remain retryable with the same ID, never auto-replayed.
      void window.agentDesktop.getSessionState({ sessionId }).then(detail => {
        if (!detail.busy && epoch === (queueEpochs.current.get(sessionId) ?? 0)) flushQueuedMessagesRef.current(sessionId);
      }).catch(() => {});
    } else if (!['accepted', 'consumed', 'running', 'completed', 'truncated', 'empty', 'tool_unavailable', 'failed', 'cancelled', 'timeout'].includes(result.status)) {
      throw new Error('消息接收状态未确认，内容已保留。');
    }
    if (interactionRequests.current.get(key) === request) interactionRequests.current.delete(key);
    if (kind === 'steer' && usageSession?.id === sessionId && ['accepted', 'consumed', 'running', 'completed'].includes(result.status)) {
      recordHomeResourceUse(usageSession, details?.skills, request.id);
    }
    if (kind === 'steer' && activeSessionIdRef.current === sessionId && inputDraftRef.current === originalInput) setInput('');
  }, [activeSessionId, composerIntent, activeDetail?.workspace, updateQueue]);


  const handleApprovePlan = React.useCallback(async (requestedAt: number) => {
    if (!activeSessionId) return;
    setPlanDecisionBusy(true);
    try {
      await window.agentDesktop.approvePlan({ sessionId: activeSessionId, requestedAt });
      const detail = await window.agentDesktop.getSession({ sessionId: activeSessionId });
      setActiveDetail(detail);
      setSummaries((prev) => upsertSummary(prev, detail));
    } finally {
      setPlanDecisionBusy(false);
    }
  }, [activeSessionId]);

  const handleRejectPlan = React.useCallback(async (requestedAt: number, feedback?: string) => {
    if (!activeSessionId) return;
    setPlanDecisionBusy(true);
    try {
      const detail = await window.agentDesktop.rejectPlan({ sessionId: activeSessionId, requestedAt, feedback });
      const nextDetail = await window.agentDesktop.getSession({ sessionId: activeSessionId });
      if (activeSessionIdRef.current === activeSessionId) setActiveDetail(nextDetail);
      setSummaries((prev) => upsertSummary(prev, detail?.summary || nextDetail));
    } finally {
      setPlanDecisionBusy(false);
    }
  }, [activeSessionId]);

  const handleSubmitQuestion = React.useCallback(async (
    request: AskUserQuestionRequest,
    answers: Record<string, string>,
    annotations?: AskUserQuestionAnnotations,
  ) => {
    await window.agentDesktop.answerQuestion({
      requestId: request.requestId,
      sessionId: request.sessionId,
      answers,
      annotations,
    });
    updateQuestionRequests((prev) => prev.filter((entry) => entry.requestId !== request.requestId));
    dismissPermissionNotice();
  }, [dismissPermissionNotice, updateQuestionRequests]);

  const handleRejectQuestion = React.useCallback(async (request: AskUserQuestionRequest, message?: string) => {
    const isToolPermission = request.input?.metadata?.source === 'session:tool-permission';
    await window.agentDesktop.rejectQuestion({
      requestId: request.requestId,
      sessionId: request.sessionId,
      message: message || (isToolPermission
        ? 'User denied tool permission'
        : 'User declined to answer questions'),
    });
    updateQuestionRequests((prev) => prev.filter((entry) => entry.requestId !== request.requestId));
    dismissPermissionNotice();
  }, [dismissPermissionNotice, updateQuestionRequests]);

  const handleStop = React.useCallback(async () => {
    if (!activeSessionId) return;
    const sessionId = activeSessionId;
    stoppingSessions.current.add(sessionId);
    queueEpochs.current.set(sessionId, (queueEpochs.current.get(sessionId) ?? 0) + 1);
    // Stop also pauses delivery. Late send responses and idle events must not
    // replay the interrupted prompt or automatically send the next message.
    const hadQueuedMessages = (queuedMessagesRef.current[sessionId] ?? []).some(item => item.status !== 'draft');
    updateQueue(sessionId, stopQueuedMessages);
    updateQuestionRequests((prev) => prev.filter((entry) => entry.sessionId !== sessionId));
    try {
      await window.agentDesktop.abort({ sessionId, terminateSession: !hadQueuedMessages });
    } finally {
      stoppingSessions.current.delete(sessionId);
      flushQueuedMessagesRef.current(sessionId);
    }
  }, [activeSessionId, updateQueue, updateQuestionRequests]);

  const handleSendQueuedNow = React.useCallback(async (targetId: string) => {
    const detail = activeDetailRef.current;
    if (!detail?.activeInputTurnId || !detail.busy || stoppingSessions.current.has(detail.id)) return;
    const sessionId = detail.id;
    const queue = queuedMessagesRef.current[sessionId] ?? [];
    if (queue.some(item => item.status === 'handed')) return;
    const end = queue.findIndex(item => item.id === targetId && (!item.status || item.status === 'queued'));
    if (end < 0) return;
    const pending = queue.slice(0, end + 1).filter(item => !item.status || item.status === 'queued');
    const ids = new Set(pending.map(item => item.id));
    const epoch = queueEpochs.current.get(sessionId) ?? 0;
    immediateQueues.current.set(sessionId, (immediateQueues.current.get(sessionId) ?? 0) + 1);
    updateQueue(sessionId, items => items.map(item => ids.has(item.id) ? { ...item, status: 'handed', notice: undefined } : item));
    try {
      if (pending.some(item => item.workspace !== undefined && item.workspace !== detail.workspace)) throw new Error('工作区已变化，请切回原工作区。');
      const items = pending.map(item => ({
        sessionId, clientMessageId: item.id, prompt: item.prompt, mode: item.intent, skills: item.skills,
        agentType: item.agentType, appContext: item.appSelection ? resourceContext(item.appSelection) : undefined,
        files: item.files?.filter(file => !file.resource).map(file => file.path),
        resources: item.files?.flatMap(file => file.resource ? [file.resource] : []), visualizationAnnotation: item.visualizationAnnotation,
      }));
      const paths = [...new Set(items.flatMap(item => item.files ?? []))];
      if (paths.length) {
        const resolved = await window.agentDesktop.preview.resolveFiles({ sessionId, paths });
        if (resolved.some(file => !('file' in file))) throw new Error('附件已失效，请重新选择。');
      }
      if (epoch !== (queueEpochs.current.get(sessionId) ?? 0)) return;
      const result = await window.agentDesktop.sendQueuedNow({ sessionId, targetId, turnId: detail.activeInputTurnId, workspace: detail.workspace, items });
      const latest = await window.agentDesktop.getSession({ sessionId });
      if (result.status === 'finished') {
        const received = new Set(latest.history.filter(event => event.type === 'user').map(event => event.clientMessageId));
        for (const item of pending) if (received.has(item.id)) recordHomeResourceUse(latest, item.skills, item.id);
      }
      updateQueue(sessionId, queue => reconcileQueuedMessages(queue, latest.history).filter(item => !result.completedCommands?.includes(item.id)).map(item =>
        item.status === 'handed' && ids.has(item.id) ? result.status === 'finished'
          ? { ...item, status: 'draft', notice: '未找到接收回执，请核对会话记录。' }
          : { ...item, status: 'queued' } : item));
    } catch (error) {
      updateQueue(sessionId, items => items.map(item => item.status === 'handed' && ids.has(item.id)
        ? { ...item, status: 'draft', notice: cleanIpcErrorMessage(error) } : item));
    } finally {
      const remaining = (immediateQueues.current.get(sessionId) ?? 1) - 1;
      if (remaining) immediateQueues.current.set(sessionId, remaining);
      else immediateQueues.current.delete(sessionId);
      if (!removedSessionIdsRef.current.has(sessionId)) {
        void window.agentDesktop.getSessionState({ sessionId }).then(current => {
          // Stop has already converted older entries to drafts. A user may
          // have queued fresh input while the interrupted IPC was settling.
          if (!current.busy) flushQueuedMessagesRef.current(sessionId);
        }).catch(() => {});
      }
    }
  }, [updateQueue]);

  const handleEditQueuedMessage = React.useCallback((id: string) => {
    const sessionId = activeSessionIdRef.current || 'home';
    const annotation = queuedMessagesRef.current[sessionId]?.find(item => item.id === id && item.visualizationAnnotation);
    if (annotation) {
      if (annotation.status === 'draft') {
        updateQueue(sessionId, items => items.map(item => item.id === id ? { ...item, status: 'queued', notice: undefined } : item));
        flushQueuedMessagesRef.current(sessionId);
      }
      return;
    }
    const result = withdrawMessage(queuedMessagesRef.current[sessionId] ?? [], id,
      { text: inputDraftRef.current, files: composerAttachmentsRef.current, choices: composerChoicesRef.current,
        appSelection: appSelectionDraftRef.current }, activeSessionIdRef.current ? activeDetailRef.current?.workspace : appDraftWorkspace);
    updateQueue(sessionId, () => result.queue);
    if (result.restored) {
      setInput(result.draft.text); setComposerAttachments(result.draft.files);
      setComposerChoices(result.draft.choices!); setAppSelection(result.draft.appSelection || null);
      handleComposerIntentChange(result.draft.intent!);
    }
  }, [updateQueue, handleComposerIntentChange, appDraftWorkspace]);

  const handleRestoreInteraction = React.useCallback((item: SessionInteraction) => {
    const sessionId = activeSessionIdRef.current;
    if (!sessionId) return;
    const queued: QueuedMessage = { ...item.details, id: item.id, prompt: item.prompt, intent: item.details?.intent || composerIntent, status: 'draft' };
    const existing = queuedMessagesRef.current[sessionId] ?? [];
    const result = withdrawMessage([...existing.filter(entry => entry.id !== item.id), queued], item.id,
      { text: inputDraftRef.current, files: composerAttachmentsRef.current, choices: composerChoicesRef.current, appSelection: appSelectionDraftRef.current },
      activeDetailRef.current?.workspace);
    updateQueue(sessionId, () => result.queue);
    if (result.restored) {
      setInput(result.draft.text); setComposerAttachments(result.draft.files);
      setComposerChoices(result.draft.choices!); setAppSelection(result.draft.appSelection || null);
      handleComposerIntentChange(result.draft.intent!);
    }
  }, [composerIntent, updateQueue, handleComposerIntentChange]);

  const handleRemoveQueuedMessage = React.useCallback(async (id: string) => {
    const sessionId = activeSessionIdRef.current || 'home';
    const item = queuedMessagesRef.current[sessionId]?.find(message => message.id === id);
    if (!item || item.status === 'handed' || item.status === 'canceling') return;
    if (item.status !== 'dispatching') {
      updateQueue(sessionId, items => items.filter(message => message.id !== id));
      return;
    }
    updateQueue(sessionId, items => items.map(message => message.id === id ? { ...message, status: 'canceling' } : message));
    try {
      // Cancel only this pending send, never the Agent's already accepted turn.
      const result = await window.agentDesktop.abort({ sessionId, clientMessageId: id });
      if (result?.canceled === false) {
        updateQueue(sessionId, items => items.map(message => message.id === id ? { ...message, status: 'draft',
          notice: '消息已被会话接收，请先核对会话记录。' } : message));
      } else {
        updateQueue(sessionId, items => items.filter(message => message.id !== id));
      }
    } catch (error) {
      updateQueue(sessionId, items => items.map(message => message.id === id ? { ...message, status: 'draft',
        notice: `取消未确认，请先核对会话记录。${cleanIpcErrorMessage(error)}` } : message));
    }
  }, [updateQueue]);

  const handlePickWorkspace = React.useCallback(async () => {
    if (!activeSessionId) return;
    const dir = await window.agentDesktop.pickDirectory();
    if (!dir) return;
    const detail = await window.agentDesktop.setSessionWorkspace({ sessionId: activeSessionId, workspace: dir });
    if (activeSessionIdRef.current !== detail.id) return;
    activeDetailRef.current = detail;
    setActiveDetail(detail);
    setSummaries((prev) => prev.map((entry) => (entry.id === detail.id ? detail : entry)));
    clearSessionWorkspaceState();
  }, [activeSessionId, clearSessionWorkspaceState]);

  const handleRefreshWorkspace = React.useCallback(async () => {
    await refreshWorkspaceSnapshot();
  }, [refreshWorkspaceSnapshot]);

  const handleOpenWorkspace = React.useCallback(async () => {
    if (!activeSessionId) return;
    try { await window.agentDesktop.openWorkspace({ sessionId: activeSessionId }); }
    catch (error) { showPermissionNotice(error instanceof Error ? error.message : String(error), 'error', 6000); }
  }, [activeSessionId, showPermissionNotice]);

  const handleToggleFolder = React.useCallback(async (path: string) => {
    const detail = activeDetailRef.current;
    if (!detail || detail.id !== activeSessionIdRef.current) return;
    const next = new Set(expandedDirsRef.current);
    if (next.has(path)) {
      next.delete(path);
      expandedDirsRef.current = next;
      setExpandedDirs(next);
      return;
    }
    next.add(path);
    expandedDirsRef.current = next;
    setExpandedDirs(next);
    try {
      await workspaceDirectoryLoader.load({ sessionId: detail.id, workspace: detail.workspace }, path);
    } catch {
      if (activeSessionIdRef.current !== detail.id || activeDetailRef.current?.workspace !== detail.workspace) return;
      setExpandedDirs((prev) => {
        const rolled = new Set(prev);
        rolled.delete(path);
        expandedDirsRef.current = rolled;
        return rolled;
      });
    }
  }, [workspaceDirectoryLoader]);

  const handleSelectFile = React.useCallback(async (path: string) => {
    if (!activeSessionId) return;
    const existing = previewTabsRef.current.find((entry) => entry.path === path);
    if (existing) {
      openPreviewWindow(existing);
      return;
    }
    const data = await window.agentDesktop.readWorkspaceFile({
      sessionId: activeSessionId,
      filePath: path,
    });
    openPreviewWindow(data);
  }, [activeSessionId, openPreviewWindow]);

  const handleLaunchApp = React.useCallback(async (name: string, options?: { settings?: boolean; route?: string }) => {
    if (!confirmAppViewLeave()) return;
    try {
      const app = apps.find(item => item.name === name);
      if (!app) throw new Error('App 未安装');
      const entry = getAppPrimaryEntry(app);
      if (!options?.settings || !options.route || isAppSharedSettingsRoute(options.route) || entry?.location === 'info') {
        if (['common', 'skills', 'experts', 'apps', 'connectors'].includes(activeView)) appDetailsReturnView.current = activeView;
        setAppInfoName(name);
        setAppInfoSettings(Boolean(options?.settings));
        setActiveView('app-info');
        return;
      }
      const setting = getAppSettingsEntries([app]).find(item => options.route ? item.route === options.route : entry?.location !== 'settings' || item.id === entry.settingsId);
      if (!setting) throw new Error('App 未声明设置页');
      if (setting.unavailableReason) throw new Error(setting.unavailableReason);
      if (app.navigation?.location === 'settings') {
        setSettingsInitialAppId(setting.id);
        setActiveView('settings');
      } else {
        setEmbeddedAppName(name);
        setEmbeddedAppRoute(setting.route);
        setActiveView('embedded-app');
      }
    } catch (error: any) {
      showPermissionNotice(`App 打开失败：${cleanIpcErrorMessage(error?.message || String(error))}`, 'error', 6000);
    }
  }, [apps, activeView, showPermissionNotice]);

  const handleOpenEmbeddedApp = React.useCallback((name: string, route = '') => {
    if (!confirmAppViewLeave()) return;
    if (isAppSharedSettingsRoute(route)) {
      setAppInfoName(name);
      setAppInfoSettings(true);
      setActiveView('app-info');
      return;
    }
    setEmbeddedAppName(name);
    setEmbeddedAppRoute(route);
    setActiveView('embedded-app');
  }, []);

  const navigationEntry = React.useMemo<NavigationEntry>(() => ({
    view: activeView,
    ...(activeView === 'chat' ? { sessionId: activeSessionId } : {}),
    ...(activeView === 'browser' ? { sessionId: browserSessionId } : {}),
    ...(activeView === 'projects' ? { projectId: activeProjectId } : {}),
    ...(activeView === 'embedded-app' ? { appName: embeddedAppName, appRoute: embeddedAppRoute } : {}),
    ...(activeView === 'app-info' ? { appName: appInfoName, ...(appInfoSettings ? { appRoute: '#/settings' } : {}) } : {}),
    ...(activeView === 'settings' ? { settingsSection: settingsInitialSection, settingsAppId: settingsInitialAppId } : {}),
  }), [activeView, activeSessionId, browserSessionId, activeProjectId, embeddedAppName, embeddedAppRoute, appInfoName, appInfoSettings, settingsInitialSection, settingsInitialAppId]);
  const navigationHistory = useNavigationHistory(navigationEntry, async (entry, signal) => {
    if (!confirmAppViewLeave()) return false;
    if (entry.view === 'chat') {
      setToolFocusTarget(null);
      setMessageFocusTarget(null);
      if (!entry.sessionId) return navigateToHome();
      return openSession(entry.sessionId, signal);
    }
    if (entry.view === 'app-info') {
      if (!apps.some(app => app.name === entry.appName)) {
        showPermissionNotice('该应用已卸载。', 'error', 5000);
        return false;
      }
      setAppInfoName(entry.appName!);
      setAppInfoSettings(entry.appRoute === '#/settings');
      setActiveView('app-info');
      return true;
    }
    if (entry.view === 'embedded-app') {
      const app = apps.find(app => app.name === entry.appName);
      if (!app || appPageUnavailableReason(app)) {
        showPermissionNotice('该应用当前不可用。', 'error', 5000);
        return false;
      }
      handleOpenEmbeddedApp(entry.appName!, entry.appRoute);
      return true;
    }
    if (entry.view === 'browser') setBrowserSessionId(entry.sessionId || null);
    if (entry.view === 'projects') setActiveProjectId(entry.projectId || null);
    if (entry.view === 'settings') {
      setSettingsInitialSection(entry.settingsSection || 'basic-info');
      setSettingsInitialAppId(entry.settingsAppId || null);
    }
    setActiveView(entry.view);
    return true;
  });

  React.useEffect(() => {
    const openRoute = (event: Event) => {
      const detail = (event as CustomEvent<{ appName: string; route: string; sessionId?: string; handled: boolean }>).detail;
      if (!detail || (detail.sessionId && detail.sessionId !== activeDetail?.id)) return;
      const name = detail.appName || (activeDetail?.appIds?.includes('moss.takt') ? 'moss.takt' : '');
      const app = apps.find(item => item.id === name || item.name === name);
      if (!app?.hasUi || appPageUnavailableReason(app)) return;
      handleOpenEmbeddedApp(app.name, detail.route);
      detail.handled = true;
    };
    window.addEventListener('moss:open-app-route', openRoute);
    return () => window.removeEventListener('moss:open-app-route', openRoute);
  }, [activeDetail, apps, handleOpenEmbeddedApp]);

  const handleSelectAssistant = React.useCallback((assistant: InstalledAssistant) => {
    setSelectedAssistant(assistant);
  }, []);

  const handleClearAssistant = React.useCallback(() => {
    setSelectedAssistant(null);
  }, []);

  const selectedToolServiceIds = activeSessionId ? (activeDetail?.appServiceIds || []) : draftAppServiceIds;
  const selectedToolAppIds = activeSessionId ? (activeDetail?.appIds || []) : draftAppIds;
  const enqueueAppSelection = React.useCallback((operation: () => Promise<unknown>) => {
    setAppSelectionPending(true);
    const task = appSelectionQueue.current.catch(() => {}).then(operation);
    appSelectionQueue.current = task;
    void task.catch(error => showPermissionNotice(cleanIpcErrorMessage(String(error.message || error)), 'error', 6000))
      .finally(() => { if (appSelectionQueue.current === task) setAppSelectionPending(false); });
  }, [showPermissionNotice]);

  const applyAppSessionDetail = React.useCallback((detail: SessionDetail) => {
    if (activeSessionIdRef.current === detail.id) {
      setActiveDetail(detail); activeDetailRef.current = detail;
    }
    setSummaries(previous => upsertSummary(previous, detail));
  }, []);

  const handleToggleToolApp = React.useCallback((id: string) => {
    const sessionId = activeSessionIdRef.current;
    if (!sessionId) {
      const app = selectableApps.find(item => toolAppId(item) === id);
      if (!draftAppIds.includes(id) && (!app || !canSelectToolApp(app))) {
        showPermissionNotice('此 App 暂未提供可用工具，请检查启用状态、授权或服务配置', 'error', 6000);
        return;
      }
      setDraftAppIds(ids => ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id]);
      return;
    }
    enqueueAppSelection(async () => {
      const result = await window.agentDesktop.setSessionApps({ sessionId, toggleAppId: id });
      if (!result.success || !result.data) throw new Error(result.error || 'App 更新失败');
      applyAppSessionDetail(result.data);
    });
  }, [selectableApps, draftAppIds, showPermissionNotice, enqueueAppSelection, applyAppSessionDetail]);

  const handleToolServices = React.useCallback((appId: string, ids: string[], toggleId?: string) => {
    const sessionId = activeSessionIdRef.current;
    if (!sessionId) {
      const app = apps.find(item => toolAppId(item) === appId);
      const available = app ? getAppToolServices(app).filter(service => service.available).map(service => service.id) : [];
      const requested = toggleId ? [toggleId] : ids;
      if (requested.some(id => !available.includes(id) && !draftAppServiceIds.includes(id))) {
        showPermissionNotice('此子服务暂不可用，请检查启用状态、授权或服务配置', 'error', 6000); return;
      }
      setDraftAppServiceIds(previous => toggleId
        ? previous.includes(toggleId) ? previous.filter(id => id !== toggleId) : [...previous, toggleId]
        : [...previous.filter(id => parseAppServiceKey(id)?.appId !== appId), ...ids]);
      return;
    }
    enqueueAppSelection(async () => {
      const result = await window.agentDesktop.setSessionApps(toggleId ? { sessionId, toggleServiceId: toggleId } : { sessionId, serviceAppId: appId, appServiceIds: ids });
      if (!result.success || !result.data) throw new Error(result.error || '子服务更新失败');
      applyAppSessionDetail(result.data);
    });
  }, [apps, draftAppServiceIds, showPermissionNotice, enqueueAppSelection, applyAppSessionDetail]);

  const addAppResourceOwner = React.useCallback(async (sessionId: string | undefined, providerId: string) => {
    const { appId, data } = await window.agentDesktop.selectAppResource({ sessionId, providerId });
    if (data) applyAppSessionDetail(data);
    if (!sessionId) {
      const app = apps.find(item => toolAppId(item) === appId);
      if (app?.toolSelection === 'services') setDraftAppServiceIds(previous => [...new Set([...previous, ...getAppToolServices(app).filter(service => service.available).map(service => service.id)])]);
      else setDraftAppIds(previous => [...new Set([...previous, appId])]);
    }
    return appId;
  }, [apps, applyAppSessionDetail]);

  const handleSelectAppResource = React.useCallback((resource: AppComposerResource | null) => {
    if (!resource) { setAppSelection(null); return; }
    const sessionId = activeSessionIdRef.current || undefined;
    enqueueAppSelection(async () => {
      const appId = await addAppResourceOwner(sessionId, resource.providerId);
      if ((activeSessionIdRef.current || undefined) === sessionId) setAppSelection({ ...resource, appId });
    });
  }, [enqueueAppSelection, addAppResourceOwner]);

  React.useEffect(() => window.agentDesktop.onAppOpenSession(({ sessionId, toolUseId }) => {
    void openSession(sessionId).then(opened => {
      if (!opened) return;
      toolFocusRequestIdRef.current += 1;
      setToolFocusTarget(toolUseId ? { sessionId, toolUseId, requestId: toolFocusRequestIdRef.current } : null);
    }).catch(error => showPermissionNotice(String(error.message || error), 'error', 6000));
  }), [openSession, showPermissionNotice]);

  React.useEffect(() => window.agentDesktop.onAppComposerBound?.(({ sessionId, context }) => {
    const selection = { ...context, appId: context.providerId.split('/')[0], title: 'App 项目' };
    composerDraftsRef.current[sessionId] = { ...(composerDraftsRef.current[sessionId] || { text: '', files: [] }), appSelection: selection };
    if (activeSessionIdRef.current === sessionId) setAppSelection(selection);
  }), []);

  React.useEffect(() => window.agentDesktop.onAppPrepareComposer(payload => { enqueueAppSelection(async () => {
    const appId = await addAppResourceOwner(payload.sessionId, payload.context.providerId);
    const selection = { ...payload.context, appId, title:payload.title, route:payload.route, workspace:payload.workspace };
    composerDraftsRef.current[draftSessionKeyRef.current] = { text:inputDraftRef.current, files:composerAttachmentsRef.current, appSelection:appSelectionDraftRef.current, choices:composerChoicesRef.current };
    if (payload.sessionId) {
      const previous = composerDraftsRef.current[payload.sessionId];
      composerDraftsRef.current[payload.sessionId] = { ...previous, text: previous?.text || payload.prompt, files: previous?.files || [], appSelection: selection };
      if (!await openSession(payload.sessionId)) return;
      setAppSelection(selection);
      setInput(previous?.text || payload.prompt);
      return;
    }
    composerDraftsRef.current.home = { text:payload.prompt, files:[], appSelection:selection };
    draftSessionKeyRef.current = 'home'; setHydratedComposerKey('home');
    if (!navigateToHome({ preserveIntent: true, preserveAgentMode: true })) return;
    setComposerAttachments([]);
    setSelectedAssistant(null);
    setHomeWorkspaceChoice(payload.workspace ?? null);
    setAppSelection(selection);
    setInput(payload.prompt);
  }); }), [navigateToHome, openSession, enqueueAppSelection, addAppResourceOwner]);

  const handleIterateExistingApp = React.useCallback(async (name: string) => {
    try { await window.agentDesktop.prepareAppAuthoring(name); }
    catch (error) { showPermissionNotice(cleanIpcErrorMessage(String(error)), 'error', 6000); }
  }, [showPermissionNotice]);

  const handleDeleteApp = React.useCallback(async (name: string, options: { deleteData?: boolean; deleteCredentials?: boolean } = {}) => {
    const app = apps.find(item => item.name === name);
    const result = await window.agentDesktop.deleteApp({ name, ...options });
    if (!result?.ok) throw new Error(`App 卸载失败：${cleanIpcErrorMessage(result?.error || '未知错误')}`);
    if (getAppKind(app) === 'tool') {
      setConnectorTab('installed');
      setActiveView('connectors');
    } else {
      setAppHubTab('installed');
      setActiveView('apps');
    }
    await refreshApps();
  }, [apps, refreshApps, setActiveView]);

  const handleRollbackApp = React.useCallback(async (name: string, versionId: string) => {
    const result = await window.agentDesktop.rollbackApp({ name, versionId });
    if (!result?.ok) throw new Error(`App 回滚失败：${cleanIpcErrorMessage(result?.error || '未知错误')}`);
    await refreshApps();
  }, [refreshApps]);

  const autoSaveSettings = React.useCallback(async (key: keyof DesktopSettings, value: any) => {
    try {
      const payload = { [key]: value };
      const saved = await window.agentDesktop.updateSettings(payload);
      applyDesktopSettings(saved);
    } catch (error: any) {
      setSettingsNotice(error?.message || String(error));
    }
  }, [applyDesktopSettings]);

  const serverAuthentication = useServerAuthentication(next => {
    applyDesktopSettings(next);
    setServerAccount(next.enterpriseAccountUserName || next.enterpriseAccountUserEmail
      ? { userName: next.enterpriseAccountUserName || '', userEmail: next.enterpriseAccountUserEmail || '' } : null);
  });
  const serverAuthState = serverLogoutState === 'loading' ? 'loading' : serverAuthentication.state;
  const serverAuthError = serverLogoutError || serverAuthentication.error;
  const handleServerLogin = async () => {
    const serverUrl = desktopSettings?.enterpriseAccountServerUrl?.trim() || '';
    setServerLogoutError('');
    serverAuthentication.open(serverUrl);
  };

  const handleServerLogout = React.useCallback(async () => {
    if (serverAuthState === 'loading') return;
    setServerLogoutState('loading');
    setServerLogoutError('');
    try {
      const next = await window.agentDesktop.updateSettings({
        enterpriseAccountAccessToken: '',
        enterpriseAccountUserName: '',
        enterpriseAccountUserEmail: '',
        enterpriseAccountUserPassword: '',
      });
      applyDesktopSettings(next);
      setServerAccount(null);
      setServerLogoutState('idle');
    } catch (error) {
      setServerLogoutState('idle');
      const message = `退出 Moss Server 失败：${cleanIpcErrorMessage(error)}`;
      setServerLogoutError(message);
      showPermissionNotice(message, 'error', 0);
    }
  }, [applyDesktopSettings, serverAuthState, showPermissionNotice]);

  React.useEffect(() => {
    if (!desktopSettings || localStorage.getItem('ui.buddyVisibilityMigrated.v1')) return;
    const old = localStorage.getItem('ui.buddyEnabled');
    if (old === null) { localStorage.setItem('ui.buddyVisibilityMigrated.v1', 'done'); return; }
    void window.agentDesktop.updateSettings({ appWidgets: { enabled: old !== 'false' } }).then(saved => {
      applyDesktopSettings(saved); localStorage.setItem('ui.buddyVisibilityMigrated.v1', 'done');
    }).catch(error => setSettingsNotice(error.message));
  }, [Boolean(desktopSettings), applyDesktopSettings]);

  const autoSaveImageSettings = React.useCallback(async (image: DesktopSettings['image']) => {
    try {
      const saved = await window.agentDesktop.updateSettings({ image });
      applyDesktopSettings(saved);
    } catch (error: any) {
      setSettingsNotice(error?.message || String(error));
    }
  }, [applyDesktopSettings]);

  const saveAppearance = React.useCallback((patch: Partial<DesktopSettings['appearance']>) => {
    const next = { ...appearanceRef.current, ...patch };
    const requestId = appearanceSaveRequestRef.current + 1;
    appearanceSaveRequestRef.current = requestId;
    applyAppearanceOptimistically(next);
    void window.agentDesktop.updateSettings({ appearance: next }).then((saved) => {
      if (requestId !== appearanceSaveRequestRef.current) {
        committedAppearanceRef.current = saved.appearance;
        return;
      }
      applyDesktopSettings(saved);
    }).catch((error: any) => {
      if (requestId !== appearanceSaveRequestRef.current) return;
      applyAppearanceOptimistically(committedAppearanceRef.current);
      setSettingsNotice(error?.message || String(error));
    });
  }, [applyAppearanceOptimistically, applyDesktopSettings]);

  const handleThemeModeChange = React.useCallback((mode: ThemeMode) => {
    saveAppearance({ themeMode: mode });
  }, [saveAppearance]);

  const handleCssThemeChange = React.useCallback((id: string) => {
    saveAppearance({ cssThemeId: id as DesktopSettings['appearance']['cssThemeId'] });
  }, [saveAppearance]);

  const previewAppearance = React.useCallback((patch: Partial<DesktopSettings['appearance']>) => {
    applyAppearanceOptimistically({ ...appearanceRef.current, ...patch });
  }, [applyAppearanceOptimistically]);

  const handleNewSessionModeChange = React.useCallback(async (mode: 'local' | 'remote-direct') => {
    setNewSessionAgentMode(mode);
    await refreshAssistants(mode);
  }, [refreshAssistants]);

  const webAccountMenu = window.mossWeb && <WebSessionControls serverAccount={enterpriseSignedIn ? serverAccount : null}
    busy={serverAuthState === 'loading'} onLoginServer={handleServerLogin} onLogoutServer={handleServerLogout} />;
  const renderSettingsView = () => (
    <SettingsView
      serverAuthentication={serverAuthentication}
      hostAccount={hostSignedIn ? serverAccount : null}
      apps={apps}
      settingsDraft={settingsDraft}
      setSettingsDraft={setSettingsDraft}
      settingsNotice={settingsNotice}
      autoSaveSettings={autoSaveSettings}
      autoSaveImageSettings={autoSaveImageSettings}
      themeMode={themeMode}
      setThemeMode={handleThemeModeChange}
      cssThemeId={cssThemeId}
      setCssThemeId={handleCssThemeChange}
      onToolDisplayModeChange={(mode) => {
        saveAppearance({ toolDisplayMode: mode });
      }}
      onAppearancePreview={previewAppearance}
      onAppearanceCommit={saveAppearance}
      workspace={activeDetail && activeDetail.agentMode !== 'remote-direct'
        ? activeDetail.workspace
        : undefined}
      initialSection={settingsInitialSection}
      initialAppSettingId={settingsInitialAppId}
      onOpenAppManagement={name => { void handleLaunchApp(name); }}
    />
  );

  const activePresentationResource = presentation.snapshot?.resources.find(resource => resource.id === presentation.snapshot?.state.activeId);
  const pluginsAvailable = hasSessionPlugins(activeDetail, apps);
  const pluginsActive = presentation.snapshot?.state.activeId === 'plugins';
  const toolSession = activeDetail?.id === activeSessionId ? activeDetail : null;
  const taskCount = toolSession?.tasks?.length ?? 0;
  const activeResourceId = presentation.snapshot?.state.activeId;
  const pageId = activeResourceId?.startsWith('page:') ? activeResourceId.slice(5) : undefined;
  const browserSelected = Boolean(pageId) || activeResourceId === 'browser' || (activePresentationResource?.source.type === 'browser-tab'
    && activePresentationResource.availability !== 'expired' && activePresentationResource.availability !== 'unavailable');
  const browserState = useBrowserPages(activeSessionId || undefined);
  const pageKeys = presentation.snapshot?.state.openedIds.filter(id => id.startsWith('page:')) || [];
  const browserPages = (browserState?.tabs || []).filter(tab =>
    tab.url !== 'about:blank' || tab.isNativeBlank || pageKeys.includes('page:' + tab.id)
  ).map(tab => ({ id: 'page:' + tab.id, title: tab.title && tab.title !== 'about:blank' ? tab.title : tab.url !== 'about:blank' ? tab.url : '新标签页', isBlank: tab.url === 'about:blank' }));
  if (window.mossWeb && !window.mossWeb.capabilities?.features.nativeBrowser) {
    for (const key of pageKeys) browserPages.push({ id: key, title: '新标签页', isBlank: false });
  }
  const showPage = (id: string) => {
    sessionPanel.selectTab('presentation');
    presentation.action({ type: 'select', id });
  };
  const currentTool = auxiliary.current ?? (rightCollapsed ? null : browserSelected ? 'browser'
    : pluginsActive ? 'plugins' : activeResourceId === 'workspace' ? 'workspace' : 'results');
  const chooseTool = (id: SessionTool | 'settings' | 'build') => {
    if (currentTool === id && !sessionPanel.presentationHidden && (id !== 'results' || activeResourceId === 'results')) {
      toggleSidebar('right');
      return;
    }
    if (id === 'workspace' || id === 'plugins' || id === 'results' || id === 'browser') {
      if (presentation.snapshot?.state.dirty && activeResourceId !== id) {
        showPermissionNotice('请先保存或关闭正在编辑的文件。', 'error', 4000);
        return;
      }
      if (id === 'browser' && rightCollapsed && layout.rightWidth === DEFAULT_LAYOUT.rightWidth) {
        updateSessionPanelLayout({ rightWidth: 440 });
      }
      if (id === 'browser') {
        const recent = browserPages.find(page => page.id === 'page:' + browserState?.activeTabId) || browserPages.at(-1);
        if (recent) showPage(recent.id);
        else if (window.mossWeb && !window.mossWeb.capabilities?.features.nativeBrowser) showPage('page:' + crypto.randomUUID());
        else if (activeSessionId) void window.agentDesktop.browser.getState({ sessionId: activeSessionId }).then(state => {
          if (state.activeTabId) showPage('page:' + state.activeTabId);
        }).catch(error => showPermissionNotice(String(error), 'error', 4000));
      } else presentation.action({ type: 'select', id });
    } else if (auxiliary.current !== id) {
      presentation.action({ type: 'select', id });
    }
    sessionPanel.selectTab('presentation');
  };
  React.useEffect(() => {
    if (!toolSession) return;
    if ((auxiliary.current === 'tasks' && !taskCount)
      || (auxiliary.current === 'ask' && (plainConversation || toolSession.isSubAgent || toolSession.agentMode === 'remote-direct'))) {
      presentation.action({ type: 'dismiss', id: auxiliary.current });
    }
  }, [toolSession, taskCount, auxiliary.current, presentation.action, plainConversation]);
  React.useEffect(() => {
    if (pluginsActive && !pluginsAvailable) void presentation.action({ type: 'select', id: 'workspace' });
  }, [pluginsActive, pluginsAvailable, presentation.action]);
  const combined = !mobile && sessionPanel.tabbed && !layout.rightExpanded;
  const contentTabs = !mobile && !rightCollapsed && activeSessionId ? <ContentTabs
    snapshot={presentation.snapshot}
    browserPages={browserPages}
    conversation={combined ? { active: sessionPanel.activeTab === 'conversation', show: () => sessionPanel.selectTab('conversation') } : undefined}
    expanded={layout.rightExpanded}
    toggleSize={() => {
      sessionPanel.selectTab('presentation');
      updateSessionPanelLayout({ rightExpanded: !layout.rightExpanded });
    }}
    select={id => {
      sessionPanel.selectTab('presentation');
      presentation.action({ type: 'select', id });
    }}
    close={id => {
      if (id.startsWith('page:') && (!window.mossWeb || window.mossWeb.capabilities?.features.nativeBrowser)) {
        void window.agentDesktop.browser.closeTab({ sessionId: activeSessionId, tabId: id.slice(5) }).catch(error => showPermissionNotice(String(error), 'error', 4000));
      }
      presentation.action({ type: 'dismiss', id });
    }}
  /> : undefined;
  const sessionPanelTabs = combined ? contentTabs : undefined;
  const mobileViewTitles: Record<MainView, string> = {
    world: 'Moss 世界',
    chat: '新会话', projects: '项目', common: '插件', settings: '设置', about: '关于',
    skills: '技能', experts: '专家', connectors: '连接器', apps: 'App', 'enterprise-apps': '企业 App',
    overview: '概览', drafts: '待处理', cron: '定时任务', mail: '协作邮箱', pending: '待处理',
    'embedded-app': apps.find(app => app.name === embeddedAppName)?.displayName || 'App',
    'app-info': 'App 详情', browser: '浏览器',
  };
  const showMobileChat = mobile && !showMobileSessions && activeView === 'chat' && Boolean(activeSessionId);
  React.useEffect(() => {
    if (!mobile) return;
    const onPopState = (event: PopStateEvent) => {
      if (event.state?.mossMobileDetail) {
        selectSessionTab(event.state.mossMobileWorkspace === activeSessionId && activeSessionId ? 'presentation' : 'conversation');
        showMobileDetail();
        return;
      }
      if (!confirmAppViewLeave()) {
        showMobileDetail();
        return;
      }
      openSessionRequestIdRef.current++;
      setOpeningSessionId(null);
      setShowMobileSessions(true);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [activeSessionId, mobile, selectSessionTab, showMobileDetail]);
  React.useLayoutEffect(() => {
    if (showMobileChat && sessionPanel.conversationHidden && history.state?.mossMobileDetail && !history.state.mossMobileWorkspace) {
      history.pushState({ ...history.state, mossMobileWorkspace: activeSessionId }, '', location.href);
    }
  }, [activeSessionId, showMobileChat, sessionPanel.conversationHidden]);
  const returnToMobileChat = () => {
    if (history.state?.mossMobileWorkspace) history.back();
    else selectSessionTab('conversation');
  };
  const openMobileWorkspace = () => {
    presentation.action({ type: 'select', id: 'workspace' });
    setWorkspaceOpenSignal(value => value + 1);
    selectSessionTab('presentation');
  };
  const swipeStart = React.useRef<{ x: number; y: number } | null>(null);
  const startMobileSwipe = (event: React.TouchEvent<HTMLDivElement>) => {
    swipeStart.current = null;
    if (event.touches.length !== 1 || !(event.target instanceof Element) ||
      event.target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"], iframe')) return;
    for (let el: Element | null = event.target; el && el !== event.currentTarget; el = el.parentElement) {
      if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return;
    }
    const touch = event.touches[0];
    swipeStart.current = { x: touch.clientX, y: touch.clientY };
  };
  const endMobileSwipe = (event: React.TouchEvent) => {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start || event.touches.length || window.getSelection()?.toString()) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - start.x;
    if (Math.abs(dx) < 65 || Math.abs(dx) < 2 * Math.abs(touch.clientY - start.y)) return;
    if (sessionPanel.conversationHidden) {
      if (dx > 0) returnToMobileChat();
    } else if (dx < 0) {
      openMobileWorkspace();
    } else {
      backToMobileSessions();
    }
  };
  const backToMobileSessions = () => {
    if (history.state?.mossMobileDetail) history.back();
    else if (confirmAppViewLeave()) setShowMobileSessions(true);
  };

  const messageApp = webToolbar && embeddedAppName
    ? apps.find(app => app.name === embeddedAppName && (app.id || app.name) === 'moss.openim' && app.navigation?.location !== 'details')
    : undefined;
  // Older OpenIM packages rely on the Host to show their workspace title.
  const messageHeader = !messageApp ? undefined
    : satisfies(messageApp.currentVersion || messageApp.currentVersionId, '>=0.2.21-rc.1', { includePrerelease: true }) ? 'app-title' : 'title-only';
  const inSession = activeView === 'chat' && Boolean(activeSessionId);
  React.useEffect(() => { if (inSession) setGlobalBrowserOpen(false); }, [inSession]);

  const renderNotificationCenter = (inline: boolean) => (
    <NotificationCenter
      placement={inline ? 'inline' : mobile ? 'mobile' : webToolbar ? 'sidebar' : 'window'}
      notifications={appNotifications}
      onMarkRead={(id) => {
        void window.agentDesktop.notifications.markRead(id);
      }}
      onMarkAllRead={() => {
        void window.agentDesktop.notifications.markAllRead();
      }}
      onRemove={(id) => {
        void window.agentDesktop.notifications.remove(id);
      }}
      onClear={() => {
        void window.agentDesktop.notifications.clear()
          .then(() => { saveAppNotifications([], window.localStorage); })
          .catch(() => {});
      }}
      onResolveDecision={async (decisionId, allowed, choice) => {
        if (window.mossWeb?.capabilities?.features.confirmations) {
          const pending = await window.agentDesktop.confirmations.list();
          if (pending.requests.some(item => item.id === decisionId)) {
            window.dispatchEvent(new CustomEvent('moss:show-confirmation', { detail: decisionId }));
            return;
          }
        }
        await window.agentDesktop.decisions.respond({ decisionId, allowed, choice });
      }}
    />
  );

  const projectCreationSelectedAssistant = installedAssistants.find(assistant => assistant.name === projectCreationExpertIds[0]) || null;
  const projectCreationSelectedSkills = projectCreationSkills.filter(skill => projectCreationSkillIds.includes(skill.name));
  const projectCreationResourceSelection = (
    <AppToolSelectionContext.Provider value={{
      apps,
      selectedIds: projectCreationAppIds,
      selectedServiceIds: projectCreationAppServiceIds,
      enabled: true,
      pending: creatingProjectSession,
      nextTurn: false,
      toggle: id => setProjectCreationAppIds(previous => previous.includes(id) ? previous.filter(value => value !== id) : [...previous, id]),
      toggleService: id => setProjectCreationAppServiceIds(previous => previous.includes(id) ? previous.filter(value => value !== id) : [...previous, id]),
      setServices: (appId, ids) => setProjectCreationAppServiceIds(previous => [
        ...previous.filter(value => parseAppServiceKey(value)?.appId !== appId), ...ids,
      ]),
      openManager: () => setActiveView('apps'),
      openConnectorManager: () => setActiveView('connectors'),
    }}>
      <ComposerResourceSelectionArea
        assistants={installedAssistants}
        selectedAssistant={projectCreationSelectedAssistant}
        onSelectAssistant={assistant => setProjectCreationExpertIds([assistant.name])}
        onClearAssistant={() => setProjectCreationExpertIds([])}
        onOpenExpertHub={() => setActiveView('experts')}
        skills={projectCreationSkills}
        selectedSkills={projectCreationSelectedSkills}
        onToggleSkill={skill => setProjectCreationSkillIds(previous => previous.includes(skill.name)
          ? previous.filter(value => value !== skill.name)
          : [...previous, skill.name])}
        onOpenSkillHub={() => setActiveView('skills')}
        triggerVisible
      />
    </AppToolSelectionContext.Provider>
  );

  return (
    <AppToolSelectionContext.Provider value={{ apps: (activeSessionId ? activeDetail?.agentMode === 'remote-direct' : newSessionAgentMode === 'remote-direct') ? apps.filter(app => app.connectorApp) : selectableApps, refresh: refreshServerApps, selectedIds: selectedToolAppIds, selectedServiceIds: selectedToolServiceIds, toggleService: id => handleToolServices(parseAppServiceKey(id)?.appId || '', [], id), setServices: handleToolServices, enabled: true, pending: appSelectionPending, nextTurn: Boolean(activeDetail?.appToolsPending), toggle: handleToggleToolApp, openManager: () => setActiveView('apps'), openConnectorManager: () => setActiveView('connectors') }}>
    <InstalledAppsContext.Provider value={apps}>
    <AppComposerContext.Provider value={{ selection: appSelection, select: handleSelectAppResource, submitVisualizationAnnotation: async (sessionId, input) => {
      if (sessionId !== activeSessionIdRef.current || activeDetailRef.current?.agentMode === 'remote-direct' || activeDetailRef.current?.isSubAgent) throw new Error('请在原本地主会话提交标注');
      const annotation = normalizeVisualizationAnnotation(input);
      const queued: QueuedMessage = { id: annotation.id, prompt: '1 处标注', intent: 'chat', visualizationAnnotation: annotation,
        workspace: activeDetailRef.current?.workspace, status: 'queued' };
      updateQueue(sessionId, items => items.some(item => item.id === annotation.id) ? items : [...items, queued]);
      setActiveView('chat');
      if (!activeDetailRef.current?.busy) flushQueuedMessagesRef.current(sessionId);
    } }}>
    <UserAvatarContext.Provider value={desktopSettings?.userAvatar ?? ''}>
    <ToolDisplaySettingsProvider
      toolDisplayMode={globalToolDisplayMode}
    >
    <div
      ref={mobileShell}
      className={`${themeMode === 'dark' ? 'dark' : ''} relative flex h-screen w-full flex-col overflow-hidden app-shell`}
      style={getChatAppearanceStyle(desktopSettings?.appearance)}
    >
      <HostConfirmations />
      <ServerLoginDialog authentication={serverAuthentication} />
      <WebAuthorizations />
      <WebAppPreviews />
      <WebInteractions />
      {hydratedComposerKey === (activeSessionId || 'home') && <WebComposerDraft key={activeSessionId || 'home'} session={activeSessionId || 'home'}
        value={{ text: input, files: composerAttachments, appSelection, choices: composerChoices, intent: composerIntent,
          workspace: activeSessionId ? activeDetail?.workspace : appDraftWorkspace, queued: queuedMessages[activeSessionId || 'home'] }}
        restore={draft => {
          const workspace = activeSessionId ? activeDetail?.workspace : appDraftWorkspace;
          if ((activeSessionId || homeWorkspaceChoice !== undefined) && draft.workspace !== undefined && draft.workspace !== workspace) {
            updateQueue(activeSessionId || 'home', items => [...items, ...recoverQueuedMessages(draft.queued),
              ...(composerIsEmpty(draft) ? [] : [{ ...messageFromDraft(draft, crypto.randomUUID()), notice: '工作区已变化，请切回原工作区后编辑。' }])]);
            return;
          }
          setInput(draft.text); setComposerAttachments(draft.files); setAppSelection(draft.appSelection || null);
          setComposerChoices(draft.choices ?? { skills: [], agent: null });
          if (!activeSessionId && homeWorkspaceChoice === undefined) setHomeWorkspaceChoice(draft.workspace);
          if (draft.intent) handleComposerIntentChange(draft.intent);
          if (draft.queued?.length) updateQueue(activeSessionId || 'home', items => {
            const ids = new Set(items.map(item => item.id));
            return [...items, ...recoverQueuedMessages(draft.queued).filter(item => !ids.has(item.id))];
          });
        }} />}
      <SessionToolsContext.Provider value={{
        ...toolPreferences, browserPages, showPage, tasks: taskCount, results: countResults(presentation.snapshot),
        seen: auxiliary.seen,
        taskVersion: JSON.stringify(toolSession?.tasks?.map(task => [task.id, task.status, task.subject]) ?? []),
        resultVersion: JSON.stringify(presentation.snapshot?.resources.filter(item => item.kind !== 'collection'
          && item.source.type !== 'browser-tab' && item.isResult !== false).map(item => [item.id, item.revision]) ?? []),
        plugins: Boolean(toolSession && pluginsAvailable), bound: hasBoundPlugins(toolSession),
        view: sessionPanel.presentationHidden ? null : currentTool, select: chooseTool,
        drafts: auxiliary.drafts, target: toolTarget,
        showConversation: () => { if (mobile) returnToMobileChat(); else sessionPanel.selectTab('conversation'); },
      }}>
      <WindowChrome
        desktop={!window.mossWeb || Boolean(window.mossDesktopShell?.getPresentation)}
        web={Boolean(window.mossWeb) && !mobile}
        isMacOS={isMacOS}
        sidebarWidth={effectiveLeftCollapsed ? 68 : layout.leftWidth}
        rightWidth={sessionPanel.rightWidth}
        sessionTabs={sessionPanelTabs}
        sessionActive={activeView === 'chat' && Boolean(activeSessionId)}
        sessionToolbarVisible={!sessionPanel.conversationHidden}
        leftCollapsed={effectiveLeftCollapsed}
        rightCollapsed={rightCollapsed}
        onToggleLeft={() => toggleSidebar('left')}
        canGoBack={navigationHistory.canGoBack}
        canGoForward={navigationHistory.canGoForward}
        onBack={() => { void navigationHistory.back(); }}
        onForward={() => { void navigationHistory.forward(); }}
        onToggleBrowser={inSession ? undefined : () => {
          if (activeView === 'browser') {
            setActiveView(browserReturnView.current);
            return;
          }
          if (window.mossWeb) {
            setGlobalBrowserOpen(value => !value);
            return;
          }
          setBrowserSessionId(null);
          setActiveView('browser');
        }}
        browserActive={activeView === 'browser' || globalBrowserOpen}
      >
      {renderNotificationCenter(false)}

      {mobile && <header className="moss-mobile-topbar" hidden={showMobileChat}>
        {!showMobileSessions && <Button type="button" variant="ghost" size="icon" className="moss-mobile-round" aria-label="返回会话列表"
          onClick={backToMobileSessions}><ArrowLeft aria-hidden="true" /></Button>}
        {showMobileSessions && <img src="/build/icon.png" className="size-8 rounded-xl" alt="" />}
        <span className="min-w-0 flex-1 truncate text-lg font-semibold">{showMobileSessions ? 'Moss' : mobileViewTitles[activeView]}</span>
        {showMobileSessions && <PendingWorkButton mobile count={pendingWorkCount} onClick={() => setActiveView('pending')} />}
        {showMobileSessions && <Button ref={searchToggle} type="button" variant="ghost" size="icon" className="moss-mobile-round"
          aria-label={mobileSearch === null ? '搜索会话' : '收起搜索'} aria-expanded={mobileSearch !== null} aria-controls={mobileSearch !== null ? "mobile-session-search" : undefined}
          onClick={() => setMobileSearch(current => current === null ? '' : null)}>
          {mobileSearch === null ? <Search aria-hidden="true" /> : <X aria-hidden="true" />}
        </Button>}
        <div id="moss-web-account-slot" className="shrink-0" data-mobile-account="">{webAccountMenu}</div>
      </header>}
      {mobile && showMobileSessions && <MobileSessions search={mobileSearch} onSearch={setMobileSearch} onCloseSearch={() => { setMobileSearch(null); searchToggle.current?.focus(); }} sessions={sidebarSessions} loading={sessionListState === 'loading'}
        apps={apps} agentMailEnabled={agentMailEnabled} onChangeView={setActiveView} onLaunchApp={handleOpenEmbeddedApp}
        onDelete={handleDeleteSession} onArchive={handleArchiveSession} onRename={handleRenameSession} onTogglePin={handleTogglePin}
        onSelect={handleSelectSession} onNewSession={handleNewSession} />}
      <div className={mobile && showMobileSessions ? 'hidden' : 'flex min-h-0 flex-1 overflow-hidden'}>
        {!mobile && <div
          className="relative min-h-0 shrink-0 border-r border-border/70"
          style={{ width: effectiveLeftCollapsed ? COLLAPSED_SIDEBAR_WIDTH : layout.leftWidth }}
        >
          <ComputerUseControl />
          <AppSidebar
            sessions={sidebarSessions}
            sessionListState={sessionListState}
            openingSessionId={openingSessionId}
            restoringApps={restoringApps}
            projects={projects}
            apps={apps}
            activeSessionId={activeSessionId}
            activeView={activeView}
            pendingCount={pendingWorkCount}
            headerActions={webToolbar ? <WebSidebarActions /> : undefined}
            currentApp={activeView === 'embedded-app' && messageApp ? {
              title: messageApp.displayName || messageApp.title || messageApp.name,
              onBack: () => { void handleLaunchApp(messageApp.name); },
              onReload: () => setEmbeddedAppRevision(value => value + 1),
            } : undefined}
            webAccountMenu={webAccountMenu}
            serverAccount={serverAccount}
            projectsCount={projects.length}
            themeMode={themeMode}
            collapsed={effectiveLeftCollapsed}
            searchQuery={sessionSearchQuery}
            localEnabled={true}
            agentMailEnabled={agentMailEnabled}
            serverConfigured={Boolean(desktopSettings?.enterpriseAccountServerUrl?.trim())}
            serverAuthState={serverAuthState}
            serverAuthError={serverAuthError}
            onLoginServer={handleServerLogin}
            onCloudLoginRequired={resume => serverAuthentication.open(desktopSettings?.enterpriseAccountServerUrl || '', {
              afterLogin: resume, notice: '请先登录 Moss 账号，登录后将继续连接我的云电脑。',
            })}
            onLogoutServer={handleServerLogout}
            onChangeView={(view) => {
              if (view === 'settings') { setSettingsInitialSection('basic-info'); setSettingsInitialAppId(null); }
              setActiveView(view);
            }}
            onChangeTheme={handleThemeModeChange}
            onSelectSession={handleSelectSession}
            onLaunchApp={handleOpenEmbeddedApp}
            onNewSession={handleNewSession}
            onArchiveSession={handleArchiveSession}
            onDeleteSession={handleDeleteSession}
            onRenameSession={handleRenameSession}
            onTogglePin={handleTogglePin}
            onSearchChange={setSessionSearchQuery}
            onOpenGlobalSearch={() => setGlobalSearchOpen(true)}
          />
          {!mobile && !compactViewport && <div
            role="separator" aria-label="调整左侧栏宽度" aria-orientation="vertical"
            aria-valuenow={Math.round(effectiveLeftCollapsed ? collapsedSidebarWidth : layout.leftWidth)} aria-valuemin={Math.round(effectiveLeftCollapsed ? collapsedSidebarWidth : sidebarWidth.min)} aria-valuemax={MAX_SIDEBAR_WIDTH}
            tabIndex={0}
            className="session-panel-resize-handle absolute inset-y-0 -right-1.5 z-30 hidden w-3 cursor-col-resize focus-visible:outline-none md:block"
            onMouseDown={(event) => { event.preventDefault(); startResize(event.clientX); }}
            onKeyDown={event => {
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
              event.preventDefault();
              const delta = event.key === 'ArrowLeft' ? -16 : 16;
              if (effectiveLeftCollapsed) {
                if (event.key === 'ArrowRight') setLayout(prev => ({ ...prev, leftCollapsed: false, leftWidth: sidebarWidth.min }));
                return;
              }
              if (event.key === 'ArrowLeft' && layout.leftWidth + delta <= sidebarWidth.min) {
                setLayout(prev => ({ ...prev, leftCollapsed: true }));
                return;
              }
              setLayout(prev => ({ ...prev, leftWidth: clamp(prev.leftWidth + delta, sidebarWidth.min, MAX_SIDEBAR_WIDTH) }));
            }}
          />}
        </div>}

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {webToolbar && sessionPanelTabs && <div className="border-b border-border/70">{sessionPanelTabs}</div>}
          {showMobileChat && sessionPanel.conversationHidden && <header className="moss-mobile-topbar border-b border-border">
            <Button type="button" variant="ghost" size="icon" className="moss-mobile-round" aria-label="返回会话" onClick={returnToMobileChat}><ArrowLeft aria-hidden="true" /></Button>
            <span className="min-w-0 flex-1 truncate text-sm font-semibold">{auxiliary.current ? toolLabels[auxiliary.current] : activePresentationResource?.title || '工作区与结果'}</span>
          </header>}
          <div ref={sessionPanel.containerRef} className="flex min-h-0 min-w-0 flex-1"
            onTouchStart={showMobileChat ? startMobileSwipe : undefined}
            onTouchEnd={showMobileChat ? endMobileSwipe : undefined}
            onTouchCancel={() => { swipeStart.current = null; }}>
        <div className={`relative min-h-0 min-w-0 flex-1 overflow-hidden ${sessionPanel.conversationHidden ? 'hidden' : ''}`}>
          {!mobile && activeView === 'chat' && activeSessionId && rightCollapsed && (
            <PanelResizeHandle
              edge="right"
              onBeginResize={sessionPanel.beginResize} onToggle={() => toggleSidebar('right')}
              onRestoreSplit={sessionPanel.restoreSplit}
              width={0}
              toggleDirection="right"
            />
          )}
          {(bootError || permissionNotice) && (
            <div className="pointer-events-none absolute right-4 top-4 z-20 flex max-w-md flex-col items-end gap-2">
              {bootError ? (
                <NotificationToast
                  message={bootError}
                  severity="error"
                  onDismiss={() => setBootError('')}
                />
              ) : null}
              {permissionNotice ? (
                <NotificationToast
                  message={permissionNotice}
                  severity={permissionNoticeSeverity}
                  onDismiss={dismissPermissionNotice}
                />
              ) : null}
            </div>
          )}
          {embeddedAppName && apps.find(app => app.name === embeddedAppName)?.navigation?.location === 'details' ? (
            activeView === 'embedded-app' && <AppWorkspaceView
              key={`${embeddedAppName}:${embeddedAppRevision}`}
              app={apps.find(app => app.name === embeddedAppName)!}
              workspace={activeDetail?.workspace}
              route={embeddedAppRoute}
              onNavigate={route => handleOpenEmbeddedApp(embeddedAppName, route)}
              onBack={() => { void handleLaunchApp(embeddedAppName); }}
            />
          ) : embeddedAppName ? (
            <div
              className={activeView === 'embedded-app' ? 'h-full min-h-0' : 'hidden'}
              aria-hidden={activeView === 'embedded-app' ? undefined : true}
            >
              <EmbeddedAppView
                key={`${embeddedAppName}:${embeddedAppRoute}:${embeddedAppRevision}`}
                appName={embeddedAppName}
                header={messageHeader}
                app={apps.find(app => app.name === embeddedAppName)}
                workspace={activeDetail?.workspace}
                route={embeddedAppRoute}
                onBack={() => { void handleLaunchApp(embeddedAppName); }}
              />
            </div>
          ) : null}
          {(activeView === 'world' || worldDetached) && (
            <div className={activeView === 'world' ? 'h-full min-h-0' : 'hidden'}>
              <React.Suspense fallback={<div className="p-4 text-sm">正在打开工作室…</div>}>
                <MossWorld key={toolScope} account={toolScope} onDetach={setWorldDetached} sessions={summaries} pending={pendingWorkItems}
                  notifications={appNotifications} currentId={activeSessionId} sessionState={sessionListState}
                  notificationCenter={renderNotificationCenter(true)}
                  onSession={handleSelectSession} onNew={()=>handleNewSession()}
                  onDesign={async (name, worldRoom) => {
                    await createAndOpenSession('Moss 世界 · '+name, undefined, undefined, undefined,
                      'local', [], [], undefined, { mode:'chat', skillIds:['bob'], worldRoom });
                  }}
                  onPending={item => item.operation ? setActiveView('drafts') : void handleOpenPendingWork(item)}
                  onInbox={() => setActiveView('pending')}
                  onResources={() => setActiveView('overview')}
                  onRefresh={async ()=>{await refreshSummaries();}}
                />
              </React.Suspense>
            </div>
          )}
          {activeView === 'world' ? null : activeView === 'app-info' ? (() => {
            const app = apps.find(item => item.name === appInfoName);
            return app ? <AppDetailsView key={`${toolScope}:${app.name}:${appInfoSettings}`} focusTool={focusTool} app={app} installedApps={apps} onRefresh={refreshApps} onAuthorize={handleAuthorizeApp} initialSettingsOpen={appInfoSettings}
              onDelete={handleDeleteApp} onIterate={handleIterateExistingApp} onLoadVersions={loadAppVersions} onRollback={handleRollbackApp}
              onOpenApp={route => handleOpenEmbeddedApp(app.name, route)}
              onBack={() => {
                const returnSession = projectCreationReturnSessionRef.current;
                projectCreationReturnSessionRef.current = null;
                if (returnSession) void openSession(returnSession);
                else setActiveView(appDetailsReturnView.current);
              }}
              onTry={prompt => {
                if (app.toolScope !== 'global' && !selectedToolAppIds.includes(app.id || app.name)) handleToggleToolApp(app.id || app.name);
                setActiveView('chat');
                if (prompt) setInput(previous => previous.trim() ? `${previous}\n\n${prompt}` : prompt);
              }} /> : null;
          })() : activeView === 'embedded-app' ? null : activeView === 'pending' || activeView === 'drafts' ? (
            <PendingWorkPanel key={toolScope + activeView + marketListKey} operationsOnly={activeView === 'drafts'} loadError={operationError}
              marketPosition={marketPosition} onIgnoreMarket={window.mossWeb ? undefined : events => market.act('ignore', events)}
              onToolSettings={draft => {
                const app = apps.find(item => (item.id || item.name) === draft.appId);
                if (!app || !draft.toolCall) return showPermissionNotice('该工具所属的应用不可用。', 'error', 5000);
                try {
                  setFocusTool(toolCallPolicyKey(draft.toolCall));
                  appDetailsReturnView.current = activeView;
                  void handleLaunchApp(app.name);
                } catch {
                  showPermissionNotice('工具信息不完整。', 'error', 5000);
                }
              }}
              items={pendingWorkItems} unread={unreadMessages} messages={renderNotificationCenter(true)}
              onOpen={(item) => { void handleOpenPendingWork(item); }} />
          ) : activeView === 'chat' ? (
            activeSessionId ? (
              <ChatArea
                plainConversation={plainConversation}
                sessionNavigation={sessionNavigation}
                onReturnToWorld={activeDetail?.id === activeSessionId && activeDetail.worldRoomId ? async () => {
                  try {
                    await window.agentDesktop.worldRooms({ action: 'select', id: activeDetail.worldRoomId });
                  } catch {
                    showPermissionNotice('原房间不可用，已打开房间列表中的当前房间。', 'error', 4000);
                  }
                  setActiveView('world');
                } : undefined}
                messages={chatMessages}
                onRetryReply={handleRetryReply}
                history={activeDetail?.id === activeSessionId ? activeDetail.history : undefined}
                projectCreationReview={projectCreationDraft?.sessionId === activeSessionId && activeDetail?.projectCreationMode ? (
                  <ProjectCreationDraftCard
                    draft={projectCreationDraft}
                    // The model turn may still be closing after ProjectPlan
                    // persisted the draft. Keep the review dialog usable at
                    // that point; only the actual confirm/save IPC operation
                    // should lock its controls.
                    busy={projectCreationBusy}
                    onConfirm={() => { void handleProjectCreationConfirm(); }}
                    onCancel={() => { void handleProjectCreationCancel(); }}
                    onSave={handleProjectCreationSave}
                    onOpenProject={() => { setActiveProjectId(projectCreationDraft.createdProjectId || null); setActiveView('projects'); }}
                    onConfigureApp={id => { void handleProjectCreationApp(id); }}
                  />
                ) : undefined}
                interactions={latestSessionInteractions(toolSession?.history ?? [])}
                onRestoreInteraction={handleRestoreInteraction}
                onInteraction={toolSession && !plainConversation && toolSession.agentMode !== 'remote-direct' && !toolSession.isSubAgent ? handleSessionInteraction : undefined}
                onRunCommand={!plainConversation && activeDetail?.agentMode !== 'remote-direct' && !activeDetail?.isSubAgent && !activeDetail?.projectCreationMode ? handleSessionCommand : undefined}
                permissionMode={activeDetail?.permissionMode ?? desktopSettings?.permissionMode ?? 'default'}
                onPermissionModeChange={handleSessionPermissionModeChange}
                permissionModeChanging={permissionModeSettingSessionId === activeSessionId}
                currentModel={modelForCurrentSource(activeDetail?.modelOverride) || undefined}
                onModelChange={activeDetail?.agentMode !== 'remote-direct' && !activeDetail?.isSubAgent ? handleSessionModelChange : undefined}
                modelSettings={modelSettings}
                waitingForServerModel={waitingForServerModel}
                sessionUsage={sessionUsage}
                value={input}
                loading={Boolean(activeDetail?.busy || pendingSendRequests.has(activeSessionId) || pendingFirstMessage?.sessionId === activeSessionId)}
                busyStartedAt={activeDetail?.busyStartedAt ?? null}
                saveNotice={activeDetail?.saveNotice}
                transcriptSavingOff={activeDetail?.transcriptSavingOff}
                incompleteHistory={activeDetail?.incompleteHistory}
                readOnlyReason={activeDetail?.resumeReadOnlyReason || null}
                hasActiveSession={Boolean(activeSessionId)}
                isProjectSession={Boolean(activeDetail?.projectId)}
                projectName={activeDetail?.projectName || undefined}
                onReturnToProject={activeDetail?.projectId
                  ? () => { setActiveProjectId(activeDetail.projectId!); setActiveView('projects'); }
                  : undefined}
                sessionTitle={activeDetail ? `${activeDetail.projectCreationMode ? '创建项目 · ' : ''}${displaySessionTitle(activeDetail)}` : 'New Session'}
                sessionId={activeSessionId || undefined}
                sessionWorkspace={activeDetail?.workspace || undefined}
                sessionAgentMode={activeDetail?.agentMode || sessionAgentModes.get(activeSessionId) || 'local'}
                focusedToolUseId={toolFocusTarget?.sessionId === activeSessionId ? toolFocusTarget.toolUseId : undefined}
                focusedToolRequestId={toolFocusTarget?.sessionId === activeSessionId ? toolFocusTarget.requestId : undefined}
                focusedMessageId={messageFocusTarget?.sessionId === activeSessionId ? messageFocusTarget.messageId : undefined}
                focusedMessageRequestId={messageFocusTarget?.sessionId === activeSessionId ? messageFocusTarget.requestId : undefined}
                pendingPlanApproval={activeDetail?.pendingPlanApproval || null}
                planDecisionBusy={planDecisionBusy}
                leftCollapsed={effectiveLeftCollapsed}
                rightCollapsed={rightCollapsed}
                composerIntent={composerIntent}
                childSessions={activeChildSessions}
                onReturnToParentSession={activeDetail?.isSubAgent && activeDetail.parentSessionId
                  ? () => { void openSession(activeDetail.parentSessionId!); }
                  : undefined}
                onChange={setInput}
                onComposerIntentChange={handleComposerIntentChange}
                onToggleLeftSidebar={() => toggleSidebar('left')}
                mobileBack={mobile ? backToMobileSessions : undefined}
                onToggleRightSidebar={() => {
                  if (mobile) openMobileWorkspace();
                  else toggleSidebar('right');
                }}
                onApprovePlan={handleApprovePlan}
                onRejectPlan={handleRejectPlan}
                onForkSession={handleForkSession}
                onShareSession={handleShareSession}
                forkingSession={forkingSessionId === activeSessionId}
                forkDisabledReason={forkDisabledReason}
                terminalSession={activeDetail?.id === activeSessionId ? activeDetail : null}
                isPinned={pinnedIds.has(activeSessionId)}
                onTogglePin={activeDetail && !activeDetail.isSubAgent ? () => handleTogglePin(activeSessionId) : undefined}
                sessionInfo={activeDetail && activeDetail.id === activeSessionId ? <LiveSessionInfo key={`info:${activeSessionId}`}
                  session={activeDetail}
                  messages={chatMessages} childSessions={activeChildSessions}
                  backgroundUnavailable={unavailableBackgroundSession === activeSessionId}
                  backgroundTasks={backgroundTasks[activeSessionId] ?? []} /> : undefined}
                toolDisplayMode={activeToolDisplayMode}
                sessionToolDisplayMode={activeDetail?.toolDisplayMode ?? null}
                globalToolDisplayMode={globalToolDisplayMode}
                onToolDisplayModeChange={handleSessionToolDisplayModeChange}
                toolDisplaySettingBusy={toolDisplaySettingSessionId === activeSessionId}
                onSend={handleSend}
                onStop={handleStop}
                onOpenChildSession={(sessionId) => { void openSession(sessionId); }}
                installedAssistants={installedAssistants}
                selectedAssistant={selectedAssistant}
                onSelectAssistant={handleSelectAssistant}
                onClearAssistant={handleClearAssistant}
                onOpenExpertHub={() => setActiveView('experts')}
                onOpenAgentManager={() => {
                  setSettingsInitialSection('agents');
                  setSettingsInitialAppId(null);
                  setActiveView('settings');
                }}
                onOpenSkillHub={() => setActiveView('skills')}
                enterpriseEnabled={false}
                queuedMessages={queuedMessages[activeSessionId] ?? []}
                onSendQueuedNow={activeDetail?.activeInputTurnId && !plainConversation && !activeDetail.isSubAgent ? handleSendQueuedNow : undefined}
                queueBusy={queuedMessages[activeSessionId]?.some(item => item.status === 'handed')}
                onRemoveQueuedMessage={handleRemoveQueuedMessage}
                onEditQueuedMessage={handleEditQueuedMessage}
                composerChoices={composerChoices}
                onComposerChoicesChange={setComposerChoices}
                backgroundUnavailable={unavailableBackgroundSession === activeSessionId}
                backgroundTasks={backgroundTasks[activeSessionId] ?? []}
                composerAttachments={composerAttachments}
                onComposerAttachmentsChange={setComposerAttachments}
                contextUsage={contextUsage}
                turnTokens={turnTokens}
                agentTeams={agentTeamsBySession[activeSessionId] ?? null}
                toolPermissionRequest={activeToolPermissionRequest}
                questionRequest={activeQuestionRequest}
                onSubmitQuestion={handleSubmitQuestion}
                onDiscussQuestion={handleRejectQuestion}
                onSubmitToolPermission={handleSubmitQuestion}
                onRejectToolPermission={handleRejectQuestion}
              />
            ) : (
              <ChatArea
                plainConversation={plainConversation}
                messages={[]}
                value={input}
                loading={preparingNewSession}
                hasActiveSession={false}
                queuedMessages={queuedMessages.home ?? []}
                onEditQueuedMessage={handleEditQueuedMessage}
                onRemoveQueuedMessage={handleRemoveQueuedMessage}
                composerAttachments={composerAttachments}
                onComposerAttachmentsChange={setComposerAttachments}
                composerChoices={composerChoices}
                onComposerChoicesChange={setComposerChoices}
                homeComposerMode={homeComposerMode}
                homeShortcuts={!draftProject ? {
                  workMode,
                  workModePicker: <>
                    <WorkModePicker modes={workModes} selected={selectedWorkModeId} onSelect={setPreferredModeId} />
                    {workModesError && <p role="alert" className="text-xs text-destructive">{workModesError}</p>}
                  </>,
                  projects,
                  onOpenProject: handleNewProjectSession,
                } : undefined}
                sessionTitle=""
                currentModel={draftModel || modelSettings?.model}
                onModelChange={draftProject ? undefined : handleSessionModelChange}
                modelSettings={modelSettings}
                waitingForServerModel={waitingForServerModel}
                sessionWorkspace={undefined}
                homeWorkspace={appDraftWorkspace}
                workspaceOptions={draftProject?.workspaces}
                projectName={draftProject?.name}
                onReturnToProject={draftProject
                  ? () => { setActiveProjectId(draftProject.id); setActiveView('projects'); }
                  : undefined}
                onHomeWorkspaceChange={workspace => setHomeWorkspaceChoice(workspace ?? null)}
                pendingPlanApproval={null}
                planDecisionBusy={false}
                leftCollapsed={effectiveLeftCollapsed}
                rightCollapsed={rightCollapsed}
                composerIntent={composerIntent}
                permissionMode={newSessionPermissionMode ?? DEFAULT_NEW_SESSION_PERMISSION_MODE}
                onPermissionModeChange={setNewSessionPermissionMode}
                childSessions={[]}
                onChange={setInput}
                onComposerIntentChange={handleComposerIntentChange}
                onToggleLeftSidebar={() => toggleSidebar('left')}
                onToggleRightSidebar={() => toggleSidebar('right')}
                onApprovePlan={handleApprovePlan}
                onRejectPlan={handleRejectPlan}
                onSend={handleSend}
                onStop={handleStop}
                onOpenChildSession={(sessionId) => { void openSession(sessionId); }}
                installedAssistants={installedAssistants}
                selectedAssistant={selectedAssistant}
                onSelectAssistant={handleSelectAssistant}
                onClearAssistant={handleClearAssistant}
                onOpenExpertHub={() => setActiveView('experts')}
                onOpenAgentManager={() => {
                  setSettingsInitialSection('agents');
                  setSettingsInitialAppId(null);
                  setActiveView('settings');
                }}
                onOpenSkillHub={() => setActiveView('skills')}
                enterpriseEnabled={false}
                newSessionMode={newSessionAgentMode}
                onNewSessionModeChange={draftProject ? undefined : handleNewSessionModeChange}
              />
            )
          ) : activeView === 'browser' ? (
            <div className="flex h-full min-h-0 flex-col">
              <BrowserPanel key={browserSessionId} sessionId={browserSessionId} />
            </div>
          ) : activeView === 'overview' ? (
            <OverviewView />
          ) : activeView === 'cron' ? (
            <CronView onOpenSession={handleSelectSession} enterpriseEnabled={false} />
          ) : activeView === 'mail' && agentMailEnabled ? (
            <AgentMailView
              enabled={agentMailEnabled}
              onOpenSettings={() => { setSettingsInitialAppId(null); setActiveView('settings'); }}
            />
          ) : activeView === 'common' || activeView === 'skills' || activeView === 'experts' || activeView === 'connectors' || activeView === 'apps' || activeView === 'enterprise-apps' ? (
            <ResourceHubView
              activeTab={activeView}
              onChangeTab={setActiveView}
              apps={apps}
              onOpenApp={handleLaunchApp}
              enterpriseContent={<EnterpriseAppsPanel signedIn={enterpriseSignedIn} onLogin={handleServerLogin} apps={serverApps} loading={serverAppsLoading} error={serverAppsError}
                onRefresh={refreshServerApps} onStart={app => {
                  if (!navigateToHome() || !app.id) return;
                  setDraftAppIds([app.id]);
                  setDraftAppServiceIds([]);
                }} />}
              appsContent={
                <AppsPanel key={marketTarget?.item.eventId ?? 'app'} kind="app" position={appListPosition} onOpenUi={handleOpenEmbeddedApp} apps={apps} loading={!appsLoaded} onLaunch={handleLaunchApp} onRefresh={refreshApps} initialTab={marketTarget ? 'marketplace' : appHubTab} onTabChange={setAppHubTab}
                  marketTarget={marketTarget && { appId: marketTarget.item.appId, backLabel: marketTarget.from === 'pending' ? '待处理' : '返回',
                    onBack: () => { setMarketTarget(undefined); setActiveView(marketTarget.from); },
                    onViewed: () => { if (marketTarget.item.kind === 'new') market.act('viewed', [marketTarget.item.eventId]); } }}
                />
              }
              connectorsContent={
                <AppsPanel key="connector" kind="connector" apps={apps} loading={!appsLoaded} onLaunch={handleLaunchApp} onRefresh={refreshApps} initialTab={connectorTab} onTabChange={setConnectorTab}
                />
              }
            />
          ) : activeView === 'projects' ? (
            <ProjectWorkspace
              projects={projects}
              activeProjectId={activeProjectId}
              refreshSignal={projectRefreshSignal}
              onActiveProjectChange={setActiveProjectId}
              onProjectsChange={refreshProjectWorkspace}
              onOpenSession={handleSelectSession}
              creationPrompt={projectCreationInput}
              onCreationPromptChange={setProjectCreationInput}
              creationWorkspace={projectCreationWorkspace}
              onCreationWorkspaceChange={setProjectCreationWorkspace}
              creationModel={draftProjectModel}
              onCreationModelChange={(model) => setProjectCreationModel(model && model !== 'default' ? model : null)}
              creationModelSettings={modelSettings}
              creationResourceSelection={projectCreationResourceSelection}
              creatingProjectSession={creatingProjectSession}
              onCreateProjectConversation={handleCreateProjectConversation}
              onNewSession={handleNewProjectSession}
            />
          ) : activeView === 'about' ? (
            <AboutView />
          ) : (
            renderSettingsView()
          )}
        </div>

        {window.mossWeb && globalBrowserOpen && !inSession && <aside aria-label="浏览器面板" className="flex w-[min(46vw,640px)] min-w-0 shrink-0 flex-col border-l bg-background">
          <BrowserPanel />
        </aside>}
        {activeView === 'chat' && activeSessionId && (
            <div
              data-session-content-panel
              className={`relative flex min-h-0 min-w-0 shrink-0 flex-col ${combined ? '' : 'border-l border-border/70'} ${sessionPanel.presentationHidden ? 'hidden' : ''}`}
              style={{ width: sessionPanel.rightWidth }}
            >
              {!mobile && !rightCollapsed && (!sessionPanel.tabbed || layout.rightExpanded) && <PanelResizeHandle
                onBeginResize={sessionPanel.beginResize}
                onToggle={layout.rightExpanded ? sessionPanel.restoreSplit : () => toggleSidebar('right')}
                onRestoreSplit={sessionPanel.restoreSplit}
                width={sessionPanel.rightWidth}
                alwaysShowToggle={layout.rightExpanded}
                toggleLabel={layout.rightExpanded ? '恢复分栏' : undefined}
                toggleDirection={layout.rightExpanded ? 'right' : 'left'}
              />}
              {!combined && contentTabs}
              <div className="relative min-h-0 flex-1">
              {auxiliary.current && <aside className="absolute inset-0 flex min-h-0 flex-col bg-background" aria-label={toolLabels[auxiliary.current]}>
                {auxiliary.current === 'tasks' ? <SessionTasks tasks={toolSession?.tasks || []} projectName={toolSession?.projectName} />
                  : auxiliary.current === 'settings' ? <div className="min-h-0 flex-1 overflow-auto p-3"><SessionToolSettings /></div>
                  : <div ref={setToolTarget} className="flex min-h-0 flex-1 flex-col overflow-auto"/>}
              </aside>}
              <div className={`h-full min-h-0 overflow-hidden ${auxiliary.current ? 'invisible pointer-events-none' : ''}`} inert={Boolean(auxiliary.current)}>
              <TaskPanel
                externalTools
                presentationHidden={Boolean(auxiliary.current) || sessionPanel.presentationHidden}
                presentationOpenSignal={presentation.openSignal + workspaceOpenSignal}
                codePath={!mobile && activePresentationResource?.kind === 'file' ? activePresentationResource.source.workspacePath || activePresentationResource.source.path : undefined}
                maximized={layout.rightExpanded}
                browserTabId={pageId || presentation.snapshot?.resources.find(resource => resource.id === presentation.snapshot.state.activeId)?.source.tabId}
                onBrowserReady={() => { const request = presentation.snapshot?.request; if (request) void window.agentDesktop.presentation.acknowledge({ sessionId: activeSessionId, ...request, state: 'shown' }).catch(() => {}); }}
                navigation={!mobile || auxiliary.current ? <></> : ({ tasksActive, onSelectTasks, onSelectPresentation }) => (
                  <PresentationToolbar
                    browserInTitleBar={!mobile}
                    snapshot={presentation.snapshot}
                    action={presentation.action}
                    sessionTasks={activeDetail?.tasks || []}
                    tasksActive={tasksActive}
                    pluginsAvailable={pluginsAvailable}
                    pluginsActive={pluginsActive}
                    onSelectTasks={onSelectTasks}
                    onSelectPlugins={() => presentation.action({ type: 'select', id: 'plugins' })}
                    onSelectPresentation={onSelectPresentation}
                  />
                )}
                showBrowser={browserSelected}
                content={pluginsActive && activeDetail ? <SessionPluginsPanel session={activeDetail} apps={selectableApps} installedAssistants={installedAssistants} />
                  : presentation.snapshot && !['workspace', 'browser', 'plugins'].includes(presentation.snapshot.state.activeId) ? <PresentationContent snapshot={presentation.snapshot} action={presentation.action}/> : undefined}
                collapsed={!presentation.snapshot?.state.visible}
                searchQuery={workspaceQuery}
                onSearchChange={setWorkspaceQuery}
                onRefresh={handleRefreshWorkspace}
                onOpenWorkspace={handleOpenWorkspace}
                treeItems={workspaceTree}
                expandedPaths={expandedDirs}
                selectedFilePath={selectedFilePath}
                onFocusFile={setSelectedFilePath}
                onToggleFolder={handleToggleFolder}
                onSelectFile={handleSelectFile}
                sessionId={activeSessionId}
                sessionTasks={activeDetail?.tasks || []}
                projectName={activeDetail?.projectName || null}
                browserOpenSignal={browserOpenSignal}
                onBrowserOpen={() => {
                  setLayout((prev) => ({
                    ...prev,
                    rightCollapsed: false,
                    rightWidth: Math.max(prev.rightWidth || DEFAULT_LAYOUT.rightWidth, 440),
                  }));
                  sessionPanel.selectTab('presentation');
                }}
                workspace={activeDetail?.workspace}
                workspaceRemote={activeDetail?.agentMode === 'remote-direct'}
                workspaceBusy={Boolean(activeDetail?.busy)}
                hasUnsavedEdits={Boolean(presentation.snapshot?.state.dirty) || previewTabs.some(tab => getPreviewTabMetadata(tab).dirty)}
                onVersionRestored={handleRefreshWorkspace}
              />
              </div>
              </div>
            </div>
        )}
          </div>
        </div>

        <AppWidgetHost apps={apps} enabled={activeView !== 'world' && activeView !== 'browser' && activeView !== 'about' && activeView !== 'settings' && activeView !== 'projects' && desktopSettings?.appWidgets?.enabled !== false && !presentation.snapshot?.resources.some(resource => resource.id === presentation.snapshot?.state.activeId && resource.kind === 'file')} />
        <GlobalSessionSearch
          open={globalSearchOpen}
          onClose={() => setGlobalSearchOpen(false)}
          onSelect={handleOpenSearchResult}
        />
        <UpdateModal onPendingVersionChange={onPendingVersionChange} />
        {market.popup}
      </div>
      </WindowChrome>
      </SessionToolsContext.Provider>
    </div>
    </ToolDisplaySettingsProvider>
    </UserAvatarContext.Provider>
    </AppComposerContext.Provider>
    </InstalledAppsContext.Provider>
    </AppToolSelectionContext.Provider>
  );
}
