"use client";

import { mossIconUrl } from '@/lib/moss-icon';
import { nextPromptRow, promptShortcut } from "@/lib/conversation-step";
import * as React from "react";
import { createPortal } from 'react-dom';
import { SessionFind, SessionFindContext } from './session-find';
import type { FindHit } from '@/lib/session-find';
import { readReplySelection, ReplyActionButtons, ReplySelectionToolbar, type ReplyDraftActions } from './reply-selection';
import { CompactionDetails, CompactionMarker } from "./compaction-details";
import { CompactionNavigator } from "./compaction-navigator";
import { Button } from '@/components/ui/button';
import type { CompactionRecord } from "@/lib/compaction";
import { ArrowDownToLine, ArrowUpToLine } from "lucide-react";
import { Virtuoso, type VirtuosoHandle } from "react-virtuoso";
import { cn } from "@/lib/utils";
import { AssistantMessage, AssistantReplyFooter } from "@/components/chat/assistant-message";
import {
  ActivityGroup,
  type ActivityStep,
} from "@/components/chat/activity-group";
import { ThinkingBlock } from "@/components/chat/thinking-block";
import { ToolResultBlock } from "@/components/chat/tool-result-block";
import { UserMessage } from "@/components/chat/user-message";
import { copyToClipboard } from "@/components/chat/clipboard";
import { hasChatTextSelection, useChatTextSelection } from "@/components/chat/use-chat-text-selection";
import type { TurnChangeProps } from "./assistant-output-files";
import { TurnChangeCard } from "@/components/chat/turn-change-card";
import {
  buildConversationNavigationItems,
  ConversationNavigator,
  showTurnMarkers,
  getActiveConversationNavigationItemId,
  type ConversationNavigationItem,
  type ConversationNavigationSource,
  type ConversationScrollControls,
} from "@/components/chat/conversation-navigator";
import { WorkspacePathProvider } from "@/components/workspace-path-context";
import { extractShellResult, getToolKind } from "@/components/chat/tool-utils";
import type {
  AssistantTextRenderMessage,
  ToolResultRenderMessage,
  ToolUseRenderMessage,
  TranscriptRenderMessage,
} from "@/lib/agent-transcript";
import type { TurnChangeSummary, TurnChangesPayload } from "../../types";
import type { AssistantOutputFile } from "@/lib/assistant-output-files";
import { useAssistantOutputFiles } from "./use-assistant-output-files";

type RenderItem =
  | {
      kind: "tool_group";
      id: string;
      toolCalls: ToolUseRenderMessage[];
      steps: ActivityStep[];
      mergeable: boolean;
    }
  | {
      kind: "message";
      message: Exclude<TranscriptRenderMessage, ToolUseRenderMessage>;
    };

function getRenderItemTurnId(item: RenderItem): string | undefined {
  if (item.kind === "message") return item.message.turnId;
  for (const step of item.steps) {
    const turnId = step.kind === "thinking" ? step.message.turnId : step.toolCall.turnId;
    if (turnId) return turnId;
  }
  return undefined;
}

function getRenderItemId(item: RenderItem): string {
  return item.kind === "message" ? item.message.id : item.id;
}

function getScrollParent(el: HTMLElement | null): HTMLElement | null {
  let node = el?.parentElement ?? null;
  while (node) {
    const overflowY = getComputedStyle(node).overflowY;
    if (overflowY === "auto" || overflowY === "scroll") return node;
    node = node.parentElement;
  }
  return null;
}

function appendChildToolCall(
  childToolCallsByParent: Map<string, ToolUseRenderMessage[]>,
  parentToolUseId: string,
  toolCall: ToolUseRenderMessage,
) {
  const current = childToolCallsByParent.get(parentToolUseId);
  if (current) {
    current.push(toolCall);
    return;
  }
  childToolCallsByParent.set(parentToolUseId, [toolCall]);
}

function buildSyntheticBashToolCall(
  message: TranscriptRenderMessage,
  status: ToolUseRenderMessage["status"] = "success",
): ToolUseRenderMessage {
  const command = message.type === "bash" ? message.command : undefined;
  return {
    id: `${message.id}-bash-tool`,
    turnId: message.turnId,
    timestamp: message.timestamp,
    type: "tool_use",
    role: "assistant",
    toolUseId: `synthetic-bash-${message.id}`,
    toolName: "Bash",
    displayName: "Bash",
    input: command ? { command } : undefined,
    inputText: command,
    status,
  };
}

export function buildRenderModel(messages: TranscriptRenderMessage[]) {
  const renderItems: RenderItem[] = [];
  const resultMap = new Map<string, ToolResultRenderMessage>();
  const childToolCallsByParent = new Map<string, ToolUseRenderMessage[]>();
  const toolUseIds = new Set<string>();
  let latestCopyMessageId: string | undefined;
  let latestShareReplyId: string | undefined;
  let activeToolGroup: Extract<RenderItem, { kind: "tool_group" }> | null = null;

  const beginToolGroup = (id: string, mergeable: boolean) => {
    const group: Extract<RenderItem, { kind: "tool_group" }> = {
      kind: "tool_group",
      id: `group-${id}`,
      toolCalls: [],
      steps: [],
      mergeable,
    };
    activeToolGroup = group;
    renderItems.push(group);
  };

  const appendTopLevelToolCall = (toolCall: ToolUseRenderMessage) => {
    const mergeable = isMergeableActivityTool(toolCall);
    if (activeToolGroup && activeToolGroup.mergeable !== mergeable) activeToolGroup = null;
    if (!activeToolGroup) {
      beginToolGroup(toolCall.id, mergeable);
    }
    activeToolGroup!.toolCalls.push(toolCall);
    activeToolGroup!.steps.push({ kind: "tool", toolCall });
    if (!mergeable) activeToolGroup = null;
  };

  const appendThinking = (message: Extract<TranscriptRenderMessage, { type: "thinking" }>) => {
    if (!activeToolGroup || !activeToolGroup.mergeable) beginToolGroup(message.id, true);
    activeToolGroup!.steps.push({ kind: "thinking", message });
  };

  for (const message of messages) {
    if (message.type === "tool_use") {
      toolUseIds.add(message.toolUseId);
    } else if (message.type === "tool_result" && message.toolUseId) {
      resultMap.set(message.toolUseId, message);
    }
  }

  for (const message of messages) {
    if (message.type === "user_text") {
      activeToolGroup = null;
      renderItems.push({ kind: "message", message });
      continue;
    }

    if (message.type === "thinking") {
      appendThinking(message);
      continue;
    }

    if (message.type === "tool_result" && message.toolUseId && toolUseIds.has(message.toolUseId)) {
      continue;
    }

    if (message.type === "bash") {
      const failed = message.exitCode != null && message.exitCode !== 0;
      const toolCall = buildSyntheticBashToolCall(message, failed ? "error" : "success");
      appendTopLevelToolCall(toolCall);
      resultMap.set(toolCall.toolUseId, {
        id: `${message.id}-bash-result`,
        timestamp: message.timestamp,
        type: "tool_result",
        role: "assistant",
        toolUseId: toolCall.toolUseId,
        toolName: "Bash",
        content: message.output,
        rawContent: {
          stdout: message.output,
          stderr: "",
          exitCode: message.exitCode ?? undefined,
        },
        isError: failed,
      });
      continue;
    }

    if (message.type === "tool_result" && extractShellResult(message.rawContent)) {
      const toolCall = buildSyntheticBashToolCall(message, message.isError ? "error" : "success");
      appendTopLevelToolCall(toolCall);
      resultMap.set(toolCall.toolUseId, {
        ...message,
        toolUseId: toolCall.toolUseId,
        toolName: "Bash",
      });
      continue;
    }

    if (message.type === "tool_use") {
      if (message.parentToolUseId && toolUseIds.has(message.parentToolUseId)) {
        appendChildToolCall(childToolCallsByParent, message.parentToolUseId, message);
        continue;
      }

      appendTopLevelToolCall(message);
      continue;
    }

    // Unmatched tool results are internal output from a partially loaded
    // transcript. Do not promote their first line into a chat message.
    if (message.type === "tool_result") continue;

    activeToolGroup = null;
    if (message.type === "assistant_text" && message.content.trim()) {
      latestCopyMessageId = message.id;
      if (!message.diagnostic && !message.streaming) latestShareReplyId = message.id;
    }
    renderItems.push({ kind: "message", message });
  }

  return { renderItems, resultMap, childToolCallsByParent, latestCopyMessageId, latestShareReplyId };
}

function useMessageListModel(
  messages: TranscriptRenderMessage[],
  sessionId?: string,
  agentMode?: "local" | "remote-direct",
  workspace?: string,
  loading?: boolean,
) {
  const model = React.useMemo(() => buildRenderModel(messages), [messages]);
  const outputFilesByMessage = useAssistantOutputFiles(messages, sessionId, agentMode, workspace, loading);
  return { ...model, outputFilesByMessage };
}

export function isMergeableActivityTool(toolCall: ToolUseRenderMessage) {
  const normalized = toolCall.toolName.toLowerCase().replace(/[^a-z0-9]/g, "");
  // Keep interactive question, image artifact, and nested Agent cards
  // standalone. Other ordinary tool calls, including plan transitions and
  // project memory, follow the shared expanded/collapsed/merged setting.
  if (getToolKind(toolCall.toolName, toolCall.input) === "agent") return false;
  return !normalized.includes("askuserquestion")
    && !normalized.includes("imagegen")
    && !normalized.includes("generateimage");
}

function BashCommandBlock({
  exitCode,
}: {
  command: string;
  output: string;
  exitCode: number | null;
}) {
  const failed = exitCode != null && exitCode !== 0;
  return (
    <div className="mb-1 flex w-full items-center gap-2 rounded-md px-1 py-0.5 text-left text-[13px] text-muted-foreground">
      <span
        className={
          failed
            ? "inline-block h-2 w-2 shrink-0 rounded-full bg-destructive"
            : "inline-block h-2 w-2 shrink-0 rounded-full bg-emerald-500"
        }
      />
      <span className="min-w-0 flex-1 truncate">Bash</span>
      {failed ? <span className="shrink-0 text-[10px] text-destructive">exit {exitCode}</span> : null}
    </div>
  );
}

function SystemMessage({
  content,
  meta,
  variant,
  status,
}: {
  content: string;
  meta?: string[];
  variant?: Extract<TranscriptRenderMessage, { type: "system" }>["variant"];
  status?: Extract<TranscriptRenderMessage, { type: "system" }>["status"];
}) {
  if (variant === "app_flow_result") return <div className="mb-3 rounded-xl border border-border/60 bg-muted/20 px-4 py-3 text-sm"><div className="mb-1 text-xs text-muted-foreground">工作流结果</div><div className="whitespace-pre-wrap break-words">{content}</div></div>;
  if (variant === "app_task") {
    return (
      <div className="flex justify-start gap-2" style={{ marginBottom: "var(--chat-message-spacing, 10px)" }}>
        <div className="max-w-[760px] rounded-xl border border-border/70 bg-muted/35 px-4 py-3 text-sm text-muted-foreground">
          <div className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground/70">任务记录</div>
          <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed">{content}</pre>
        </div>
      </div>
    );
  }

  if (variant === "connector_auth") {
    return (
      <div className="flex justify-start gap-2" style={{ marginBottom: "var(--chat-message-spacing, 10px)" }}>
        <div className={cn(
          "max-w-[760px] rounded-xl border px-4 py-3 text-sm",
          status === "failed"
            ? "border-destructive/30 bg-destructive/8 text-destructive"
            : status === "success"
              ? "border-emerald-500/30 bg-emerald-500/8 text-foreground"
              : "border-border/70 bg-muted/35 text-muted-foreground",
        )}>
          <div className="mb-1 text-[11px] font-medium text-muted-foreground">连接器授权</div>
          <div className="leading-relaxed">{content}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-center" style={{ marginBottom: "var(--chat-message-spacing, 10px)" }}>
      <div className="max-w-[760px] rounded-full border border-border/70 bg-background/80 px-3 py-1.5 text-xs text-muted-foreground">
        {content}
        {meta && meta.length > 0 ? ` · ${meta.join(" · ")}` : ""}
      </div>
    </div>
  );
}

function renderTranscriptItem(
  item: RenderItem,
  resultMap: Map<string, ToolResultRenderMessage>,
  childToolCallsByParent: Map<string, ToolUseRenderMessage[]>,
  focusedToolUseId?: string,
  isLive = false,
  actions?: React.ReactNode,
  outputFiles?: AssistantOutputFile[],
  sessionId?: string,
  workspace?: string,
  remote?: boolean,
  showCopyButton = false,
  onInspectCompaction?: (record: CompactionRecord) => void,
  turnChange?: TurnChangeProps,
  deferFooter = false,
) {
  if (item.kind === "tool_group") {
    return (
      <div key={item.id} className="group min-w-0 w-full" style={{ marginBottom: "var(--chat-message-spacing, 10px)" }}>
        <ActivityGroup
          steps={item.steps}
          toolCalls={item.toolCalls}
          mergeable={item.mergeable}
          resultMap={resultMap}
          childToolCallsByParent={childToolCallsByParent}
          focusedToolUseId={focusedToolUseId}
          isLive={isLive}
        />
      </div>
    );
  }

  const message = item.message;
  if (message.type === "user_text") {
    return <UserMessage sessionId={sessionId} key={message.id} message={message} />;
  }
  if (message.type === "assistant_text") {
    return <AssistantMessage deferFooter={deferFooter} turnChange={turnChange} key={message.id} message={message} actions={actions} outputFiles={outputFiles} sessionId={sessionId} workspace={workspace} remote={remote} showCopyButton={showCopyButton} />;
  }
  if (message.type === "thinking") {
    return <ThinkingBlock key={message.id} content={message.content} isActive={Boolean(message.streaming)} />;
  }
  if (message.type === "tool_result") {
    return <ToolResultBlock key={message.id} result={message} />;
  }
  if (message.type === "system") {
    if (message.variant === "local_command") {
      return <AssistantMessage message={{ ...message, type: "assistant_text", role: "assistant" }} sessionId={sessionId} workspace={workspace} remote={remote} />;
    }
    if (message.variant === "compact") return <CompactionMarker record={message.compaction} content={message.content} onInspect={onInspectCompaction} />;
    return <SystemMessage key={message.id} content={message.content} meta={message.meta} variant={message.variant} status={message.status} />;
  }
  if (message.type === "bash") {
    return (
      <BashCommandBlock
        key={message.id}
        command={message.command}
        output={message.output}
        exitCode={message.exitCode}
      />
    );
  }
  return null;
}

function formatLoadingElapsed(ms: number) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60);
    return `${hours}h ${minutes % 60}m`;
  }
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

function formatLoadingTokens(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return String(n);
}

function LoadingIndicator({ startTime, tokens = 0, label = "正在处理" }: { startTime?: number; tokens?: number; label?: string }) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (startTime == null) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [startTime]);
  const meta: string[] = [];
  if (startTime != null) meta.push(formatLoadingElapsed(now - startTime));
  if (tokens > 0) meta.push(`↓ ${formatLoadingTokens(tokens)} tokens`);
  return (
    <div className="assistant-message flex items-start justify-start gap-2">
      <img
        src={mossIconUrl}
        alt="Moss"
        className="assistant-message-avatar h-7 w-7 shrink-0 self-start rounded-sm object-contain animate-spin"
        style={{ animationDuration: "2s" }}
      />
      <div className="assistant-message-body text-sm text-muted-foreground">
        <div className="flex min-h-7 items-center gap-2">
          <span role="status">{label}</span>
          {meta.length > 0 && (
            <span className="tabular-nums text-xs text-muted-foreground/70">{meta.join(" · ")}</span>
          )}
        </div>
      </div>
    </div>
  );
}

function extractItemCopyText(item: RenderItem): string {
  if (item.kind === "tool_group") {
    return item.steps
      .map((step) => step.kind === "thinking"
        ? step.message.content
        : `${step.toolCall.displayName || step.toolCall.toolName}${step.toolCall.inputText ? `: ${step.toolCall.inputText}` : ""}`)
      .join("\n");
  }
  const message = item.message;
  switch (message.type) {
    case "user_text":
    case "assistant_text":
    case "thinking":
    case "system":
      return message.content;
    case "tool_result":
      return message.content;
    case "bash":
      return `$ ${message.command}\n${message.output}`;
    default:
      return "";
  }
}

type MessageContextMenuState = {
  x: number;
  y: number;
  messageText: string;
  selectionText: string;
  quote?: string;
};

function MessageContextMenu({
  state, actions,
  onClose,
}: {
  state: MessageContextMenuState;
  actions?: ReplyDraftActions;
  onClose: () => void;
}) {
  const selection = state.selectionText;
  const x = Math.min(state.x, window.innerWidth - 180);
  const y = Math.min(state.y, window.innerHeight - (state.quote ? 155 : 96));
  const copy = (text: string) => {
    if (text) void copyToClipboard(text);
    onClose();
  };
  return (
    <div
      className="fixed inset-0 z-50"
      onMouseDown={onClose}
      onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div
        className="absolute w-40 overflow-hidden rounded-lg border border-border/70 bg-card/95 py-1 text-xs shadow-[0_8px_30px_-8px_rgba(0,0,0,0.5)] backdrop-blur"
        style={{ left: x, top: y }}
        onMouseDown={(e) => {
          e.stopPropagation();
          if (e.button === 0) e.preventDefault();
        }}
      >
        {actions && state.quote && <div className="flex flex-col"><ReplyActionButtons actions={actions} quote={state.quote} onClose={onClose} /></div>}
        <button
          type="button"
          disabled={!selection}
          className="block w-full px-3 py-1.5 text-left text-foreground transition-colors hover:bg-muted/50 disabled:cursor-not-allowed disabled:text-muted-foreground/50"
          onClick={() => copy(selection)}
        >
          复制选中内容
        </button>
        <button
          type="button"
          disabled={!state.messageText}
          className="block w-full px-3 py-1.5 text-left text-foreground transition-colors hover:bg-muted/50 disabled:cursor-not-allowed disabled:text-muted-foreground/50"
          onClick={() => copy(state.messageText)}
        >
          复制此消息
        </button>
      </div>
    </div>
  );
}

type VirtualListContext = {
  footer?: React.ReactNode;
  loading?: boolean;
  loadingStartTime?: number;
  loadingTokens?: number;
  loadingLabel?: string;
  contentClassName?: string;
};

function VirtuosoHeader() {
  return <div className="h-3" />;
}

function VirtuosoFooter({ context }: { context?: VirtualListContext }) {
  return (
    <div className={cn(
      "mx-auto w-full pb-4 pt-1",
      context?.contentClassName ?? "max-w-[1180px] px-3 sm:px-4",
    )}>
      {context?.loading && (
        <LoadingIndicator startTime={context.loadingStartTime} tokens={context.loadingTokens} label={context.loadingLabel} />
      )}
      {context?.footer}
    </div>
  );
}

export type VirtualMessageListHandle = {
  stepPrompt: (direction: -1 | 1) => void;
  scrollToTop: (behavior?: "auto" | "smooth") => void;
  scrollToBottom: (behavior?: "auto" | "smooth", options?: { preserveSelection?: boolean }) => void;
  scrollToMessage: (messageId: string) => void;
  scrollToTool: (toolUseId: string) => void;
};

function toolTreeContains(
  toolCall: ToolUseRenderMessage,
  toolUseId: string,
  childToolCallsByParent: Map<string, ToolUseRenderMessage[]>,
) {
  if (toolCall.toolUseId === toolUseId) return true;
  const pending = [...(childToolCallsByParent.get(toolCall.toolUseId) || [])];
  while (pending.length > 0) {
    const child = pending.shift()!;
    if (child.toolUseId === toolUseId) return true;
    pending.push(...(childToolCallsByParent.get(child.toolUseId) || []));
  }
  return false;
}

export function findToolRenderItemIndex(
  renderItems: RenderItem[],
  childToolCallsByParent: Map<string, ToolUseRenderMessage[]>,
  toolUseId: string,
) {
  return renderItems.findIndex((item) => {
    if (item.kind === "message") return false;
    return item.toolCalls.some((toolCall) => toolTreeContains(toolCall, toolUseId, childToolCallsByParent));
  });
}

export const VirtualMessageList = React.forwardRef<
  VirtualMessageListHandle,
  {
    messages: TranscriptRenderMessage[];
    afterTurn?: ReadonlyMap<string, React.ReactNode>;
    workspace?: string;
    loading?: boolean;
    loadingStartTime?: number;
    loadingTokens?: number;
    loadingLabel?: string;
    footer?: React.ReactNode;
    emptyState?: React.ReactNode;
    onAtTopChange?: (atTop: boolean) => void;
    onAtBottomChange?: (atBottom: boolean) => void;
    onOverflowChange?: (overflow: boolean) => void;
    scrollControls?: ConversationScrollControls;
    navigationActions?: React.ReactNode;
    focusedToolUseId?: string;
    contentClassName?: string;
    sessionId?: string;
    agentMode?: 'local' | 'remote-direct';
    replyActions?: ReplyDraftActions;
    latestMessageActions?: React.ReactNode;
    sessionShareAction?: React.ReactNode;
    onInspectCompaction?: (record: CompactionRecord) => void;
  }
>(function VirtualMessageList(
  {
    messages,
    afterTurn,
    workspace,
    loading,
    loadingStartTime,
    loadingTokens,
    loadingLabel,
    footer,
    emptyState,
    onAtTopChange,
    onAtBottomChange,
    onOverflowChange,
    scrollControls,
    navigationActions,
    focusedToolUseId,
    contentClassName,
    sessionId,
    agentMode,
    replyActions: draftActions,
    latestMessageActions,
    sessionShareAction,
    onInspectCompaction,
  },
  ref,
) {
  const { renderItems, resultMap, childToolCallsByParent, latestCopyMessageId, latestShareReplyId, outputFilesByMessage } = useMessageListModel(messages, sessionId, agentMode, workspace, loading);
  const virtuosoRef = React.useRef<VirtuosoHandle | null>(null);
  const atBottomRef = React.useRef(true);
  const contentCharacters = React.useMemo(
    () => renderItems.reduce((sum, item) => sum + extractItemCopyText(item).length, 0),
    [renderItems],
  );
  const { scroller, scrollerRef, isSelecting, selectionActive, increaseViewportBy, totalHeight, totalListHeightChanged } = useChatTextSelection(
    renderItems.length, contentCharacters,
  );
  const [longTranscript, setLongTranscript] = React.useState(false);
  React.useLayoutEffect(() => {
    if (!scroller) { onOverflowChange?.(false); setLongTranscript(false); return; }
    const measure = () => {
      const { clientHeight, scrollHeight } = scroller;
      onOverflowChange?.(clientHeight > 0 && scrollHeight > clientHeight + 1);
      setLongTranscript(clientHeight > 0 && scrollHeight > clientHeight * 2);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [scroller, totalHeight, onOverflowChange]);
  const followOutput = React.useCallback(
    (isAtBottom: boolean) => isAtBottom && !isSelecting() ? "auto" as const : false,
    [isSelecting],
  );
  const renderItemsRef = React.useRef<RenderItem[]>(renderItems);
  renderItemsRef.current = renderItems;
  const [contextMenu, setContextMenu] = React.useState<MessageContextMenuState | null>(null);
  const [visibleStartIndex, setVisibleStartIndex] = React.useState(() => Math.max(0, renderItems.length - 1));
  const [highlightedMessageId, setHighlightedMessageId] = React.useState<string | null>(null);
  const highlightTimerRef = React.useRef<number | null>(null);
  const [turnChanges, setTurnChanges] = React.useState<Map<string, TurnChangeSummary>>(new Map());
  const [observationVersion, setObservationVersion] = React.useState(0);
  React.useEffect(() => window.agentDesktop.onTurnObservation?.(event => { if (event.sessionId === sessionId) setObservationVersion(value => value + 1); }), [sessionId]);
  const [rewindSupport, setRewindSupport] = React.useState<TurnChangesPayload["rewind"]>({
    supported: false,
    reason: "当前会话不支持撤销。",
  });

  React.useEffect(() => {
    if (!sessionId) {
      setTurnChanges(new Map());
      return;
    }
    if (loading) return;
    let cancelled = false;
    void window.agentDesktop.getTurnChanges({ sessionId }).then((payload) => {
      if (cancelled) return;
      setTurnChanges(new Map(payload.turns.map((turn) => [turn.userMessageId, turn])));
      setRewindSupport(payload.rewind);
    }).catch(() => {
      if (!cancelled) setTurnChanges(new Map());
    });
    return () => {
      cancelled = true;
    };
  }, [loading, messages.length, messages.at(-1)?.id, sessionId, observationVersion]);

  const turnLayout = React.useMemo(() => {
    const turns = new Map<string, { lastId: string; reply?: AssistantTextRenderMessage }>();
    const byItem = new Map<string, string>();
    let currentTurn: string | undefined;
    let lastReplyActionIndex = -1;
    for (const [index, item] of renderItems.entries()) {
      if (item.kind === "message" && item.message.type === "system" && item.message.variant === "interrupted") continue;
      if (item.kind === "message" && item.message.type === "system" && item.message.variant === "local_command") continue;
      lastReplyActionIndex = index;
      if (item.kind === "message" && item.message.type === "user_text") currentTurn = item.message.turnId || item.message.id;
      const turnId = getRenderItemTurnId(item) || currentTurn;
      if (!turnId) continue;
      const id = getRenderItemId(item);
      byItem.set(id, turnId);
      const reply = item.kind === "message" && item.message.type === "assistant_text" ? item.message : turns.get(turnId)?.reply;
      turns.set(turnId, { lastId: id, reply });
    }
    return { turns, byItem, lastReplyActionIndex };
  }, [renderItems]);

  const conversationNavigationItems = React.useMemo(() => buildConversationNavigationItems(
    renderItems.flatMap<ConversationNavigationSource>((item, renderIndex) => {
      if (item.kind !== "message") return [];
      const message = item.message;
      if (message.type !== "user_text") return [];
      return [{ id: message.id, renderIndex,
        content: message.content || message.attachments?.map(file => file.name || file.path).join(", ") || "",
        attachmentCount: message.attachments?.length || 0,
      }];
    }),
  ), [renderItems]);
  const activeConversationItemId = getActiveConversationNavigationItemId(
    conversationNavigationItems,
    visibleStartIndex,
  );
  const showMarkers = showTurnMarkers(conversationNavigationItems.length, longTranscript);
  const resolvedContentClassName = cn(
    contentClassName ?? "max-w-[1180px] px-3 sm:px-4",
    showMarkers && "chat-with-turn-navigation",
  );

  React.useEffect(() => () => {
    if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
  }, []);

  const steppedPrompt = React.useRef<string | null>(null);
  const scrollToTop = React.useCallback((behavior: "auto" | "smooth" = "smooth") => {
    steppedPrompt.current = null;
    virtuosoRef.current?.scrollTo({ top: 0, behavior });
  }, []);

  const scrollToBottom = React.useCallback((behavior: "auto" | "smooth" = "smooth", options?: { preserveSelection?: boolean }) => {
    if (options?.preserveSelection && isSelecting()) return;
    steppedPrompt.current = null;
    virtuosoRef.current?.scrollToIndex({
      index: "LAST",
      align: "end",
      behavior,
    });
  }, [isSelecting]);

  const scrollToMessage = React.useCallback((messageId: string) => {
    steppedPrompt.current = null;
    let resolvedMessageId: string | null = null;
    const matches = (message: TranscriptRenderMessage) => {
      const matched = message.id === messageId || message.sourceMessageIds?.includes(messageId);
      if (matched) resolvedMessageId = message.id;
      return matched;
    };
    const index = renderItemsRef.current.findIndex((item) =>
      item.kind === "message"
        ? matches(item.message)
        : item.steps.some((step) => (
          step.kind === "thinking" ? matches(step.message) : matches(step.toolCall)
        )));
    if (index >= 0) {
      atBottomRef.current = false;
      setHighlightedMessageId(resolvedMessageId);
      virtuosoRef.current?.scrollToIndex({ index, align: "start", behavior: "auto" });
      if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedMessageId((current) => current === resolvedMessageId ? null : current);
        highlightTimerRef.current = null;
      }, 1800);
    }
  }, []);

  const scrollToTool = React.useCallback((toolUseId: string) => {
    steppedPrompt.current = null;
    const index = findToolRenderItemIndex(renderItemsRef.current, childToolCallsByParent, toolUseId);
    if (index >= 0) {
      virtuosoRef.current?.scrollToIndex({ index, align: "center", behavior: "smooth" });
    }
  }, [childToolCallsByParent]);

  const navigateToConversationItem = React.useCallback((item: ConversationNavigationItem, immediate = false) => {
    steppedPrompt.current = item.id;
    atBottomRef.current = false;
    setHighlightedMessageId(item.id);
    virtuosoRef.current?.scrollToIndex({
      index: item.renderIndex,
      align: "start",
      behavior: !immediate && Math.abs(item.renderIndex - visibleStartIndex) <= 8 ? "smooth" : "auto",
    });
    if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedMessageId((current) => current === item.id ? null : current);
      highlightTimerRef.current = null;
    }, 1400);
  }, [visibleStartIndex]);

  React.useEffect(() => {
    const reset = () => { steppedPrompt.current = null; };
    reset();
    scroller?.addEventListener("wheel", reset, { passive: true });
    scroller?.addEventListener("pointerdown", reset);
    const resetAfterScrollKey = (event: KeyboardEvent) => {
      if (!event.altKey && ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) reset();
    };
    window.addEventListener("keydown", resetAfterScrollKey);
    return () => {
      scroller?.removeEventListener("wheel", reset);
      scroller?.removeEventListener("pointerdown", reset);
      window.removeEventListener("keydown", resetAfterScrollKey);
    };
  }, [sessionId, scroller]);

  const stepPrompt = React.useCallback((direction: -1 | 1) => {
    if (!scroller) return;
    const rows = scroller.querySelectorAll<HTMLElement>("[data-transcript-index]");
    if (!rows.length) return;
    const top = scroller.getBoundingClientRect().top;
    const offsets = new Map<number, number>();
    for (const row of rows) offsets.set(Number(row.dataset.transcriptIndex), row.getBoundingClientRect().top - top);
    const target = nextPromptRow(conversationNavigationItems, direction, steppedPrompt.current, offsets,
      Number(rows[0].dataset.transcriptIndex), Number(rows[rows.length - 1].dataset.transcriptIndex));
    if (target) navigateToConversationItem(target, true);
    else {
      steppedPrompt.current = null;
      setHighlightedMessageId(null);
      scroller.scrollTop = direction < 0 ? 0 : scroller.scrollHeight;
    }
  }, [conversationNavigationItems, navigateToConversationItem, scroller]);

  React.useImperativeHandle(ref, () => ({
    stepPrompt,
    scrollToTop,
    scrollToBottom,
    scrollToMessage,
    scrollToTool,
  }), [stepPrompt, scrollToBottom, scrollToMessage, scrollToTool, scrollToTop]);

  // followOutput only reacts to item-count changes; streaming grows the last
  // item's content without adding items, so keep following manually while the
  // user is at the bottom.
  React.useEffect(() => {
    if (atBottomRef.current && !isSelecting()) {
      const frame = window.requestAnimationFrame(() => {
        if (atBottomRef.current && !isSelecting()) scrollToBottom("auto");
      });
      return () => window.cancelAnimationFrame(frame);
    }
  }, [messages, loading, footer, scrollToBottom, isSelecting]);

  const conversationNavigator = <ConversationNavigator
    items={conversationNavigationItems}
    showMarkers={showMarkers}
    activeItemId={activeConversationItemId}
    onNavigate={navigateToConversationItem}
    scrollControls={scrollControls}
    navigationActions={navigationActions}
  />;

  if (renderItems.length === 0) {
    return (
      <WorkspacePathProvider workspace={workspace || ""}>
        <div className={cn(
          "mx-auto w-full py-3",
          resolvedContentClassName,
        )}>
          {emptyState || (
            <div className="rounded-[24px] border border-dashed border-border/70 bg-card/50 px-4 py-6 text-sm text-muted-foreground">
              暂无消息
            </div>
          )}
          {loading && <LoadingIndicator startTime={loadingStartTime} tokens={loadingTokens} label={loadingLabel} />}
          {footer}
        </div>
        {conversationNavigator}
      </WorkspacePathProvider>
    );
  }

  return (
    <WorkspacePathProvider workspace={workspace || ""}>
      {contextMenu && (
        <MessageContextMenu actions={draftActions} state={contextMenu} onClose={() => setContextMenu(null)} />
      )}
      <Virtuoso<RenderItem, VirtualListContext>
        ref={virtuosoRef}
        className="h-full min-w-0"
        data={renderItems}
        computeItemKey={(_index, item) => (item.kind === "tool_group" ? item.id : item.message.id)}
        context={{
          footer,
          loading,
          loadingStartTime,
          loadingTokens,
          loadingLabel,
          contentClassName: resolvedContentClassName,
        }}
        // Virtuoso's resize-follow path checks the prop itself against false;
        // a callback returning false only disables item-count following.
        followOutput={selectionActive || isSelecting() ? false : followOutput}
        atTopStateChange={onAtTopChange}
        atBottomThreshold={120}
        atBottomStateChange={(atBottom) => {
          atBottomRef.current = atBottom;
          onAtBottomChange?.(atBottom);
        }}
        rangeChanged={(range) => setVisibleStartIndex(range.startIndex)}
        initialTopMostItemIndex={Math.max(0, renderItems.length - 1)}
        scrollerRef={scrollerRef}
        increaseViewportBy={increaseViewportBy}
        totalListHeightChanged={totalListHeightChanged}
        components={{ Header: VirtuosoHeader, Footer: VirtuosoFooter }}
        itemContent={(index, item) => {
          const id = getRenderItemId(item);
          const turnId = turnLayout.byItem.get(id);
          const turn = turnId ? turnLayout.turns.get(turnId) : undefined;
          const change = sessionId && turnId && turn?.lastId === id ? turnChanges.get(turnId) : undefined;
          const turnChange = change && (change.coverage === 'complete' || change.coverage === 'partial')
            && change.files.length && change.stats.filesChanged
            ? { change, rewindSupported: rewindSupport.supported, rewindDisabledReason: rewindSupport.reason } : undefined;
          const detachedReply = turn?.lastId === id && turn.reply?.id !== id ? turn.reply : undefined;
          const reply = detachedReply || (item.kind === "message" && item.message.type === "assistant_text" ? item.message : undefined);
          const replyActions = index === turnLayout.lastReplyActionIndex && reply?.content.trim() ? latestMessageActions : undefined;
          const shareAction = reply && reply.id === latestShareReplyId ? sessionShareAction : undefined;
          const actions = (replyActions || shareAction) && <>{replyActions}{shareAction}</>;
          const renderedMessage = renderTranscriptItem(
            item,
            resultMap,
            childToolCallsByParent,
            focusedToolUseId,
            Boolean(loading && index === renderItems.length - 1),
            actions,
            item.kind === "message" ? outputFilesByMessage.get(item.message.id) : undefined,
            sessionId,
            workspace,
            agentMode === 'remote-direct',
            getRenderItemId(item) === latestCopyMessageId,
            onInspectCompaction,
            turnChange,
            turn?.reply?.id === id && turn.lastId !== id,
          );
          return (
          <div
            data-find-message={id}
            data-transcript-index={index}
            data-highlighted={highlightedMessageId === id || undefined}
            data-reply-selectable={item.kind === "message" && item.message.type === "assistant_text" || undefined}
            data-chat-message-list
            className={cn(
              "mx-auto w-full min-w-0 rounded-lg py-0.5 transition-[background-color,box-shadow] duration-300",
              item.kind === "message"
                && item.message.id === highlightedMessageId
                && "bg-[#a24632]/6 shadow-[inset_3px_0_0_#a24632] dark:bg-[#ef8d78]/8 dark:shadow-[inset_3px_0_0_#ef8d78]",
              resolvedContentClassName,
            )}
            onContextMenu={(e) => {
              const selection = window.getSelection()?.toString() ?? "";
              const messageText = extractItemCopyText(item);
              if (!selection && !messageText) return;
              e.preventDefault();
              setContextMenu({ x: e.clientX, y: e.clientY, messageText, selectionText: selection, quote: draftActions && readReplySelection(e.currentTarget)?.quote });
            }}
          >
            {renderedMessage}
            {detachedReply && (
              <div className="ml-[var(--assistant-content-inset,36px)] flex min-w-0 flex-col gap-2">
                <AssistantReplyFooter message={detachedReply} actions={actions} outputFiles={outputFilesByMessage.get(detachedReply.id)}
                  sessionId={sessionId} workspace={workspace} remote={agentMode === 'remote-direct'} showCopyButton={detachedReply.id === latestCopyMessageId} turnChange={turnChange} />
              </div>
            )}
            {!reply && turnChange && <TurnChangeCard sessionId={sessionId!} {...turnChange} />}
            {turnId && turn?.lastId === id && afterTurn?.get(turnId)}
          </div>
          );
        }}
      />
      {conversationNavigator}
    </WorkspacePathProvider>
  );
});

// Shared message-region shell: the virtual list plus the "back to bottom"
// affordance. Used by the main chat, the inline worker panel, and the detached
// execution window so all three scroll and behave identically.
export const MessageListPane = React.forwardRef<
  VirtualMessageListHandle,
  {
    messages: TranscriptRenderMessage[];
    afterTurn?: ReadonlyMap<string, React.ReactNode>;
    searchable?: boolean;
    bookmarkAction?: React.ReactNode;
    changesAction?: React.ReactNode;
    backgroundAction?: React.ReactNode;
    toolbarTarget?: HTMLElement | null;
    toolbarHidden?: boolean;
    toolsRef?: React.Ref<HTMLDivElement>;
    canStepPrompt?: boolean;
    workspace?: string;
    loading?: boolean;
    loadingStartTime?: number;
    loadingTokens?: number;
    loadingLabel?: string;
    footer?: React.ReactNode;
    emptyState?: React.ReactNode;
    focusedToolUseId?: string;
    className?: string;
    contentClassName?: string;
    sessionId?: string;
    agentMode?: 'local' | 'remote-direct';
    replyActions?: ReplyDraftActions;
    latestMessageActions?: React.ReactNode;
    sessionShareAction?: React.ReactNode;
  }
>(function MessageListPane({ className, searchable, bookmarkAction, changesAction, backgroundAction, toolbarTarget, toolbarHidden, toolsRef, canStepPrompt, ...listProps }, ref) {
  const pane = React.useRef<HTMLDivElement>(null);
  const [localToolbar, setLocalToolbar] = React.useState<HTMLDivElement | null>(null);
  const actionsTarget = toolbarTarget ?? localToolbar;
  const innerRef = React.useRef<VirtualMessageListHandle>(null);
  React.useImperativeHandle(
    ref,
    () => ({
      stepPrompt: direction => innerRef.current?.stepPrompt(direction),
      scrollToTop: (behavior) => innerRef.current?.scrollToTop(behavior),
      scrollToBottom: (behavior, options) => innerRef.current?.scrollToBottom(behavior, options),
      scrollToMessage: (messageId) => innerRef.current?.scrollToMessage(messageId),
      scrollToTool: (toolUseId) => innerRef.current?.scrollToTool(toolUseId),
    }),
    [],
  );
  React.useEffect(() => {
    if (!canStepPrompt) return;
    const onKey = (event: KeyboardEvent) => {
      const direction = promptShortcut(event, /Mac/.test(navigator.platform));
      if (!direction || !pane.current?.getClientRects().length || pane.current.closest('[inert]')) return;
      if (document.querySelector('[aria-modal="true"],[role="menu"][data-state="open"]')) return;
      event.preventDefault();
      event.stopPropagation();
      innerRef.current?.stepPrompt(direction);
    };
    // A focused Radix trigger handles ArrowDown even with modifiers.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [canStepPrompt]);
  const [findHit, setFindHit] = React.useState<FindHit>();
  const locateFind = React.useCallback((id: string) => innerRef.current?.scrollToMessage(id), []);
  const compactions = React.useMemo(() => listProps.messages.flatMap(message =>
    message.type === 'system' && message.compaction ? [{ messageId: message.id, record: message.compaction }] : []), [listProps.messages]);
  const [selectedCompactId, setSelectedCompactId] = React.useState<string | null>(null);
  const selectedCompaction = compactions.find(item => item.record.id === selectedCompactId);
  React.useEffect(() => { setSelectedCompactId(null); }, [listProps.sessionId]);
  const [atTop, setAtTop] = React.useState(false);
  const [atBottom, setAtBottom] = React.useState(true);
  const [hasOverflow, setHasOverflow] = React.useState(false);
  const mobile = typeof document !== 'undefined' && document.documentElement.classList.contains('moss-mobile');
  const searchControl = searchable && hasOverflow && (!mobile || actionsTarget) ? (
    <SessionFind toolbarTarget={mobile ? actionsTarget : undefined} messages={listProps.messages}
      pane={pane} onHit={setFindHit} locate={locateFind} />
  ) : undefined;
  const compactionControl = !toolbarHidden && compactions.length > 0 ? <CompactionNavigator key={listProps.sessionId} items={compactions}
    inNavigation={!mobile} onNavigate={messageId => innerRef.current?.scrollToMessage(messageId)} /> : undefined;
  const navigationActions = !mobile && (bookmarkAction || changesAction || backgroundAction || searchControl || compactionControl)
    ? <>{searchControl}{changesAction}{compactionControl}{bookmarkAction}{backgroundAction}</> : undefined;
  const longConversation = React.useMemo(
    () => listProps.messages.filter((message) => (
      message.type === "user_text"
      && Boolean(message.content.trim() || message.attachments?.length)
    )).length >= 4,
    [listProps.messages],
  );
  const scrollControls: ConversationScrollControls | undefined = longConversation ? {
    top: <Button type="button" variant="ghost" size="icon-sm" className="chat-transcript-control" disabled={atTop}
      title="回到顶部" aria-label="回到顶部" onClick={() => innerRef.current?.scrollToTop("auto")}>
      <ArrowUpToLine />
    </Button>,
    bottom: <Button type="button" variant="ghost" size="icon-sm" className="chat-transcript-control" disabled={atBottom}
      title="回到底部" aria-label="回到底部" onClick={() => innerRef.current?.scrollToBottom("auto")}>
      <ArrowDownToLine />
    </Button>,
  } : undefined;

  return (
    <div ref={pane} className={cn("relative flex min-h-0 min-w-0 flex-col", className)}>
      {!toolbarTarget && <div ref={setLocalToolbar} className="flex shrink-0 items-center justify-end gap-1 px-2 py-1 empty:hidden" />}
      {mobile && searchControl}
      {!toolbarHidden && actionsTarget && createPortal(<>
        {mobile && compactionControl}
      </>, actionsTarget)}
      <div data-chat-transcript className="@container/chat-transcript relative min-h-0 flex-1">
        {toolsRef && !mobile && <div ref={toolsRef} className="session-tool-host pointer-events-none absolute inset-y-0 z-20 flex flex-col justify-center" />}
        {listProps.replyActions && <ReplySelectionToolbar pane={pane} actions={listProps.replyActions} />}
        <SessionFindContext.Provider value={searchable && hasOverflow ? findHit : undefined}>
          <VirtualMessageList
            ref={innerRef}
            onAtTopChange={setAtTop}
            onAtBottomChange={setAtBottom}
            onOverflowChange={setHasOverflow}
            {...listProps}
            scrollControls={scrollControls}
            navigationActions={navigationActions}
            contentClassName={cn(listProps.contentClassName ?? "max-w-[1180px] px-3 sm:px-4", (longConversation || navigationActions) && "chat-with-scroll-controls")}
            onInspectCompaction={record => setSelectedCompactId(record.id)}
          />
        </SessionFindContext.Provider>
      </div>
      {scrollControls && (
        <div role="group" aria-label="会话滚动" className={cn("mx-auto hidden w-full shrink-0 justify-end gap-1 mobile:flex", listProps.contentClassName ?? "max-w-[1180px] px-3 sm:px-4")}>
          {scrollControls.top}
          {scrollControls.bottom}
        </div>
      )}
      {selectedCompaction && <CompactionDetails key={`${listProps.sessionId}:${selectedCompaction.record.id}`}
        sessionId={listProps.sessionId} record={selectedCompaction.record} onClose={() => setSelectedCompactId(null)}
        onLocate={() => innerRef.current?.scrollToMessage(selectedCompaction.messageId)} />}
    </div>
  );
});

export function MessageList({
  messages,
  bottomRef,
  emptyState,
  workspace,
  loading,
  loadingLabel,
  sessionId,
  agentMode,
}: {
  messages: TranscriptRenderMessage[];
  bottomRef?: React.RefObject<HTMLDivElement | null>;
  emptyState?: React.ReactNode;
  workspace?: string;
  loading?: boolean;
  loadingLabel?: string;
  sessionId?: string;
  agentMode?: 'local' | 'remote-direct';
}) {
  const { renderItems, resultMap, childToolCallsByParent, latestCopyMessageId, outputFilesByMessage } = useMessageListModel(messages, sessionId, agentMode, workspace, loading);

  React.useEffect(() => {
    const bottom = bottomRef?.current;
    if (!bottom) return;
    const scroller = getScrollParent(bottom);
    if (scroller) {
      const distanceFromBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
      // User has scrolled up to read history — don't yank them back to the bottom.
      if (distanceFromBottom > 160 || hasChatTextSelection(scroller)) return;
    }
    bottom.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [bottomRef, messages]);

  return (
    <WorkspacePathProvider workspace={workspace || ""}>
    <div className="mx-auto flex w-full max-w-[1180px] min-w-0 flex-col gap-1 px-3 py-3 sm:px-4 sm:py-4">
      {renderItems.length > 0 ? (
        renderItems.map((item) => renderTranscriptItem(item, resultMap, childToolCallsByParent, undefined, false, undefined,
          item.kind === "message" ? outputFilesByMessage.get(item.message.id) : undefined, sessionId, workspace, agentMode === 'remote-direct', getRenderItemId(item) === latestCopyMessageId))
      ) : (
        emptyState || (
          <div className="rounded-[24px] border border-dashed border-border/70 bg-card/50 px-4 py-6 text-sm text-muted-foreground">
            暂无消息
          </div>
        )
      )}

      {loading && <LoadingIndicator label={loadingLabel} />}

      {bottomRef ? <div ref={bottomRef} /> : null}
    </div>
    </WorkspacePathProvider>
  );
}
