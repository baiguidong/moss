import { useState } from 'react';
import { ArrowUp, CircleAlert, CircleEllipsis, MessageCircle, Monitor, Search } from 'lucide-react';
import type { SidebarSession } from './app-sidebar';
import type { PendingWorkItem } from '@/lib/pending-work-items';

export function MobileSessions({ sessions, pending, loading, onSelect, onOpenPending, onNewSession }: {
  sessions: SidebarSession[];
  pending: PendingWorkItem[];
  loading: boolean;
  onSelect: (id: string) => void;
  onOpenPending: (item: PendingWorkItem) => void;
  onNewSession: () => void;
}) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'全部' | '待处理' | '运行中'>('全部');
  const matches = (...values: (string | null | undefined)[]) => values.some(value => value?.toLowerCase().includes(query.trim().toLowerCase()));
  const attention = pending.filter(item => item.state === 'attention' && item.sessionId);
  const waitingIds = new Set(attention.map(item => item.sessionId));
  const visible = sessions.filter(session => !session.isSubAgent && !waitingIds.has(session.id) && matches(session.title, session.preview, session.projectName));
  const renderSession = (session: SidebarSession) => (
    <button key={session.id} type="button" className="moss-mobile-row" onClick={() => onSelect(session.id)}>
      <span className={`moss-mobile-row-icon ${session.busy ? 'text-primary' : 'text-muted-foreground'}`}>
        {session.busy ? <CircleEllipsis size={17} aria-hidden="true" /> : <MessageCircle size={17} aria-hidden="true" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{session.title}</span>
        {session.preview && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{session.preview}</span>}
      </span>
      <span className="shrink-0 text-xs text-muted-foreground">{session.time}</span>
    </button>
  );
  const groups = [
    { title: '待处理', rows: attention.filter(item => matches(item.title, item.summary, item.context)).map(item => (
      <button key={item.id} type="button" className="moss-mobile-row" onClick={() => onOpenPending(item)}>
        <span className="moss-mobile-row-icon text-amber-600 dark:text-amber-400"><CircleAlert size={17} aria-hidden="true" /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{item.title}</span>
          <span className="mt-1 block truncate text-xs text-muted-foreground">{item.summary}</span>
        </span>
      </button>
    )) },
    { title: '运行中', rows: visible.filter(session => session.busy).map(renderSession) },
    { title: '最近', rows: visible.filter(session => !session.busy).map(renderSession) },
  ].filter(group => group.rows.length > 0 && (filter === '全部' || group.title === filter));
  return <main className="moss-mobile-dashboard">
    <div className="moss-mobile-dashboard-scroll">
    <div className="moss-mobile-dashboard-content">
      <div className="moss-mobile-host">
        <span className="moss-mobile-host-icon"><Monitor size={20} aria-hidden="true" /></span>
        <h1 className="text-[15px] font-semibold">我的云电脑</h1>
      </div>
      <label className="moss-mobile-search">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <input type="search" aria-label="搜索会话" placeholder="搜索会话" value={query} onChange={event => setQuery(event.target.value)}
          className="min-w-0 flex-1 bg-transparent text-base outline-none" />
      </label>
      <div className="moss-mobile-filters" role="group" aria-label="筛选会话">
        {(['全部', '待处理', '运行中'] as const).map(option => <button key={option} type="button" aria-pressed={filter === option} onClick={() => setFilter(option)}>
          {option}{option === '待处理' && attention.length > 0 && <span className="ml-1 font-semibold text-primary">{attention.length}</span>}
        </button>)}
      </div>
      {groups.length ? groups.map(group => <section key={group.title} className="mt-5" aria-label={group.title}>
        <h2 className="mb-1.5 text-sm font-semibold">{group.title}</h2>
        <div>{group.rows}</div>
      </section>) : <p className="py-12 text-center text-sm text-muted-foreground" role="status">
        {loading ? '正在加载会话…' : query.trim() ? '没有匹配的会话' : filter === '全部' ? '还没有会话' : filter === '待处理' ? '暂无待处理会话' : '暂无运行中的会话'}
      </p>}
    </div>
    </div>
    <footer className="moss-mobile-new-footer">
      <button type="button" className="moss-mobile-new" aria-label="新会话" onClick={onNewSession}>
        <span>新会话</span><span className="moss-mobile-new-icon"><ArrowUp size={19} aria-hidden="true" /></span>
      </button>
    </footer>
  </main>;
}
