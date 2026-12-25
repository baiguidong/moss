import { describe, expect, test } from 'bun:test';
import { buildPendingWorkItems, countPendingWorkItems, inboxCounts } from '../src/renderer-react/lib/pending-work-items';

const session = (patch: Record<string, unknown> = {}) => ({
  id: 'session-1',
  title: '周报会话',
  permissionMode: 'default',
  workspace: '/tmp/report',
  createdAt: 1_000,
  updatedAt: 10_000,
  busy: false,
  messageCount: 2,
  sessionId: 'session-1',
  preview: '周报已生成',
  ...patch,
} as any);

describe('pending work aggregation', () => {
  test('the inbox counts unread messages without double counting actionable approvals', () => {
    const message = { id: 'notice', severity: 'info' as const, source: 'Moss', title: '通知', message: '提醒',
      createdAt: 12000, read: false, occurrences: 1 };
    const notifications = [message, { ...message, id: 'permission', decisionRequestId: 'confirm' }];
    const items = buildPendingWorkItems({ notifications });
    expect(countPendingWorkItems(items)).toBe(1);
    expect(inboxCounts(items, notifications)).toEqual({ unread: 2, total: 2 });
    expect(inboxCounts(items, notifications.map(item => ({ ...item, read: true })))).toEqual({ unread: 0, total: 1 });
    expect(inboxCounts([], [])).toEqual({ unread: 0, total: 0 });
  });

  test('counts an available desktop update once alongside other work', () => {
    const sessions = [session({ projectSessionStatus: 'failed' })];
    const desktopUpdate = { version: '1.2.0', detectedAt: 15_000 };
    const items = buildPendingWorkItems({ sessions, desktopUpdate });
    expect(items.filter(item => item.source === 'update')).toMatchObject([
      { id: 'update:1.2.0', createdAt: 15_000, state: 'review' },
    ]);
    expect(countPendingWorkItems(items)).toBe(2);
    expect(countPendingWorkItems(buildPendingWorkItems({ sessions }))).toBe(1);
  });

  test('sorts actionable work before progress and completed sessions', () => {
    const items = buildPendingWorkItems({
      now: 20_000,
      sessions: [
        session({ busy: true }),
        session({ id: 'session-2', title: '客户分析', projectSessionStatus: 'working', updatedAt: 16_000 }),
        session({ id: 'session-3', projectSessionStatus: 'completed', completedAt: 18_000 }),
      ],
      questions: [{
        requestId: 'question-1',
        sessionId: 'session-1',
        requestedAt: 19_000,
        input: { questions: [{ question: '选择发送时间', header: '发送时间', options: [] }] },
      }],
      notifications: [{
        id: 'notification-1', severity: 'info', source: '消息中心', title: '普通通知', message: '不应进入工作台',
        createdAt: 19_500, read: false, occurrences: 1,
      }],
    });

    expect(items.map(item => item.id)).toEqual([
      'question:question-1',
      'session:session-2:progress',
      'session:session-3:result',
    ]);
    expect(countPendingWorkItems(items)).toBe(1);
  });

  test('keeps approvals actionable even when notification is read', () => {
    const items = buildPendingWorkItems({
      notifications: [{
        id: 'notification-1', severity: 'warning', source: '待确认', title: '允许发送邮件', message: '请确认',
        createdAt: 10_000, read: true, occurrences: 1, decisionRequestId: 'decision-1',
      }],
    });
    expect(items).toHaveLength(1);
    expect(items[0].state).toBe('attention');
    expect(items[0].source).toBe('approval');
  });

  test('does not duplicate a plan approval represented by its decision notification', () => {
    const items = buildPendingWorkItems({
      sessions: [session({ busy: true, pendingPlanApproval: { kind: 'plan', originalPrompt: '整理周报', plan: '执行计划', requestedAt: 12_000 } })],
      notifications: [{
        id: 'notification-plan', severity: 'warning', source: '待确认', title: 'Plan 等待确认', message: '等待批准',
        createdAt: 12_000, read: false, occurrences: 1, decisionRequestId: 'decision-plan',
        sessionId: 'session-1', kind: 'plan_approval',
      }],
    });
    expect(items.map(item => item.id)).toEqual(['decision:decision-plan']);
  });

  test('keeps older history, stopped tasks and ordinary chats in the ended list', () => {
    const items = buildPendingWorkItems({
      now: 10 * 24 * 60 * 60 * 1_000,
      agentMailEnabled: false,
      sessions: [
        session({ projectSessionStatus: 'completed', completedAt: 1_000 }),
        session({ id: 'stopped', projectSessionStatus: 'stopped', messageCount: 0 }),
        session({ id: 'chat', updatedAt: 11_000 }),
        session({ id: 'empty', messageCount: 0 }),
        session({ id: 'archived', archivedAt: 12_000 }),
        session({ id: 'child', isSubAgent: true }),
        session({ id: 'mail', sessionKind: 'agent-mail' }),
      ],
    });
    expect(items).toMatchObject([
      { sessionId: 'chat', state: 'done', createdAt: 11_000 },
      { sessionId: 'stopped', source: 'stopped', state: 'done' },
      { sessionId: 'session-1', state: 'done', createdAt: 1_000 },
    ]);
    expect(countPendingWorkItems(items)).toBe(0);
  });

  test('shows project waits, but lets a concrete confirmation take precedence', () => {
    const items = buildPendingWorkItems({
      sessions: [
        session({ projectSessionStatus: 'waiting_for_user', busy: true }),
        session({ id: 'confirm', busy: true }),
      ],
      notifications: [{
        id: 'notification-1', severity: 'warning', source: '待确认', title: '允许发送邮件', message: '请确认',
        createdAt: 12_000, read: true, occurrences: 1, decisionRequestId: 'approval', sessionId: 'confirm',
      }],
    });
    expect(items.map(item => item.id)).toEqual(['decision:approval', 'session:session-1:waiting']);
  });

  test('keeps operation history searchable without counting it as actionable work', () => {
    const now = Date.now();
    const items = buildPendingWorkItems({
      now,
      operationDrafts: ['cancelled', 'expired', 'failed', 'returned', 'succeeded', 'unknown', 'executing'].map(status => ({
        id: status, kind: 'tool-call', status, updatedAt: now - 8 * 86400000,
      } as any)),
    });
    expect(items.filter(item => item.olderOperation).map(item => item.actionRef)).toEqual([
      'cancelled', 'expired', 'failed', 'returned', 'succeeded',
    ]);
    expect(items.find(item => item.actionRef === 'unknown')?.summary).toBe('结果待核实');
    expect(countPendingWorkItems(items)).toBe(1);
    expect(items.find(item => item.actionRef === 'executing')?.state).toBe('progress');
  });

  test('exposes unresolved operation drafts as actionable work', () => {
    const now = Date.now();
    const items = buildPendingWorkItems({ operationDrafts: [{
      id: 'draft-1', draftId: 'draft-1', appId: 'demo', instanceId: null, channel: 'mail', accountId: 'a', accountLabel: '工作邮箱',
      title: '发送周报', summary: '等待确认', target: {}, content: 'hello', attachments: [], baseVersion: null, revision: 1, status: 'draft',
      idempotencyKey: 'draft:draft-1', expiresAt: now + 10000, createdAt: now, updatedAt: now, resultRef: null, error: null,
      actionRefs: { execute: 'demo/execute' }, metadata: {},
    }] });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ source: 'operation', state: 'attention', actionRef: 'draft-1' });
    expect(buildPendingWorkItems({
      sessions: [session({ busy: true })],
      operationDrafts: [{
        id: 'tool-draft-1', title: '确认工具调用', channel: 'mail', status: 'draft',
        toolCall: { sessionId: 'session-1' },
      } as any],
    }).map(item => item.id)).toEqual(['operation:tool-draft-1']);
  });
});
