import type { AppNotification } from './app-notifications';
import type { AskUserQuestionRequest, SessionSummary } from '../types';
import type { OperationDraft } from './operation-drafts';

export type PendingWorkState = 'attention' | 'review' | 'progress' | 'done';
export type PendingWorkSource = 'question' | 'approval' | 'result' | 'failure' | 'operation' | 'update';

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
  dedupeKey: string;
};

export type PendingWorkInput = {
  questions?: AskUserQuestionRequest[];
  notifications?: AppNotification[];
  sessions?: SessionSummary[];
  operationDrafts?: OperationDraft[];
  desktopUpdate?: { ready?: boolean; version: string; detectedAt: number };
  now?: number;
  doneWindowMs?: number;
};

const DEFAULT_DONE_WINDOW_MS = 7 * 24 * 60 * 60 * 1_000;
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

function addItem(items: PendingWorkItem[], item: PendingWorkItem): void {
  if (!items.some((entry) => entry.dedupeKey === item.dedupeKey)) items.push(item);
}

export function buildPendingWorkItems({
  questions = [],
  notifications = [],
  sessions = [],
  operationDrafts = [],
  desktopUpdate,
  now = Date.now(),
  doneWindowMs = DEFAULT_DONE_WINDOW_MS,
}: PendingWorkInput = {}): PendingWorkItem[] {
  const items: PendingWorkItem[] = [];
  if (desktopUpdate) {
    const id = `update:${desktopUpdate.version}`;
    items.push({
      id, dedupeKey: id, source: 'update', state: 'review',
      title: `Moss v${desktopUpdate.version} 可更新`,
      summary: desktopUpdate.ready ? '更新已准备好，可以安装并重启' : '查看版本说明和更新进度',
      createdAt: desktopUpdate.detectedAt,
    });
  }
  const sessionById = new Map(sessions.map((session) => [session.id, session]));
  const sessionsWithQuestions = new Set(questions.map((request) => request.sessionId));
  const planDecisionSessionIds = new Set(
    notifications
      .filter((notification) => notification.decisionRequestId && notification.kind === 'plan_approval' && notification.sessionId)
      .map((notification) => notification.sessionId as string),
  );

  for (const request of questions) {
    if (!request?.requestId || !request.sessionId) continue;
    const session = sessionById.get(request.sessionId);
    const isToolPermission = request.input?.metadata?.source === 'session:tool-permission';
    addItem(items, {
      id: `question:${request.requestId}`,
      sessionId: request.sessionId,
      source: isToolPermission ? 'approval' : 'question',
      state: 'attention',
      title: sessionTitle(session),
      summary: questionSummary(request),
      context: sessionContext(session),
      createdAt: request.requestedAt || session?.updatedAt || now,
      actionRef: request.requestId,
      dedupeKey: `question:${request.requestId}`,
    });
  }

  // The message center owns ordinary notification history. Only an unresolved
  // Decision Broker item belongs in the task queue because it still blocks work.
  for (const notification of notifications) {
    if (notification.decisionRequestId) {
      const session = notification.sessionId ? sessionById.get(notification.sessionId) : undefined;
      addItem(items, {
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
        dedupeKey: `decision:${notification.decisionRequestId}`,
      });
    }
  }

  for (const draft of operationDrafts) {
    if (!draft?.id || ['cancelled', 'expired'].includes(draft.status)) continue;
    const state = draft.status === 'executing' ? 'progress' : ['succeeded', 'returned'].includes(draft.status) ? 'done' : draft.status === 'unknown' ? 'review' : 'attention';
    if (state === 'done' && now - draft.updatedAt > doneWindowMs) continue;
    addItem(items, {
      id: `operation:${draft.id}`,
      source: 'operation',
      sessionId: draft.toolCall?.sessionId,
      state,
      title: compactText(draft.title, '草稿箱'),
      summary: compactText(draft.summary, `${draft.channel} 操作等待处理`),
      context: compactText(draft.accountLabel || draft.accountId, draft.channel),
      createdAt: draft.updatedAt || draft.createdAt || now,
      actionRef: draft.id,
      dedupeKey: `operation:${draft.id}`,
    });
  }

  for (const session of sessions) {
    if (session.archivedAt) continue;
    const title = sessionTitle(session);
    const context = sessionContext(session);
    if (session.pendingPlanApproval && !planDecisionSessionIds.has(session.id)) {
      addItem(items, {
        id: `session:${session.id}:plan`,
        sessionId: session.id,
        source: 'approval',
        state: 'attention',
        title,
        summary: '计划已准备好，等待你确认后继续',
        context,
        createdAt: session.pendingPlanApproval.requestedAt || session.updatedAt,
        actionRef: session.id,
        dedupeKey: `session:${session.id}:plan`,
      });
    }
    if (session.projectSessionStatus === 'failed') {
      addItem(items, {
        id: `session:${session.id}:failure`,
        sessionId: session.id,
        source: 'failure',
        state: 'attention',
        title,
        summary: compactText(session.projectConclusion, '项目任务执行失败，进入会话查看详情'),
        context,
        createdAt: session.updatedAt,
        actionRef: session.id,
        dedupeKey: `session:${session.id}:failure`,
      });
    }
    const running = session.busy || session.projectSessionStatus === 'working';
    if (running && !sessionsWithQuestions.has(session.id) && !session.pendingPlanApproval) {
      addItem(items, {
        id: `session:${session.id}:progress`,
        sessionId: session.id,
        source: 'result',
        state: 'progress',
        title,
        summary: compactText(session.preview, '正在处理任务'),
        context,
        createdAt: session.busyStartedAt || session.updatedAt,
        actionRef: session.id,
        dedupeKey: `session:${session.id}:progress`,
      });
    }
    const completedAt = session.completedAt || 0;
    if (
      session.projectSessionStatus === 'completed' &&
      completedAt > 0 &&
      now - completedAt <= doneWindowMs
    ) {
      addItem(items, {
        id: `session:${session.id}:result`,
        sessionId: session.id,
        source: 'result',
        state: 'done',
        title,
        summary: compactText(session.projectConclusion || session.preview, '任务已完成'),
        context,
        createdAt: completedAt,
        actionRef: session.id,
        dedupeKey: `session:${session.id}:result`,
      });
    }
  }

  return items.sort((left, right) => (
    STATE_RANK[left.state] - STATE_RANK[right.state] || right.createdAt - left.createdAt
  ));
}

export function countPendingWorkItems(items: PendingWorkItem[]): number {
  return items.filter((item) => item.state === 'attention' || item.state === 'review').length;
}
