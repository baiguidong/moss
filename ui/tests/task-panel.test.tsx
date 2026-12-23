import { expect, test } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { BrowserPanel } from '../src/renderer-react/components/browser-panel';
import { TaskPanel } from '../src/renderer-react/components/task-panel';

test('task panel keeps files and browser views without restoring removed tabs', () => {
  const html = renderToStaticMarkup(
    <TaskPanel
      collapsed={false}
      searchQuery=""
      onSearchChange={() => {}}
      onRefresh={() => {}}
      onOpenWorkspace={() => {}}
      treeItems={[]}
      expandedPaths={new Set()}
      selectedFilePath={null}
      onFocusFile={() => {}}
      onToggleFolder={() => {}}
      onSelectFile={() => {}}
    />,
  );

  expect(html).toContain('文件');
  expect(html).toContain('浏览器');
  expect(html).not.toContain('概览');
  expect(html).not.toContain('变更');
  expect(html).not.toContain('预览');
  expect(html).not.toContain('保存到资料库');
});

test('task panel auto-switches to session tasks when they are available', () => {
  const html = renderToStaticMarkup(
    <TaskPanel
      collapsed={false}
      searchQuery=""
      onSearchChange={() => {}}
      onRefresh={() => {}}
      onOpenWorkspace={() => {}}
      treeItems={[]}
      expandedPaths={new Set()}
      selectedFilePath={null}
      content={<div>已打开文档预览</div>}
      navigation={<nav>内容导航测试</nav>}
      onFocusFile={() => {}}
      onToggleFolder={() => {}}
      onSelectFile={() => {}}
      sessionTasks={[
        {
          id: '1',
          subject: '实现任务展示',
          description: '',
          status: 'in_progress',
          activeForm: '正在实现任务展示',
          owner: 'moss',
          blockedBy: [],
        },
        {
          id: '2',
          subject: '补充测试',
          description: '',
          status: 'pending',
          blockedBy: ['1'],
        },
      ]}
    />,
  );

  expect(html).toContain('会话任务');
  expect(html.match(/aria-label="会话任务"/g)).toHaveLength(1);
  expect(html.indexOf('内容导航测试')).toBeLessThan(html.indexOf('aria-label="会话任务"'));
  expect(html).not.toContain('已打开文档预览');
  expect(html).toContain('data-session-tasks');
  expect(html).toContain('已完成 0/2');
  expect(html).toContain('正在实现任务展示');
  expect(html).toContain('实现任务展示');
  expect(html).toContain('负责人　moss');
  expect(html).toContain('依赖　实现任务展示');
});

test('browser toolbar exposes a fullscreen command', () => {
  const html = renderToStaticMarkup(<BrowserPanel sessionId="test-session" />);
  expect(html).toContain('moss-no-drag');
  expect(html).toContain('aria-label="在系统浏览器中打开"');
  expect(html).toContain('aria-label="全屏"');
});
