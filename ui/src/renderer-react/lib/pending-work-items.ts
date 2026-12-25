import type { AppNotification } from './app-notifications';
import type { AskUserQuestionRequest, MarketNotice, SessionSummary } from '../types';
import { operationDraftNeedsAction, operationDraftStateLabel, type OperationDraft } from './operation-drafts';
import { sessionFilterStatus } from './session-status-filter';

export type PendingWorkState = 'attention' | 'review' | 'progress' | 'done';
export type PendingWorkSource = 'question' | 'approval' | 'result' | 'failure' | 'stopped' | 'operation' | 'update' | 'marketplace';

export type PendingWorkItem = {
  id: string;
  sessionId?: string;
  source: PendingWorkSource;
  state: PendingWorkState;
  title: string;
  summary: string;
  context?: string;
  createdAt: number;
  actionRef?: string;
  notificationId?: string;
  operation?: OperationDraft;
  marketNotice?: MarketNotice;
  olderOperation?: boolean;
};

export type PendingWorkInput = {
  questions?: AskUserQuestionRequest[];
  notifications?: AppNotification[];
  sessions?: SessionSummary[];
  operationDrafts?: OperationDraft[];
  marketNotices?: MarketNotice[];
  desktopUpdate?: { ready?: boolean; version: string; detectedAt: number };
  agentMailEnabled?: boolean;
  now?: number;
  draftDoneWindowMs?: number;
};

const DEFAULT_DRAFT_DONE_WINDOW_MS = 7 * 24 * 60 * 60 * 1_000;
const STATE_RANK: Record<PendingWorkState, number> = {
  attention: 0,
  review: 1,
  progress: 2,
  done: 3,
};

function compactText(value: unknown, fallback: string): string {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text || fallback;
}

function sessionTitle(session: SessionSummary | undefined): string {
  return compactText(session?.title, '未命名会话');
}

function sessionContext(session: SessionSummary | undefined): string | undefined {
  const value = compactText(session?.projectName, '');
  return value || undefined;
}

function questionSummary(request: AskUserQuestionRequest): string {
  if (request.mcpForm) return compactText(request.mcpForm.message, request.mcpForm.serverName + ' 等待填写表单');
  const question = request.input?.questions?.[0];
  if (question?.question) return compactText(question.question, '等待你的回答');
  if (question?.header) return compactText(question.header, '等待你的回答');
  return request.input?.metadata?.source === 'session:tool-permission'
    ? 'Moss 正在等待操作确认'
    : 'Moss 正在等待你的回答';
}

export function buildPendingWorkItems({
  questions = [],
  notifications = [],
  sessions = [],
  operationDrafts = [],
  marketNotices = [],
  desktopUpdate,
  agentMailEnabled = true,
  now = Date.now(),
  draftDoneWindowMs = DEFAULT_DRAFT_DONE_WINDOW_MS,
}: PendingWorkInput = {}): PendingWorkItem[] {
  const items = new Map<string, PendingWorkItem>();
  const addItem = (item: PendingWorkItem) => {
    if (!items.has(item.id)) items.set(item.id, item);
  };
  for (const notice of marketNotices) {
    const update = notice.kind === 'update';
    addItem({
      id: 'market:' + notice.eventId, source: 'marketplace', state: 'review', marketNotice: notice,
      title: notice.displayName + (update ? ' 有新版本' : ' 新上架'),
      summary: update ? notice.currentVersion + ' → ' + notice.targetVersion + (notice.localModification ? ' · 当前版本有本地修改' : '') : notice.summary,
      context: '应用市场', createdAt: notice.detectedAt,
    });
  }
  if (desktopUpdate) {
    addItem({
      id: `update:${desktopUpdate.version}`, source: 'update', state: 'review',
      title: `Moss v${desktopUpdate.version} 可更新`,
      summary: desktopUpdate.ready ? '更新已准备好，可以安装并重启' : '查看版本说明和更新进度',
      createdAt: desktopUpdate.detectedAt,
    });
  }
  const sessionById = new Map(sessions.map((session) => [session.id, session]));
  const waitingSessionIds = new Set<string>();
  const planDecisionSessionIds = new Set<string>();

  for (const request of questions) {
    if (!request?.requestId || !request.sessionId) continue;
    const session = sessionById.get(request.sessionId);
    const isToolPermission = request.input?.metadata?.source === 'session:tool-permission';
    waitingSessionIds.add(request.sessionId);
    addItem({
      id: `question:${request.requestId}`,
      sessionId: request.sessionId,
      source: isToolPermission ? 'approval' : 'question',
      state: 'attention',
      title: sessionTitle(session),
      summary: questionSummary(request),
      context: sessionContext(session),
      createdAt: request.requestedAt || session?.updatedAt || now,
      actionRef: request.requestId,
    });
  }

  // The message center owns ordinary notification history. Only an unresolved
  // Decision Broker item belongs in the task queue because it still blocks work.
  for (const notification of notifications) {
    if (notification.decisionRequestId) {
      const session = notification.sessionId ? sessionById.get(notification.sessionId) : undefined;
      if (notification.sessionId) {
        waitingSessionIds.add(notification.sessionId);
        if (notification.kind === 'plan_approval') planDecisionSessionIds.add(notification.sessionId);
      }
      addItem({
        id: `decision:${notification.decisionRequestId}`,
        sessionId: notification.sessionId,
        source: 'approval',
        state: 'attention',
        title: compactText(notification.title, '待确认操作'),
        summary: compactText(notification.message, '有一项操作等待确认'),
        context: sessionContext(session) || compactText(notification.source, ''),
        createdAt: notification.createdAt,
        actionRef: notification.decisionRequestId,
        notificationId: notification.id,
      });
    }
  }

  for (const draft of operationDrafts) {
    if (!draft?.id) continue;
    const state = draft.status === 'executing' ? 'progress'
      : draft.status === 'unknown' ? 'review'
      : operationDraftNeedsAction(draft) ? 'attention' : 'done';
    if (draft.toolCall?.sessionId && draft.status === 'draft') waitingSessionIds.add(draft.toolCall.sessionId);
    addItem({
      id: `operation:${draft.id}`,
      source: 'operation',
      sessionId: draft.toolCall?.sessionId,
      state,
      title: compactText(draft.title, '操作确认'),
      summary: operationDraftStateLabel(draft.status),
      context: sessionContext(sessionById.get(draft.toolCall?.sessionId || '')),
      operation: draft,
      olderOperation: state === 'done' && now - draft.updatedAt > draftDoneWindowMs,
      createdAt: draft.updatedAt || draft.createdAt || now,
      actionRef: draft.id,
    });
  }

  for (const session of sessions) {
    if (session.archivedAt) continue;
    const waitingForInput = waitingSessionIds.has(session.id);
    const status = sessionFilterStatus(session, waitingForInput);
    if (!status) continue;
    const details = { sessionId: session.id, title: sessionTitle(session), context: sessionContext(session) };
    if (status === 'waiting') {
      if (session.pendingPlanApproval && !planDecisionSessionIds.has(session.id)) {
        addItem({
          ...details,
          id: `session:${session.id}:plan`,
          source: 'approval',
          state: 'attention',
          summary: '计划已准备好，等待你确认后继续',
          createdAt: session.pendingPlanApproval.requestedAt || session.updatedAt,
        });
      } else if (!waitingForInput) {
        addItem({
          ...details,
          id: `session:${session.id}:waiting`,
          source: 'question',
          state: 'attention',
          summary: '项目任务正在等待你的输入',
          createdAt: session.updatedAt,
        });
      }
    }
    if (status === 'working') {
      addItem({
        ...details,
        id: `session:${session.id}:progress`,
        source: 'result',
        state: 'progress',
        summary: compactText(session.preview, '正在处理任务'),
        createdAt: session.busyStartedAt || session.updatedAt,
      });
    }
    if (status !== 'finished') continue;
    if (session.projectSessionStatus === 'failed') {
      addItem({
        ...details,
        id: `session:${session.id}:failure`,
        source: 'failure',
        state: 'done',
        summary: compactText(session.projectConclusion, '项目任务执行失败，进入会话查看详情'),
        createdAt: session.completedAt || session.updatedAt,
      });
    } else if (!session.isSubAgent && (session.sessionKind !== 'agent-mail' || agentMailEnabled)) {
      const stopped = session.projectSessionStatus === 'stopped';
      addItem({
        ...details,
        id: `session:${session.id}:result`,
        source: stopped ? 'stopped' : 'result',
        state: 'done',
        summary: compactText(session.projectConclusion || session.preview, stopped ? '任务已停止' : '会话已结束'),
        createdAt: session.completedAt || session.updatedAt,
      });
    }
  }

  return Array.from(items.values()).sort((left, right) => (
    STATE_RANK[left.state] - STATE_RANK[right.state] || right.createdAt - left.createdAt
  ));
}

export function pendingWorkNeedsAttention(item: PendingWorkItem): boolean {
  return item.state === 'attention' || item.state === 'review' || item.source === 'failure';
}

export function countPendingWorkItems(items: PendingWorkItem[]): number {
  return items.filter(pendingWorkNeedsAttention).length;
}

export function inboxCounts(items: PendingWorkItem[], notifications: AppNotification[]) {
  const pending = items.filter(pendingWorkNeedsAttention);
  const decisions = new Set(pending.map(item => item.notificationId).filter(Boolean));
  const unread = notifications.filter(item => !item.read);
  return {
    unread: unread.length,
    total: pending.length + unread.filter(item => !decisions.has(item.id)).length,
  };
}
