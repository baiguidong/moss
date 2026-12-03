import { useState } from 'react';
import { ChevronRight, Search } from 'lucide-react';
import type { SidebarSession } from './app-sidebar';
import type { PendingWorkItem } from '@/lib/pending-work-items';

export function MobileSessions({ sessions, pending, loading, onSelect, onOpenPending }: {
  sessions: SidebarSession[];
  pending: PendingWorkItem[];
  loading: boolean;
  onSelect: (id: string) => void;
  onOpenPending: (item: PendingWorkItem) => void;
}) {
  const [query, setQuery] = useState('');
  const matches = (...values: (string | null | undefined)[]) => values.some(value => value?.toLowerCase().includes(query.trim().toLowerCase()));
  const attention = pending.filter(item => item.state === 'attention' && item.sessionId);
  const waitingIds = new Set(attention.map(item => item.sessionId));
  const visible = sessions.filter(session => !session.isSubAgent && !waitingIds.has(session.id) && matches(session.title, session.preview, session.projectName));
  const renderSession = (session: SidebarSession) => (
    <button key={session.id} type="button" className="moss-mobile-row" onClick={() => onSelect(session.id)}>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{session.title}</span>
        {session.preview && <span className="mt-1 block truncate text-xs text-muted-foreground">{session.preview}</span>}
      </span>
      <span className="shrink-0 text-[11px] text-muted-foreground">{session.time}</span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
  );
  const groups = [
    { title: '待处理', rows: attention.filter(item => matches(item.title, item.summary, item.context)).map(item => (
      <button key={item.id} type="button" className="moss-mobile-row" onClick={() => onOpenPending(item)}>
        <span className="size-2 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{item.title}</span>
          <span className="mt-1 block truncate text-xs text-muted-foreground">{item.summary}</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>
    )) },
    { title: '运行中', rows: visible.filter(session => session.busy).map(renderSession) },
    { title: '最近', rows: visible.filter(session => !session.busy).map(renderSession) },
  ].filter(group => group.rows.length > 0);
  return <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-background">
    <div className="mx-auto max-w-2xl px-4 pb-6 pt-4">
      <label className="flex min-h-11 items-center gap-2 rounded-xl border border-border bg-muted/35 px-3">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <input type="search" aria-label="搜索会话" placeholder="搜索会话" value={query} onChange={event => setQuery(event.target.value)}
          className="min-w-0 flex-1 bg-transparent text-base outline-none" />
      </label>
      {groups.length ? groups.map(group => <section key={group.title} className="mt-5" aria-label={group.title}>
        <h2 className="mb-1.5 text-xs font-semibold text-muted-foreground">{group.title}</h2>
        <div className="divide-y divide-border rounded-xl border border-border bg-card">{group.rows}</div>
      </section>) : <p className="py-12 text-center text-sm text-muted-foreground" role="status">
        {loading ? '正在加载会话…' : query.trim() ? '没有匹配的会话' : '还没有会话。点右上角新建。'}
      </p>}
    </div>
  </main>;
}
