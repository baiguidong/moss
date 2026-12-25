"use client";

import * as React from 'react';
import { ArrowLeft, MessageSquare, Settings2, AlertCircle, CircleStop, Download, Inbox, MessageCircleQuestion, ShieldCheck, Send } from 'lucide-react';
import { OperationDetail } from './operation-draft-panel';
import type { OperationDraft } from '@/lib/operation-drafts';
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
  approval: { label: '审批确认', icon: ShieldCheck },
  result: { label: '新结果', icon: Inbox },
  failure: { label: '运行异常', icon: AlertCircle },
  stopped: { label: '已停止', icon: CircleStop },
  operation: { label: '操作确认', icon: Send },
  update: { label: '版本更新', icon: Download },
  marketplace: { label: '应用市场', icon: Download },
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

function WorkItemRow({ item, onOpen, hideContext, selected }: { selected?: boolean; item: PendingWorkItem; onOpen: (item: PendingWorkItem) => void; hideContext?: boolean }) {
  const meta = stateMeta[item.state];
  const source = sourceMeta[item.source];
  const SourceIcon = source.icon;
  const descriptor = item.operation ? item.operation.appId : item.source === 'failure' || item.source === 'stopped' ? source.label
    : item.state === 'progress' || item.state === 'done' ? meta.label : source.label;
  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      className="flex w-full min-w-0 items-center gap-2 border-b border-border/55 px-2.5 py-2.5 text-left transition-colors hover:bg-muted/35 aria-current:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-current={selected || undefined}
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
          <span className="max-w-[40%] truncate text-muted-foreground/60">·</span>
          <span className={cn('shrink-0', item.source === 'failure' ? 'text-destructive' : 'text-muted-foreground')}>{descriptor}</span>
          {!hideContext && item.context ? <><span className="shrink-0 text-muted-foreground/50">·</span><span className="truncate text-muted-foreground/75">{item.context}</span></> : null}
        </span>
      </span>
    </button>
  );
}

export function PendingWorkPanel({ items, onOpen, unread = 0, messages, onToolSettings, operationsOnly, loadError, onIgnoreMarket, marketPosition }: {
  onIgnoreMarket?: (ids: string[]) => void;
  marketPosition?: React.MutableRefObject<{ filtered: boolean; top: number } | null>;
  onToolSettings?: (operation: OperationDraft) => void;
  operationsOnly?: boolean;
  loadError?: string;
  items: PendingWorkItem[];
  onOpen: (item: PendingWorkItem) => void;
  unread?: number;
  messages?: React.ReactNode;
}) {
  const [filter, setFilter] = React.useState<WorkFilter | 'messages'>(() =>
    !operationsOnly && messages && unread > 0 && !items.some(pendingWorkNeedsAttention) ? 'messages' : 'actionable');
  const [groupByProject, setGroupByProject] = React.useState(false);
  const [onlyOperations, setOnlyOperations] = React.useState(!!operationsOnly);
  const [onlyMarket, setOnlyMarket] = React.useState(!operationsOnly && !!marketPosition?.current?.filtered);
  const [allHistory, setAllHistory] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const selected = selectedId && items.find(item => item.id === selectedId)?.operation;
  const opener = React.useRef<HTMLButtonElement | null>(null);
  const back = React.useRef<HTMLButtonElement>(null);
  const list = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    if (marketPosition?.current && list.current && !operationsOnly) {
      list.current.scrollTop = marketPosition.current.top;
      marketPosition.current = null;
    }
  }, [marketPosition, operationsOnly]);
  React.useEffect(() => { if (selectedId) back.current?.focus(); }, [selectedId]);
  const close = () => {
    setSelectedId(null);
    requestAnimationFrame(() => (opener.current?.isConnected ? opener.current : list.current)?.focus({ preventScroll: true }));
  };
  const open = (item: PendingWorkItem) => {
    if (!item.operation) return onOpen(item);
    opener.current = Array.from(list.current?.querySelectorAll<HTMLButtonElement>('[data-pending-work-item]') || [])
      .find(node => node.dataset.pendingWorkItem === item.id) || null;
    setSelectedId(item.id);
  };
  const filteredItems = React.useMemo(() => {
    const source = items.filter(item => {
      if (onlyMarket) return item.source === 'marketplace';
      if (item.olderOperation && !(onlyOperations && allHistory)) return false;
      if (!onlyOperations) return true;
      const draft = item.operation;
      return draft && [draft.appId, item.title, draft.channel, draft.toolCall?.toolName, draft.toolCall?.contributionId]
        .some(text => text?.toLowerCase().includes(query.trim().toLowerCase()));
    });
    return {
      actionable: source.filter(filters.actionable.matches),
      progress: source.filter(filters.progress.matches),
      done: source.filter(filters.done.matches),
    };
  }, [items, onlyOperations, onlyMarket, allHistory, query]);
  const visibleItems = filter === 'messages' ? [] : filteredItems[filter];
  const newApps = visibleItems.flatMap(item => item.marketNotice?.kind === 'new' ? [item.marketNotice.eventId] : []);
  const row = (item: PendingWorkItem) => {
    const notice = item.marketNotice;
    if (!notice) return <WorkItemRow key={item.id} item={item} selected={item.id === selectedId} onOpen={open} hideContext={groupByProject} />;
    const update = notice.kind === 'update';
    const ignore = update ? '忽略此版本' : '忽略';
    return <div key={item.id} data-pending-work-item={item.id} className="flex flex-wrap items-center gap-x-3 border-b border-border/55 px-2.5 py-1 hover:bg-muted/35">
      <button type="button" onClick={() => {
        if (marketPosition) marketPosition.current = { filtered: onlyMarket, top: list.current?.scrollTop ?? 0 };
        open(item);
      }} className="flex min-w-0 flex-1 basis-56 items-center gap-2 py-1.5 text-left">
        <span className="size-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-medium">{item.title}</span>
          <span className="mt-0.5 block truncate text-[11px] text-muted-foreground" title={item.summary}>{item.summary}</span>
        </span>
        <span className="shrink-0 text-xs text-primary">{update ? '查看更新' : '查看详情'}</span>
      </button>
      <button type="button" className="ml-auto min-h-9 text-xs text-muted-foreground hover:text-foreground" aria-label={ignore + ' · ' + notice.displayName}
        onClick={() => onIgnoreMarket?.([notice.eventId])}>{ignore}</button>
    </div>;
  };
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
    <section aria-label="待处理" className="@container flex h-full min-h-0 min-w-0 bg-background" data-pending-work-panel>
      <div className={cn('min-w-0 flex-1 flex-col', selected ? 'hidden @3xl:flex @3xl:max-w-[42%]' : 'flex')}>
      <header className="flex shrink-0 flex-wrap items-center gap-1 border-b border-border/70 px-2 py-1 sm:px-4">
        <div className="flex flex-wrap items-center gap-0.5" role="group" aria-label="事项状态">
          {filterKeys.map((key) => (key !== 'messages' || messages) && (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => { setFilter(key); setSelectedId(null); }}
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
        {filter !== 'messages' && <div className="flex flex-wrap items-center gap-2 text-xs">
          <select aria-label="事项类型" value={onlyOperations ? 'operation' : onlyMarket ? 'marketplace' : 'all'}
            onChange={event => { setOnlyOperations(event.target.value === 'operation'); setOnlyMarket(event.target.value === 'marketplace'); setSelectedId(null); }}
            className="h-8 rounded-md border border-input bg-background px-2">
            <option value="all">全部类型</option><option value="operation">操作确认</option>
            {onIgnoreMarket && <option value="marketplace">应用市场</option>}
          </select>
          {onlyMarket && newApps.length > 1 && <button type="button" className="min-h-9 text-muted-foreground hover:text-foreground"
            onClick={() => onIgnoreMarket?.(newApps)}>忽略全部上新（{newApps.length}）</button>}
          {onlyOperations && <>
            <input type="search" aria-label="搜索操作" placeholder="搜索 App 或工具" value={query}
              onChange={event => setQuery(event.target.value)} className="h-8 w-40 rounded-md border border-input bg-background px-2" />
            {filter === 'done' && <select aria-label="记录范围" className="h-8 rounded-md border border-input bg-background px-2"
              value={allHistory ? 'all' : 'recent'} onChange={event => setAllHistory(event.target.value === 'all')}>
              <option value="recent">最近 7 天</option><option value="all">全部留存记录</option>
            </select>}
          </>}
        </div>}
      </header>
      {loadError && filter !== 'messages' && <p role="alert" className="px-4 py-2 text-xs text-destructive">{loadError}</p>}
      {filter === 'messages' ? messages : <div ref={list} tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {visibleItems.length === 0 ? (
          <p className="py-14 text-center text-xs text-muted-foreground" role="status">{filters[filter].empty}</p>
        ) : groupByProject ? Array.from(projects, ([project, group]) => (
          <section key={project} className="mb-3 last:mb-0" aria-label={project}>
            <h2 className="px-2.5 py-1 text-xs font-medium text-muted-foreground">{project}</h2>
            {group.map(row)}
          </section>
        )) : visibleItems.map(row)}
      </div>}
      </div>
      {selected && <aside aria-label="操作详情" className="min-w-0 flex-1 overflow-y-auto px-4 pb-4 @3xl:border-l">
        <div className="flex flex-wrap items-center gap-3 py-3 text-xs text-muted-foreground">
          <button type="button" ref={back} onClick={close} className="mr-auto flex min-h-9 items-center gap-1 hover:text-foreground">
            <ArrowLeft className="size-4" />返回列表
          </button>
          {selected.toolCall?.sessionId && <button type="button" className="flex min-h-9 items-center gap-1 hover:text-foreground"
            onClick={() => onOpen(items.find(item => item.id === selectedId)!)}>
            <MessageSquare className="size-4" />查看会话
          </button>}
          {selected.toolCall && onToolSettings && <button type="button" className="flex min-h-9 items-center gap-1 hover:text-foreground"
            onClick={() => onToolSettings(selected)}>
            <Settings2 className="size-4" />工具设置
          </button>}
        </div>
        <OperationDetail key={selected.id} draft={selected} />
      </aside>}
    </section>
  );
}
