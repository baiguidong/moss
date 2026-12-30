import { describe, expect, test } from 'bun:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { AppSidebar, getSidebarMoreApps, getSidebarMoreViews } from '../src/renderer-react/components/app-sidebar';
import type { StoredApp } from '../src/renderer-react/types';

function renderSidebar({
  agentMailEnabled = false,
  sessions = [],
  sessionListState,
  openingSessionId,
  restoringApps,
  apps = [],
  activeView = 'chat',
  collapsed = false,
  searchQuery = '',
  activeSessionId = null,
  serverAccount = null,
  pendingCount = 0,
}: {
  agentMailEnabled?: boolean;
  sessions?: any[];
  sessionListState?: 'loading' | 'ready' | 'error';
  openingSessionId?: string | null;
  restoringApps?: boolean;
  apps?: any[];
  activeView?: 'chat' | 'overview' | 'common' | 'skills' | 'experts' | 'apps';
  pendingCount?: number;
  collapsed?: boolean;
  searchQuery?: string;
  activeSessionId?: string | null;
  serverAccount?: { userName: string; userEmail: string } | null;
} = {}) {
  return renderToStaticMarkup(
    <AppSidebar
      sessions={sessions}
      sessionListState={sessionListState}
      openingSessionId={openingSessionId}
      restoringApps={restoringApps}
      apps={apps}
      activeSessionId={activeSessionId}
      activeView={activeView}
      serverAccount={serverAccount}
      projectsCount={0}
      pendingCount={pendingCount}
      themeMode="system"
      collapsed={collapsed}
      searchQuery={searchQuery}
      agentMailEnabled={agentMailEnabled}
      onChangeView={() => {}}
      onChangeTheme={() => {}}
      onSelectSession={() => {}}
      onLaunchApp={() => {}}
      onNewSession={() => {}}
      onDeleteSession={() => {}}
      onRenameSession={() => {}}
      onTogglePin={() => {}}
      onSearchChange={() => {}}
    />,
  );
}

test('shows startup and session-opening progress while keeping history available', () => {
  const loading = renderSidebar({ sessionListState: 'loading' });
  expect(loading).toContain('正在加载会话列表');
  expect(loading).not.toContain('还没有历史会话');
  expect(renderSidebar({ sessionListState: 'error' })).not.toContain('还没有历史会话');
  expect(renderSidebar()).toContain('还没有历史会话');
  const sessions = [{ id: 'a', title: '地图分析', preview: '', time: '', workspaceLabel: '', busy: false }];
  for (const collapsed of [false, true]) {
    expect(renderSidebar({ sessions, collapsed, restoringApps: true })).toContain('正在恢复后台应用');
    const opening = renderSidebar({ sessions, collapsed, restoringApps: true, openingSessionId: 'a' });
    expect(opening).toContain('正在打开「地图分析」');
    expect(opening).not.toContain('正在恢复后台应用');
  }
});

describe('app sidebar more menu', () => {
  test('shows a server account entry after connection', () => {
    const account = { userName: 'Server Alice', userEmail: 'alice@example.test' };
    const expanded = renderSidebar({ serverAccount: account });
    const collapsed = renderSidebar({ serverAccount: account, collapsed: true });
    expect(expanded).toContain('aria-label="个人中心"');
    expect(expanded).toContain('Server Alice');
    expect(expanded).not.toContain('Apps<span');
    expect(collapsed).toContain('aria-label="个人中心"');
    expect(collapsed).toContain('alt="Moss"');
    expect(collapsed).not.toContain('Apps<span');
  });

  test('keeps fixed top navigation and moves filtering into the recent sessions heading', () => {
    const html = renderSidebar({
      agentMailEnabled: true,
      sessions: [
        { id: 'normal', title: '普通', preview: '', time: '', workspaceLabel: '', busy: false },
        { id: 'app', title: '功能', preview: '', time: '', workspaceLabel: '', busy: false, originChannel: 'app:test' },
        { id: 'cron', title: '任务', preview: '', time: '', workspaceLabel: '', busy: false, sessionKind: 'cron' },
        { id: 'project', title: '项目', preview: '', time: '', workspaceLabel: '', busy: false, projectId: 'project-1' },
      ],
    });
    expect(html).toContain('title="更多"');
    expect(html).toContain('aria-label="筛选会话，当前为最近会话"');
    expect(html).not.toMatch(/<button[^>]+aria-label="(普通会话|项目会话|定时任务|功能会话)"/);
    expect(renderSidebar({ sessions: [{ id: 'only', title: '普通' }] })).not.toContain('筛选会话');
    const empty = renderSidebar();
    expect(empty).not.toContain('筛选会话');
    expect(empty).not.toContain('aria-label="功能会话"');
    expect(empty).not.toContain('aria-label="定时任务"');
    expect(empty).not.toContain('aria-label="项目会话"');
    const collapsed = renderSidebar({
      collapsed: true,
      sessions: [
        { id: 'normal', title: '普通', preview: '', time: '', workspaceLabel: '', busy: false },
        { id: 'app', title: '功能', preview: '', time: '', workspaceLabel: '', busy: false, originChannel: 'app:test' },
      ],
    });
    expect(collapsed).not.toContain('筛选会话');
    expect(collapsed).not.toContain('aria-label="功能会话"');
    expect(html).not.toContain('title="资料库"');
    expect(html).not.toContain('title="协作邮箱"');
    expect(html).not.toContain('title="即时消息"');
    expect(html).not.toContain('title="审计中心"');
    expect(html).not.toContain('title="工作流"');
  });

  test('builds menu entries from feature availability', () => {
    expect(getSidebarMoreViews({ agentMailEnabled: false }))
      .toEqual(['overview', 'world', 'cron']);
    expect(getSidebarMoreViews({ agentMailEnabled: true }))
      .toEqual(['overview', 'world', 'mail', 'cron']);
  });

  test('room sessions enable the filter and stay searchable outside recent sessions', () => {
    const sessions = [{ id: 'room', title: '靠窗的茶几', worldRoomId: 'skyline', busy: false }];
    const html = renderSidebar({ sessions, activeSessionId: 'room' });
    expect(html).toContain('aria-label="筛选会话，当前为最近会话"');
    expect(html).not.toContain('靠窗的茶几');
    expect(renderSidebar({ sessions, collapsed: true })).not.toContain('靠窗的茶几');
    expect(renderSidebar({ sessions, searchQuery: '茶几' })).toContain('靠窗的茶几');
  });

  test('applies the same dependency to collaborative mailbox sessions', () => {
    const mailSession = {
      id: 'mail-session',
      title: '邮件处理会话',
      preview: 'preview',
      time: '刚刚',
      workspaceLabel: 'Moss',
      busy: false,
      sessionKind: 'agent-mail',
    };
    expect(renderSidebar({ sessions: [mailSession] })).not.toContain('邮件处理会话');
    expect(renderSidebar({
      agentMailEnabled: true,
      sessions: [mailSession],
    })).toContain('aria-label="筛选会话，当前为最近会话"');
    expect(renderSidebar({
      agentMailEnabled: true,
      sessions: [mailSession],
    })).not.toContain('邮件处理会话');
  });
});

describe('app sidebar pending work', () => {
  test('shows one icon after the computer selector with a count badge', () => {
    for (const collapsed of [false, true]) {
      const html = renderSidebar({ pendingCount: 2, collapsed });
      expect(html.match(/title="待处理与消息中心"/g)).toHaveLength(1);
      expect(html).not.toContain('按会话状态筛选');
      expect(html).toContain('aria-label="待处理，2 项"');
      expect(html).toContain('>2</span>');
      expect(html.indexOf('aria-label="选择工作电脑"')).toBeLessThan(html.indexOf('title="待处理与消息中心"'));
      expect(html.indexOf('title="待处理与消息中心"')).toBeLessThan(html.indexOf('title="搜索会话"'));
    }
    expect(renderSidebar({ pendingCount: 0 })).not.toContain('aria-label="待处理，0 项"');
    expect(renderSidebar({ pendingCount: 100 })).toContain('>99+</span>');
  });
});

describe('app sidebar resource navigation', () => {
  const app = { id: 'example.app', name: 'example.app', displayName: 'Example', enabled: true, hasUi: true } as StoredApp;

  test('adds enabled UI Apps without requiring view declarations', () => {
    expect(getSidebarMoreApps([app])).toEqual([
      { id: 'example.app', name: 'example.app', title: 'Example', route: '' },
    ]);
  });

  test('hides disabled, unavailable and Backend-only Apps from More', () => {
    expect(getSidebarMoreApps([
      { ...app, enabled: false },
      { ...app, hasUi: false },
      { ...app, packageStatus: 'invalid' },
      { ...app, packageStatus: 'incompatible' },
    ])).toEqual([]);
    expect(getSidebarMoreApps([{ ...app, runtimeStatus: { state: 'stopped' } }])).toHaveLength(1);
  });

  test('creates one entry per App and opens its first authorized view by order', () => {
    const configured = {
      ...app,
      icon: 'data:image/png;base64,aWNvbg==',
      contributes: { views: [
        { id: 'second', title: 'Second', route: '#/second', order: 10 },
        { id: 'restricted', title: 'Restricted', route: '#/admin', order: -10, permission: 'admin:read' },
        { id: 'home', title: 'Home', route: '#/home', order: 0 },
      ] },
    };
    expect(getSidebarMoreApps([configured])).toEqual([
      { id: app.id, name: app.name, title: 'Example', route: '#/home', icon: configured.icon },
    ]);
    expect(getSidebarMoreApps([{ ...configured, grants: ['admin:read'] }])[0].route).toBe('#/admin');
  });

  test('ignores legacy view placement and never adds bottom App shortcuts', () => {
    for (const location of ['more', 'sidebar', 'hidden']) {
      const legacy = { ...app, contributes: { views: [{ id: 'home', title: 'Home', route: '#/home', location }] } };
      expect(getSidebarMoreApps([legacy])[0].route).toBe('#/home');
      for (const collapsed of [false, true]) {
        const html = renderSidebar({ apps: [legacy], collapsed });
        expect(html).toContain('title="更多"');
        expect(html).not.toContain('title="Example"');
        expect(html).not.toContain('data-app-view=');
        expect(html).not.toContain('data-app-id=');
      }
    }
  });

  test('shows one plugin entry for skills, experts and Apps', () => {
    const html = renderSidebar();
    expect(html).toContain('aria-label="插件"');
    expect(html).toContain('title="插件"');
    expect(html).not.toContain('title="Apps"');
    expect(html).not.toContain('data-resource-nav-separator');
    expect(html).not.toContain('title="技能"');
    expect(html).not.toContain('title="专家"');
  });

  test('highlights the plugin entry for each resource view', () => {
    for (const activeView of ['common', 'skills', 'experts', 'apps'] as const) {
      const html = renderSidebar({ activeView });
      expect(html).toMatch(/class="[^"]*bg-secondary[^"]*"[^>]*title="插件"/);
    }
  });

});

describe('app sidebar child sessions', () => {
  test('hides child sessions and their expand control, including search and project history', () => {
    const sessions = [
      {
        id: 'parent-session',
        title: '主会话',
        preview: 'preview',
        time: '刚刚',
        workspaceLabel: 'Moss',
        busy: false,
      },
      {
        id: 'child-session',
        title: '子会话标题',
        preview: 'preview',
        time: '刚刚',
        workspaceLabel: 'Moss',
        busy: false,
        isSubAgent: true,
        parentSessionId: 'parent-session',
      },
    ];
    for (const projectId of [null, 'project-1']) {
      for (const searchQuery of ['', '会话']) {
        const html = renderSidebar({ sessions: sessions.map(session => ({ ...session, projectId })), searchQuery, activeSessionId: 'child-session' });
        expect(html).toContain('主会话');
        expect(html).not.toContain('展开“主会话”的 1 个子会话');
        expect(html).not.toContain('子会话标题');
      }
    }
    expect(renderSidebar({ sessions: [sessions[1]] })).not.toContain('子会话标题');
  });
});

describe('app sidebar session controls', () => {
  const localSession = {
    id: 'local-session',
    title: '本地会话标题',
    preview: 'preview',
    time: '刚刚',
    workspaceLabel: 'Moss',
    busy: false,
    agentMode: 'local',
  };
  const remoteSession = {
    ...localSession,
    id: 'remote-session',
    title: '云端会话标题',
    agentMode: 'remote-direct',
  };

  test('shows local and cloud history together with distinct icons', () => {
    const html = renderSidebar({
      sessions: [localSession, remoteSession],
    });
    expect(html).toContain('本地会话标题');
    expect(html).toContain('云端会话标题');
    expect(html).toContain('aria-label="本地会话"');
    expect(html).toContain('aria-label="云端会话"');
    expect(html).not.toContain('aria-label="会话模式"');
  });

  test('puts the existing session menu behind a right-side ellipsis', () => {
    const html = renderSidebar({ sessions: [localSession] });
    expect(html).toContain('aria-label="打开“本地会话标题”的会话设置"');
    expect(html).toContain('lucide-ellipsis');
  });

  test('keeps search in the top row and removes the duplicate sidebar collapse button', () => {
    const expandedHtml = renderSidebar({ sessions: [localSession] });
    const collapsedHtml = renderSidebar({ sessions: [localSession], collapsed: true });
    expect(expandedHtml.indexOf('title="搜索会话"')).toBeLessThan(expandedHtml.indexOf('title="新会话"'));
    expect(collapsedHtml).toContain('title="搜索会话"');
    expect(expandedHtml).not.toContain('title="收起侧栏"');
    expect(collapsedHtml).not.toContain('title="展开侧栏"');
  });

  test('shows pinned sessions before other recent sessions', () => {
    const html = renderSidebar({
      sessions: [
        { ...localSession, id: 'recent-session', title: '普通会话标题' },
        { ...localSession, id: 'pinned-session', title: '置顶会话标题', isPinned: true },
      ],
    });

    expect(html.indexOf('置顶会话标题')).toBeLessThan(html.indexOf('普通会话标题'));
  });

  test('interleaves project and ordinary sessions by time in both sidebar widths', () => {
    const sessions = [
      { ...localSession, id: 'normal', title: '普通标题', updatedAt: 30 },
      { ...localSession, id: 'app', title: 'App 标题', originChannel: 'app:example', updatedAt: 50 },
      { ...localSession, id: 'cron', title: '定时标题', sessionKind: 'cron', updatedAt: 60 },
      { ...localSession, id: 'project', title: '项目标题', projectId: 'project-1', projectName: '研发', updatedAt: 40 },
    ];
    for (const collapsed of [false, true]) {
      const html = renderSidebar({ sessions, collapsed });
      expect(html).toContain('普通标题');
      expect(html).toContain('项目标题');
      expect(html.indexOf('项目标题')).toBeLessThan(html.indexOf('普通标题'));
      expect(html).not.toContain('App 标题');
      expect(html).not.toContain('定时标题');
      if (!collapsed) {
        expect(html).toContain('最近会话');
        expect(html).toContain('aria-label="项目：研发"');
        expect(html).toContain('data-project-icon=');
      }
    }

    const search = renderSidebar({ sessions, searchQuery: '标题' });
    expect(search).toContain('搜索结果');
    expect(search).not.toContain('筛选会话');
    for (const session of sessions) expect(search).toContain(session.title);
  });

  test('shows pinned background runs even when their source session is visible', () => {
    const html = renderSidebar({ sessions: [
      localSession,
      { ...localSession, id: 'run', title: '置顶任务', sessionKind: 'cron', parentSessionId: localSession.id, isPinned: true },
    ] });
    expect(html).toContain('置顶任务');
    expect(html.indexOf('置顶任务')).toBeLessThan(html.indexOf(localSession.title));
  });
});
