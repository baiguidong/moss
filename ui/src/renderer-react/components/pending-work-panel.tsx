"use client";

import * as React from 'react';
import { AlertCircle, CircleStop, Download, Inbox, MessageCircleQuestion, ShieldCheck, Send } from 'lucide-react';
import { cn } from '@/lib/utils';
import { pendingWorkNeedsAttention, type PendingWorkItem, type PendingWorkState } from '@/lib/pending-work-items';

const stateMeta: Record<PendingWorkState, { label: string; iconClassName: string }> = {
  attention: { label: '需要处理', iconClassName: 'bg-amber-500 dark:bg-amber-400' },
  review: { label: '新结果', iconClassName: 'bg-primary' },
  progress: { label: '进行中', iconClassName: 'bg-primary' },
  done: { label: '已结束', iconClassName: 'bg-muted-foreground' },
};

const sourceMeta = {
  question: { label: '需要回答', icon: MessageCircleQuestion },
  approval: { label: '需要确认', icon: ShieldCheck },
  result: { label: '新结果', icon: Inbox },
  failure: { label: '运行异常', icon: AlertCircle },
  stopped: { label: '已停止', icon: CircleStop },
  operation: { label: '业务草稿', icon: Send },
  update: { label: '版本更新', icon: Download },
} as const;

const filters = {
  actionable: { label: '待处理', empty: '现在没有待处理事项', matches: pendingWorkNeedsAttention },
  progress: { label: '进行中', empty: '没有进行中的事项', matches: (item: PendingWorkItem) => item.state === 'progress' },
  done: { label: '已结束', empty: '没有已结束的事项', matches: (item: PendingWorkItem) => item.state === 'done' },
} as const;
type WorkFilter = keyof typeof filters;
const filterKeys = ['actionable', 'messages', 'progress', 'done'] as const;

function formatRelativeTime(timestamp: number): string {
  const diff = Math.max(0, Date.now() - timestamp);
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  return `${Math.floor(diff / 86_400_000)} 天前`;
}

function WorkItemRow({ item, onOpen, hideContext }: { item: PendingWorkItem; onOpen: (item: PendingWorkItem) => void; hideContext?: boolean }) {
  const meta = stateMeta[item.state];
  const source = sourceMeta[item.source];
  const SourceIcon = source.icon;
  const descriptor = item.source === 'failure' || item.source === 'stopped' ? source.label
    : item.state === 'progress' || item.state === 'done' ? meta.label : source.label;
  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      className="flex w-full min-w-0 items-center gap-2 border-b border-border/55 px-2.5 py-2.5 text-left transition-colors hover:bg-muted/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      data-pending-work-item={item.id}
    >
      <span className={cn('h-2 w-2 shrink-0 rounded-full', item.source === 'failure' ? 'bg-destructive' : meta.iconClassName)} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">{item.title}</span>
          <span className="shrink-0 text-[10px] text-muted-foreground">{formatRelativeTime(item.createdAt)}</span>
        </span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] leading-4 text-muted-foreground">
          <SourceIcon className={cn('h-3 w-3 shrink-0', item.source === 'failure' ? 'text-destructive' : 'text-muted-foreground')} />
          <span className="truncate">{item.summary}</span>
          <span className="shrink-0 text-muted-foreground/50">·</span>
          <span className={cn('shrink-0', item.source === 'failure' ? 'text-destructive' : 'text-muted-foreground')}>{descriptor}</span>
          {!hideContext && item.context ? <><span className="shrink-0 text-muted-foreground/50">·</span><span className="truncate text-muted-foreground/75">{item.context}</span></> : null}
        </span>
      </span>
    </button>
  );
}

export function PendingWorkPanel({ items, onOpen, unread = 0, messages }: {
  items: PendingWorkItem[];
  onOpen: (item: PendingWorkItem) => void;
  unread?: number;
  messages?: React.ReactNode;
}) {
  const [filter, setFilter] = React.useState<WorkFilter | 'messages'>(() =>
    messages && unread > 0 && !items.some(pendingWorkNeedsAttention) ? 'messages' : 'actionable');
  const [groupByProject, setGroupByProject] = React.useState(false);
  const filteredItems = React.useMemo(() => ({
    actionable: items.filter(filters.actionable.matches),
    progress: items.filter(filters.progress.matches),
    done: items.filter(filters.done.matches),
  }), [items]);
  const visibleItems = filter === 'messages' ? [] : filteredItems[filter];
  const projects = new Map<string, PendingWorkItem[]>();
  if (groupByProject) {
    for (const item of visibleItems) {
      const project = item.context || '未归类';
      const group = projects.get(project);
      if (group) group.push(item);
      else projects.set(project, [item]);
    }
  }

  return (
    <section aria-label="待处理" className="flex h-full min-h-0 min-w-0 flex-col bg-background" data-pending-work-panel>
      <header className="flex shrink-0 flex-wrap items-center gap-1 border-b border-border/70 px-2 py-1 sm:px-4">
        <div className="flex flex-wrap items-center gap-0.5" role="group" aria-label="事项状态">
          {filterKeys.map((key) => (key !== 'messages' || messages) && (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}
              className={cn('min-h-10 whitespace-nowrap rounded-md px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                filter === key ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
              {key === 'messages' ? '消息中心' : filters[key].label}
              <span className="ml-1 tabular-nums text-muted-foreground" aria-hidden="true">{key === 'messages' ? unread : filteredItems[key].length}</span>
            </button>
          ))}
        </div>
        {filter !== 'messages' && <button type="button" aria-pressed={groupByProject} onClick={() => setGroupByProject(value => !value)}
          className={cn('ml-auto min-h-10 whitespace-nowrap rounded-md px-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            groupByProject ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
          按项目
        </button>}
      </header>
      {filter === 'messages' ? messages : <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {visibleItems.length === 0 ? (
          <p className="py-14 text-center text-xs text-muted-foreground" role="status">{filters[filter].empty}</p>
        ) : groupByProject ? Array.from(projects, ([project, group]) => (
          <section key={project} className="mb-3 last:mb-0" aria-label={project}>
            <h2 className="px-2.5 py-1 text-xs font-medium text-muted-foreground">{project}</h2>
            {group.map((item) => <WorkItemRow key={item.id} item={item} onOpen={onOpen} hideContext />)}
          </section>
        )) : visibleItems.map(item => <WorkItemRow key={item.id} item={item} onOpen={onOpen} />)}
      </div>}
    </section>
  );
}
