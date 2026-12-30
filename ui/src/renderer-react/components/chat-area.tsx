import { latestReplyRecovery } from '../../shared/reply-recovery.mjs';
import { downloadBlob } from '@/lib/download-blob';
import { getAppKind } from '@/lib/app-discovery';
import { ResourceTooltip } from '@/components/resource-tooltip';
import { ScreenCaptureButton } from '@/components/chat/screen-capture-button';
import { screenCaptureShortcuts } from '../../shared/screen-capture-shortcuts.mjs';
import { AppToolSelectionContext, describeAppSelections, describeModeApps, getToolPickerItems, getAppToolServices, type ToolPickerItem, toolAppId, toolAppTitle } from '@/lib/app-tool-selection';
import { getAppCategoryForApp } from '@/lib/app-categories';
import { AppIcon } from '@/components/app-icon';
import type { AgentEvent, StoredApp } from '@/types';
"use client";

import * as React from "react";
import { createPortal } from 'react-dom';
import { SessionToolsContext, ToolShortcut, toolIcons, toolLabels } from '@/components/session-tools';
import { Box as BuildIcon } from 'lucide-react';
import { BuildContent, AppAuthoringOperations, useAppAuthoringOperations } from '@/components/app-authoring-operations';
import { latestAutomaticRecap, toolCapacity, visibleSessionTools, type SessionTool } from '@/lib/session-tools';
import { WindowToolbarContext } from '@/components/window-chrome';
import {
  Activity,
  ArrowLeft,
  Download,
  Ellipsis,
  ListPlus,
  ListTree,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Cloud,
  Copy,
  FileText,
  FileUp,
  Feather,
  FolderOpen,
  GitFork,
  Laptop,
  LoaderCircle,
  MessageSquareText,
  Mic,
  Paperclip,
  Plus,
  Send,
  Shrink,
  Square,
  Hammer,
  Terminal,
  Wrench,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Pin,
  Plug,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { contextUsagePresentation, type ContextUsageInfo } from "@/lib/context-usage";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { PlanReviewCard } from './chat/plan-review-card';
import { McpFormCard } from './chat/mcp-form-card';
import { appendReplyQuote } from './chat/reply-selection';
import { MessageListPane, type VirtualMessageListHandle } from "@/components/chat/message-list";
import { ForkSessionButton } from "@/components/chat/fork-session-button";
import { ShareSessionButton } from "@/components/chat/share-session-button";
import { SessionInteractions, SideQuestionPanel } from '@/components/chat/session-interactions';
import type { SendInteraction, SessionInteraction } from '@/lib/session-interactions';
import {
  ToolDisplaySettingsProvider,
  type ToolDisplayMode,
} from "@/components/chat/tool-display-settings";
import { DEFAULT_APPEARANCE } from "../../appearance-settings.mjs";
import { ToolPermissionCard } from "@/components/chat/tool-permission-card";
import { PendingToolDraftContext, SessionToolCallDrafts, useSessionToolCallDrafts } from '@/components/tool-call-draft-card';
import { AskUserQuestionCard, type AskUserQuestionCardProps } from "@/components/chat/ask-user-question-card";
import { AgentTeamsStatus, AgentTeamsWorkbench } from "@/components/agent-teams-workbench";

import {
  CoordinatorWorkersSummary,
  CoordinatorWorkersView,
} from "@/components/coordinator-workers-view";
import { FilePreview } from "@/components/file-preview";
import { PermissionModeSelector } from "@/components/permission-mode-selector";
import { SessionTerminalActions, SessionTerminalButton } from "./session-terminal-actions";
import { SessionEffortSelector } from "@/components/session-effort-selector";
import { useSessionRecap } from "./chat/session-recap";
import { cleanIpcErrorMessage } from '@/lib/app-notifications';
import { SessionHistoryNotices } from "./chat/session-history-notices";
import { AnswerBookmarksButton, AnswerBookmarksProvider } from "./chat/answer-bookmarks";
import { SessionChangesButton } from "./chat/session-changes";
import { SessionDialog } from "./session-dialog";
import { ModelSelector, ContextUsageDialog, OutlineDialog, type SessionOutlineEntry, type SessionUsageSummary } from "@/components/session-command-launcher";
import { collectFileAttachments, mergeFileAttachments } from "@/lib/file-attachments";
import type { ComposerChoices, QueuedMessage } from '@/lib/composer-queue';
import { QueuedMessages } from '@/components/chat/queued-messages';
import { pasteService } from "@/lib/paste-service";
import { copyToClipboard } from "@/components/chat/clipboard";
import type { TranscriptRenderMessage } from "@/lib/agent-transcript";
import { deriveAgentActivity } from "@/lib/agent-activity";
import type {
  AgentTeamsSessionState,
  AskUserQuestionAnnotations,
  AskUserQuestionRequest,
  BackgroundTaskInfo,
  SessionModelSettings,
  DesktopAgentDefinition,
  PermissionMode,
  SessionSummary,
} from "../types";
import {
  AssistantAvatar,
  getSelectableInstalledAssistants,
  type InstalledAssistant,
} from "@/components/assistant-selection-area";
import {
  getSelectableInstalledSkills,
  SkillIcon,
  type InstalledSkillOption,
} from "@/components/skill-selection-area";
import { AppComposerContext, InstalledAppsContext, resourceKey, useAppComposerResources, type AppComposerResource } from '@/lib/app-composer';
import { AppConversationFlow } from '@/components/app-conversation-flow';
import { AppWorkbenchButton, AppConversationWorkbench, useAppConversationWorkbench } from '@/components/app-conversation-workbench';
import { ComposerResourceSelectionArea } from "@/components/composer-resource-selection-area";
import '@/components/composer-panel.css';
import { HomeResourceShortcuts, type HomeShortcutOptions } from "@/components/home-resource-shortcuts";
import { encodeFileMention, pendingFileMention } from "@/lib/file-mention";
import { WorkspaceSelector } from "@/components/workspace-selector";
import { SlashCommandMenu, filterSlashCommands, getSlashCommandFilter, unavailableComposerCommands, type SlashCommand } from "@/components/slash-command-menu";
import {
  getComposerMentionTabs,
  getDefaultComposerPlaceholder,
  getNextComposerMentionTab,
  getPreviousComposerMentionTab,
  type ComposerMentionTab,
  type ComposerResourceTab,
} from "@/lib/composer-mentions";
import {
  createSystemVoiceInputProvider,
  replaceVoiceRange,
  voiceTextForInsertion,
  type VoiceInputProvider,
  type VoiceInputState,
} from "@/lib/voice-input";

type ComposerIntent = "chat" | "boss";
const TOOL_DISPLAY_MODE_LABELS: Record<ToolDisplayMode, string> = {
  expanded: "展开",
  collapsed: "折叠",
  merged: "合并",
};
type PendingPlanApproval = {
  kind: "plan";
  originalPrompt: string;
  plan: string;
  requestedAt: number;
};

type IntentOption = {
  id: ComposerIntent;
  title: string;
  description?: string;
};

const chatIntentOption: IntentOption = {
  id: "chat",
  title: "chat",
};

const intentOptions: IntentOption[] = [
  {
    id: "boss",
    title: "boss",
    description: "主 agent 协调多个 worker 并行执行复杂任务",
  },
];

const MAIN_CHAT_CONTENT_CLASS_NAME = "chat-content-gutters";

const sessionSlashCommands: SlashCommand[] = [
  { name: '/review', description: '审查分支改动、Git 范围、路径或拉取请求' },
  { name: '/init', description: '生成或完善项目的 AGENTS.md' },
  { name: '/compact', description: '压缩会话上下文，可指定摘要重点' },
];
const sessionSlashCommandNames = new Set([
  ...sessionSlashCommands.map(command => command.name), '/code-review',
]);

function buildTranscriptPlainText(messages: TranscriptRenderMessage[]): string {
  const parts: string[] = [];
  for (const message of messages) {
    if (message.type === "user_text") {
      const content = message.content.trim();
      if (content) parts.push(`用户：\n${content}`);
    } else if (message.type === "assistant_text") {
      const content = message.content.trim();
      if (content) parts.push(`Moss：\n${content}`);
    } else if (message.type === "bash") {
      const output = message.output.trim();
      parts.push(`命令：$ ${message.command}${output ? `\n${output}` : ""}`);
    }
  }
  return parts.join("\n\n");
}

type SessionNavigation = { previous?: () => void; next?: () => void };

export function SessionTabBar({
  operationSessionId,
  notifications = [],
  toolHost,
  title,
  projectName,
  mobileBack,
  onReturnToProject,
  onReturnToWorld,
  leftCollapsed,
  rightCollapsed,
  leftPanelName,
  rightPanelName,
  onToggleLeft,
  onToggleRight,
  toolDisplayMode,
  sessionToolDisplayMode,
  globalToolDisplayMode,
  onToolDisplayModeChange,
  toolDisplaySettingBusy,
  messages,
  terminalSession,
  sessionInfo,
  onSideQuestion,
  onOutline,
  onStepPrompt,
  sessionNavigation,
  onRecap,
  onExport,
  isPinned = false,
  onTogglePin,
  childSessions,
  onReturnToParentSession,
  onOpenWorkers,
  onSelectWorker,
  sessionActions,
  appWorkbenchAction,
  agentTeamsStatus,
  coordinatorWorkersActive,
}: {
  toolHost?: HTMLElement | null;
  notifications?: SessionTool[];
  operationSessionId?: string;
  title: string;
  mobileBack?: () => void;
  projectName?: string;
  onReturnToProject?: () => void;
  onReturnToWorld?: () => void;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  leftPanelName: string;
  rightPanelName: string;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  toolDisplayMode: ToolDisplayMode;
  sessionToolDisplayMode: ToolDisplayMode | null;
  globalToolDisplayMode: ToolDisplayMode;
  onToolDisplayModeChange?: (mode: ToolDisplayMode | null) => void;
  toolDisplaySettingBusy: boolean;
  messages: TranscriptRenderMessage[];
  terminalSession?: SessionSummary | null;
  sessionInfo?: React.ReactNode;
  onSideQuestion?: () => void;
  onOutline?: () => void;
  onStepPrompt?: (direction: -1 | 1) => void;
  sessionNavigation?: SessionNavigation;
  onRecap?: () => void;
  onExport?: () => Promise<void>;
  isPinned?: boolean;
  onTogglePin?: () => void;
  childSessions: SessionSummary[];
  onReturnToParentSession?: () => void;
  onOpenWorkers: () => void;
  onSelectWorker: (workerId: string) => void;
  sessionActions?: React.ReactNode;
  appWorkbenchAction?: React.ReactNode;
  agentTeamsStatus?: React.ReactNode;
  coordinatorWorkersActive?: boolean;
}) {
  const { session: toolbarTarget, webActions } = React.useContext(WindowToolbarContext);
  const tools = React.useContext(SessionToolsContext);
  const [capacity, setCapacity] = React.useState(0);
  React.useLayoutEffect(() => {
    if (!toolHost) return;
    const measure = () => setCapacity(toolCapacity(toolHost.clientHeight, window.matchMedia('(pointer: coarse)').matches));
    const observer = new ResizeObserver(measure);
    observer.observe(toolHost);
    measure();
    return () => observer.disconnect();
  }, [toolHost]);
  const inGutter = Boolean(tools && toolHost && capacity && !mobileBack);
  const operations = useAppAuthoringOperations(operationSessionId);
  const browserTabs = tools?.browserPages?.filter(page => !page.isBlank).length || 0;
  const counts = { browser: browserTabs, tasks: tools?.tasks, results: tools?.results };
  const buildVersion = JSON.stringify([operationSessionId, operations.items.map(item => [item.operationRef,item.status]), operations.error]);
  const [seenBuild, setSeenBuild] = React.useState('');
  const runningBuild = operations.items.some(item => !['succeeded','failed','closed','canceled','interrupted'].includes(item.status));
  React.useEffect(() => {
    if (tools?.view === 'build') setSeenBuild(buildVersion);
  }, [buildVersion,tools?.view]);
  const hasOperations = Boolean(operations.items.length || operations.error) &&
    (mobileBack || runningBuild || seenBuild !== buildVersion || tools?.view === 'build');
  const buildShortcut = inGutter && capacity > 1 && hasOperations;
  const terminalShortcut = inGutter && Boolean(terminalSession) && capacity > 1;
  const { visible, more } = tools ? visibleSessionTools(tools.prefs, inGutter ? capacity - Number(buildShortcut) - Number(terminalShortcut) : 0, {
    workspace: true, browser: browserTabs > 0, tasks: tools.tasks > 0, plugins: tools.plugins, results: tools.results > 0 || tools.view === 'results',
    ask: Boolean(onSideQuestion), status: Boolean(sessionInfo), recap: Boolean(onRecap), outline: Boolean(onOutline),
  }, tools.bound, notifications) : { visible: [], more: [] };
  const moreNews = (hasOperations && !buildShortcut) || more.some(id => notifications.includes(id) && tools?.view !== id);
  const activate = (id: SessionTool) => {
    if (id === 'ask') onSideQuestion?.();
    else if (id === 'recap') onRecap?.();
    else if (id === 'outline') onOutline?.();
    else tools?.select(id);
  };
  const [transcriptCopied, setTranscriptCopied] = React.useState(false);
  const handleCopyTranscript = React.useCallback(async () => {
    const text = buildTranscriptPlainText(messages);
    if (!text) return;
    const ok = await copyToClipboard(text);
    if (!ok) return;
    setTranscriptCopied(true);
    window.setTimeout(() => setTranscriptCopied(false), 1200);
  }, [messages]);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [statusOpen, setStatusOpen] = React.useState(false);
  const openingPanel = React.useRef(false);
  const openPanel = (action: () => void) => {
    openingPanel.current = true;
    action();
  };
  const toolbar = (
    <div
      className={cn('@container/session-header relative z-40 shrink-0', mobileBack && 'moss-mobile-chat-header',
        (toolbarTarget || webActions) && 'h-9 [&_button.h-8.w-8]:h-7 [&_button.h-8.w-8]:w-7 [&_button.h-8.w-8]:rounded-md',
        toolbarTarget ? 'py-0.5' : 'border-b border-border/70 bg-background/88 backdrop-blur',
        !toolbarTarget && !webActions && 'py-2')}
      aria-label={title ? `会话操作：${title}` : "会话操作"}
    >
      <div className={cn(
        "mx-auto flex w-full min-w-0 items-center justify-between gap-3",
        toolbarTarget ? 'h-full gap-1 px-2' : webActions ? 'h-full px-2' : "chat-content-gutters",
      )}>
        {mobileBack ? <Button type="button" variant="ghost" size="icon" className="moss-mobile-round" aria-label="返回会话列表" onClick={mobileBack}>
          <ArrowLeft aria-hidden="true" />
        </Button> : !toolbarTarget && <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 rounded-full"
          onClick={onToggleLeft}
          data-session-navigation-toggle
          aria-label={`${leftCollapsed ? "展开" : "收起"}${leftPanelName}`}
        >
          {leftCollapsed ? <PanelLeftOpen className="size-3.5" /> : <PanelLeftClose className="size-3.5" />}
        </Button>}

        <div className="flex min-w-0 flex-1 items-center gap-2">
          {onReturnToWorld && <Button variant="ghost" size="sm" className="h-8 shrink-0 gap-1 rounded-full px-2 text-xs"
            onClick={onReturnToWorld} aria-label="返回房间">
            <ArrowLeft className="size-3.5" />返回房间
          </Button>}
          {onReturnToProject ? (
            <Button
              variant="ghost" size="sm" className="h-8 shrink-0 gap-1 rounded-full px-2 text-xs"
              onClick={onReturnToProject} aria-label="返回项目"
              title={projectName ? `返回项目：${projectName}` : "返回项目"}
            >
              <ArrowLeft className="size-3.5" />
              返回项目
            </Button>
          ) : null}
          {onReturnToParentSession ? (
            <Button variant="ghost" size="sm" className="h-8 shrink-0 gap-1 rounded-full px-2 text-xs" onClick={onReturnToParentSession}>
              <ArrowLeft className="size-3.5" />
              返回主会话
            </Button>
          ) : null}
          <span
            className={cn('min-w-0 flex-1 truncate text-sm font-medium text-foreground', toolbarTarget && 'text-center')}
            title={title || "New Session"}
          >
            {title || "New Session"}
          </span>
        </div>

        {!mobileBack && (agentTeamsStatus || childSessions.length > 0) ? (
          <div className="flex h-9 shrink-0 items-stretch border-l border-r border-border/80" role="tablist" aria-label="Agent 协作状态">
            {agentTeamsStatus}
            <CoordinatorWorkersSummary workers={childSessions} onOpen={onOpenWorkers} active={coordinatorWorkersActive} />
          </div>
        ) : null}

        <div className="flex shrink-0 items-center gap-1" role="group" aria-label="会话功能按钮">
          {sessionActions}
          {appWorkbenchAction}
          <SessionToolPlacement host={inGutter ? toolHost : null}>
          {visible.filter(id => id !== 'ask').map(id => <ToolShortcut key={id} id={id} active={tools?.view === id} unread={notifications.includes(id) && tools?.view !== id}
            count={id === 'browser' || id === 'tasks' || id === 'results' ? counts[id] : undefined} onClick={() => activate(id)} />)}
          {terminalShortcut && <SessionTerminalButton session={terminalSession} />}
          {visible.includes('ask') && <ToolShortcut id="ask" active={tools?.view === 'ask'} unread={notifications.includes('ask') && tools?.view !== 'ask'} onClick={() => activate('ask')} />}
          {tools?.target && tools.view === 'build' && <BuildContent target={tools.target} operations={operations}/>}
          {buildShortcut && <button className="session-tool-button" title="构建与调试" aria-label="构建与调试" aria-pressed={tools?.view === 'build'} onClick={() => tools?.select('build')}><BuildIcon size={16}/></button>}
          <DropdownMenu modal={Boolean(mobileBack)} open={menuOpen} onOpenChange={setMenuOpen}>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className={mobileBack ? 'moss-mobile-round' : inGutter ? 'session-tool-button' : 'h-8 w-8 rounded-full'} aria-label="打开会话操作" title="会话操作">
                <span className="relative">
                  {transcriptCopied ? <Check className="size-3.5 text-primary" /> : <Ellipsis className="size-3.5" />}
                  {moreNews && <span className="absolute -right-1 -top-1 size-1.5 rounded-full bg-primary"><span className="sr-only">有新消息</span></span>}
                </span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side={inGutter ? 'left' : 'bottom'} align="end" className="w-48 max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto" onCloseAutoFocus={event => {
              if (openingPanel.current) event.preventDefault();
              openingPanel.current = false;
            }}>
              {tools && <>
                {more.map(id => {
                  const Icon = toolIcons[id];
                  return <DropdownMenuItem key={id} onSelect={() => openPanel(() => activate(id))}>
                    <Icon />{mobileBack && id === 'workspace' ? '工作区与结果' : toolLabels[id]}
                    {id === 'browser' && browserTabs > 0 && <span className="text-xs tabular-nums text-muted-foreground">{browserTabs}</span>}
                    {tools.view === id ? <Check className="ml-auto" /> : notifications.includes(id) && <span className="ml-auto size-1.5 rounded-full bg-primary" />}
                  </DropdownMenuItem>;
                })}
                {hasOperations && !buildShortcut && (mobileBack || !tools ? <AppAuthoringOperations operations={operations} inMenu /> :
                  <DropdownMenuItem onSelect={() => tools.select('build')}><BuildIcon />构建与调试</DropdownMenuItem>)}
                {(more.length > 0 || hasOperations) && <DropdownMenuSeparator />}
              </>}
              {mobileBack && !tools && <DropdownMenuItem onSelect={() => openPanel(onToggleRight)}><PanelRightOpen />工作区与结果</DropdownMenuItem>}
              {mobileBack && childSessions.length > 0 && <DropdownMenuItem onSelect={() => openPanel(onOpenWorkers)}><Activity />协作状态</DropdownMenuItem>}
              {!tools && <DropdownMenuItem disabled={!onSideQuestion} onSelect={() => onSideQuestion && openPanel(onSideQuestion)}><MessageSquareText />侧问</DropdownMenuItem>}
              {!tools && <DropdownMenuItem disabled={!onOutline} onSelect={() => onOutline && openPanel(onOutline)}><ListTree />会话大纲</DropdownMenuItem>}
              {sessionNavigation && <DropdownMenuSub>
                <DropdownMenuSubTrigger><ListTree />会话导航</DropdownMenuSubTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuSubContent aria-label="会话导航" collisionPadding={8}>
                    {([-1, 1] as const).map(direction =>
                      <DropdownMenuItem key={direction} disabled={!onStepPrompt} onSelect={() => onStepPrompt?.(direction)}>
                        {direction < 0 ? '上一个提问' : '下一个提问'}
                        <DropdownMenuShortcut>{/Mac/.test(navigator.platform) ? '⌘⌥' : 'Ctrl+Alt+'}{direction < 0 ? '↑' : '↓'}</DropdownMenuShortcut>
                      </DropdownMenuItem>)}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem disabled={!sessionNavigation.previous} onSelect={sessionNavigation.previous}>上一个会话</DropdownMenuItem>
                    <DropdownMenuItem disabled={!sessionNavigation.next} onSelect={sessionNavigation.next}>下一个会话</DropdownMenuItem>
                  </DropdownMenuSubContent>
                </DropdownMenuPortal>
              </DropdownMenuSub>}
              {!tools && onRecap && <DropdownMenuItem onSelect={() => openPanel(onRecap)}><MessageSquareText />回顾会话</DropdownMenuItem>}
              {!tools && <DropdownMenuItem disabled={!sessionInfo} onSelect={() => openPanel(() => setStatusOpen(true))}><Activity />会话状态</DropdownMenuItem>}
              <DropdownMenuSeparator />
              <DropdownMenuSub>
                <DropdownMenuSubTrigger disabled={!onToolDisplayModeChange || toolDisplaySettingBusy}>
                  <Wrench />工具展示<span className="ml-auto text-xs text-muted-foreground">{TOOL_DISPLAY_MODE_LABELS[toolDisplayMode]}</span>
                </DropdownMenuSubTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuSubContent aria-label="工具展示" collisionPadding={8}>
                    <DropdownMenuRadioGroup value={sessionToolDisplayMode ?? 'global'} onValueChange={value =>
                      onToolDisplayModeChange?.(value === 'global' ? null : value as ToolDisplayMode)}>
                      <DropdownMenuRadioItem value="global">跟随全局（{TOOL_DISPLAY_MODE_LABELS[globalToolDisplayMode]}）</DropdownMenuRadioItem>
                      {(['expanded', 'collapsed', 'merged'] as const).map(mode =>
                        <DropdownMenuRadioItem key={mode} value={mode}>{TOOL_DISPLAY_MODE_LABELS[mode]}</DropdownMenuRadioItem>)}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuSubContent>
                </DropdownMenuPortal>
              </DropdownMenuSub>
              {onTogglePin && <DropdownMenuItem onSelect={onTogglePin}><Pin />{isPinned ? '取消置顶会话' : '置顶会话'}</DropdownMenuItem>}
              <DropdownMenuItem disabled={!messages.length} onSelect={() => void handleCopyTranscript()}><Copy />复制全部对话</DropdownMenuItem>
              <DropdownMenuItem disabled={!onExport} onSelect={() => void onExport?.()}><Download />导出会话</DropdownMenuItem>
              {!terminalShortcut && <SessionTerminalActions session={terminalSession} onOpened={() => setMenuOpen(false)} />}
              {tools && <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => openPanel(() => tools.select('settings'))}><toolIcons.settings />会话设置</DropdownMenuItem>
              </>}
            </DropdownMenuContent>
          </DropdownMenu>
          </SessionToolPlacement>
          {statusOpen && <SessionDialog draggable wide title="会话状态" onClose={() => setStatusOpen(false)}>
            {sessionInfo}
          </SessionDialog>}
          {!tools && !mobileBack && <Tooltip>
            <TooltipTrigger asChild>
              <span className="inline-flex">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 rounded-full"
                  onClick={onToggleRight}
                  aria-label={`${rightCollapsed ? "展开" : "收起"}${rightPanelName}`}
                >
                  {rightCollapsed ? <PanelRightOpen className="size-3.5" /> : <PanelRightClose className="size-3.5" />}
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>{`${rightCollapsed ? "展开" : "收起"}${rightPanelName}`}</TooltipContent>
          </Tooltip>}
        </div>
      </div>
    </div>
  );
  return toolbarTarget ? createPortal(toolbar, toolbarTarget) : toolbar;
}

function SessionToolPlacement({ host, children }: { host?: HTMLElement | null; children: React.ReactNode }) {
  return host ? createPortal(<nav aria-label="会话工具" className="pointer-events-auto flex flex-col items-center gap-[3px]">{children}</nav>, host) : children;
}

export function ComposerPanel({
  value,
  loading,
  readOnlyReason,
  composerIntent,
  hasActiveSession,
  enterpriseEnabled = false,
  newSessionMode = 'local',
  sessionAgentMode = 'local',
  onNewSessionModeChange,
  sessionId,
  attachments: externalAttachments,
  onAttachmentsChange,
  choices: externalChoices,
  onChoicesChange,
  workspace,
  onWorkspaceChange,
  workspaceOptions,
  onChange,
  onComposerIntentChange,
  permissionMode,
  onPermissionModeChange,
  permissionModeChanging = false,
  onSend,
  onStop,
  installedAssistants,
  onInteraction,
  onRecap,
  onRunCommand,
  currentModel,
  onModelChange,
  modelSettings,
  sessionUsage,
  selectedAssistant,
  onSelectAssistant,
  onClearAssistant,
  onOpenExpertHub,
  onOpenAgentManager,
  onOpenSkillHub,
  allowSkillSelection = true,
  className,
  contextUsage,
  homeComposerMode = 'chat',
  homeShortcuts,
  plainConversation = false,
}: {
  value: string;
  loading: boolean;
  readOnlyReason?: string | null;
  composerIntent: ComposerIntent;
  hasActiveSession: boolean;
  enterpriseEnabled?: boolean;
  newSessionMode?: 'local' | 'remote-direct';
  sessionAgentMode?: 'local' | 'remote-direct';
  onNewSessionModeChange?: (mode: 'local' | 'remote-direct') => void;
  sessionId?: string;
  attachments?: Array<{ name: string; path: string }>;
  onAttachmentsChange?: (attachments: Array<{ name: string; path: string }>) => void;
  choices?: ComposerChoices;
  onChoicesChange?: (choices: ComposerChoices) => void;
  workspace?: string;
  workspaceOptions?: string[];
  onWorkspaceChange?: (workspace: string | undefined) => void;
  onChange: (value: string) => void;
  onComposerIntentChange: (intent: ComposerIntent) => void;
  permissionMode: PermissionMode;
  onPermissionModeChange: (mode: PermissionMode) => void | Promise<boolean | void>;
  permissionModeChanging?: boolean;
  installedAssistants?: InstalledAssistant[];
  selectedAssistant?: InstalledAssistant | null;
  onSelectAssistant?: (assistant: InstalledAssistant) => void;
  onClearAssistant?: () => void;
  onOpenExpertHub?: () => void;
  onOpenAgentManager?: () => void;
  onOpenSkillHub?: () => void;
  allowSkillSelection?: boolean;
  onSend: (files?: Array<{ name: string; path: string }>, skills?: SkillMentionItem[], agent?: DesktopAgentDefinition) => void;
  onStop?: () => void;
  onInteraction?: SendInteraction;
  onRecap?: () => void;
  onRunCommand?: (prompt: string) => Promise<void>;
  currentModel?: string;
  onModelChange?: (model: string) => Promise<void>;
  modelSettings?: SessionModelSettings;
  sessionUsage?: SessionUsageSummary | null;
  className?: string;
  contextUsage?: ContextUsageInfo | null;
  homeComposerMode?: 'chat' | 'project-create';
  homeShortcuts?: HomeShortcutOptions;
  plainConversation?: boolean;
}) {
  const [internalAttachments, setInternalAttachments] = React.useState<Array<{ name: string; path: string }>>([]);
  const attachments = externalAttachments ?? internalAttachments;
  const attachmentsRef = React.useRef(attachments);
  attachmentsRef.current = attachments;
  const setAttachments = React.useCallback((
    updater: Array<{ name: string; path: string }> | ((prev: Array<{ name: string; path: string }>) => Array<{ name: string; path: string }>)
  ) => {
    const next = typeof updater === 'function' ? updater(attachmentsRef.current) : updater;
    attachmentsRef.current = next;
    if (onAttachmentsChange) onAttachmentsChange(next);
    else setInternalAttachments(next);
  }, [onAttachmentsChange]);
  const composerId = React.useRef<string>('composer-' + Math.random().toString(36).slice(2));
  const importGeneration = React.useRef(0);
  const pendingImports = React.useRef(0);
  const [importingFiles, setImportingFiles] = React.useState(false);
  const [attachmentError, setAttachmentError] = React.useState('');
  const [draggingFiles, setDraggingFiles] = React.useState(false);
  const [screenCaptureBusy, setScreenCaptureBusy] = React.useState(false);
  const captureRequest = React.useRef<string | null>(null);
  React.useLayoutEffect(() => {
    setScreenCaptureBusy(false);
    return () => {
      const id = captureRequest.current;
      captureRequest.current = null;
      if (id && !window.mossWeb) void window.agentDesktop.screenCapture?.abort?.(id)?.catch(() => {});
    };
  }, [sessionId, readOnlyReason]);
  React.useEffect(() => {
    importGeneration.current += 1;
    pendingImports.current = 0;
    setImportingFiles(false); setAttachmentError(''); setDraggingFiles(false);
    return () => { importGeneration.current += 1; };
  }, [sessionId]);
  const toolApps = React.useContext(AppToolSelectionContext);
  const { selection: appSelection, select: selectAppResource } = React.useContext(AppComposerContext);
  const installedApps = React.useContext(InstalledAppsContext);
  const hasResourceProviders = React.useMemo(() => installedApps.some(app =>
    app.enabled && app.contributes?.resourceProviders?.some(provider => provider.listAction)
  ), [installedApps]);
  const workflowsAvailable = (hasActiveSession ? sessionAgentMode : newSessionMode) === 'local' && hasResourceProviders;
  const isHomeComposer = !hasActiveSession;
  const mobileComposer = typeof document !== 'undefined' && document.documentElement.classList.contains('moss-mobile');
  const [contextOpen, setContextOpen] = React.useState(false);
  React.useEffect(() => setContextOpen(false), [sessionId]);
  const latestValue = React.useRef(value);
  latestValue.current = value;
  const latestSelection = React.useRef(appSelection); latestSelection.current = appSelection;
  const [interactionPending, setInteractionPending] = React.useState(false);
  const interactionLock = React.useRef(false);
  React.useEffect(() => { setInteractionPending(false); interactionLock.current = false; }, [sessionId]);
  // The main composer always sends to the current conversation; scheduling is automatic.
  const submitDisabled =
    (!value.trim() && (plainConversation || attachments.length === 0)) || Boolean(readOnlyReason) || importingFiles || (!plainConversation && toolApps.pending) || interactionPending;
  const [appCommands, setAppCommands] = React.useState<SlashCommand[]>([]);
  const [unavailableCommand, setUnavailableCommand] = React.useState('');
  React.useEffect(() => setUnavailableCommand(''), [sessionId, value]);
  const [slashCommandFilter, setSlashCommandFilter] = React.useState<string | null>(null);
  const showSlashCommands = slashCommandFilter !== null && slashCommandFilter === value;
  React.useEffect(() => {
    setAppCommands([]);
    if (!sessionId || !showSlashCommands || plainConversation) return;
    let active = true;
    const refresh = () => {
      void window.agentDesktop.listAppCommands({ sessionId }).then(items => {
        if (active) setAppCommands(items.map(item => ({ name: '/' + item.name, description: item.description })));
      }).catch(() => {});
    };
    refresh();
    const timer = setInterval(refresh, 10000);
    return () => { active = false; clearInterval(timer); };
  }, [sessionId, showSlashCommands, plainConversation]);
  const canRunSessionCommands = Boolean(sessionId && sessionAgentMode === 'local' && onRunCommand);
  const slashCommands = React.useMemo(() => {
    if (!showSlashCommands) return [];
    const commands: SlashCommand[] = [];
    if (onRecap) commands.push({ name: '/recap', description: '回顾会话' });
    if (plainConversation) return filterSlashCommands(commands, slashCommandFilter);
    if (canRunSessionCommands) {
      commands.push(...sessionSlashCommands, { name: '/plan', description: '进入计划模式' });
    }
    const reserved = new Set(['/recap', '/plan', ...sessionSlashCommandNames, ...unavailableComposerCommands]);
    for (const command of appCommands) {
      const name = command.name.toLowerCase();
      if (reserved.has(name)) continue;
      commands.push(command);
      reserved.add(name);
    }
    return filterSlashCommands(commands, slashCommandFilter);
  }, [appCommands, canRunSessionCommands, onRecap, plainConversation, showSlashCommands, slashCommandFilter]);
  const [slashCommandIndex, setSlashCommandIndex] = React.useState(0);
  const selectedSlashIndex = Math.min(slashCommandIndex, Math.max(0, slashCommands.length - 1));
  const selectSlashCommand = (command: string) => {
    onChange(command + ' ');
    setSlashCommandFilter(null);
    setSlashCommandIndex(0);
  };
  const [mentionFilter, setMentionFilter] = React.useState<string | null>(null);
  const [mentionIndex, setMentionIndex] = React.useState(0);
  const [mentionItems, setMentionItems] = React.useState<WorkspaceMentionItem[]>([]);
  const [mentionTab, setMentionTab] = React.useState<ComposerMentionTab>(
    hasActiveSession ? "files" : "skills",
  );
  const [pickerQuery, setPickerQuery] = React.useState<string | null>(null);
  const resourceQuery = mentionTab === 'workflows' && mentionFilter !== null ? mentionFilter : pickerQuery;
  const appResources = useAppComposerResources(sessionId, workspace, workflowsAvailable ? resourceQuery : null);
  const [skillItems, setSkillItems] = React.useState<SkillMentionItem[]>([]);
  const [internalChoices, setInternalChoices] = React.useState<ComposerChoices>({ skills: [], agent: null });
  const choices = externalChoices ?? internalChoices;
  const choicesRef = React.useRef(choices); choicesRef.current = choices;
  const setChoices = (next: ComposerChoices) => { choicesRef.current = next; (onChoicesChange ?? setInternalChoices)(next); };
  const selectedSkills = choices.skills;
  const setSelectedSkills = (value: React.SetStateAction<SkillMentionItem[]>) => setChoices({ ...choicesRef.current,
    skills: typeof value === 'function' ? value(choicesRef.current.skills) : value });
  const [agentItems, setAgentItems] = React.useState<DesktopAgentDefinition[]>([]);
  const selectedAgent = choices.agent;
  const setSelectedAgent = (value: React.SetStateAction<DesktopAgentDefinition | null>) => setChoices({ ...choicesRef.current,
    agent: typeof value === 'function' ? value(choicesRef.current.agent) : value });
  const [skillsLoading, setSkillsLoading] = React.useState(false);
  const [addMenuOpen, setAddMenuOpen] = React.useState(false);
  const [resourcePickerTab, setResourcePickerTab] = React.useState<ComposerResourceTab | null>(null);
  const skillsLoadedRef = React.useRef(false);
  const agentLoadGeneration = React.useRef(0);
  const workspaceRootRef = React.useRef<string | null>(null);
  const canSelectAgents = !plainConversation && composerIntent === 'boss'
    && (hasActiveSession ? sessionAgentMode === 'local' : newSessionMode === 'local');
  const mentionTabs = React.useMemo(() => getComposerMentionTabs({
    includeFiles: hasActiveSession,
    includeAgents: canSelectAgents,
    includeSkills: allowSkillSelection,
    includeAssistants: !hasActiveSession && Boolean(onSelectAssistant),
    includeWorkflows: workflowsAvailable,
    includeApps: toolApps.enabled,
  }), [toolApps.enabled, workflowsAvailable, allowSkillSelection, canSelectAgents, hasActiveSession, onSelectAssistant]);
  const defaultPlaceholder = React.useMemo(() => getDefaultComposerPlaceholder({
    hasActiveSession,
    includeAgents: canSelectAgents,
    includeSkills: allowSkillSelection,
    includeAssistants: !hasActiveSession && Boolean(onSelectAssistant),
    includeWorkflows: workflowsAvailable,
    includeApps: toolApps.enabled,
  }), [toolApps.enabled, workflowsAvailable, allowSkillSelection, canSelectAgents, hasActiveSession, onSelectAssistant]);

  React.useEffect(() => {
    if (!mentionTabs.includes(mentionTab)) setMentionTab(mentionTabs[0]);
  }, [mentionTab, mentionTabs]);

  const loadInstalledSkills = React.useCallback(async () => {
    if (skillsLoadedRef.current) return;
    skillsLoadedRef.current = true;
    setSkillsLoading(true);
    try {
      const res = await window.agentDesktop.getInstalledSkills() as
        { success?: boolean; data?: SkillMentionItem[] } | undefined;
      if (res?.success && Array.isArray(res.data)) {
        setSkillItems(res.data);
      }
    } catch {
      skillsLoadedRef.current = false;
    } finally {
      setSkillsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (allowSkillSelection) void loadInstalledSkills();
  }, [allowSkillSelection, loadInstalledSkills]);

  React.useEffect(() => {
    if (!plainConversation && !allowSkillSelection) setSelectedSkills([]);
  }, [plainConversation, allowSkillSelection]);

  const loadAgents = React.useCallback(async () => {
    const generation = ++agentLoadGeneration.current;
    if (!canSelectAgents) {
      setAgentItems([]);
      setSelectedAgent(null);
      return;
    }
    try {
      const agentsApi = window.agentDesktop.agents;
      if (!agentsApi) return;
      const catalog = await agentsApi.list({
        sessionId,
        workspace,
      });
      if (generation !== agentLoadGeneration.current) return;
      const activeAgents = catalog.agents.filter((agent) => agent.active);
      setAgentItems(activeAgents);
      setSelectedAgent((current) => current
        ? activeAgents.find((agent) => agent.agentType === current.agentType) || { ...current, active: false }
        : null);
    } catch {
      if (generation !== agentLoadGeneration.current) return;
      setAgentItems([]);
      setSelectedAgent(current => current ? { ...current, active: false } : null);
    }
  }, [canSelectAgents, sessionId, workspace]);

  React.useEffect(() => {
    if (plainConversation) return;
    void loadAgents();
    const unsubscribe = window.agentDesktop.agents?.onChanged?.(() => { void loadAgents(); });
    return () => { agentLoadGeneration.current++; unsubscribe?.(); };
  }, [plainConversation, loadAgents]);

  const mentionDirPart = React.useMemo(() => {
    if (mentionFilter === null) return null;
    const idx = mentionFilter.lastIndexOf("/");
    return idx >= 0 ? mentionFilter.slice(0, idx) : "";
  }, [mentionFilter]);

  const [mentionNotice, setMentionNotice] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (mentionDirPart === null) {
      setMentionItems([]);
      setMentionNotice(null);
      return;
    }
    if (!sessionId) {
      setMentionItems([]);
      setMentionNotice(null);
      return;
    }
    let cancelled = false;
    const load = async () => {
      try {
        let dirPath: string | undefined;
        if (mentionDirPart) {
          if (!workspaceRootRef.current) {
            const rootRes = await window.agentDesktop.listWorkspaceDir({ sessionId });
            if (cancelled) return;
            workspaceRootRef.current = rootRes?.root ?? null;
          }
          if (!workspaceRootRef.current) return;
          dirPath = `${workspaceRootRef.current}/${mentionDirPart}`;
        }
        const res = await window.agentDesktop.listWorkspaceDir({ sessionId, dirPath });
        if (cancelled) return;
        if (res?.root) workspaceRootRef.current = res.root;
        const items = Array.isArray(res?.items) ? res.items : [];
        setMentionItems(items);
        if (res?.remote) {
          setMentionNotice("云端模式暂不支持浏览工作区文件");
        } else if (items.length === 0) {
          setMentionNotice(mentionDirPart ? "该目录为空" : "工作区目前没有文件");
        } else {
          setMentionNotice(null);
        }
      } catch (err) {
        console.warn("[mention] listWorkspaceDir failed:", err);
        if (!cancelled) {
          setMentionItems([]);
          setMentionNotice("无法读取工作区文件列表");
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [mentionDirPart, sessionId]);

  const mentionBase = mentionFilter !== null
    ? mentionFilter.slice(mentionFilter.lastIndexOf("/") + 1).toLowerCase()
    : "";
  const visibleMentionItems = React.useMemo(() => {
    if (mentionFilter === null) return [];
    const prefixMatches = mentionItems.filter((item) => item.name.toLowerCase().startsWith(mentionBase));
    const containsMatches = mentionItems.filter(
      (item) => !item.name.toLowerCase().startsWith(mentionBase) && item.name.toLowerCase().includes(mentionBase),
    );
    return [...prefixMatches, ...containsMatches].slice(0, 8);
  }, [mentionBase, mentionFilter, mentionItems]);

  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);
  const [voiceProvider, setVoiceProvider] = React.useState<VoiceInputProvider | null>(null);
  React.useEffect(() => {
    let active = true;
    setVoiceProvider(null);
    if (mobileComposer) return () => { active = false; };
    const provider = createSystemVoiceInputProvider();
    if (!provider) return () => { active = false; };
    void Promise.resolve(provider.isAvailable()).then(available => {
      if (active && available) setVoiceProvider(provider);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [mobileComposer]);
  const [voiceState, setVoiceState] = React.useState<VoiceInputState>('idle');
  const voiceSessionRef = React.useRef<{
    provider: VoiceInputProvider;
    controls?: { stop: () => void; cancel: () => void };
    rangeStart: number;
    rangeEnd: number;
    interimText: string;
    userEdited: boolean;
    stopRequested: boolean;
  } | null>(null);
  const voiceGenerationRef = React.useRef(0);

  const setVoiceValue = React.useCallback((nextValue: string, caret: number) => {
    latestValue.current = nextValue;
    onChange(nextValue);
    requestAnimationFrame(() => {
      const field = textareaRef.current;
      if (!field?.isConnected) return;
      field.focus();
      field.setSelectionRange(caret, caret);
    });
  }, [onChange]);

  const stopVoiceInput = React.useCallback((cancel = false) => {
    const session = voiceSessionRef.current;
    if (!session) return;
    session.stopRequested = true;
    setVoiceState('stopping');
    if (cancel) session.controls?.cancel();
    else session.controls?.stop();
  }, []);

  const startVoiceInput = React.useCallback(async () => {
    if (!voiceProvider || readOnlyReason || loading) return;
    if (!await voiceProvider.isAvailable()) return;
    const field = textareaRef.current;
    const start = field?.selectionStart ?? value.length;
    const end = field?.selectionEnd ?? start;
    const generation = ++voiceGenerationRef.current;
    const session = {
      provider: voiceProvider,
      controls: undefined as { stop: () => void; cancel: () => void } | undefined,
      rangeStart: start,
      rangeEnd: end,
      interimText: '',
      userEdited: false,
      stopRequested: false,
    };
    voiceSessionRef.current = session;
    setVoiceState('listening');
    field?.focus();

    const isCurrent = () => voiceGenerationRef.current === generation && voiceSessionRef.current === session;
    const handleInterim = (text: string) => {
      if (!isCurrent() || session.userEdited) return;
      let current = latestValue.current;
      if (session.interimText && current.slice(session.rangeStart, session.rangeEnd) === session.interimText) {
        current = current.slice(0, session.rangeStart) + current.slice(session.rangeEnd);
      }
      const insertion = voiceTextForInsertion(current, session.rangeStart, text);
      const next = replaceVoiceRange(current, session.rangeStart, session.rangeStart, insertion);
      session.rangeStart = next.start;
      session.rangeEnd = next.end;
      session.interimText = insertion;
      setVoiceValue(next.value, next.end);
    };
    const handleFinal = (text: string) => {
      if (!isCurrent() || !text.trim()) return;
      let current = latestValue.current;
      let insertionStart = session.rangeStart;
      if (!session.userEdited && session.interimText && current.slice(session.rangeStart, session.rangeEnd) === session.interimText) {
        current = current.slice(0, session.rangeStart) + current.slice(session.rangeEnd);
      } else if (session.userEdited) {
        insertionStart = textareaRef.current?.selectionStart ?? current.length;
      }
      const insertion = voiceTextForInsertion(current, insertionStart, text);
      const next = replaceVoiceRange(current, insertionStart, insertionStart, insertion);
      session.rangeStart = next.end;
      session.rangeEnd = next.end;
      session.interimText = '';
      setVoiceValue(next.value, next.end);
    };
    const handleError = (error: Error) => {
      if (!isCurrent()) return;
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('moss:toast', {
          detail: { message: error.message, severity: 'error', durationMs: 5000 },
        }));
      }
      setVoiceState('error');
    };
    const handleEnd = () => {
      if (!isCurrent()) return;
      voiceSessionRef.current = null;
      setVoiceState(current => current === 'error' ? current : 'idle');
    };

    try {
      const controls = await voiceProvider.start({
        onInterim: handleInterim,
        onFinal: handleFinal,
        onError: handleError,
        onEnd: handleEnd,
      });
      if (!isCurrent()) {
        controls.cancel();
        return;
      }
      session.controls = controls;
      if (session.stopRequested) controls.stop();
    } catch (error) {
      handleError(error instanceof Error ? error : new Error(String(error)));
      handleEnd();
    }
  }, [loading, readOnlyReason, setVoiceValue, value, voiceProvider]);

  React.useEffect(() => {
    return () => {
      voiceGenerationRef.current += 1;
      voiceSessionRef.current?.controls?.cancel();
      voiceSessionRef.current = null;
    };
  }, [sessionId, mobileComposer]);

  const mentionAnchorRef = React.useRef<HTMLDivElement | null>(null);
  React.useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    const maxHeight = isHomeComposer && !mobileComposer ? 240 : 120;
    const resize = () => {
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, maxHeight)}px`;
    };
    resize();
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      resize();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [value, isHomeComposer, mobileComposer, defaultPlaceholder, loading, readOnlyReason, homeComposerMode, composerIntent]);

  const visibleSkillItems = React.useMemo(() => {
    if (mentionFilter === null || !allowSkillSelection) return [];
    const query = mentionFilter.toLowerCase();
    return getSelectableInstalledSkills(skillItems)
      .filter((skill) =>
        !query
        || (skill.displayName || skill.name).toLowerCase().includes(query)
        || (skill.description || "").toLowerCase().includes(query))
      .slice(0, 8);
  }, [allowSkillSelection, mentionFilter, skillItems]);

  const visibleAgentItems = React.useMemo(() => {
    if (mentionFilter === null || !canSelectAgents) return [];
    const query = mentionFilter.toLocaleLowerCase('zh-Hans-CN');
    return agentItems
      .filter((agent) => !query || [agent.agentType, agent.description, agent.source]
        .some((value) => String(value || '').toLocaleLowerCase('zh-Hans-CN').includes(query)))
      .slice(0, 8);
  }, [agentItems, canSelectAgents, mentionFilter]);

  const visibleAssistantItems = React.useMemo(() => {
    if (mentionFilter === null || hasActiveSession) return [];
    const query = mentionFilter.toLocaleLowerCase('zh-Hans-CN');
    return getSelectableInstalledAssistants(installedAssistants ?? [])
      .filter((assistant) => !query || [
        assistant.displayName,
        assistant.name,
        assistant.description,
        assistant.category,
      ].some((value) => String(value || '').toLocaleLowerCase('zh-Hans-CN').includes(query)))
      .slice(0, 8);
  }, [hasActiveSession, installedAssistants, mentionFilter]);

  const [mentionServiceAppId, setMentionServiceAppId] = React.useState<string | null>(null);
  const mentionServiceApp = toolApps.apps.find(app => toolAppId(app) === mentionServiceAppId);
  React.useEffect(() => { if (mentionFilter === null || mentionTab !== 'apps' || !mentionServiceApp) setMentionServiceAppId(null) }, [mentionFilter, mentionTab, mentionServiceApp]);
  const pickerGroups = ['应用', '工具'];
  const visibleToolApps = getToolPickerItems(toolApps.apps, mentionFilter || '', toolApps.selectedIds, toolApps.selectedServiceIds || [], mentionServiceAppId)
    .filter(item => item.available).map(item => ({ ...item, discoveryGroup: getAppKind(item.app) === 'tool' ? '工具' : '应用' }))
    .sort((a, b) => pickerGroups.indexOf(a.discoveryGroup) - pickerGroups.indexOf(b.discoveryGroup));
  const leaveServiceMenu = () => { setMentionServiceAppId(null); setMentionIndex(0); textareaRef.current?.focus() };
  const replaceMentionQuery = React.useCallback((replacement: string) => {
    const field = textareaRef.current;
    const caret = field?.selectionStart ?? value.length;
    const mention = pendingFileMention(value, caret);
    if (!mention) return false;
    onChange(value.slice(0, mention.start) + replacement + value.slice(caret));
    requestAnimationFrame(() => {
      if (!field?.isConnected) return;
      field.focus();
      const nextCaret = mention.start + replacement.length;
      field.setSelectionRange(nextCaret, nextCaret);
    });
    return true;
  }, [onChange, value]);

  const applyAppMention = (resource: AppComposerResource) => {
    selectAppResource(resource);
    replaceMentionQuery('');
    setMentionFilter(null); setMentionIndex(0);
  };
  const activeMentionItemCount = mentionTab === 'apps' ? visibleToolApps.length : mentionTab === 'workflows' ? appResources.items.length : mentionTab === 'files'
    ? visibleMentionItems.length
    : mentionTab === 'agents'
      ? visibleAgentItems.length
    : mentionTab === 'skills'
      ? visibleSkillItems.length
    : mentionTab === 'assistants'
        ? visibleAssistantItems.length
        : 0;

  React.useEffect(() => {
    setMentionIndex(index => Math.min(index, Math.max(0, activeMentionItemCount - 1)));
  }, [activeMentionItemCount]);

  const applyMention = React.useCallback((item: WorkspaceMentionItem) => {
    const isDir = item.type === "directory";
    const encoded = encodeFileMention(item.relativePath + (isDir ? "/" : ""));
    if (!encoded) {
      setAttachmentError("此文件名无法用 @ 引用，请使用附件选择文件。");
      setMentionFilter(null);
      return;
    }
    const insert = isDir ? encoded.replace(/"$/, "") : encoded + " ";
    if (!replaceMentionQuery(insert)) return;
    setMentionIndex(0);
    setMentionFilter(isDir ? `${item.relativePath}/` : null);
  }, [replaceMentionQuery]);

  const applySkillMention = React.useCallback((skill: SkillMentionItem) => {
    setSelectedSkills((prev) => prev.some((item) => item.name === skill.name)
      ? prev.filter((item) => item.name !== skill.name)
      : [...prev, skill]);
    replaceMentionQuery('');
    setMentionFilter(null);
    setMentionIndex(0);
    setMentionTab("files");
  }, [replaceMentionQuery]);

  const applyAgentMention = React.useCallback((agent: DesktopAgentDefinition) => {
    setSelectedAgent((current) => current?.agentType === agent.agentType ? null : agent);
    replaceMentionQuery('');
    setMentionFilter(null);
    setMentionIndex(0);
    setMentionTab('files');
  }, [replaceMentionQuery]);

  const applyAssistantMention = React.useCallback((assistant: InstalledAssistant) => {
    if (selectedAssistant?.name === assistant.name) {
      onClearAssistant?.();
    } else {
      onSelectAssistant?.(assistant);
    }
    replaceMentionQuery('');
    setMentionFilter(null);
    setMentionIndex(0);
    setMentionTab("files");
  }, [replaceMentionQuery, onClearAssistant, onSelectAssistant, selectedAssistant?.name]);

  const applyToolAppMention = (item: ToolPickerItem) => {
    if (item.expandable) {
      setMentionServiceAppId(toolAppId(item.app)); setMentionIndex(0);
      replaceMentionQuery('@'); setMentionFilter(''); textareaRef.current?.focus(); return;
    }
    if (!item.available && !item.selected) return;
    if (!item.resident) { if (item.service) toolApps.toggleService?.(item.id); else toolApps.toggle(item.id); }
    replaceMentionQuery('');
    setMentionFilter(null); setMentionIndex(0);
    textareaRef.current?.focus();
  };

  const toggleSelectedSkill = React.useCallback((skill: SkillMentionItem) => {
    setSelectedSkills((prev) => prev.some((item) => item.name === skill.name)
      ? prev.filter((item) => item.name !== skill.name)
      : [...prev, skill]);
  }, []);

  const importFiles = React.useCallback(async (files: File[]) => {
    if (plainConversation || readOnlyReason || !files.length) return;
    const generation = importGeneration.current;
    pendingImports.current += 1; setImportingFiles(true); setAttachmentError('');
    try {
      const result = await collectFileAttachments(files, window.agentDesktop.fs, sessionId);
      if (generation !== importGeneration.current) return;
      setAttachments(prev => mergeFileAttachments(prev, result.attachments));
      setAttachmentError(result.errors.join('；'));
    } finally {
      if (generation === importGeneration.current) {
        pendingImports.current -= 1;
        setImportingFiles(pendingImports.current > 0);
      }
    }
  }, [plainConversation, readOnlyReason, sessionId, setAttachments]);

  const captureWebScreen = React.useCallback(async () => {
    if (!window.mossWeb || !navigator.mediaDevices?.getDisplayMedia) {
      throw new Error('当前浏览器不支持屏幕截图');
    }
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    const video = document.createElement('video');
    try {
      video.muted = true;
      video.srcObject = stream;
      await video.play();
      await new Promise(resolve => requestAnimationFrame(resolve));
      if (!video.videoWidth || !video.videoHeight) throw new Error('无法读取屏幕画面');
      const ratio = Math.min(1, 4096 / Math.max(video.videoWidth, video.videoHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(video.videoWidth * ratio));
      canvas.height = Math.max(1, Math.round(video.videoHeight * ratio));
      canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(value => value ? resolve(value) : reject(new Error('无法生成截图')), 'image/png');
      });
      return window.mossWeb.uploadFile(new File([blob], `screenshot-${Date.now()}.png`, { type: 'image/png' }));
    } finally {
      video.srcObject = null;
      stream.getTracks().forEach(track => track.stop());
    }
  }, []);

  const captureScreen = React.useCallback(async (hideMoss: boolean) => {
    if (readOnlyReason || captureRequest.current) return;
    const requestId = composerId.current + '-' + performance.now();
    captureRequest.current = requestId;
    setScreenCaptureBusy(true);
    setAttachmentError('');
    try {
      const screenshot = window.mossWeb
        ? await captureWebScreen()
        : await window.agentDesktop.screenCapture.start({ hideMoss, requestId, dark: document.documentElement.dataset.theme === 'dark' });
      if (screenshot && captureRequest.current === requestId) {
        const files = 'files' in screenshot ? screenshot.files : [screenshot];
        setAttachments(prev => mergeFileAttachments(prev, files.map(({ name, path }) => ({ name, path }))));
        textareaRef.current?.focus();
      }
    } catch (error) {
      const canceled = error instanceof DOMException && ['AbortError', 'NotAllowedError'].includes(error.name)
        || error instanceof Error && error.message === '截图已取消';
      if (!canceled && captureRequest.current === requestId) {
        const message = error instanceof Error ? error.message : String(error);
        setAttachmentError(message.replace(/^Error invoking remote method 'screen-capture:start': (?:Error: )?/, ''));
      }
    } finally {
      if (captureRequest.current === requestId) {
        captureRequest.current = null;
        setScreenCaptureBusy(false);
      }
    }
  }, [captureWebScreen, readOnlyReason, setAttachments]);

  React.useEffect(() => {
    const onShortcut = (payload: { hideMoss: boolean }) => {
      void captureScreen(payload.hideMoss === true);
    };
    const unsubscribe = window.agentDesktop.screenCapture?.onShortcut?.(onShortcut);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.shiftKey || !event.altKey || readOnlyReason) return;
      if (/Mac/.test(navigator.platform) ? !event.metaKey || event.ctrlKey : !event.ctrlKey || event.metaKey) return;
      const shortcut = screenCaptureShortcuts.find(({ key }) => event.code === `Key${key}` || event.key.toUpperCase() === key);
      if (!shortcut) return;
      event.preventDefault();
      void captureScreen(shortcut.hideMoss);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      unsubscribe?.();
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [captureScreen, readOnlyReason]);

  const handlePaste = React.useCallback((event: ClipboardEvent | React.ClipboardEvent) => {
    const clipboard = event.clipboardData;
    const files = Array.from(clipboard?.files || []);
    if (!files.length && clipboard?.items) {
      const imageItems = Array.from(clipboard.items).filter(item => item.kind === 'file' && item.type.startsWith('image/'));
      for (const [index, item] of imageItems.entries()) {
        const file = item.getAsFile();
        if (!file) continue;
        files.push(new File([file], file.name || `screenshot-${Date.now()}-${index}.png`, { type: file.type || 'image/png' }));
      }
    }
    if (!files.length) return false;
    event.preventDefault(); event.stopPropagation();
    void importFiles(files);
    return true;
  }, [importFiles]);

  React.useEffect(() => {
    if (plainConversation) return;
    pasteService.init();
    pasteService.registerHandler(composerId.current, async event => handlePaste(event));
    pasteService.setLastFocusedComponent(composerId.current);
    return () => pasteService.unregisterHandler(composerId.current);
  }, [plainConversation, handlePaste]);

  const handleDragOver = (event: React.DragEvent) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault(); event.stopPropagation();
    event.dataTransfer.dropEffect = plainConversation || readOnlyReason ? 'none' : 'copy';
    setDraggingFiles(!plainConversation && !readOnlyReason);
  };
  const handleDrop = (event: React.DragEvent) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault(); event.stopPropagation(); setDraggingFiles(false);
    void importFiles(Array.from(event.dataTransfer.files));
  };
  const handleRemoveAttachment = (index: number) => {
    setAttachments(prev => prev.filter((_, i) => i !== index));
  };
  const handleSelectFile = async () => {
    if (readOnlyReason) return;
    const generation = importGeneration.current;
    try {
      const onLocalFiles = mobileComposer && window.mossWeb ? (files: File[]) => {
        if (generation === importGeneration.current) void importFiles(files);
      } : undefined;
      const files = await window.agentDesktop.pickFiles(onLocalFiles);
      if (files.length && generation === importGeneration.current) setAttachments(prev => mergeFileAttachments(prev, files));
    } catch (error) {
      if (generation === importGeneration.current) setAttachmentError(String(error));
    }
  };

  const canSteer = !plainConversation && loading && Boolean(onInteraction);
  const sendLabel = '发送';
  const handleSendClick = (queue = false) => {
    if (submitDisabled || pendingImports.current > 0) return;
    const prompt = value.trim();
    const command = prompt.split(/\s+/, 1)[0].toLowerCase();
    const sessionCommand = sessionSlashCommandNames.has(command);
    if (prompt.toLowerCase() === '/recap' && onRecap) {
      onRecap();
      onChange('');
      setSlashCommandFilter(null);
      return;
    }
    const unsupported = unavailableComposerCommands.has(command)
      || ((sessionCommand || command === '/plan') && !canRunSessionCommands) || command === '/recap';
    if (!plainConversation && unsupported) {
      setUnavailableCommand(command);
      setSlashCommandFilter(null);
      return;
    }
    if (!plainConversation && command === '/plan') {
      if (loading || permissionModeChanging) {
        setAttachmentError('请等待当前操作完成后再切换计划模式。');
        return;
      }
      if (interactionLock.current) return;
      const description = prompt.slice(command.length).trimStart();
      setAttachmentError('');
      setSlashCommandFilter(null);
      if (permissionMode === 'plan') {
        onChange(description);
        return;
      }
      const generation = importGeneration.current;
      interactionLock.current = true;
      setInteractionPending(true);
      void (async () => {
        try {
          const applied = await onPermissionModeChange('plan');
          if (applied !== false && generation === importGeneration.current && latestValue.current === value) {
            onChange(description);
          }
        } catch (error) {
          if (generation === importGeneration.current) setAttachmentError(`切换计划模式失败。${cleanIpcErrorMessage(error)}`);
        } finally {
          if (generation === importGeneration.current) {
            interactionLock.current = false;
            setInteractionPending(false);
          }
        }
      })();
      return;
    }
    if (!queue && !sessionCommand && canSteer && onInteraction) {
      if (interactionLock.current) return;
      if (!prompt && !attachments.length) { setAttachmentError('请输入内容。'); return; }
      interactionLock.current = true; setInteractionPending(true); setAttachmentError('');
      const generation = importGeneration.current;
      const sentAttachments = attachments, sentChoices = choices, sentSelection = appSelection;
      const request = onInteraction('steer', prompt, { intent: composerIntent, files: attachments,
        skills: selectedSkills, agent: selectedAgent, agentType: selectedAgent?.agentType, appSelection, workspace });
      void request.then(() => {
        if (generation !== importGeneration.current) return;
        if (attachmentsRef.current === sentAttachments) setAttachments([]);
        if (choicesRef.current === sentChoices) setChoices({ skills: [], agent: null });
        if (latestSelection.current === sentSelection) selectAppResource(null);
      }).catch(error => {
        if (generation === importGeneration.current) setAttachmentError(`发送未完成，内容已保留。${String(error.message || error)}`);
      }).finally(() => {
        if (generation === importGeneration.current) { interactionLock.current = false; setInteractionPending(false); }
      });
      return;
    }
    if (plainConversation) {
      onSend();
      return;
    }
    if (canSelectAgents && selectedAgent?.active === false) {
      setAttachmentError('所选 Agent 已不可用，请移除或重新选择。');
      return;
    }
    const files = attachments.length > 0 ? attachments : undefined;
    onSend(
      files,
      allowSkillSelection && selectedSkills.length > 0 ? [...selectedSkills] : undefined,
      canSelectAgents ? selectedAgent || undefined : undefined,
    );
    setAttachments([]);
    setSelectedSkills([]);
    setSelectedAgent(null);
  };

  const mode = isHomeComposer && homeComposerMode === 'chat' ? homeShortcuts?.workMode : undefined;
  const selectedApps = toolApps.enabled ? describeAppSelections(toolApps.apps, toolApps.selectedIds, toolApps.selectedServiceIds || []) : [];
  const selectedIds = new Set(selectedApps.map(item => item.id));
  const modeResources = mode ? describeModeApps(toolApps.apps, mode).filter(item => !selectedIds.has(item.id)) : [];
  const hasSelectedResources = (toolApps.enabled && (modeResources.length > 0 || toolApps.selectedIds.length > 0 || (toolApps.selectedServiceIds?.length || 0) > 0 || toolApps.nextTurn)) || Boolean(appSelection) || Boolean(selectedAssistant)
    || Boolean(canSelectAgents && selectedAgent)
    || (allowSkillSelection && selectedSkills.length > 0);
  const selectedResourceIcons = hasSelectedResources ? (
    <div role="group" className="composer-selected-resources flex min-w-7 items-center gap-1 overflow-x-auto whitespace-nowrap" aria-label="已选资源">
      {[...selectedApps, ...modeResources].map(({ id, app, title, service }) => {
        const manual = selectedIds.has(id);
        const icon = <AppIcon icon={app?.icon} className="size-5" />;
        return <ResourceTooltip key={id} title={title}>
          {manual ? <button type="button" className="composer-app-icon" title={title}
            aria-label={`移除${service ? '服务' : ' App'}：${title}`}
            onClick={() => service ? toolApps.toggleService?.(id) : toolApps.toggle(id)}>{icon}</button>
            : <span role="img" tabIndex={0} className="composer-app-icon" aria-label={title}>{icon}</span>}
        </ResourceTooltip>;
      })}
      {toolApps.enabled && toolApps.nextTurn && <span className="self-center text-xs text-muted-foreground">资源变更等待应用</span>}
      {appSelection && <button type="button" className="composer-resource-chip inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 text-xs text-primary" aria-label={`移除工作流：${appSelection.title}`} title={`${appSelection.title} · 点击移除`} onClick={() => selectAppResource(null)}><GitFork className="h-3.5 w-3.5 shrink-0"/><span className="composer-resource-label truncate">{appSelection.title}</span><X className="composer-resource-remove h-3 w-3 shrink-0"/></button>}
      {canSelectAgents && selectedAgent ? (
        <button
          type="button"
          className="composer-resource-chip inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border border-violet-500/30 bg-violet-500/10 px-2.5 text-xs font-medium text-violet-700 transition-colors hover:bg-violet-500/15 dark:text-violet-300"
          onClick={() => setSelectedAgent(null)}
          aria-label={`移除 Agent：${selectedAgent.agentType}`}
          title={`Agent · ${selectedAgent.agentType} · 点击移除显式调度`}
        >
          <GitFork className="h-3.5 w-3.5 shrink-0" />
          <span className="composer-resource-label truncate">Agent · {selectedAgent.agentType}</span>
          <X className="composer-resource-remove h-3 w-3 shrink-0" />
        </button>
      ) : null}
      {selectedAssistant ? (
        <Tooltip>
          <TooltipTrigger asChild>
            {isHomeComposer && onClearAssistant ? (
              <button
                type="button"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/30 bg-primary/10 text-primary transition-colors hover:bg-primary/15 hover:text-foreground"
                onClick={onClearAssistant}
                aria-label={`移除助手：${selectedAssistant.displayName || selectedAssistant.name}`}
              >
                <AssistantAvatar assistant={selectedAssistant} className="h-4 w-4" />
              </button>
            ) : (
              <span
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/30 bg-primary/10 text-primary"
                aria-label={`当前助手：${selectedAssistant.displayName || selectedAssistant.name}`}
              >
                <AssistantAvatar assistant={selectedAssistant} className="h-4 w-4" />
              </span>
            )}
          </TooltipTrigger>
          <TooltipContent>
            {selectedAssistant.displayName || selectedAssistant.name}
            {isHomeComposer && onClearAssistant ? ' · 点击移除' : ' · 当前助手'}
          </TooltipContent>
        </Tooltip>
      ) : null}
      {allowSkillSelection ? selectedSkills.map((skill) => (
        <Tooltip key={skill.name}>
          <TooltipTrigger asChild>
            <button
              type="button"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/30 bg-primary/10 text-primary transition-colors hover:bg-primary/15 hover:text-foreground"
              onClick={() => setSelectedSkills((prev) => prev.filter((item) => item.name !== skill.name))}
              aria-label={`移除技能：${skill.displayName || skill.name}`}
            >
              <SkillIcon skill={skill} className="h-4 w-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent>{skill.displayName || skill.name} · 点击移除</TooltipContent>
        </Tooltip>
      )) : null}
    </div>
  ) : null;

  const openResourcePicker = (tab: ComposerResourceTab) => {
    if (tab === 'apps') toolApps.refresh?.();
    setAddMenuOpen(false);
    setResourcePickerTab(tab);
  };

  const screenCaptureButton = (
    <ScreenCaptureButton busy={screenCaptureBusy} disabled={Boolean(readOnlyReason)} onCapture={captureScreen}
      onPickImage={mobileComposer && window.mossWeb ? importFiles : undefined} />
  );

  const voiceInputButton = voiceProvider ? (
    <ResourceTooltip title={voiceState === 'listening' ? '停止听写' : '语音输入'}>
      <button
        type="button"
        className={cn('session-composer-icon', voiceState === 'listening' && 'text-primary')}
        aria-label={voiceState === 'listening' ? '停止听写' : '语音输入'}
        title={voiceState === 'listening' ? '停止听写' : '语音输入'}
        disabled={Boolean(readOnlyReason) || loading || voiceState === 'stopping'}
        onClick={() => {
          if (voiceState === 'listening') stopVoiceInput();
          else void startVoiceInput();
        }}
      >
        {voiceState === 'listening' || voiceState === 'stopping'
          ? <Square className="size-4" />
          : <Mic className="size-4" />}
      </button>
    </ResourceTooltip>
  ) : null;

  const newSessionAddMenu = (
    <DropdownMenu open={addMenuOpen} onOpenChange={setAddMenuOpen}>
      <ResourceTooltip title="添加内容" details={[toolApps.enabled ? '文件、模式、专家、技能、连接器和 App' : '文件、模式、专家和技能']}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted/60 text-foreground transition-colors hover:bg-muted"
            aria-label="添加内容"
          >
            {addMenuOpen ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          </button>
        </DropdownMenuTrigger>
      </ResourceTooltip>
      <DropdownMenuContent
        side="top"
        align="start"
        sideOffset={8}
        className="w-48 p-2"
        style={{ overflow: 'visible' }}
      >
        <DropdownMenuItem className="gap-3 py-2.5" onSelect={() => { void handleSelectFile(); }}>
          <Paperclip className="h-4 w-4" />
          <span className="flex-1">添加文件</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuSub>
          <DropdownMenuSubTrigger className="gap-3 py-2.5">
            <Feather className="h-4 w-4" />
            <span>模式</span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-40 p-2">
            {[chatIntentOption, ...intentOptions].map((option) => (
              <DropdownMenuItem
                key={option.id}
                className="gap-2 py-2.5"
                onSelect={() => onComposerIntentChange(option.id)}
              >
                {option.id === 'boss' ? <GitFork className="h-4 w-4" /> : <MessageSquareText className="h-4 w-4" />}
                <span className="flex-1">{option.title}</span>
                {composerIntent === option.id ? <Check className="h-4 w-4" /> : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuItem className="gap-3 py-2.5" onSelect={() => openResourcePicker('assistants')}>
          <Bot className="h-4 w-4" />
          <span className="flex-1">专家</span>
        </DropdownMenuItem>
        <DropdownMenuItem className="gap-3 py-2.5" onSelect={() => openResourcePicker('skills')}>
          <Hammer className="h-4 w-4" />
          <span className="flex-1">技能</span>
        </DropdownMenuItem>
        {toolApps.enabled && <DropdownMenuItem className="gap-3 py-2.5" onSelect={() => openResourcePicker('connectors')}><Plug className="h-4 w-4" /><span>连接器</span></DropdownMenuItem>}
        {toolApps.enabled && <DropdownMenuItem className="gap-3 py-2.5" onSelect={() => openResourcePicker('apps')}><AppIcon className="h-4 w-4" /><span>App</span></DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <>
    <div
      className={cn(
        "composer-surface min-w-0 rounded-[26px] border border-border/80 bg-card/92 backdrop-blur",
        isHomeComposer && 'composer-home-surface',
        isHomeComposer
          ? "shadow-[0_24px_80px_-44px_rgba(0,0,0,0.55)]"
          : "shadow-[0_16px_54px_-38px_rgba(0,0,0,0.45)]",
        className,
      )}
      onFocusCapture={() => pasteService.setLastFocusedComponent(composerId.current)}
      onDragLeave={event => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDraggingFiles(false); }}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {(draggingFiles || importingFiles) && <div role="status" className="px-4 pt-3 text-xs text-primary">{importingFiles ? '正在添加文件…' : '松开以添加文件'}</div>}
      {attachmentError && <div role="alert" className="px-4 pt-3 text-xs text-destructive">{attachmentError}</div>}
      {unavailableCommand && <div role="alert" className="px-4 pt-3 text-xs text-destructive">{unavailableCommand} 快捷命令在此输入框中不可用。</div>}
      <div ref={mentionAnchorRef} className="relative">
        {slashCommands.length > 0 && (
          <SlashCommandMenu
            commands={slashCommands}
            onSelect={selectSlashCommand}
            selectedIndex={selectedSlashIndex}
          />
        )}
        {mentionFilter !== null && (
          <MentionMenu
            anchorRef={mentionAnchorRef}
            tabs={mentionTabs}
            tab={mentionTab}
            onTabChange={(tab) => {
              setMentionTab(tab);
              setMentionIndex(0);
            }}
            fileItems={visibleMentionItems}
            skillItems={visibleSkillItems}
            agentItems={visibleAgentItems}
            assistantItems={visibleAssistantItems}
            appResources={appResources.items}
            selectedAppResource={appSelection}
            onSelectAppResource={applyAppMention}
            onMoreAppResources={appResources.hasMore ? appResources.more : undefined}
            toolAppParent={mentionServiceApp}
            onLeaveToolApp={leaveServiceMenu}
            toolAppItems={visibleToolApps}
            onSelectToolApp={applyToolAppMention}
            notice={visibleMentionItems.length === 0
              ? (mentionNotice ?? (sessionId ? "无匹配文件" : null))
              : null}
            selectedIndex={Math.min(mentionIndex, Math.max(0, activeMentionItemCount - 1))}
            selectedSkillNames={selectedSkills.map((skill) => skill.name)}
            selectedAgentType={selectedAgent?.agentType}
            selectedAssistantName={selectedAssistant?.name}
            onSelectFile={applyMention}
            onSelectSkill={applySkillMention}
            onSelectAgent={applyAgentMention}
            onSelectAssistant={applyAssistantMention}
          />
        )}
        <Textarea
          placeholder={
            plainConversation ? readOnlyReason || '输入消息…' : readOnlyReason
              ? readOnlyReason
              : (
            isHomeComposer
              ? homeComposerMode === 'project-create'
                    ? "描述项目目标、约束，以及希望使用的技能、专家或 App…"
                    : composerIntent === "boss"
                    ? "描述复杂任务，我会启动多个 worker 并行执行..."
                    : mobileComposer ? '想让 Moss 做什么？' : defaultPlaceholder
              : loading ? '继续补充要求…' : mobileComposer ? '输入消息…' : defaultPlaceholder
              )
          }
          value={value}
          onChange={(event) => {
            const newValue = event.target.value;
            const voiceSession = voiceSessionRef.current;
            if (voiceSession) {
              voiceSession.userEdited = true;
              voiceSession.interimText = '';
              voiceSession.rangeStart = event.target.selectionStart ?? newValue.length;
              voiceSession.rangeEnd = voiceSession.rangeStart;
            }
            onChange(newValue);
            latestValue.current = newValue;
            const caret = event.target.selectionStart ?? newValue.length;
            setSlashCommandFilter(getSlashCommandFilter(newValue, caret));
            setSlashCommandIndex(0);
            if (plainConversation) return;
            const mention = pendingFileMention(newValue, caret)?.query ?? null;
            setMentionFilter(mention);
            setMentionIndex(0);
          }}
          disabled={Boolean(readOnlyReason)}
          ref={textareaRef}
          aria-label={mobileComposer ? '消息内容' : undefined}
          data-session-composer-input={isHomeComposer ? undefined : true}
          className={cn(
            "resize-none border-0 bg-transparent px-4 pt-4 text-sm leading-6 text-foreground caret-primary placeholder:text-muted-foreground/70 focus-visible:ring-0 sm:px-5",
            isHomeComposer
              ? "min-h-[160px] max-h-[240px] overflow-y-auto pb-4 [field-sizing:fixed]"
              : "min-h-[44px] max-h-[120px] overflow-y-auto pb-3 [field-sizing:fixed]",
          )}
          rows={isHomeComposer && !mobileComposer ? 5 : 1}
          onKeyDown={(event) => {
            if (mentionFilter !== null) {
              if (mentionTab === 'apps' && mentionServiceAppId && (event.key === 'ArrowLeft' || event.key === 'Escape')) { event.preventDefault(); leaveServiceMenu(); return; }
              if (mentionTab === 'apps' && event.key === 'ArrowRight' && visibleToolApps[mentionIndex]?.expandable) { event.preventDefault(); applyToolAppMention(visibleToolApps[mentionIndex]); return; }
              if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                event.preventDefault();
                setMentionTab((prev) => event.key === "ArrowLeft"
                  ? getPreviousComposerMentionTab(mentionTabs, prev)
                  : getNextComposerMentionTab(mentionTabs, prev));
                setMentionIndex(0);
                return;
              }
              if (event.key === "Tab") {
                event.preventDefault();
                setMentionTab((prev) => getNextComposerMentionTab(mentionTabs, prev));
                setMentionIndex(0);
                return;
              }
              if (activeMentionItemCount > 0) {
                if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setMentionIndex((prev) => Math.max(0, prev - 1));
                  return;
                }
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setMentionIndex((prev) => Math.min(activeMentionItemCount - 1, prev + 1));
                  return;
                }
                if (event.key === "Enter") {
                  event.preventDefault();
                  const clamped = Math.min(mentionIndex, activeMentionItemCount - 1);
                  if (mentionTab === "files") {
                    const item = visibleMentionItems[clamped];
                    if (item) applyMention(item);
                  } else if (mentionTab === "apps") {
                    const app = visibleToolApps[clamped];
                    if (app) applyToolAppMention(app);
                  } else if (mentionTab === "workflows") {
                    const resource = appResources.items[clamped]; if (resource) applyAppMention(resource);
                  } else if (mentionTab === "agents") {
                    const agent = visibleAgentItems[clamped];
                    if (agent) applyAgentMention(agent);
                  } else if (mentionTab === "skills") {
                    const skill = visibleSkillItems[clamped];
                    if (skill) applySkillMention(skill);
                  } else if (mentionTab === "assistants") {
                    const assistant = visibleAssistantItems[clamped];
                    if (assistant) applyAssistantMention(assistant);
                  }
                  return;
                }
              }
              if (event.key === "Escape") {
                setMentionFilter(null);
                setMentionIndex(0);
                setMentionTab("files");
                return;
              }
            }
            if (slashCommandFilter && slashCommands.length && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
              if (event.key === "ArrowUp") {
                event.preventDefault();
                setSlashCommandIndex(Math.max(0, selectedSlashIndex - 1));
                return;
              }
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setSlashCommandIndex(Math.min(slashCommands.length - 1, selectedSlashIndex + 1));
                return;
              }
              if (!event.shiftKey && (event.key === "Enter" || event.key === "Tab")) {
                const selected = slashCommands[selectedSlashIndex];
                if (event.key === "Enter" && slashCommandFilter.toLowerCase() === selected.name.toLowerCase()) {
                  setSlashCommandFilter(null);
                  setSlashCommandIndex(0);
                } else {
                  event.preventDefault();
                  selectSlashCommand(selected.name);
                  return;
                }
              }
              if (event.key === "Escape") {
                setSlashCommandFilter(null);
                setSlashCommandIndex(0);
                return;
              }
            }
            if (event.key === "Escape" && loading && onStop) {
              if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 ||
                event.defaultPrevented || event.repeat ||
                event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
              event.preventDefault();
              onStop();
              return;
            }
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              if (submitDisabled) {
                return;
              }
              event.preventDefault();
              void handleSendClick();
            }
          }}
          onPaste={plainConversation ? undefined : handlePaste}
        />

      </div>

      {!isHomeComposer && (
        <div className="composer-footer px-4 py-2 sm:px-5">
          {!plainConversation && attachments.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-2">
              {attachments.map((file, index) => (
                <FilePreview sessionId={sessionId}
                  key={`${file.path}-${index}`}
                  path={file.path}
                  name={file.name}
                  onRemove={() => handleRemoveAttachment(index)}
                />
              ))}
            </div>
          )}

          <div key={sessionId} className="composer-toolbar flex items-center justify-between gap-2">
            <div className="composer-toolbar-options flex min-w-0 flex-1 items-center gap-2 overflow-x-auto">
              {voiceInputButton}
              {plainConversation ? <span className="text-sm text-muted-foreground">对话</span> : <>
                <ResourceTooltip title="上传文件">
                  <button type="button" onClick={handleSelectFile} className="session-composer-icon" aria-label="添加文件">
                    <FileUp className="size-4" />
                  </button>
                </ResourceTooltip>
                {screenCaptureButton}
                <ComposerResourceSelectionArea
                  appResources={appResources.items}
                  appResourcesAvailable={workflowsAvailable}
                  selectedAppResource={appSelection}
                  onSelectAppResource={selectAppResource}
                  onAppResourceQuery={setPickerQuery}
                  onMoreAppResources={appResources.hasMore ? appResources.more : undefined}
                  agents={agentItems}
                  selectedAgent={selectedAgent}
                  onSelectAgent={canSelectAgents ? setSelectedAgent : undefined}
                  onClearAgent={() => setSelectedAgent(null)}
                  onOpenAgentManager={onOpenAgentManager}
                  skills={skillItems}
                  selectedSkills={selectedSkills}
                  onToggleSkill={allowSkillSelection ? toggleSelectedSkill : undefined}
                  onOpenSkillHub={onOpenSkillHub}
                  skillsLoading={skillsLoading}
                />

                <PermissionModeSelector
                  triggerClassName="composer-picker-trigger session-permission"
                  value={permissionMode}
                  onChange={onPermissionModeChange}
                  disabled={loading || permissionModeChanging || Boolean(readOnlyReason)}
                />
                {selectedResourceIcons}
              </>}
            </div>

            <div className="composer-toolbar-actions ml-auto flex shrink-0 items-center justify-end gap-2">
              <ModelSelector
                compact
                currentModel={currentModel}
                onModelChange={onModelChange}
                modelSettings={modelSettings}
                disabled={Boolean(readOnlyReason) || loading || !hasActiveSession}
              />

              {contextUsage && <ContextUsageRing usage={contextUsage} onClick={() => setContextOpen(true)} />}
              {contextOpen && <ContextUsageDialog open usage={contextUsage} sessionUsage={sessionUsage} onClose={() => setContextOpen(false)} />}
              {sessionId && <SessionEffortSelector sessionId={sessionId} disabled={Boolean(readOnlyReason)} busy={loading} />}
              {!plainConversation && <CompactSessionButton onRunCommand={readOnlyReason ? undefined : onRunCommand} />}
              {canSteer && sessionAgentMode === 'local' && !readOnlyReason && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="composer-control"
                  disabled={submitDisabled}
                  onClick={() => handleSendClick(true)}
                  aria-label="加入队列"
                  title="加入队列"
                >
                  <ListPlus className="size-4" />
                  <span className="composer-control-label">加入队列</span>
                </Button>
              )}
              <div className="composer-submit-actions flex shrink-0 items-center gap-[6px]">
                {loading && (
                  <Button
                    variant="outline"
                    className="composer-control h-9 rounded-full px-3 text-muted-foreground hover:border-destructive/50 hover:text-destructive"
                    onClick={onStop}
                    aria-label="停止"
                    title="停止生成"
                  >
                    <Square className="size-3.5" />
                    <span className="composer-control-label">停止</span>
                  </Button>
                )}
                <Button
                  className="composer-control composer-send h-9 rounded-full px-3.5 sm:px-4"
                  disabled={submitDisabled}
                  onClick={() => handleSendClick()}
                  aria-label={sendLabel}
                  title={sendLabel}
                >
                  <Send className="h-4 w-4" />
                  <span className="composer-control-label">{sendLabel}</span>
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {isHomeComposer && (
        <div className="composer-home-footer px-4 py-3 sm:px-5">
          <div className="composer-home-toolbar flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 flex-nowrap items-center gap-2 overflow-x-auto composer-home-options [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {voiceInputButton}
              {!plainConversation && <>
                {newSessionAddMenu}
                {screenCaptureButton}


                <div className="composer-home-workspace min-w-0 shrink-0">
                <WorkspaceSelector
                  value={workspace}
                  options={workspaceOptions}
                  onChange={(nextWorkspace) => onWorkspaceChange?.(nextWorkspace)}
                  disabled={loading}
                />
                </div>

                <ComposerResourceSelectionArea
                  modeAppNames={modeResources.map(item => item.title)}
                  appResources={appResources.items}
                  appResourcesAvailable={workflowsAvailable}
                  selectedAppResource={appSelection}
                  onSelectAppResource={selectAppResource}
                  onAppResourceQuery={setPickerQuery}
                  onMoreAppResources={appResources.hasMore ? appResources.more : undefined}
                  assistants={installedAssistants}
                  selectedAssistant={selectedAssistant}
                  onSelectAssistant={onSelectAssistant}
                  onClearAssistant={onClearAssistant}
                  onOpenExpertHub={onOpenExpertHub}
                  agents={agentItems}
                  selectedAgent={selectedAgent}
                  onSelectAgent={canSelectAgents ? setSelectedAgent : undefined}
                  onClearAgent={() => setSelectedAgent(null)}
                  onOpenAgentManager={onOpenAgentManager}
                  skills={skillItems}
                  selectedSkills={selectedSkills}
                  onToggleSkill={allowSkillSelection ? toggleSelectedSkill : undefined}
                  onOpenSkillHub={onOpenSkillHub}
                  skillsLoading={skillsLoading}
                  triggerVisible
                  openTab={resourcePickerTab}
                  onOpenTabChange={setResourcePickerTab}
                />

                <PermissionModeSelector
                  key={sessionId || 'new-session'}
                  value={permissionMode}
                  onChange={onPermissionModeChange}
                />
                {selectedResourceIcons}
              </>}
            </div>

            <div className="composer-home-actions flex shrink-0 flex-nowrap items-center justify-end gap-2">

              <div className="composer-home-model min-w-0">
              <ModelSelector
                compact={mobileComposer}
                currentModel={currentModel}
                onModelChange={onModelChange}
                modelSettings={modelSettings}
                disabled={loading || Boolean(readOnlyReason)}
              />
              </div>

              <ResourceTooltip title={loading ? '补充' : '发送消息'} details={loading ? ['在当前轮下一次工具调用前加入补充'] : []}>
                <Button
                  className="composer-home-send h-9 rounded-full px-3.5 sm:px-4"
                  disabled={submitDisabled}
                  onClick={() => handleSendClick()}
                  aria-label={loading ? '补充' : '发送'}
                >
                  <Send className="h-4 w-4" />
                  {loading ? "补充" : "发送"}
                </Button>
              </ResourceTooltip>
            </div>
          </div>

          {!plainConversation && attachments.length > 0 && (
            <div className="mt-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                {attachments.map((file, index) => (
                  <FilePreview sessionId={sessionId} key={`${file.path}-${index}`} path={file.path} name={file.name}
                    onRemove={() => handleRemoveAttachment(index)} />
                ))}

              </div>
            </div>
          )}
        </div>
      )}

    </div>
    {!plainConversation && isHomeComposer && homeComposerMode === 'chat' && newSessionMode === 'local' && homeShortcuts && onSelectAssistant && onClearAssistant && (
      <HomeResourceShortcuts
        options={homeShortcuts}
        assistants={installedAssistants ?? []}
        skills={skillItems}
        selectedAssistant={selectedAssistant}
        selectedSkills={selectedSkills}
        onSelectAssistant={onSelectAssistant}
        onClearAssistant={onClearAssistant}
        onToggleSkill={toggleSelectedSkill}
      />
    )}
    </>
  );
}

function HomeLanding({
  value,
  loading,
  composerIntent,
  sessionId,
  attachments,
  onAttachmentsChange,
  choices,
  onChoicesChange,
  workspace,
  onWorkspaceChange,
  workspaceOptions,
  onChange,
  onComposerIntentChange,
  permissionMode,
  onPermissionModeChange,
  permissionModeChanging,
  currentModel,
  onModelChange,
  modelSettings,
  onSend,
  installedAssistants,
  selectedAssistant,
  onSelectAssistant,
  onClearAssistant,
  onOpenExpertHub,
  onOpenSkillHub,
  enterpriseEnabled,
  newSessionMode,
  onNewSessionModeChange,
  onOpenAgentManager,
  homeComposerMode = 'chat',
  homeShortcuts,
  plainConversation = false,
}: {
  value: string;
  loading: boolean;
  composerIntent: ComposerIntent;
  sessionId?: string;
  attachments: Array<{ name: string; path: string }>;
  onAttachmentsChange: (attachments: Array<{ name: string; path: string }>) => void;
  choices?: ComposerChoices;
  onChoicesChange?: (choices: ComposerChoices) => void;
  workspace?: string;
  workspaceOptions?: string[];
  onWorkspaceChange?: (workspace: string | undefined) => void;
  onChange: (value: string) => void;
  onComposerIntentChange: (intent: ComposerIntent) => void;
  permissionMode: PermissionMode;
  onPermissionModeChange: (mode: PermissionMode) => void | Promise<boolean | void>;
  permissionModeChanging?: boolean;
  currentModel?: string;
  onModelChange?: (model: string) => Promise<void>;
  modelSettings?: SessionModelSettings;
  onSend: (files?: Array<{ name: string; path: string }>, skills?: SkillMentionItem[], agent?: DesktopAgentDefinition) => void;
  installedAssistants?: InstalledAssistant[];
  selectedAssistant?: InstalledAssistant | null;
  onSelectAssistant?: (assistant: InstalledAssistant) => void;
  onClearAssistant?: () => void;
  onOpenExpertHub?: () => void;
  onOpenSkillHub?: () => void;
  enterpriseEnabled?: boolean;
  newSessionMode?: 'local' | 'remote-direct';
  onNewSessionModeChange?: (mode: 'local' | 'remote-direct') => void;
  onOpenAgentManager?: () => void;
  homeComposerMode?: 'chat' | 'project-create';
  homeShortcuts?: HomeShortcutOptions;
  plainConversation?: boolean;
}) {
  return (
    <div className="new-session-landing flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-y-auto py-6 sm:py-8">
      <div className="new-session-content my-auto mx-auto flex w-full shrink-0 flex-col items-center">
      <div className={cn('mx-auto mb-8 text-center sm:mb-10 w-full max-w-[720px]', homeComposerMode === 'chat' && 'new-session-greeting')}>
        <h1 className="text-2xl font-medium tracking-[-0.02em] text-foreground sm:text-3xl">
          {homeComposerMode === 'project-create' ? '创建一个项目' : 'Hi，今天有什么安排？'}
        </h1>
        {homeComposerMode === 'project-create' && <p className="mx-auto mt-3 max-w-[560px] text-sm leading-7 text-muted-foreground sm:text-base">
          用自然语言描述长期目标，我会先整理项目方案，再协助选择技能、专家和 App。
        </p>}
      </div>

      {homeComposerMode === 'chat' && homeShortcuts?.workModePicker}
      <ComposerPanel key={plainConversation ? 'conversation' : 'work'}
        value={value}
        loading={loading}
        composerIntent={composerIntent}
        hasActiveSession={false}
        enterpriseEnabled={enterpriseEnabled}
        newSessionMode={newSessionMode}
        sessionAgentMode={newSessionMode}
        onNewSessionModeChange={onNewSessionModeChange}
        sessionId={sessionId}
        attachments={attachments}
        onAttachmentsChange={onAttachmentsChange}
        choices={choices}
        onChoicesChange={onChoicesChange}
        workspace={workspace}
        workspaceOptions={workspaceOptions}
        onWorkspaceChange={onWorkspaceChange}
        onChange={onChange}
        onComposerIntentChange={onComposerIntentChange}
        permissionMode={permissionMode}
        onPermissionModeChange={onPermissionModeChange}
        permissionModeChanging={permissionModeChanging}
        currentModel={currentModel}
        onModelChange={onModelChange}
        modelSettings={modelSettings}
        onSend={onSend}
        installedAssistants={installedAssistants}
        selectedAssistant={selectedAssistant ?? null}
        onSelectAssistant={onSelectAssistant}
        onClearAssistant={onClearAssistant}
        onOpenExpertHub={onOpenExpertHub}
        onOpenAgentManager={onOpenAgentManager}
        onOpenSkillHub={onOpenSkillHub}
        allowSkillSelection={!plainConversation}
        homeComposerMode={homeComposerMode}
        homeShortcuts={homeShortcuts}
        plainConversation={plainConversation}
        className="w-full"
      />
      </div>
    </div>
  );
}

type OutlineEntry = SessionOutlineEntry;

function deriveOutline(messages: TranscriptRenderMessage[]): OutlineEntry[] {
  const entries: OutlineEntry[] = [];
  let current: OutlineEntry | null = null;
  for (const message of messages) {
    if (message.type === "user_text") {
      current = {
        messageId: message.id,
        question: message.content.trim().slice(0, 80),
        answerPreview: "",
      };
      entries.push(current);
    } else if (current && !current.answerPreview && message.type === "assistant_text") {
      current.answerPreview = message.content.trim().slice(0, 80);
    }
  }
  return entries;
}

type WorkspaceMentionItem = {
  name: string;
  path: string;
  relativePath: string;
  type: "directory" | "file";
};

export type SkillMentionItem = InstalledSkillOption;

const MENTION_TAB_LABELS: Record<ComposerMentionTab, string> = {
  files: '文件',
  agents: 'Agents',
  skills: '技能',
  assistants: '专家',
  workflows: '工作流',
  apps: 'App',
};

function MentionResourceRow({
  active,
  selected,
  icon,
  title,
  description,
  hoverText = `${title}\n${description}`,
  selectionStyle,
  onSelect,
}: {
  active: boolean;
  selected: boolean;
  icon: React.ReactNode;
  title: string;
  description: string;
  hoverText?: string;
  selectionStyle: 'check' | 'checkbox' | 'expand';
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selectionStyle === 'expand' ? undefined : selected}
      aria-haspopup={selectionStyle === 'expand' ? 'true' : undefined}
      data-active={active}
      title={hoverText}
      className={cn(
        'flex h-12 w-full items-center gap-3 rounded-md px-3 text-left transition-colors',
        active || selected ? 'bg-primary/10' : 'hover:bg-muted',
      )}
      onClick={onSelect}
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-background text-muted-foreground">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-foreground">{title}</span>
        <span className="block truncate text-xs text-muted-foreground">{description}</span>
      </span>
      {selectionStyle === 'expand' ? <ChevronRight className="h-4 w-4 shrink-0" /> : selectionStyle === 'checkbox' ? (
        <span className={cn(
          'flex h-5 w-5 shrink-0 items-center justify-center rounded border',
          selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border',
        )}>
          {selected ? <Check className="h-3.5 w-3.5" /> : null}
        </span>
      ) : selected ? (
        <Check className="h-4 w-4 shrink-0 text-primary" />
      ) : null}
    </button>
  );
}

function MentionMenu({
  anchorRef,
  toolAppItems, onSelectToolApp, toolAppParent, onLeaveToolApp,
  appResources, selectedAppResource, onSelectAppResource, onMoreAppResources,
  tabs,
  tab,
  onTabChange,
  fileItems,
  agentItems,
  skillItems,
  assistantItems,
  notice,
  selectedIndex,
  selectedSkillNames,
  selectedAgentType,
  selectedAssistantName,
  onSelectFile,
  onSelectAgent,
  onSelectSkill,
  onSelectAssistant,
}: {
  anchorRef: React.RefObject<HTMLDivElement | null>;
  toolAppItems: ToolPickerItem[];
  toolAppParent?: StoredApp;
  onLeaveToolApp: () => void;
  onSelectToolApp: (item: ToolPickerItem) => void;
  appResources: AppComposerResource[];
  selectedAppResource: AppComposerResource | null;
  onSelectAppResource: (resource: AppComposerResource) => void;
  onMoreAppResources?: () => void;
  tabs: ComposerMentionTab[];
  tab: ComposerMentionTab;
  onTabChange: (tab: ComposerMentionTab) => void;
  fileItems: WorkspaceMentionItem[];
  agentItems: DesktopAgentDefinition[];
  skillItems: SkillMentionItem[];
  assistantItems: InstalledAssistant[];
  notice?: string | null;
  selectedIndex: number;
  selectedSkillNames: string[];
  selectedAgentType?: string;
  selectedAssistantName?: string;
  onSelectFile: (item: WorkspaceMentionItem) => void;
  onSelectAgent: (agent: DesktopAgentDefinition) => void;
  onSelectSkill: (item: SkillMentionItem) => void;
  onSelectAssistant: (assistant: InstalledAssistant) => void;
}) {
  const toolApps = React.useContext(AppToolSelectionContext);
  const selectedSkills = new Set(selectedSkillNames);
  const itemsRef = React.useRef<HTMLDivElement>(null);
  const [position, setPosition] = React.useState<{
    left: number;
    width: number;
    top?: number;
    bottom?: number;
    maxHeight: number;
  } | null>(null);

  const updatePosition = React.useCallback(() => {
    const anchor = anchorRef.current;
    if (!anchor || typeof window === 'undefined') return;

    const anchorRect = anchor.getBoundingClientRect();
    const viewportMargin = 8;
    const gap = 4;
    const toolbar = document.querySelector<HTMLElement>('.moss-window-chrome');
    const toolbarBottom = toolbar?.getBoundingClientRect().bottom ?? 0;
    const safeTop = Math.max(viewportMargin, toolbarBottom + viewportMargin);
    const availableAbove = Math.max(0, anchorRect.top - safeTop - gap);
    const availableBelow = Math.max(0, window.innerHeight - anchorRect.bottom - viewportMargin - gap);
    const placeAbove = availableAbove >= 180 || availableAbove >= availableBelow;
    const availableHeight = placeAbove ? availableAbove : availableBelow;
    const width = Math.min(anchorRect.width, window.innerWidth - viewportMargin * 2);
    const left = Math.max(
      viewportMargin,
      Math.min(anchorRect.left, window.innerWidth - viewportMargin - width),
    );

    setPosition({
      left,
      width,
      maxHeight: Math.max(0, availableHeight),
      ...(placeAbove
        ? { bottom: window.innerHeight - anchorRect.top + gap }
        : { top: anchorRect.bottom + gap }),
    });
  }, [anchorRef]);

  React.useLayoutEffect(() => {
    updatePosition();
    const onViewportChange = () => updatePosition();
    window.addEventListener('resize', onViewportChange);
    // Capture scrolling from HomeLanding's scroll container as well as the window.
    window.addEventListener('scroll', onViewportChange, true);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onViewportChange);
    if (anchorRef.current) observer?.observe(anchorRef.current);
    return () => {
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
      observer?.disconnect();
    };
  }, [anchorRef, updatePosition]);

  React.useLayoutEffect(() => {
    const container = itemsRef.current;
    const activeItem = container?.querySelector<HTMLElement>('[data-active="true"]');
    if (!container || !activeItem) return;
    const viewport = container.getBoundingClientRect();
    const item = activeItem.getBoundingClientRect();
    if (item.top < viewport.top) container.scrollTop -= viewport.top - item.top;
    else if (item.bottom > viewport.bottom) container.scrollTop += item.bottom - viewport.bottom;
  }, [selectedIndex, tab]);

  if (!position || typeof document === 'undefined') return null;

  const menu = (
    <div
      className="fixed z-[70] flex min-h-0 flex-col overflow-hidden rounded-xl border border-border/70 bg-card/95 shadow-[0_8px_30px_-8px_rgba(0,0,0,0.5)] backdrop-blur"
      style={{
        left: position.left,
        top: position.top,
        bottom: position.bottom,
        width: position.width,
        maxHeight: position.maxHeight,
      }}
    >
      <div className="flex min-w-0 items-center border-b border-border/50 px-2 py-1.5 text-xs">
        <div className="flex min-w-0 items-center gap-1 overflow-x-auto">
          {tabs.map((key) => (
            <button
              key={key}
              type="button"
              className={cn(
                "shrink-0 rounded-md px-2.5 py-1 transition-colors",
                tab === key
                  ? "bg-primary/10 font-medium text-primary"
                  : "text-muted-foreground hover:bg-muted/40 hover:text-foreground",
              )}
              onMouseDown={(e) => {
                e.preventDefault();
                onTabChange(key);
              }}
            >
              {MENTION_TAB_LABELS[key]}
            </button>
          ))}
        </div>
        <span className="ml-auto hidden shrink-0 pl-2 pr-1 text-[10px] text-muted-foreground/60 sm:inline">
          ← → 切换 · Enter 选择
        </span>
      </div>
      {tab === 'apps' && toolAppParent && <div className="flex items-center justify-between gap-2 border-b px-3 py-2 text-xs" onMouseDown={event => event.preventDefault()}>
        <button type="button" className="flex min-w-0 items-center gap-1" onClick={onLeaveToolApp}><ArrowLeft className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{toolAppTitle(toolAppParent)}</span></button>
        <button type="button" className="shrink-0 text-primary disabled:opacity-50" disabled={toolApps.pending || !getAppToolServices(toolAppParent).some(service => service.available)} onClick={() => toolApps.setServices?.(toolAppId(toolAppParent), getAppToolServices(toolAppParent).filter(service => service.available).map(service => service.id))}>全选当前可用服务</button>
      </div>}
      <div ref={itemsRef} className="min-h-0 flex-1 overflow-y-auto p-1">
        {tab === "workflows" ? (<>
          {appResources.length === 0 && <p className="p-3 text-xs text-muted-foreground">没有匹配的已发布工作流</p>}
          {appResources.map((resource, index) => <MentionResourceRow key={resourceKey(resource)} active={index === selectedIndex} selected={resourceKey(resource) === resourceKey(selectedAppResource)} icon={<GitFork className="h-4 w-4"/>} title={resource.title} description={`${resource.scope === "project" ? "项目" : "个人"} · ${resource.description || ""}`} selectionStyle="check" onSelect={() => onSelectAppResource(resource)}/>)}
          {onMoreAppResources && <button type="button" className="p-2 text-xs" onClick={onMoreAppResources}>加载更多</button>}
        </>) : tab === "files" ? (
          fileItems.length === 0 ? (
            notice ? <div className="px-3 py-2 text-xs text-muted-foreground">{notice}</div> : null
          ) : (
            fileItems.map((item, i) => (
              <button
                key={item.relativePath}
                type="button"
                data-active={i === selectedIndex}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md px-3 py-2 text-left transition-colors",
                  i === selectedIndex
                    ? "bg-primary/10 text-foreground"
                    : "text-muted-foreground hover:bg-muted/40 hover:text-foreground"
                )}
                onClick={() => onSelectFile(item)}
              >
                {item.type === "directory" ? (
                  <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                ) : (
                  <FileText className="h-3.5 w-3.5 shrink-0 text-sky-500" />
                )}
                <span className="min-w-0 flex-1 truncate font-mono text-xs">{item.relativePath}{item.type === "directory" ? "/" : ""}</span>
              </button>
            ))
          )
        ) : tab === 'agents' ? (
          agentItems.length === 0 ? (
            <div className="px-3 py-2 text-xs text-muted-foreground">没有匹配的已启用 Agent</div>
          ) : agentItems.map((agent, i) => (
            <MentionResourceRow
              key={agent.id}
              active={i === selectedIndex}
              selected={selectedAgentType === agent.agentType}
              icon={<GitFork className="h-4 w-4" />}
              title={agent.agentType}
              description={agent.description || agent.source}
              selectionStyle="check"
              onSelect={() => onSelectAgent(agent)}
            />
          ))
        ) : tab === 'skills' ? (
          skillItems.length === 0 ? (
            <div className="px-3 py-2 text-xs text-muted-foreground">没有匹配的已安装技能</div>
          ) : skillItems.map((skill, i) => (
            <MentionResourceRow
              key={skill.name}
              active={i === selectedIndex}
              selected={selectedSkills.has(skill.name)}
              icon={<SkillIcon skill={skill} className="h-4 w-4" />}
              title={skill.displayName || skill.name}
              description={skill.description || skill.name}
              selectionStyle="checkbox"
              onSelect={() => onSelectSkill(skill)}
            />
          ))
        ) : tab === 'assistants' ? (
          assistantItems.length === 0 ? (
            <div className="px-3 py-2 text-xs text-muted-foreground">没有匹配的已安装专家</div>
          ) : assistantItems.map((assistant, i) => (
            <MentionResourceRow
              key={assistant.name}
              active={i === selectedIndex}
              selected={selectedAssistantName === assistant.name}
              icon={<AssistantAvatar assistant={assistant} className="h-4 w-4" />}
              title={assistant.displayName || assistant.name}
              description={assistant.description || assistant.category || assistant.name}
              selectionStyle="check"
              onSelect={() => onSelectAssistant(assistant)}
            />
          ))
        ) : tab === 'apps' ? (
          toolAppItems.length === 0 ? <div className="px-3 py-2 text-xs text-muted-foreground">没有匹配的可用 App 或服务</div> : toolAppItems.map((item, i) => (
            <React.Fragment key={item.id}>
            {!toolAppParent && (i === 0 || toolAppItems[i - 1].discoveryGroup !== item.discoveryGroup) &&
              <div className="px-3 pb-1 pt-2 text-[11px] font-medium text-muted-foreground">{item.discoveryGroup || getAppCategoryForApp(item.app).label}</div>}
            <MentionResourceRow hoverText={item.title} active={i === selectedIndex} selected={item.selected}
              icon={<AppIcon icon={item.app.icon} className="h-4 w-4" />} title={item.title} description={item.description}
              selectionStyle={item.expandable ? 'expand' : 'checkbox'} onSelect={() => onSelectToolApp(item)} />
            </React.Fragment>
          ))
        ) : null}
      </div>
    </div>
  );
  return createPortal(menu, document.body);
}

function formatTaskElapsed(ms: number) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60);
    return `${hours}h${minutes % 60}m`;
  }
  if (minutes > 0) return `${minutes}m${seconds}s`;
  return `${seconds}s`;
}

const TASK_STATUS_LABELS: Record<string, string> = {
  starting: "启动中",
  stopping: "正在停止",
  stop_failed: "停止失败",
  unknown: "待核验",
  pending: "等待中",
  running: "运行中",
  paused: "已暂停",
  completed: "已完成",
  failed: "失败",
  killed: "已停止",
};

function CompactSessionButton({ onRunCommand }: { onRunCommand?: (command: string) => Promise<void> }) {
  const [open, setOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const disabled = !onRunCommand || pending;

  const confirm = async () => {
    if (disabled) return;
    setOpen(false);
    setPending(true);
    try { await onRunCommand('/compact'); }
    finally { setPending(false); }
  };

  return <Popover open={open && !disabled} onOpenChange={setOpen}>
    <Tooltip>
      <TooltipTrigger asChild>
        <PopoverTrigger asChild>
          <button type="button" disabled={disabled} aria-label="压缩会话"
            className="session-composer-icon cursor-pointer focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default">
            <Shrink className="size-4" />
          </button>
        </PopoverTrigger>
      </TooltipTrigger>
      {!open && <TooltipContent side="top">压缩会话</TooltipContent>}
    </Tooltip>
    <PopoverContent side="top" align="end" sideOffset={6} collisionPadding={8} aria-label="确认压缩会话"
      className="w-60 max-w-[calc(100vw-1rem)] space-y-3 rounded-xl">
      <div className="space-y-1">
        <p className="text-sm font-medium">压缩会话？</p>
        <p className="text-xs text-muted-foreground">将较早的对话整理成摘要，腾出上下文空间。</p>
      </div>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>取消</Button>
        <Button size="sm" disabled={disabled} onClick={() => void confirm()}>确认压缩</Button>
      </div>
    </PopoverContent>
  </Popover>;
}

function ContextUsageRing({ usage, onClick }: { usage: ContextUsageInfo; onClick: () => void }) {
  const { pct: resolvedPct, summary, details } = contextUsagePresentation(usage);
  const pct = resolvedPct ?? 0;
  const colorClass = pct >= 0.9
    ? "text-destructive"
    : pct >= 0.7
      ? "text-amber-500"
      : "text-muted-foreground";
  const radius = 7;
  const circumference = 2 * Math.PI * radius;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" onClick={onClick} className={cn("session-composer-icon", colorClass)} aria-label={`上下文用量：${summary}`} aria-haspopup="dialog">
          <svg width="18" height="18" viewBox="0 0 18 18" className="-rotate-90">
            <circle cx="9" cy="9" r={radius} fill="none" strokeWidth="2.5" className="stroke-border" />
            <circle
              cx="9"
              cy="9"
              r={radius}
              fill="none"
              strokeWidth="2.5"
              strokeLinecap="round"
              stroke="currentColor"
              strokeDasharray={`${circumference * pct} ${circumference}`}
            />
          </svg>
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" className="text-xs">
        <div>
          {summary}
        </div>
        <div className="mt-0.5 text-background/70">
          {details}
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

function ActivityStrip({
  label,
  startTime,
}: {
  label: string;
  startTime: number;
}) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <div className="mb-1 flex items-center gap-2 rounded-xl border border-border/60 bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground">
      <span className="relative flex h-2 w-2 shrink-0">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/50" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span className="shrink-0 tabular-nums">
        {formatTaskElapsed(Math.max(0, now - startTime))}
      </span>
    </div>
  );
}

function BackgroundTaskRow({
  sessionId,
  task,
  now,
}: {
  sessionId?: string;
  task: BackgroundTaskInfo;
  now: number;
}) {
  const [expanded, setExpanded] = React.useState(false);
  const [output, setOutput] = React.useState("");
  const [truncated, setTruncated] = React.useState(false);
  const outputRef = React.useRef<HTMLPreElement | null>(null);
  const [stopping, setStopping] = React.useState(false);
  const [stopError, setStopError] = React.useState("");
  const pending = stopping || task.status === "stopping";
  const isRunning = task.status === "running" && !pending && !stopError;
  const canStop = ["starting", "running", "stopping", "stop_failed", "unknown"].includes(task.status);
  const retry = task.status === "stop_failed" || task.status === "unknown" || !!stopError;
  const statusError = task.error || stopError;
  const requestStop = async () => {
    if (!sessionId || pending) return;
    setStopping(true);
    setStopError("");
    try {
      const result = await window.agentDesktop.killTask({ sessionId, taskId: task.id });
      if (!result.ok) setStopError(result.error || "未确认任务已停止");
    } catch (error) {
      setStopError(error instanceof Error ? error.message : "未确认任务已停止");
    } finally {
      setStopping(false);
    }
  };

  React.useEffect(() => {
    if (!expanded || !sessionId || task.kind === "app") return;
    let cancelled = false;
    const fetchOutput = async () => {
      try {
        const res = await window.agentDesktop.getTaskOutput({ sessionId, taskId: task.id });
        if (cancelled) return;
        setOutput(res?.content ?? "");
        setTruncated(Boolean(res?.truncated));
      } catch {
        // ignore transient read failures; next poll retries
      }
    };
    void fetchOutput();
    if (!isRunning) return () => { cancelled = true; };
    const timer = window.setInterval(fetchOutput, 1500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [expanded, isRunning, sessionId, task.id, task.kind]);

  React.useEffect(() => {
    const el = outputRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [output]);

  const elapsed = task.startTime
    ? formatTaskElapsed((task.endTime ?? now) - task.startTime)
    : null;

  return (
    <div className="text-xs"
      data-background-task-id={task.id} data-background-task-status={pending ? 'stopping' : task.status}>
      <div className="flex items-center gap-2 pl-3 pr-1 text-muted-foreground">
        <button
          type="button"
          className="flex min-h-10 min-w-0 flex-1 items-center gap-2 text-left text-foreground transition-colors hover:text-primary mobile:min-h-11"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          title={task.command}
        >
          {expanded ? <ChevronDown className="h-3 w-3 shrink-0" /> : <ChevronRight className="h-3 w-3 shrink-0" />}
          {task.kind === "monitor" ? (
            <Activity className="h-3 w-3 shrink-0 text-amber-500" />
          ) : (
            <Terminal className="h-3 w-3 shrink-0 text-sky-500" />
          )}
          <span className="min-w-0 flex-1 truncate">
            {task.description || task.command || task.id}
          </span>
        </button>
        {isRunning && (
          <span className="relative flex h-2 w-2 shrink-0">
            <span className="absolute inline-flex h-full w-full rounded-full bg-primary/50 motion-safe:animate-ping" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
          </span>
        )}
        <span className="shrink-0">
          {pending ? "正在停止" : stopError && task.status === "running" ? "停止失败" : TASK_STATUS_LABELS[task.status] ?? task.status}
          {task.status === "failed" && task.exitCode != null ? ` (${task.exitCode})` : ""}
        </span>
        {elapsed && <span className="shrink-0 tabular-nums">{elapsed}</span>}
        {canStop && sessionId && (
          <button
            type="button"
            className="inline-flex h-8 min-w-8 shrink-0 items-center justify-center gap-1 rounded px-1 transition-colors hover:bg-muted hover:text-destructive disabled:opacity-50 mobile:h-11 mobile:min-w-11"
            title={retry ? "重试停止" : "停止该后台任务"}
            aria-label={retry ? "重试停止" : "停止该后台任务"}
            disabled={pending}
            onClick={() => void requestStop()}
          >
            <Square className="h-3 w-3" />
            {retry && !pending && "重试"}
          </button>
        )}
      </div>
      {!pending && task.kind !== "app" && statusError && (
        <div role="status" className="break-words px-3 pb-2 text-destructive">{statusError}</div>
      )}
      {expanded && (
        <div className="border-t border-border/50 px-3 py-2">
          {task.kind === "app" ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3"><span className="min-w-0 break-words">{task.error || task.command || task.description}</span><button className="shrink-0 underline" onClick={() => { void window.agentDesktop.launchApp({ name: task.appId!, route: task.route } as never); }}>查看运行详情</button></div>
              {task.result !== undefined && <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all">{typeof task.result === 'string' ? task.result : JSON.stringify(task.result, null, 2)}</pre>}
            </div>
          ) : (
            <>
              <div className="mb-1 break-all text-muted-foreground">{task.id} · {task.agentId === "root" ? "主会话" : task.agentId || "未归属"}</div>
              {truncated && (
                <div className="pb-1 text-[10px] text-muted-foreground/70">（仅显示最近输出）</div>
              )}
              <pre
                ref={outputRef}
                className="max-h-48 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-muted-foreground"
              >
                {output || "（暂无输出）"}
              </pre>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function BackgroundTaskPanel({
  sessionId,
  tasks,
}: {
  sessionId?: string;
  tasks: BackgroundTaskInfo[];
}) {
  const hasRunning = tasks.some((t) => t.status === "running");
  const [now, setNow] = React.useState(() => Date.now());

  React.useEffect(() => {
    if (!hasRunning) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasRunning]);

  if (tasks.length === 0) return null;

  return (
    <div className="min-h-0 divide-y divide-border/60 overflow-y-auto overscroll-contain">
      {tasks.map((task) => (
        <BackgroundTaskRow key={sessionId + ":" + task.id} sessionId={sessionId} task={task} now={now} />
      ))}
    </div>
  );
}

function BackgroundTasksButton({ sessionId, tasks, unavailable, inNavigation }: {
  sessionId?: string;
  tasks: BackgroundTaskInfo[];
  unavailable?: boolean;
  inNavigation: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const running = tasks.filter(task => task.status === "running").length;
  const inProgress = !unavailable && tasks.some(task =>
    task.status === "starting" || task.status === "running" || task.status === "stopping");
  const needsAttention = unavailable || tasks.some(task => task.status === "unknown" || task.status === "stop_failed");
  const status = unavailable ? "正在重新连接" : needsAttention ? "有任务待处理"
    : running ? `${running} 个运行中` : TASK_STATUS_LABELS[tasks[0]?.status] || "待核验";
  const label = `后台任务 · ${status}`;

  return <Popover open={open} onOpenChange={setOpen}>
    <Tooltip>
      <TooltipTrigger asChild>
        <PopoverTrigger asChild>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={label}
            className={cn("relative chat-transcript-control text-muted-foreground", open && "bg-accent text-foreground")}>
            {inProgress
              ? <LoaderCircle className="relative right-0.5 top-0.5 size-4 text-primary motion-safe:animate-spin" />
              : <Activity className="relative right-0.5 top-0.5 size-4" />}
            <span aria-hidden="true" className={cn(
              "absolute right-0 top-0 min-w-3 rounded-full px-0.5 text-[10px] font-medium leading-3 tabular-nums mobile:right-1 mobile:top-1",
              needsAttention ? "bg-destructive text-destructive-foreground" : inProgress ? "bg-primary text-primary-foreground" : "bg-muted text-foreground",
            )}>
              {tasks.length > 99 ? "99+" : tasks.length || "!"}
            </span>
          </Button>
        </PopoverTrigger>
      </TooltipTrigger>
      {!open && <TooltipContent side={inNavigation ? "right" : "bottom"}>{label}</TooltipContent>}
    </Tooltip>
    <PopoverContent side={inNavigation ? "right" : "bottom"} align={inNavigation ? "center" : "end"} sideOffset={8} collisionPadding={8}
      aria-label="后台任务" className="flex max-h-[min(24rem,var(--radix-popover-content-available-height))] w-96 max-w-[var(--radix-popover-content-available-width)] flex-col overflow-hidden rounded-lg p-0">
      <div className="flex shrink-0 items-center justify-between border-b border-border/60 pl-3 pr-1 py-1">
        <span className="text-xs font-medium">后台任务{tasks.length > 0 && ` · ${tasks.length}`}</span>
        <Button type="button" variant="ghost" size="icon-sm" className="mobile:size-11" aria-label="关闭后台任务列表" onClick={() => setOpen(false)}>
          <X className="size-4" />
        </Button>
      </div>
      {unavailable && <div role="status" className="px-3 py-2 text-xs text-muted-foreground">后台任务状态待核验，正在重新连接</div>}
      <BackgroundTaskPanel sessionId={sessionId} tasks={tasks} />
    </PopoverContent>
  </Popover>;
}

export function ChatArea({
  waitingForServerModel = false,
  messages,
  history,
  projectCreationReview,
  onRetryReply,
  value,
  loading,
  busyStartedAt,
  readOnlyReason,
  saveNotice,
  transcriptSavingOff,
  incompleteHistory,
  hasActiveSession,
  isProjectSession = false,
  sessionTitle,
  sessionId,
  sessionWorkspace,
  sessionAgentMode = 'local',
  homeWorkspace,
  workspaceOptions,
  projectName,
  onReturnToProject,
  onReturnToWorld,
  focusedToolUseId,
  focusedToolRequestId,
  focusedMessageId,
  focusedMessageRequestId,
  pendingPlanApproval,
  planDecisionBusy,
  leftCollapsed,
  rightCollapsed,
  leftPanelName = "左侧栏",
  rightPanelName = "右侧栏",
  composerIntent,
  childSessions = [],
  onReturnToParentSession,
  onChange,
  onComposerIntentChange,
  permissionMode,
  onPermissionModeChange,
  permissionModeChanging = false,
  onToggleLeftSidebar,
  mobileBack,
  onToggleRightSidebar,
  onApprovePlan,
  onRejectPlan,
  onSend,
  onStop,
  onOpenChildSession,
  sessionNavigation,
  onInteraction,
  onRunCommand,
  onExport,
  currentModel,
  onModelChange,
  modelSettings,
  sessionUsage,
  onRestoreInteraction,
  interactions = [],
  installedAssistants,
  selectedAssistant,
  onSelectAssistant,
  onClearAssistant,
  onOpenExpertHub,
  onOpenAgentManager,
  onOpenSkillHub,
  enterpriseEnabled,
  newSessionMode,
  onNewSessionModeChange,
  queuedMessages,
  onRemoveQueuedMessage,
  onEditQueuedMessage,
  onSendQueuedNow,
  queueBusy,
  composerChoices,
  onComposerChoicesChange,
  backgroundTasks,
  backgroundUnavailable,
  composerAttachments,
  onComposerAttachmentsChange,
  onHomeWorkspaceChange,
  contextUsage,
  turnTokens = 0,
  onForkSession,
  onShareSession,
  forkingSession = false,
  forkDisabledReason,
  terminalSession,
  sessionInfo,
  isPinned = false,
  onTogglePin,
  toolDisplayMode = DEFAULT_APPEARANCE.toolDisplayMode,
  sessionToolDisplayMode = null,
  globalToolDisplayMode = DEFAULT_APPEARANCE.toolDisplayMode,
  onToolDisplayModeChange,
  toolDisplaySettingBusy = false,
  agentTeams,
  toolPermissionRequest,
  onSubmitToolPermission,
  onRejectToolPermission,
  questionRequest,
  onSubmitQuestion,
  onDiscussQuestion,
  homeComposerMode = 'chat',
  homeShortcuts,
  plainConversation = false,
}: {
  messages: TranscriptRenderMessage[];
  history?: AgentEvent[];
  projectCreationReview?: React.ReactNode;
  onRetryReply?: (sessionId: string, replyId: string) => Promise<void>;
  waitingForServerModel?: boolean;
  value: string;
  loading: boolean;
  busyStartedAt?: number | null;
  readOnlyReason?: string | null;
  saveNotice?: string | null;
  transcriptSavingOff?: boolean;
  incompleteHistory?: boolean;
  hasActiveSession: boolean;
  isProjectSession?: boolean;
  sessionTitle: string;
  sessionId?: string;
  sessionWorkspace?: string;
  sessionAgentMode?: 'local' | 'remote-direct';
  homeWorkspace?: string;
  workspaceOptions?: string[];
  projectName?: string;
  onReturnToProject?: () => void;
  onReturnToWorld?: () => void;
  focusedToolUseId?: string;
  focusedToolRequestId?: number;
  focusedMessageId?: string;
  focusedMessageRequestId?: number;
  pendingPlanApproval: PendingPlanApproval | null;
  planDecisionBusy: boolean;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  leftPanelName?: string;
  rightPanelName?: string;
  composerIntent: ComposerIntent;
  childSessions?: SessionSummary[];
  onReturnToParentSession?: () => void;
  onChange: (value: string) => void;
  onComposerIntentChange: (intent: ComposerIntent) => void;
  permissionMode: PermissionMode;
  onPermissionModeChange: (mode: PermissionMode) => void | Promise<boolean | void>;
  permissionModeChanging?: boolean;
  onToggleLeftSidebar: () => void;
  mobileBack?: () => void;
  onToggleRightSidebar: () => void;
  onApprovePlan: (requestedAt: number) => Promise<void>;
  onRejectPlan: (requestedAt: number, feedback?: string) => Promise<void>;
  onSend: (files?: Array<{ name: string; path: string }>, workspace?: string, skills?: SkillMentionItem[], agent?: DesktopAgentDefinition) => void;
  onStop: () => void;
  onInteraction?: SendInteraction;
  onRunCommand?: (prompt: string) => Promise<void>;
  onExport?: () => Promise<void>;
  currentModel?: string;
  onModelChange?: (model: string, failedReplyId?: string) => Promise<void>;
  modelSettings?: SessionModelSettings;
  sessionUsage?: SessionUsageSummary | null;
  onRestoreInteraction?: (item: SessionInteraction) => void;
  interactions?: SessionInteraction[];
  onOpenChildSession?: (sessionId: string) => void;
  sessionNavigation?: SessionNavigation;
  installedAssistants?: InstalledAssistant[];
  selectedAssistant?: InstalledAssistant | null;
  onSelectAssistant?: (assistant: InstalledAssistant) => void;
  onClearAssistant?: () => void;
  onOpenExpertHub?: () => void;
  onOpenAgentManager?: () => void;
  onOpenSkillHub?: () => void;
  enterpriseEnabled?: boolean;
  newSessionMode?: 'local' | 'remote-direct';
  onNewSessionModeChange?: (mode: 'local' | 'remote-direct') => void;
  queuedMessages?: QueuedMessage[];
  onRemoveQueuedMessage?: (id: string) => void;
  onSendQueuedNow?: (id: string) => void;
  queueBusy?: boolean;
  onEditQueuedMessage?: (id: string) => void;
  composerChoices?: ComposerChoices;
  onComposerChoicesChange?: (choices: ComposerChoices) => void;
  backgroundTasks?: BackgroundTaskInfo[];
  backgroundUnavailable?: boolean;
  composerAttachments?: Array<{ name: string; path: string }>;
  onComposerAttachmentsChange?: (attachments: Array<{ name: string; path: string }>) => void;
  onHomeWorkspaceChange?: (workspace: string | undefined) => void;
  contextUsage?: ContextUsageInfo | null;
  turnTokens?: number;
  onForkSession?: () => void;
  onShareSession?: () => Promise<string>;
  forkingSession?: boolean;
  forkDisabledReason?: string | null;
  terminalSession?: SessionSummary | null;
  sessionInfo?: React.ReactNode;
  isPinned?: boolean;
  onTogglePin?: () => void;
  toolDisplayMode?: ToolDisplayMode;
  sessionToolDisplayMode?: ToolDisplayMode | null;
  globalToolDisplayMode?: ToolDisplayMode;
  onToolDisplayModeChange?: (mode: ToolDisplayMode | null) => void;
  toolDisplaySettingBusy?: boolean;
  agentTeams?: AgentTeamsSessionState | null;
  toolPermissionRequest?: AskUserQuestionRequest | null;
  onSubmitToolPermission?: (
    request: AskUserQuestionRequest,
    answers: Record<string, string>,
    annotations?: AskUserQuestionAnnotations,
  ) => Promise<void>;
  onRejectToolPermission?: (request: AskUserQuestionRequest, message?: string) => Promise<void>;
  questionRequest?: AskUserQuestionRequest | null;
  onSubmitQuestion?: AskUserQuestionCardProps["onSubmit"];
  onDiscussQuestion?: AskUserQuestionCardProps["onDiscuss"];
  homeComposerMode?: 'chat' | 'project-create';
  homeShortcuts?: HomeShortcutOptions;
  plainConversation?: boolean;
}) {
  const [outlineQuery, setOutlineQuery] = React.useState('');
  const [outlineSelection, setOutlineSelection] = React.useState('');
  React.useEffect(() => { setOutlineQuery(''); setOutlineSelection(''); }, [sessionId]);
  const [outlineOpen, setOutlineOpen] = React.useState(false);
  const tools = React.useContext(SessionToolsContext);
  const [toolHost, setToolHost] = React.useState<HTMLDivElement | null>(null);
  const [transcriptToolbar, setTranscriptToolbar] = React.useState<HTMLDivElement | null>(null);
  const toolCallDrafts = useSessionToolCallDrafts(sessionId);
  const pendingDraftTools = React.useMemo(() => new Set(toolCallDrafts.filter(d => d.status === 'draft').map(d => d.toolCall!.toolUseId)), [toolCallDrafts]);
  const automaticRecap = React.useMemo(() => latestAutomaticRecap(history), [history]);
  const sideReply = interactions.findLast(item => item.kind === 'side_question' &&
    ['completed', 'failed', 'truncated', 'timeout', 'tool_unavailable', 'empty'].includes(item.status));
  const versions: Partial<Record<SessionTool, string>> = {
    tasks: tools?.tasks ? tools.taskVersion : undefined,
    results: tools?.results ? tools.resultVersion : undefined,
    ask: sideReply && sideReply.id + ':' + sideReply.status,
    recap: automaticRecap?.id,
  };
  const seen = sessionId ? tools?.seen.get(sessionId) : undefined;
  const notifications = (Object.keys(versions) as SessionTool[]).filter(id =>
    versions[id] && (tools?.view === id || seen?.[id] !== versions[id]));
  const viewing = tools?.view;
  const version = viewing && viewing !== 'settings' ? versions[viewing] : undefined;
  React.useEffect(() => {
    if (!sessionId || !tools || !viewing || !version) return;
    tools.seen.set(sessionId, { ...tools.seen.get(sessionId), [viewing]: version });
  }, [sessionId, tools?.seen, viewing, version]);
  const composerRegion = React.useRef<HTMLDivElement>(null);
  const sideDraft = React.useRef<{ appendQuote: (quote: string) => void }>(null);
  const [sideOpen, setSideOpen] = React.useState(false);
  const [commandNotice, setCommandNotice] = React.useState<{ title: string; message: string } | null>(null);
  React.useEffect(() => { setSideOpen(false); setOutlineOpen(false); }, [sessionId]);
  React.useEffect(() => setCommandNotice(null), [sessionId]);
  const [attachments, setAttachments] = React.useState<Array<{ name: string; path: string }>>([]);
  const virtualListRef = React.useRef<VirtualMessageListHandle | null>(null);
  const stoppedShellTools = React.useMemo(() => new Set((backgroundTasks || [])
    .flatMap(task => task.stopReason === 'client-quit' && task.toolUseId ? [task.toolUseId] : [])), [backgroundTasks]);
  const appWorkbench = useAppConversationWorkbench(sessionId, backgroundTasks || [], history);
  const recapHead = messages.findLast(message => message.type === 'user_text');
  const recap = useSessionRecap({
    sessionId: sessionAgentMode === 'local' && !onReturnToParentSession && !readOnlyReason ? sessionId : undefined,
    turnId: recapHead?.turnId || recapHead?.id,
    automaticRecap,
    history,
    reveal: () => {
      appWorkbench.close();
      virtualListRef.current?.scrollToBottom('auto');
    },
  });
  const openRecap = recap.open;
  const visibleBackgroundTasks = (backgroundTasks || []).filter(task =>
    task.isBackgrounded !== false && ["pending", "starting", "running", "stopping", "stop_failed", "unknown", "paused"].includes(task.status) &&
    task.appId !== "moss.workflow" && !appWorkbench.appIds.has(task.appId || ""));
  const [agentTeamsOpen, setAgentTeamsOpen] = React.useState(false);
  const [coordinatorWorkersOpen, setCoordinatorWorkersOpen] = React.useState(false);
  const [selectedCoordinatorWorkerId, setSelectedCoordinatorWorkerId] = React.useState<string | null>(null);

  React.useEffect(() => {
    setAgentTeamsOpen(false);
    setCoordinatorWorkersOpen(false);
    setSelectedCoordinatorWorkerId(null);
  }, [sessionId]);

  React.useEffect(() => {
    if (!focusedToolUseId || !hasActiveSession) return;
    let located = false;
    const locateExactTool = () => {
      if (located) return;
      const selector = `[data-tool-use-id="${CSS.escape(focusedToolUseId)}"]`;
      const target = document.querySelector<HTMLElement>(selector);
      if (!target) {
        virtualListRef.current?.scrollToTool(focusedToolUseId);
        return;
      }
      target.scrollIntoView({
        behavior: "auto",
        block: "center",
      });
      located = true;
    };

    virtualListRef.current?.scrollToTool(focusedToolUseId);
    const timers = [80, 240, 600, 1_000].map((delay) => (
      window.setTimeout(locateExactTool, delay)
    ));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [focusedToolRequestId, focusedToolUseId, hasActiveSession]);

  React.useEffect(() => {
    if (!focusedMessageId || !hasActiveSession) return;
    const timers = [40, 160, 420].map((delay) => window.setTimeout(() => {
      virtualListRef.current?.scrollToMessage(focusedMessageId);
    }, delay));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [focusedMessageId, focusedMessageRequestId, hasActiveSession]);

  React.useEffect(() => {
    if (!toolPermissionRequest) return;
    const timer = window.setTimeout(() => {
      virtualListRef.current?.scrollToBottom("smooth", { preserveSelection: true });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [toolPermissionRequest?.requestId]);

  const outline = React.useMemo(() => deriveOutline(messages), [messages]);
  const handleJumpToOutlineItem = React.useCallback((messageId: string) => {
    virtualListRef.current?.scrollToMessage(messageId);
  }, []);

  const handleExportTranscript = React.useCallback(async () => {
    const text = buildTranscriptPlainText(messages);
    if (!text) {
      setCommandNotice({ title: '无法导出会话', message: '当前会话还没有可导出的内容。' });
      return;
    }
    const safeTitle = (sessionTitle || 'moss-conversation').trim().replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^-+|-+$/g, '') || 'moss-conversation';
    try {
      if (window.mossWeb) {
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
        downloadBlob(blob, `${safeTitle}.txt`);
        setCommandNotice({ title: '会话已导出', message: `已下载 ${safeTitle}.txt` });
        return;
      }
      const sourcePath = await window.agentDesktop.fs.createTempFile(`${safeTitle}.txt`);
      if (!sourcePath) throw new Error('无法创建临时导出文件。');
      const bytes = Array.from(new TextEncoder().encode(text));
      if (!(await window.agentDesktop.fs.writeFile(sourcePath, bytes))) throw new Error('无法写入导出内容。');
      const result = await window.agentDesktop.shell.saveFile({ sourcePath, defaultPath: `${safeTitle}.txt` });
      if (result.canceled) return;
      if (!result.ok) throw new Error(result.error || '保存文件失败。');
      setCommandNotice({ title: '会话已导出', message: result.path ? `已保存到 ${result.path}` : '文件已保存。' });
    } catch (cause) {
      setCommandNotice({ title: '导出失败', message: cause instanceof Error ? cause.message : String(cause) });
    }
  }, [messages, sessionTitle]);

  const fallbackBusyStartRef = React.useRef<{ sessionId?: string; startedAt: number } | null>(null);
  if (!loading) {
    fallbackBusyStartRef.current = null;
  } else if (busyStartedAt == null && (!fallbackBusyStartRef.current || fallbackBusyStartRef.current.sessionId !== sessionId)) {
    fallbackBusyStartRef.current = { sessionId, startedAt: Date.now() };
  }
  const loadingStartTime = loading
    ? (busyStartedAt ?? fallbackBusyStartRef.current?.startedAt)
    : undefined;
  const conversationActivity = React.useMemo(
    () => pendingDraftTools.size ? { kind: 'waiting' as const, label: '等待确认工具草稿' } : deriveAgentActivity(messages, loading, {
      toolPermissionRequest,
      questionRequest,
      pendingPlanApproval: Boolean(pendingPlanApproval),
      agentTeams,
    }),
    [agentTeams, messages, loading, pendingPlanApproval, questionRequest, toolPermissionRequest, pendingDraftTools],
  );
  const conversationRequest = toolPermissionRequest && onSubmitToolPermission && onRejectToolPermission ? (
              <ToolPermissionCard
                request={toolPermissionRequest}
                onSubmit={onSubmitToolPermission}
                onReject={onRejectToolPermission}
              />
            ) : questionRequest?.mcpForm ? (
              <McpFormCard key={questionRequest.requestId} request={questionRequest} />
            ) : questionRequest && onSubmitQuestion && onDiscussQuestion ? (
              <AskUserQuestionCard
                key={questionRequest.requestId}
                request={questionRequest}
                onSubmit={onSubmitQuestion}
                onDiscuss={onDiscussQuestion}
              />
            ) : pendingPlanApproval ? (
              <PlanReviewCard key={sessionId + "/" + pendingPlanApproval.requestedAt} reviewId={sessionId + "/" + pendingPlanApproval.requestedAt}
                originalPrompt={pendingPlanApproval.originalPrompt} plan={pendingPlanApproval.plan}
                busy={planDecisionBusy || loading}
                onApprove={() => onApprovePlan(pendingPlanApproval.requestedAt)}
                onReject={() => onRejectPlan(pendingPlanApproval.requestedAt)}
                onRevise={feedback => onRejectPlan(pendingPlanApproval.requestedAt, feedback)}
              />
            ) : undefined;
  const retryInFlight = React.useRef<string | null>(null);
  const recovery = sessionId && sessionAgentMode === 'local' && !onReturnToParentSession && !readOnlyReason
    && !loading && !waitingForServerModel && !queuedMessages?.length && !queueBusy && !toolPermissionRequest
    && !questionRequest && !pendingPlanApproval && !pendingDraftTools.size ? latestReplyRecovery(history) : null;
  const recoveryAction = recovery?.action === 'model' && onModelChange
    ? <ModelSelector key={sessionId + recovery.id} compact triggerLabel="切换模型" currentModel={currentModel}
        modelSettings={modelSettings} onModelChange={model => onModelChange(model, recovery.id)} />
    : recovery?.action === 'retry' && sessionId && onRetryReply
      ? <Button type="button" variant="outline" size="sm" onClick={async () => {
          if (retryInFlight.current === recovery.id) return;
          retryInFlight.current = recovery.id;
          try { await onRetryReply(sessionId, recovery.id); }
          finally { if (retryInFlight.current === recovery.id) retryInFlight.current = null; }
        }}>再试一次</Button>
      : null;
  const showAgentTeamsWorkbench = Boolean(
    agentTeamsOpen && agentTeams && agentTeams.teams.length > 0,
  );
  const showCoordinatorWorkers = coordinatorWorkersOpen && childSessions.length > 0;

  React.useEffect(() => {
    if (childSessions.length > 0) return;
    setCoordinatorWorkersOpen(false);
    setSelectedCoordinatorWorkerId(null);
  }, [childSessions.length]);

  React.useEffect(() => {
    if (hasActiveSession) setAttachments([]);
  }, [hasActiveSession]);

  const handleHomeLandingSend = (
    files: Array<{ name: string; path: string }> | undefined,
    skills?: SkillMentionItem[],
    agent?: DesktopAgentDefinition,
  ) => {
    onSend(files, homeWorkspace, skills, agent);
  };

  if (!hasActiveSession) {
    return (
      <div className="new-session-pane flex h-full w-full min-h-0 min-w-0 flex-col bg-[radial-gradient(circle_at_top_left,rgba(58,191,129,0.12),transparent_24%),radial-gradient(circle_at_80%_10%,rgba(255,176,32,0.1),transparent_24%),var(--background)]">
        <div className="mx-auto w-full max-w-3xl px-4 pt-4"><QueuedMessages messages={queuedMessages ?? []} onEdit={onEditQueuedMessage} onRemove={onRemoveQueuedMessage} /></div>
        {projectName && (
          <div className="mx-auto mt-4 flex max-w-full items-center gap-2 px-4 text-sm text-primary">
            {onReturnToProject && (
              <Button
                variant="ghost" size="sm" className="h-8 shrink-0 gap-1 rounded-full px-2 text-xs"
                onClick={onReturnToProject} aria-label="返回项目" title={`返回项目：${projectName}`}
              >
                <ArrowLeft className="h-4 w-4" />
                返回项目
              </Button>
            )}
            <span className="min-w-0 truncate">{projectName}</span>
          </div>
        )}
        <HomeLanding
          value={value}
          loading={loading}
          composerIntent={composerIntent}
          sessionId={sessionId}
          attachments={composerAttachments ?? attachments}
          onAttachmentsChange={onComposerAttachmentsChange ?? setAttachments}
          choices={composerChoices}
          onChoicesChange={onComposerChoicesChange}
          workspace={homeWorkspace}
          workspaceOptions={workspaceOptions}
          onWorkspaceChange={onHomeWorkspaceChange}
          onChange={onChange}
          onComposerIntentChange={onComposerIntentChange}
          permissionMode={permissionMode}
          onPermissionModeChange={onPermissionModeChange}
          permissionModeChanging={permissionModeChanging}
          currentModel={currentModel}
          onModelChange={onModelChange}
          modelSettings={modelSettings}
          onSend={handleHomeLandingSend}
          installedAssistants={installedAssistants}
          selectedAssistant={selectedAssistant ?? null}
          onSelectAssistant={onSelectAssistant}
          onClearAssistant={onClearAssistant ?? (() => {})}
          onOpenExpertHub={onOpenExpertHub}
          onOpenAgentManager={onOpenAgentManager}
          onOpenSkillHub={onOpenSkillHub}
          homeComposerMode={homeComposerMode}
          homeShortcuts={homeShortcuts}
          plainConversation={plainConversation}
          enterpriseEnabled={enterpriseEnabled}
          newSessionMode={newSessionMode}
          onNewSessionModeChange={onNewSessionModeChange}
        />
        <div className="new-session-activity shrink-0 px-3 pb-4 sm:px-4">
          {loading && loadingStartTime != null ? (
            <ActivityStrip label={waitingForServerModel ? "正在获取服务端模型…" : "正在准备会话…"} startTime={loadingStartTime} />
          ) : null}
        </div>
      </div>
    );
  }

  const canStepPrompt = Boolean(sessionNavigation) && !appWorkbench.open && !showAgentTeamsWorkbench && !showCoordinatorWorkers
    && messages.some(message => message.type === 'user_text');
  const bookmarkSessionId = sessionAgentMode === "local" && !onReturnToParentSession ? sessionId : undefined;
  const navigationActionsInHeader = Boolean(mobileBack || appWorkbench.open || showAgentTeamsWorkbench || showCoordinatorWorkers);
  const backgroundAction = visibleBackgroundTasks.length > 0 || backgroundUnavailable
    ? <BackgroundTasksButton key={`background:${sessionId}`} sessionId={sessionId} tasks={visibleBackgroundTasks}
        unavailable={backgroundUnavailable} inNavigation={!navigationActionsInHeader} />
    : undefined;
  const bookmarkAction = bookmarkSessionId ? <AnswerBookmarksButton key={`bookmarks:${sessionId}`} inNavigation={!navigationActionsInHeader} onJump={id => {
    appWorkbench.close();
    setAgentTeamsOpen(false);
    setCoordinatorWorkersOpen(false);
    requestAnimationFrame(() => virtualListRef.current?.scrollToMessage(id));
  }} /> : undefined;
  const changesAction = bookmarkSessionId && !plainConversation ? <SessionChangesButton key={`changes:${sessionId}`} sessionId={bookmarkSessionId} busy={loading} inNavigation={!navigationActionsInHeader} /> : undefined;
  return (
    <AnswerBookmarksProvider sessionId={bookmarkSessionId} messages={messages}>
    <div className="@container/chat-pane relative flex h-full w-full min-h-0 min-w-0 flex-col overflow-hidden bg-[radial-gradient(circle_at_top_left,rgba(58,191,129,0.08),transparent_22%),var(--background)]">
      <SessionTabBar
        operationSessionId={sessionId}
        notifications={notifications}
        toolHost={navigationActionsInHeader ? null : toolHost}
        key={`toolbar:${sessionId}`}
        mobileBack={mobileBack}
        title={sessionTitle}
        projectName={projectName}
        onReturnToProject={onReturnToProject}
        onReturnToWorld={onReturnToWorld}
        leftCollapsed={leftCollapsed}
        rightCollapsed={rightCollapsed}
        leftPanelName={leftPanelName}
        rightPanelName={rightPanelName}
        onToggleLeft={onToggleLeftSidebar}
        onToggleRight={onToggleRightSidebar}
        toolDisplayMode={toolDisplayMode}
        sessionToolDisplayMode={sessionToolDisplayMode}
        globalToolDisplayMode={globalToolDisplayMode}
        onToolDisplayModeChange={onToolDisplayModeChange}
        toolDisplaySettingBusy={toolDisplaySettingBusy}
        messages={messages}
        terminalSession={terminalSession}
        sessionInfo={sessionInfo}
        onSideQuestion={onInteraction && (!readOnlyReason || interactions.some(item => item.kind === 'side_question'))
          ? () => tools ? tools.select('ask') : setSideOpen(true) : undefined}
        onRecap={messages.length || automaticRecap ? openRecap : undefined}
        sessionNavigation={sessionNavigation}
        onStepPrompt={canStepPrompt
          ? direction => virtualListRef.current?.stepPrompt(direction) : undefined}
        onOutline={outline.length ? () => {
          appWorkbench.close();
          setAgentTeamsOpen(false);
          setCoordinatorWorkersOpen(false);
          if (tools) tools.select('outline');
          else setOutlineOpen(true);
        } : undefined}
        onExport={onExport || handleExportTranscript}
        isPinned={isPinned}
        onTogglePin={onTogglePin}
        childSessions={childSessions}
        onReturnToParentSession={onReturnToParentSession}
        sessionActions={<><div ref={setTranscriptToolbar} className="chat-transcript-toolbar moss-no-drag flex shrink-0 items-center gap-1 empty:hidden" />{navigationActionsInHeader && <>{changesAction}{bookmarkAction}{backgroundAction}</>}</>}
        appWorkbenchAction={<AppWorkbenchButton entries={appWorkbench.entries} entry={appWorkbench.entry} open={appWorkbench.open} onClick={() => {
          if (appWorkbench.open) appWorkbench.close();
          else { setAgentTeamsOpen(false); setCoordinatorWorkersOpen(false); appWorkbench.show(); }
        }}/>}
        agentTeamsStatus={agentTeams && agentTeams.teams.length > 0 ? <AgentTeamsStatus state={agentTeams} active={agentTeamsOpen} onOpen={() => {
          appWorkbench.close();
          setCoordinatorWorkersOpen(false);
          setAgentTeamsOpen(true);
        }} /> : undefined}
        onOpenWorkers={() => {
          appWorkbench.close();
          setAgentTeamsOpen(false);
          setSelectedCoordinatorWorkerId(null);
          setCoordinatorWorkersOpen(true);
        }}
        coordinatorWorkersActive={showCoordinatorWorkers}
        onSelectWorker={(workerId) => {
          appWorkbench.close();
          setAgentTeamsOpen(false);
          setSelectedCoordinatorWorkerId(workerId);
          setCoordinatorWorkersOpen(true);
        }}
      />

      {sessionId && (saveNotice || transcriptSavingOff || incompleteHistory) && (
        <SessionHistoryNotices key={sessionId} sessionId={sessionId} saveNotice={saveNotice}
          transcriptSavingOff={transcriptSavingOff} incompleteHistory={incompleteHistory} />
      )}
      <AppConversationFlow savedView={appWorkbench.workflowView} sessionId={sessionId} tasks={backgroundTasks || []} suspended={appWorkbench.open}>
      {showAgentTeamsWorkbench && agentTeams ? (
        <AgentTeamsWorkbench state={agentTeams} onClose={() => setAgentTeamsOpen(false)} />
      ) : showCoordinatorWorkers ? (
        <CoordinatorWorkersView
          workers={childSessions}
          selectedWorkerId={selectedCoordinatorWorkerId}
          onClose={() => {
            setCoordinatorWorkersOpen(false);
            setSelectedCoordinatorWorkerId(null);
          }}
          onOpenWorker={(workerId) => onOpenChildSession?.(workerId)}
        />
      ) : (
        <div className="relative min-h-0 flex-1">
        <div className={`absolute inset-0 flex min-h-0 flex-col ${appWorkbench.open ? 'invisible pointer-events-none' : ''}`} inert={appWorkbench.open} aria-hidden={appWorkbench.open}>
        <PendingToolDraftContext.Provider value={pendingDraftTools}>
        <ToolDisplaySettingsProvider onOpenSession={onOpenChildSession} key={sessionId} sessionId={sessionId} stoppedShellTools={stoppedShellTools} toolDisplayMode={toolDisplayMode}>
          <MessageListPane
            toolsRef={setToolHost}
            key={sessionId || "default"}
            ref={virtualListRef}
            searchable={Boolean(sessionId && sessionAgentMode === 'local' && !appWorkbench.open)}
            bookmarkAction={!navigationActionsInHeader ? bookmarkAction : undefined}
            changesAction={!navigationActionsInHeader ? changesAction : undefined}
            backgroundAction={!navigationActionsInHeader ? backgroundAction : undefined}
            toolbarTarget={transcriptToolbar}
            toolbarHidden={appWorkbench.open}
            canStepPrompt={canStepPrompt}
            replyActions={sessionId && sessionAgentMode === 'local' && !onReturnToParentSession && !readOnlyReason && !conversationRequest ? {
              quote: quote => {
                onChange(appendReplyQuote(value, quote));
                composerRegion.current?.querySelector<HTMLTextAreaElement>('[data-session-composer-input]')?.focus();
              },
              ask: onInteraction && !plainConversation ? quote => {
                sideDraft.current?.appendQuote(quote);
                if (!tools) setSideOpen(true);
                else if (tools.view !== 'ask') tools.select('ask');
              } : undefined,
            } : undefined}
            className="flex-1"
            messages={messages}
            afterTurn={recap.afterTurn}
            sessionId={sessionId}
            workspace={sessionWorkspace}
            agentMode={sessionAgentMode}
            loading={loading && !toolPermissionRequest && !questionRequest}
            loadingStartTime={loadingStartTime}
            loadingTokens={turnTokens}
            loadingLabel={waitingForServerModel ? "正在获取服务端模型…" : conversationActivity?.label}
            focusedToolUseId={focusedToolUseId}
            contentClassName={MAIN_CHAT_CONTENT_CLASS_NAME}
            latestMessageActions={(recoveryAction || onForkSession) && <>{recoveryAction}{onForkSession && <ForkSessionButton onFork={onForkSession} forking={forkingSession} disabledReason={forkDisabledReason} />}</>}
            sessionShareAction={!loading && onShareSession && <ShareSessionButton onShare={onShareSession} />}
            footer={appWorkbench.open ? undefined : <>{recap.footer}{conversationRequest}{projectCreationReview}<SessionToolCallDrafts drafts={toolCallDrafts} /></>}
          />
        </ToolDisplaySettingsProvider>
        </PendingToolDraftContext.Provider>
        </div>
        {appWorkbench.mounted && appWorkbench.entry && <div className={`absolute inset-0 flex min-h-0 flex-col ${appWorkbench.open ? '' : 'invisible pointer-events-none'}`} inert={!appWorkbench.open} aria-hidden={!appWorkbench.open}>
          <AppConversationWorkbench sessionId={sessionId} entries={appWorkbench.entries} entry={appWorkbench.entry} onSelect={appWorkbench.select} onClose={appWorkbench.close}/>
        </div>}
        </div>
      )}
      {appWorkbench.open && conversationRequest && <div className="max-h-[45%] shrink-0 overflow-y-auto px-4 py-2" aria-label="会话待处理请求">{conversationRequest}</div>}

      {!showAgentTeamsWorkbench && !showCoordinatorWorkers ? (
        <div ref={composerRegion} className="shrink-0 min-w-0 bg-background/94 py-3 backdrop-blur">
          <div className={cn(
            "mx-auto w-full min-w-0",
            MAIN_CHAT_CONTENT_CLASS_NAME,
          )}>
          <QueuedMessages messages={queuedMessages ?? []} onEdit={onEditQueuedMessage} onRemove={onRemoveQueuedMessage}
            onSendNow={onSendQueuedNow} sendNowDisabled={queueBusy || Boolean(toolPermissionRequest || questionRequest || pendingPlanApproval)} />
          {sessionId && <SessionInteractions key={sessionId} sessionId={sessionId} items={interactions} busy={loading} onRestore={item => onRestoreInteraction ? onRestoreInteraction(item) : onChange(value ? `${value}\n\n${item.prompt}` : item.prompt)} />}
          {commandNotice && <div className="mb-2 rounded-xl border border-border/70 bg-card/90 px-4 py-3 text-xs shadow-sm" role="status">
            <div className="font-medium">{commandNotice.title}</div>
            <div className="mt-1 break-words text-muted-foreground">{commandNotice.message}</div>
            <button type="button" className="mt-2 text-[11px] text-primary hover:underline" onClick={() => setCommandNotice(null)}>关闭</button>
          </div>}
          <ComposerPanel
            value={value}
            loading={loading}
            readOnlyReason={readOnlyReason}
            composerIntent={composerIntent}
            hasActiveSession
            sessionId={sessionId}
            workspace={sessionWorkspace}
            sessionAgentMode={sessionAgentMode}
            attachments={composerAttachments}
            onAttachmentsChange={onComposerAttachmentsChange}
            choices={composerChoices}
            onChoicesChange={onComposerChoicesChange}
            contextUsage={contextUsage}
            onChange={onChange}
            onComposerIntentChange={onComposerIntentChange}
            permissionMode={permissionMode}
            onPermissionModeChange={onPermissionModeChange}
            permissionModeChanging={permissionModeChanging}
            onSend={(files, skills, agent) => { appWorkbench.close(); onSend(files, undefined, skills, agent); }}
            onInteraction={onInteraction}
            onRecap={openRecap}
            onRunCommand={onRunCommand}
            currentModel={currentModel}
            onModelChange={onModelChange}
            modelSettings={modelSettings}
            sessionUsage={sessionUsage}
            onStop={onStop}
            installedAssistants={installedAssistants}
            selectedAssistant={selectedAssistant ?? null}
            onSelectAssistant={onSelectAssistant}
            onClearAssistant={onClearAssistant}
            onOpenExpertHub={onOpenExpertHub}
            onOpenAgentManager={onOpenAgentManager}
            onOpenSkillHub={onOpenSkillHub}
            plainConversation={plainConversation}
            allowSkillSelection={!plainConversation}
          />
          </div>
        </div>
      ) : null}
      </AppConversationFlow>
      <OutlineDialog open={outlineOpen} outline={outline} onJump={handleJumpToOutlineItem} onClose={() => setOutlineOpen(false)} />
      {recap.panel}
      {tools?.target && tools.view === 'status' && createPortal(<div className="p-3">{sessionInfo}</div>, tools.target)}
      {tools?.target && tools.view === 'outline' && createPortal(<div className="space-y-1 p-2">
        {outline.length > 12 && <input type="search" aria-label="搜索提问" placeholder="搜索提问" value={outlineQuery}
          onChange={event => setOutlineQuery(event.target.value)} className="mb-2 w-full rounded border bg-background px-2 py-1.5 text-xs"/>}
        {outline.map((item,index) => outline.length > 12 && !item.question.toLowerCase().includes(outlineQuery.trim().toLowerCase()) ? null :
          <button key={item.messageId} type="button" title={item.question} aria-current={item.messageId === (outlineSelection || outline.at(-1)?.messageId)}
            className="flex w-full items-center gap-3 rounded px-2 py-2 text-left text-sm hover:bg-muted aria-[current=true]:bg-primary/10 aria-[current=true]:text-primary" onClick={() => {
              setOutlineSelection(item.messageId);
              tools.showConversation();
              requestAnimationFrame(() => handleJumpToOutlineItem(item.messageId));
            }}>
            <span className="text-xs tabular-nums text-muted-foreground">{String(index + 1).padStart(2,'0')}</span>
            <span className="truncate">{item.question || '附件'}</span>
          </button>)}
      </div>, tools.target)}
      {sessionId && onInteraction && <SideQuestionPanel draftHandle={sideDraft} key={`side-question:${sessionId}`} sessionId={sessionId} items={interactions} open={tools ? tools.view === 'ask' : sideOpen} onClose={() => setSideOpen(false)} onSend={prompt => onInteraction('side_question', prompt)} readOnlyReason={readOnlyReason} />}
    </div>
    </AnswerBookmarksProvider>
  );
}
