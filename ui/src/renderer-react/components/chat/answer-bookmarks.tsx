import * as React from 'react';
import { Bookmark, BookmarkMinus } from 'lucide-react';
import { SessionDialog } from '../session-dialog';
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

export function AnswerBookmarksButton({ onJump }: { onJump: (id: string) => void }) {
  const state = React.useContext(Bookmarks);
  const [open, setOpen] = React.useState(false);
  if (!state) return null;
  return <>
    <button type="button" aria-label="回答书签" title="回答书签" className="flex h-7 items-center gap-1 rounded-md px-1.5 text-xs hover:bg-muted"
      onClick={() => { state.refresh(); setOpen(true); }}><Bookmark className="size-3.5" />{state.entries.length || null}</button>
    {state.error && !open && <button role="alert" className="text-xs text-destructive" onClick={() => setOpen(true)}>书签读写失败</button>}
    {open && <SessionDialog draggable placement="right" title="回答书签" onClose={() => setOpen(false)}>
      {state.error && <p role="alert" className="p-3 text-xs text-destructive">{state.error} <button onClick={state.refresh}>重新读取</button></p>}
      {!state.error && !state.entries.length && <p className="p-4 text-sm text-muted-foreground">{state.ready ? '还没有收藏的回答。' : '正在读取书签…'}</p>}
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
    </SessionDialog>}
  </>;
}
