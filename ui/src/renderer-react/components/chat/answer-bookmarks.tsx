import * as React from 'react';
import { Bookmark, BookmarkMinus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import type { AssistantTextRenderMessage, TranscriptRenderMessage } from '@/lib/agent-transcript';

type Entry = { messageId: string; addedAt: number };
type State = {
  entries: Entry[];
  answers: Map<string, AssistantTextRenderMessage | null>;
  ready: boolean;
  error?: string;
  pending: boolean;
  refresh: () => void;
  set: (id: string, saved: boolean) => void;
};
const Bookmarks = React.createContext<State | null>(null);

export function AnswerBookmarksProvider({ sessionId, messages, children }: {
  sessionId?: string; messages: TranscriptRenderMessage[]; children: React.ReactNode;
}) {
  const [snapshot, setSnapshot] = React.useState<{ sessionId: string; entries: Entry[] }>();
  const [problem, setProblem] = React.useState<{ sessionId: string; text: string }>();
  const [writing, setWriting] = React.useState<string>();
  const [revision, refresh] = React.useReducer((n: number) => n + 1, 0);
  const lock = React.useRef(new Set<string>());
  React.useEffect(() => {
    if (!sessionId || !window.agentDesktop.getBookmarks) return;
    let active = true;
    void window.agentDesktop.getBookmarks({ sessionId }).then(entries => {
      if (active) { setSnapshot({ sessionId, entries }); setProblem(undefined); }
    }).catch(error => { if (active) setProblem({ sessionId, text: String(error) }); });
    return () => { active = false; };
  }, [sessionId, revision]);
  React.useEffect(() => {
    if (!sessionId) return;
    return window.agentDesktop.onBookmarksChanged?.(event => { if (event.sessionId === sessionId) refresh(); });
  }, [sessionId]);
  const answers = React.useMemo(() => {
    const byId = new Map<string, AssistantTextRenderMessage | null>();
    for (const message of messages) {
      if (message.type !== 'assistant_text' || message.streaming || !message.content.trim()) continue;
      for (const id of message.sourceMessageIds || []) byId.set(id, byId.has(id) ? null : message);
    }
    return byId;
  }, [messages]);
  const set = async (id: string, saved: boolean) => {
    if (!sessionId || lock.current.has(sessionId)) return;
    lock.current.add(sessionId); setWriting(sessionId);
    try { await window.agentDesktop.setBookmark({ sessionId, messageId: id, saved }); refresh(); }
    catch (error) { setProblem({ sessionId, text: String(error) }); }
    finally { lock.current.delete(sessionId); setWriting(current => current === sessionId ? undefined : current); }
  };
  const ready = Boolean(sessionId && snapshot?.sessionId === sessionId);
  return <Bookmarks.Provider value={sessionId ? { entries: ready ? snapshot!.entries : [], answers, ready,
    error: problem?.sessionId === sessionId ? problem.text : undefined, pending: writing === sessionId, refresh, set } : null}>{children}</Bookmarks.Provider>;
}

export function SaveAnswer({ message }: { message: AssistantTextRenderMessage }) {
  const state = React.useContext(Bookmarks);
  if (!state || message.streaming) return null;
  const ids = message.sourceMessageIds?.filter(id => state.answers.get(id)?.id === message.id) || [];
  const saved = state.entries.find(entry => ids.includes(entry.messageId));
  const id = saved?.messageId || ids.at(-1);
  if (!id) return null;
  const label = saved ? '取消收藏回答' : '收藏回答';
  return <button type="button" aria-label={label} title={label} aria-pressed={Boolean(saved)} disabled={!state.ready || state.pending}
    className="rounded p-1.5 text-muted-foreground hover:bg-muted aria-pressed:text-primary" onClick={() => state.set(id, !saved)}>
    <Bookmark className={saved ? 'size-3.5 fill-current' : 'size-3.5'} />
  </button>;
}

export function AnswerBookmarksButton({ onJump, inNavigation = false }: { onJump: (id: string) => void; inNavigation?: boolean }) {
  const state = React.useContext(Bookmarks);
  const [open, setOpen] = React.useState(false);
  const count = state?.entries.length || 0;
  React.useEffect(() => { if (!count) setOpen(false); }, [count]);
  if (!state || !count) return null;
  return <Popover open={open} onOpenChange={next => { if (next) state.refresh(); setOpen(next); }}>
    <PopoverTrigger asChild>
      <Button type="button" variant="ghost" size={inNavigation ? 'icon-sm' : 'sm'} aria-label="回答书签"
        title={`回答书签${state.entries.length ? ` · ${state.entries.length} 条` : ''}${state.error ? ' · 读取失败' : ''}`}
        className={cn('relative chat-transcript-control', inNavigation ? 'text-muted-foreground' : 'h-7 gap-1 px-1.5', open && 'bg-accent', state.error && 'text-destructive')}>
        <Bookmark className="size-4" />
        {state.entries.length > 0 && <span className={cn('text-[10px]', inNavigation && 'absolute right-0 top-0 rounded-full bg-primary px-1 leading-3 text-primary-foreground')}>
          {state.entries.length > 99 ? '99+' : state.entries.length}
        </span>}
      </Button>
    </PopoverTrigger>
    <PopoverContent side={inNavigation ? 'right' : 'bottom'} align={inNavigation ? 'center' : 'end'} sideOffset={8} collisionPadding={8}
      aria-label="回答书签" className="w-80 max-w-[var(--radix-popover-content-available-width)] max-h-[min(24rem,var(--radix-popover-content-available-height))] overflow-y-auto rounded-lg p-1">
      <div className="px-3 py-2 text-xs font-medium text-muted-foreground">回答书签{state.entries.length ? ` · ${state.entries.length} 条` : ''}</div>
      {state.error && <p role="alert" className="p-3 text-xs text-destructive">{state.error} <button onClick={state.refresh}>重新读取</button></p>}
      {state.entries.map(entry => {
        const answer = state.answers.get(entry.messageId);
        return <div key={entry.messageId} className="flex items-center gap-2 border-b border-border px-3 py-2 last:border-0">
          <button type="button" disabled={!answer} className="min-w-0 flex-1 text-left text-sm disabled:text-muted-foreground"
            onClick={() => { if (answer) { setOpen(false); onJump(answer.id); } }}>
            <span className="line-clamp-3 whitespace-pre-line">{answer?.content || (answer === null ? '无法唯一定位原回答' : '原回答已不在当前会话记录中')}</span>
            <time className="text-xs text-muted-foreground">{new Date(entry.addedAt).toLocaleString()}</time>
          </button>
          <button aria-label="移除书签" title="移除书签" disabled={state.pending} onClick={() => state.set(entry.messageId, false)} className="rounded p-1.5 hover:bg-muted"><BookmarkMinus className="size-4" /></button>
        </div>;
      })}
    </PopoverContent>
  </Popover>;
}
