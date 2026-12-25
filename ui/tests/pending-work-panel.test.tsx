import { describe, expect, test } from 'bun:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PendingWorkPanel } from '../src/renderer-react/components/pending-work-panel';
import { buildPendingWorkItems, inboxCounts } from '../src/renderer-react/lib/pending-work-items';

describe('pending work panel', () => {
  test('market events count once and offer separate open and ignore buttons', () => {
    const notice = { appId: 'a', displayName: '知识库', eventId: 'event', targetVersion: '1.3.0', currentVersion: '1.2.0',
      summary: '检索资料', detectedAt: 10, kind: 'update' as const };
    const items = buildPendingWorkItems({ marketNotices: [notice, notice,
      { ...notice, eventId: 'event2', kind: 'new', displayName: '日历', appId: 'b' }] });
    expect(inboxCounts(items, [])).toEqual({ total: 2, unread: 0 });
    const html = renderToStaticMarkup(<PendingWorkPanel items={items} onOpen={() => {}} onIgnoreMarket={() => {}} />);
    expect(html).toContain('1.2.0 → 1.3.0');
    expect(html).toContain('日历 新上架');
    expect(html).toContain('查看详情');
    expect(html).toMatch(/查看更新<\/span><\/button><button[^>]+忽略此版本/);
  });

  test('opens on actionable work and exposes all three status filters', () => {
    const html = renderToStaticMarkup(
      <PendingWorkPanel
        items={[
          { id: 'q-1', source: 'question', state: 'attention', title: '销售周报', summary: '选择发送时间', createdAt: Date.now() },
          { id: 'r-1', source: 'result', state: 'review', title: '客户分析', summary: '结果已生成', createdAt: Date.now() },
          { id: 'p-1', source: 'result', state: 'progress', title: '正在整理文档', summary: '', createdAt: Date.now() },
          { id: 'd-1', source: 'result', state: 'done', title: '之前的工作', summary: '', createdAt: Date.now() },
          { id: 'f-1', source: 'failure', state: 'done', title: '运行异常的工作', summary: '', createdAt: Date.now() },
        ]}
        onOpen={() => {}}
      />,
    );
    expect(html).toContain('待处理');
    expect(html).toMatch(/aria-pressed="true"[^>]*>待处理<span[^>]*>3<\/span>/);
    expect(html).toMatch(/aria-pressed="false"[^>]*>进行中<span[^>]*>1<\/span>/);
    expect(html).toMatch(/aria-pressed="false"[^>]*>已结束<span[^>]*>2<\/span>/);
    expect(html).toContain('需要回答');
    expect(html).toContain('新结果');
    expect(html).toContain('data-pending-work-item="q-1"');
    expect(html).toContain('data-pending-work-item="f-1"');
    expect(html).not.toContain('data-pending-work-item="p-1"');
    expect(html).not.toContain('data-pending-work-item="d-1"');
  });

  test('shows an empty state', () => {
    const html = renderToStaticMarkup(<PendingWorkPanel items={[]} onOpen={() => {}} />);
    expect(html).toContain('现在没有待处理事项');
  });
});
