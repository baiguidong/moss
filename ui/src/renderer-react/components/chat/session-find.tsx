import * as React from 'react';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import { findSessionText, type FindHit } from '@/lib/session-find';
import type { TranscriptRenderMessage } from '@/lib/agent-transcript';

export const SessionFindContext = React.createContext<FindHit | undefined>(undefined);

export function SessionFind({ messages, pane, onHit, locate }: {
  messages: TranscriptRenderMessage[]; pane: React.RefObject<HTMLDivElement | null>;
  onHit: (hit?: FindHit) => void; locate: (id: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [index, setIndex] = React.useState(0);
  const input = React.useRef<HTMLInputElement>(null);
  const previous = React.useRef<HTMLElement | null>(null);
  const hits = React.useMemo(() => findSessionText(messages, open ? query : ''), [messages, open, query]);
  const active = Math.min(index, hits.length - 1);
  const hit = hits[active];
  const openFind = React.useCallback(() => {
    if (!open) previous.current = document.activeElement as HTMLElement;
    setOpen(true);
    input.current?.focus(); input.current?.select();
  }, [open]);
  const close = () => { setOpen(false); previous.current?.focus({ preventScroll: true }); };
  React.useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'f' &&
          !pane.current?.closest('[inert]') && !document.querySelector('[role="dialog"][aria-modal="true"]')) {
        e.preventDefault(); openFind();
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [openFind, pane]);
  React.useEffect(() => { if (open) input.current?.focus(); }, [open]);
  const id = hit?.messageId, block = hit?.block, start = hit?.start, end = hit?.end;
  React.useLayoutEffect(() => {
    if (!id) { onHit(undefined); return; }
    onHit({ messageId: id, block: block!, start: start!, end: end! });
    const root = pane.current!;
    const selector = '[data-find-message="' + CSS.escape(id) + '"]';
    if (!root.querySelector(selector)) locate(id);
    let frame = 0;
    const reveal = () => {
      const mark = root.querySelector(selector + ' [data-session-find-hit]');
      if (!mark) return;
      mark.scrollIntoView({ block: 'center', inline: 'nearest' });
      observer.disconnect();
    };
    const observer = new MutationObserver(() => {
      cancelAnimationFrame(frame); frame = requestAnimationFrame(reveal);
    });
    observer.observe(root, { subtree: true, childList: true, characterData: true });
    frame = requestAnimationFrame(reveal);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [id, block, start, end, onHit, pane, locate]);
  const move = (step: number) => { if (hits.length) setIndex((active + step + hits.length) % hits.length); };
  const iconClass = 'rounded-md p-1.5 hover:bg-muted disabled:opacity-40';
  if (!open) return <button type="button" title="在当前会话中查找" aria-label="在当前会话中查找" onMouseDown={e => e.preventDefault()}
    onClick={openFind} className="rounded-full border border-border bg-background/95 p-2 shadow-sm"><Search size={15} /></button>;
  return <div role="search" aria-label="当前会话查找" className="max-w-full rounded-lg border border-border bg-card p-1.5 text-xs shadow-md"
    onKeyDown={e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
      if (e.target === input.current && e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); move(e.shiftKey ? -1 : 1); }
    }}>
    <div className="flex items-center">
      <input ref={input} aria-label="查找会话正文" placeholder="查找会话正文" className="w-32 min-w-0 bg-transparent px-1 outline-none" value={query}
        onChange={e => { setQuery(e.target.value); setIndex(0); }} />
      <span role="status" className="whitespace-nowrap text-muted-foreground">{query && (hits.length ? (active + 1) + '/' + hits.length + (hits.length === 10000 ? '+' : '') : '无匹配')}</span>
      <button className={iconClass} disabled={!hits.length} aria-label="上一处" onClick={() => move(-1)}><ChevronUp size={15} /></button>
      <button className={iconClass} disabled={!hits.length} aria-label="下一处" onClick={() => move(1)}><ChevronDown size={15} /></button>
      <button className={iconClass} aria-label="关闭查找" onClick={close}><X size={15} /></button>
    </div>
    <div className="px-1 text-muted-foreground">范围为已加载的消息正文和代码</div>
  </div>;
}
