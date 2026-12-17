import * as React from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { findSessionText, type FindHit } from '@/lib/session-find';
import type { TranscriptRenderMessage } from '@/lib/agent-transcript';

export const SessionFindContext = React.createContext<FindHit | undefined>(undefined);

export function SessionFind({ toolbarTarget, messages, pane, onHit, locate }: {
  toolbarTarget?: HTMLElement | null;
  messages: TranscriptRenderMessage[]; pane: React.RefObject<HTMLDivElement | null>;
  onHit: (hit?: FindHit) => void; locate: (id: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [index, setIndex] = React.useState(0);
  const [revealHit, setRevealHit] = React.useState(false);
  const input = React.useRef<HTMLInputElement>(null);
  const trigger = React.useRef<HTMLButtonElement>(null);
  const previous = React.useRef<HTMLElement | null>(null);
  const hits = React.useMemo(() => findSessionText(messages, open ? query : ''), [messages, open, query]);
  const active = Math.min(index, hits.length - 1);
  const hit = hits[active];
  const openFind = React.useCallback(() => {
    if (!open) previous.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(true);
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }, [open]);
  const close = () => {
    setRevealHit(false);
    setOpen(false);
  };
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
  const id = hit?.messageId, block = hit?.block, start = hit?.start, end = hit?.end;
  React.useLayoutEffect(() => {
    if (!id) { onHit(undefined); return; }
    onHit({ messageId: id, block: block!, start: start!, end: end! });
    if (!revealHit) return;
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
  }, [id, block, start, end, onHit, pane, locate, revealHit]);
  const move = (step: number) => {
    if (!hits.length) return;
    setRevealHit(true);
    setIndex((active + step + hits.length) % hits.length);
  };
  const searchTrigger = <PopoverTrigger asChild>
    <Button ref={trigger} type="button" variant="ghost" size="icon-sm" className={cn('chat-transcript-control h-8 w-8 text-muted-foreground', open && 'bg-accent')}
      title="在当前会话中查找" aria-label="在当前会话中查找"><Search /></Button>
  </PopoverTrigger>;
  return <Popover open={open} onOpenChange={next => {
    if (next) {
      previous.current = trigger.current;
      setOpen(true);
    } else close();
  }}>
    {toolbarTarget ? createPortal(searchTrigger, toolbarTarget) : searchTrigger}
    <PopoverContent side={toolbarTarget ? 'bottom' : 'right'} align={toolbarTarget ? 'end' : 'center'} sideOffset={6} collisionPadding={8} aria-label="会话搜索"
      className="max-h-[var(--radix-popover-content-available-height)] w-72 max-w-[var(--radix-popover-content-available-width)] overflow-y-auto rounded-lg p-1.5 text-xs"
      onOpenAutoFocus={event => {
        event.preventDefault();
        input.current?.focus({ preventScroll: true });
      }}
      onInteractOutside={event => {
        if (event.target instanceof Node && !trigger.current?.contains(event.target)) previous.current = null;
      }}
      onCloseAutoFocus={event => {
        if (!previous.current?.isConnected) return;
        event.preventDefault();
        previous.current.focus({ preventScroll: true });
      }}>
      <div role="search" aria-label="当前会话查找"
        onKeyDown={e => {
          if (e.target === input.current && e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); move(e.shiftKey ? -1 : 1); }
        }}>
        <div className="flex items-center">
          <input ref={input} aria-label="查找会话正文" placeholder="查找会话正文" className="chat-transcript-search-input min-w-0 flex-1 bg-transparent px-1 outline-none" value={query}
            onChange={e => { setQuery(e.target.value); setIndex(0); setRevealHit(true); }} />
          <span role="status" className="whitespace-nowrap text-muted-foreground">{query && (hits.length ? (active + 1) + '/' + hits.length + (hits.length === 10000 ? '+' : '') : '无匹配')}</span>
          <Button type="button" variant="ghost" size="icon-sm" className="chat-transcript-control" disabled={!hits.length} aria-label="上一处" onClick={() => move(-1)}><ChevronUp /></Button>
          <Button type="button" variant="ghost" size="icon-sm" className="chat-transcript-control" disabled={!hits.length} aria-label="下一处" onClick={() => move(1)}><ChevronDown /></Button>
          <Button type="button" variant="ghost" size="icon-sm" className="chat-transcript-control" aria-label="关闭查找" onClick={close}><X /></Button>
        </div>
        <div className="px-1 text-muted-foreground">范围为已加载的消息正文和代码</div>
      </div>
    </PopoverContent>
  </Popover>;
}
