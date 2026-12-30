import { describe, expect, it } from 'bun:test';
import {
  filterSidebarSessionsByQuery,
  getSessionNodePreview,
  getSidebarActiveSessionId,
  groupProjectSessionTrees,
  groupSessionNodes,
  groupSidebarSessions,
  SIDEBAR_SESSION_GROUP_PREVIEW_LIMIT,
} from '../src/renderer-react/lib/session-groups';

describe('sidebar session groups', () => {
  it('keeps the main session selected while viewing a nested child and keeps cron runs independent', () => {
    const sessions = [
      { id: 'main' },
      { id: 'child', parentSessionId: 'main', isSubAgent: true },
      { id: 'nested', parentSessionId: 'child', isSubAgent: true },
      { id: 'cron', parentSessionId: 'main', sessionKind: 'cron' as const },
    ];
    expect(getSidebarActiveSessionId(sessions, 'nested')).toBe('main');
    expect(getSidebarActiveSessionId(sessions, 'cron')).toBe('cron');
    expect(groupSidebarSessions(sessions).groups.find(group => group.id === 'cron')?.sessions.map(session => session.id)).toEqual(['cron']);
  });

  it('separates App, collaborative mail, normal, cron, and project sessions', () => {
    const { groups } = groupSidebarSessions([
      { id: 'app', originChannel: 'app:example.chat' },
      { id: 'mail', sessionKind: 'agent-mail' as const, originChannel: 'agent-mail' as const },
      { id: 'normal' },
      { id: 'project', projectId: 'project-1' },
      { id: 'cron', sessionKind: 'cron' as const },
      { id: 'project-cron', sessionKind: 'cron' as const, projectId: 'project-1' },
    ]);

    expect(groups.map((group) => [group.id, group.sessions.map((session) => session.id)])).toEqual([
      ['chat', ['normal']],
      ['project', ['project']],
      ['apps', ['app', 'mail']],
      ['cron', ['cron', 'project-cron']],
    ]);
    expect(groups.find((group) => group.id === 'apps')?.label).toBe('功能会话');
  });

  it('keeps pinned sessions first within their own group', () => {
    const { groups } = groupSidebarSessions([
      { id: 'recent' },
      { id: 'pinned', isPinned: true },
      { id: 'cron-recent', sessionKind: 'cron' as const },
      { id: 'cron-pinned', sessionKind: 'cron' as const, isPinned: true },
    ]);

    expect(groups[0].sessions.map((session) => session.id)).toEqual(['pinned', 'recent']);
    expect(groups[1].sessions.map((session) => session.id)).toEqual(['cron-pinned', 'cron-recent']);
  });

  it('groups room chats by binding even after a rename and keeps ordinary chats separate', () => {
    const { groups, recent, ordered } = groupSidebarSessions([
      { id: 'ordinary', title: 'Moss 世界 · 林间办公室', skillIds: ['bob'] },
      { id: 'room', title: '新的名字', worldRoomId: 'custom-room', updatedAt: 3 },
      { id: 'child', isSubAgent: true, parentSessionId: 'room', updatedAt: 2 },
      { id: 'template', worldRoomId: 'skyline', isPinned: true, updatedAt: 1 },
    ]);
    expect(groups.map(group => [group.id, group.label, group.sessions.map(row => row.id)])).toEqual([
      ['chat', '普通会话', ['ordinary']],
      ['world', 'Moss 世界', ['template', 'room', 'child']],
    ]);
    expect(recent.map(row => row.id)).toEqual(['template', 'ordinary']);
    expect(ordered.map(row => row.id)).toContain('room');
  });

  it('merges chats and projects by update time with pins from all categories first', () => {
    const { recent, ordered } = groupSidebarSessions([
      { id: 'older', updatedAt: 1 },
      { id: 'app', updatedAt: 50, originChannel: 'app:report' },
      { id: 'project', updatedAt: 2, projectId: 'p' },
      { id: 'cron', updatedAt: 40, sessionKind: 'cron' as const, projectId: 'p' },
      { id: 'pin-cron', updatedAt: 1, isPinned: true, sessionKind: 'cron' as const, parentSessionId: 'older' },
      { id: 'pin-project', updatedAt: 2, isPinned: true, projectId: 'p' },
      { id: 'pin-app', updatedAt: 3, isPinned: true, originChannel: 'app:report' },
      { id: 'newer', updatedAt: 30 },
    ]);
    expect(recent.map(session => session.id)).toEqual(['pin-app', 'pin-project', 'pin-cron', 'newer', 'project', 'older']);
    expect(ordered.map(session => session.id)).toEqual(['pin-app', 'pin-project', 'pin-cron', 'app', 'cron', 'newer', 'project', 'older']);
  });

  it('orders each group by most recently updated while preserving pin priority', () => {
    const { groups } = groupSidebarSessions([
      { id: 'old', updatedAt: 10 },
      { id: 'new', updatedAt: 30 },
      { id: 'middle', updatedAt: 20 },
      { id: 'pinned-old', updatedAt: 1, isPinned: true },
    ]);

    expect(groups.find((group) => group.id === 'chat')?.sessions.map((session) => session.id)).toEqual([
      'pinned-old',
      'new',
      'middle',
      'old',
    ]);
  });

  it('limits each group preview to four sessions', () => {
    const sessions = Array.from({ length: 6 }, (_, index) => ({ id: `session-${index + 1}` }));
    const nodes = groupSessionNodes(sessions);

    expect(getSessionNodePreview(nodes).map((node) => node.session.id)).toEqual([
      'session-1',
      'session-2',
      'session-3',
      'session-4',
    ]);
    expect(SIDEBAR_SESSION_GROUP_PREVIEW_LIMIT).toBe(4);
  });

  it('keeps an active older session visible in the limited preview', () => {
    const sessions = Array.from({ length: 6 }, (_, index) => ({ id: `session-${index + 1}` }));
    const nodes = groupSessionNodes(sessions);

    expect(getSessionNodePreview(nodes, 'session-6').map((node) => node.session.id)).toEqual([
      'session-1',
      'session-2',
      'session-3',
      'session-6',
    ]);
  });

  it('nests subagent sessions under their project parent', () => {
    const trees = groupProjectSessionTrees([
      { id: 'main-a', projectId: 'project-a', projectName: '项目 A' },
      { id: 'child-a1', projectId: 'project-a', parentSessionId: 'main-a', isSubAgent: true },
      { id: 'main-b', projectId: 'project-b', projectName: '项目 B' },
    ]);

    expect(trees.map((tree) => tree.label)).toEqual(['项目 A', '项目 B']);
    expect(trees[0].sessions[0].session.id).toBe('main-a');
    expect(trees[0].sessions[0].children.map((child) => child.id)).toEqual(['child-a1']);
  });

  it('nests Boss subagents under their ordinary root session', () => {
    const nodes = groupSessionNodes([
      { id: 'child', parentSessionId: 'main', isSubAgent: true },
      { id: 'main' },
      { id: 'other' },
    ]);

    expect(nodes.map((node) => node.session.id)).toEqual(['main', 'other']);
    expect(nodes[0].children.map((child) => child.id)).toEqual(['child']);
  });

  it('classifies a child using its root session group', () => {
    const { groups } = groupSidebarSessions([
      { id: 'cron-root', sessionKind: 'cron' as const },
      { id: 'cron-child', parentSessionId: 'cron-root', isSubAgent: true },
      { id: 'app-root', originChannel: 'app:example.chat' },
      { id: 'app-child', parentSessionId: 'app-root', isSubAgent: true },
    ]);

    expect(groups.map((group) => [group.id, group.sessions.map((session) => session.id)])).toEqual([
      ['apps', ['app-root', 'app-child']],
      ['cron', ['cron-root', 'cron-child']],
    ]);
  });

  it('keeps a parent visible when search matches only its child', () => {
    const sessions = [
      { id: 'main', title: '主会话' },
      { id: 'child', title: '汇总最近提交', parentSessionId: 'main', isSubAgent: true },
      { id: 'other', title: '设置聊天 App' },
    ];
    expect(filterSidebarSessionsByQuery(sessions, '汇总').map((session) => session.id)).toEqual([
      'main',
      'child',
    ]);
  });

  it('keeps an active child by retaining its root in the preview', () => {
    const nodes = groupSessionNodes([
      { id: 'main-1' },
      { id: 'main-2' },
      { id: 'main-3' },
      { id: 'main-4' },
      { id: 'main-5' },
      { id: 'child-5', parentSessionId: 'main-5', isSubAgent: true },
    ]);
    expect(getSessionNodePreview(nodes, 'child-5').map((node) => node.session.id)).toEqual([
      'main-1',
      'main-2',
      'main-3',
      'main-5',
    ]);
  });
});
