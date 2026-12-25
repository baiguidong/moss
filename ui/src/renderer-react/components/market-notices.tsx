import * as React from 'react';
import { X } from 'lucide-react';
import type { MarketNotice, MarketNotices } from '@/types';
import { isWebUI } from '@/lib/host-environment';

export function useMarketNotices(open: (item?: MarketNotice) => void, onError: (message: string) => void) {
  const [items, setItems] = React.useState<MarketNotice[]>([]);
  const [prompt, setPrompt] = React.useState<string[]>([]);
  const openRef = React.useRef(open);
  openRef.current = open;
  React.useEffect(() => {
    const api = window.agentDesktop.appMarketplace;
    if (isWebUI() || !api?.onNoticesChanged) return;
    let active = true;
    let revision = -1;
    const receive = (data: MarketNotices) => {
      if (!active || (data.revision >= 0 && data.revision < revision)) return;
      revision = data.revision;
      setItems(data.notices);
      if (data.prompt) setPrompt(data.prompt);
      if (data.open?.length) {
        const target = data.open.length === 1 ? data.notices.find(item => item.eventId === data.open![0]) : undefined;
        openRef.current(target);
      }
    };
    const unsubscribe = api.onNoticesChanged(receive);
    const online = () => { void api.notices('online').then(receive).catch(() => {}); };
    window.addEventListener('online', online);
    void api.notices().then(receive).catch(() => {});
    return () => { active = false; unsubscribe(); window.removeEventListener('online', online); };
  }, []);
  React.useEffect(() => {
    if (!prompt.length) return;
    const timer = window.setTimeout(() => setPrompt([]), 9000);
    return () => window.clearTimeout(timer);
  }, [prompt]);
  const act = React.useCallback((mode: 'ignore' | 'viewed', events: string[]) => {
    void window.agentDesktop.appMarketplace.noticeAction({ mode, events })
      .catch(() => onError('应用市场提醒保存失败，请重试'));
  }, [onError]);
  const visible = items.filter(item => prompt.includes(item.eventId));
  const select = (item?: MarketNotice) => {
    setPrompt([]);
    open(item);
  };
  const popup = visible.length > 0 && (
    <aside aria-label="应用市场提醒" aria-live="polite"
      className="fixed bottom-5 right-5 z-[100] w-80 max-w-[calc(100vw-40px)] rounded-lg border border-border bg-background p-2 text-foreground shadow-lg">
      <div className="flex items-center justify-between pl-2 text-xs font-medium">
        应用市场有新动态
        <button type="button" className="rounded p-1.5 hover:bg-muted" aria-label="关闭提示" onClick={() => setPrompt([])}><X className="size-4" /></button>
      </div>
      {visible.slice(0, 3).map(item => <button type="button" key={item.eventId} onClick={() => select(item)}
        className="flex w-full items-center justify-between gap-2 rounded px-2 py-2 text-left text-xs hover:bg-muted">
        <span className="truncate">{item.displayName}</span>
        <span className="shrink-0 text-primary">{item.kind === 'new' ? '新上架' : '可更新至 ' + item.targetVersion}</span>
      </button>)}
      {visible.length > 1 && <button type="button" className="p-2 text-xs text-primary hover:underline" onClick={() => select()}>查看全部</button>}
    </aside>
  );
  return { items, popup, act };
}
