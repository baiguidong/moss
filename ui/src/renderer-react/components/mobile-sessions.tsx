import { useState } from 'react';
import { ArrowUp, CircleEllipsis, FolderKanban, MessageCircle, MoreHorizontal, Pin, Plug } from 'lucide-react';
import { MoreNavigationMenu, SessionActions, type MainView, type SidebarSession } from './app-sidebar';
import { SessionDialog } from './session-dialog';
import { Button } from './ui/button';
import type { StoredApp } from '../types';

export function MobileSessions({ search, onSearch, onCloseSearch, sessions, loading, apps, agentMailEnabled, onChangeView, onLaunchApp, onSelect, onNewSession, onRename, onDelete, onArchive, onTogglePin }: {
  search: string | null;
  onSearch: (value: string) => void;
  onCloseSearch: () => void;
  onDelete: (id: string) => void;
  onArchive: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onTogglePin: (id: string) => void;
  apps: StoredApp[];
  agentMailEnabled: boolean;
  onChangeView: (view: MainView) => void;
  onLaunchApp: (name: string, route?: string) => void;
  sessions: SidebarSession[];
  loading: boolean;
  onSelect: (id: string) => void;
  onNewSession: () => void;
}) {
  const query = search ?? '';
  const [editing, setEditing] = useState<{ session: SidebarSession; action: 'rename' | 'delete' } | null>(null);
  const [title, setTitle] = useState('');
  const actions = (session?: SidebarSession) => session && <SessionActions mobile session={session}
    onDelete={() => setEditing({ session, action: 'delete' })}
    onRename={() => { setTitle(session.title); setEditing({ session, action: 'rename' }); }}
    onArchive={() => onArchive(session.id)} onTogglePin={() => onTogglePin(session.id)} />;
  const matches = (...values: (string | null | undefined)[]) => values.some(value => value?.toLowerCase().includes(query.trim().toLowerCase()));
  const visible = sessions.filter(session => !session.isSubAgent && matches(session.title, session.preview, session.projectName))
    .sort((a, b) => Number(b.isPinned) - Number(a.isPinned));
  const renderSession = (session: SidebarSession) => (
    <div key={session.id} className="moss-mobile-session-row"><button type="button" className="moss-mobile-row" onClick={() => onSelect(session.id)}>
      <span className={`moss-mobile-row-icon ${session.busy ? 'text-primary' : 'text-muted-foreground'}`}>
        {session.busy ? <CircleEllipsis size={17} aria-hidden="true" /> : <MessageCircle size={17} aria-hidden="true" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{session.isPinned && <Pin size={12} className="mr-1 inline text-primary" aria-label="已置顶" />}{session.title}</span>
        {session.preview && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{session.preview}</span>}
      </span>
      <span className="flex shrink-0 flex-col items-end text-xs text-muted-foreground">
        {session.time}
        {session.busy && <span className="text-primary">运行中</span>}
      </span>
    </button>{actions(session)}</div>
  );
  return <main className="moss-mobile-dashboard">
    <div className="moss-mobile-dashboard-scroll">
    <div className="moss-mobile-dashboard-content">
      <nav aria-label="主要功能" className="moss-mobile-shortcuts">
        <button type="button" onClick={() => onChangeView('projects')}><FolderKanban aria-hidden="true" />项目</button>
        <button type="button" onClick={() => onChangeView('common')}><Plug aria-hidden="true" />插件</button>
        <MoreNavigationMenu mobile activeView="chat" {...{ apps, agentMailEnabled, onChangeView, onLaunchApp }}>
          <button type="button" aria-label="更多功能"><MoreHorizontal aria-hidden="true" />更多</button>
        </MoreNavigationMenu>
      </nav>
      {search !== null && <label id="mobile-session-search" className="mt-3 grid gap-1 text-sm font-medium">
        搜索会话
        <input type="search" autoFocus className="moss-mobile-search w-full text-base font-normal"
          placeholder="会话名称、项目或消息摘要" value={search} onChange={event => onSearch(event.target.value)}
          onKeyDown={event => { if (event.key === 'Escape') onCloseSearch(); }} />
      </label>}
      {visible.length ? <section aria-label="会话列表" className="mt-2">{visible.map(renderSession)}</section> : <p className="py-12 text-center text-sm text-muted-foreground" role="status">
        {loading ? '正在加载会话…' : query.trim() ? '没有匹配的会话' : '还没有会话'}
      </p>}
    </div>
    </div>
    {editing && <SessionDialog title={editing.action === 'rename' ? '重命名会话' : '删除会话'} onClose={() => setEditing(null)}>
      <form className="space-y-4 p-4" onSubmit={event => {
        event.preventDefault();
        if (editing.action === 'delete') onDelete(editing.session.id);
        else if (title.trim() && title.trim() !== editing.session.title) onRename(editing.session.id, title.trim());
        setEditing(null);
      }}>
        {editing.action === 'rename'
          ? <input data-initial-focus aria-label="会话名称" className="h-11 w-full rounded-lg border px-3 text-base" value={title} onChange={event => setTitle(event.target.value)} />
          : <p>确认删除“{editing.session.title}”及其子会话记录？</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => setEditing(null)}>取消</Button>
          <Button type="submit" disabled={editing.action === 'rename' && !title.trim()} variant={editing.action === 'delete' ? 'destructive' : 'default'}>
            {editing.action === 'rename' ? '保存' : '确认删除'}
          </Button>
        </div>
      </form>
    </SessionDialog>}
    <footer className="moss-mobile-new-footer">
      <button type="button" className="moss-mobile-new" aria-label="新会话" onClick={onNewSession}>
        <span>新会话</span><span className="moss-mobile-new-icon"><ArrowUp size={19} aria-hidden="true" /></span>
      </button>
    </footer>
  </main>;
}
