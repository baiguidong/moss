import * as React from 'react';
import { createPortal } from 'react-dom';
import { CornerDownRight, RotateCcw, X } from 'lucide-react';
import { SessionToolsContext } from '../session-tools';
import { Button } from '@/components/ui/button';
import { cleanIpcErrorMessage } from '@/lib/app-notifications';
import { useRecapOnReturn } from './use-recap-on-return';

type Recap = {
  text: string;
  timestamp?: string;
  pending?: boolean;
  turns?: number;
  incomplete?: boolean;
};

type RecapState = {
  sessionId: string;
  key: string;
  turnId?: string;
  result?: Recap;
};

export function useSessionRecap({ sessionId, model, turnId, automaticRecap, updatedAt, canAutoRecap, reveal }: {
  sessionId?: string;
  model?: string;
  turnId?: string;
  automaticRecap?: { id: string; text: string; timestamp?: string };
  updatedAt?: number;
  canAutoRecap: boolean;
  reveal: () => void;
}) {
  const tools = React.useContext(SessionToolsContext);
  const key = JSON.stringify([sessionId, model, turnId, automaticRecap?.id]);
  const [state, setState] = React.useState<RecapState>();
  const active = React.useRef<string | null>(null);
  const cancel = React.useCallback(() => {
    const id = active.current;
    active.current = null;
    if (sessionId && id) void window.agentDesktop.sessionRecap({ sessionId, id, cancel: true }).catch(() => {});
  }, [sessionId]);
  React.useEffect(() => cancel, [key, cancel]);
  React.useEffect(() => setState(undefined), [sessionId, model, automaticRecap?.id]);

  // Keep the latest finished recap attached to its original turn as the chat continues.
  const current = state?.key === key;
  const previous = state && state.sessionId === sessionId && !state.result?.pending && state.result?.timestamp ? state : undefined;
  const result: Recap | undefined = current ? state.result : automaticRecap ?? previous?.result;
  const anchor = current || automaticRecap ? turnId : previous?.turnId;
  const generate = (automatic = false, refresh = false) => {
    if (!sessionId || active.current) return;
    const id = crypto.randomUUID();
    active.current = id;
    const show = (result?: Recap) => setState({ sessionId, key, turnId, result });
    show({ pending: true, text: '正在生成…' });
    void window.agentDesktop.sessionRecap({ sessionId, id, refresh }).then(reply => {
      if (active.current !== id) return;
      if (reply?.text) show({ ...reply, timestamp: new Date().toISOString() });
      else show(automatic ? undefined : { text: '还没有可回顾的已完成对话。' });
    }).catch(error => {
      if (active.current === id) show(automatic ? undefined : { text: cleanIpcErrorMessage(error) });
    }).finally(() => {
      if (active.current === id) active.current = null;
    });
  };
  useRecapOnReturn(sessionId, updatedAt, () => {
    if (canAutoRecap && !current && !automaticRecap) generate(true);
  });
  const close = () => {
    cancel();
    if (sessionId) setState({ sessionId, key, turnId });
  };
  const open = sessionId ? () => {
    tools?.showConversation();
    if (!result || anchor !== turnId) generate();
    requestAnimationFrame(reveal);
  } : undefined;
  const refresh = () => generate(false, true);
  const inline = sessionId && result && <SessionRecap result={result} close={close}
    refresh={anchor === turnId && !result.pending ? refresh : undefined} />;
  // Older saved presentation layouts can still have the recap tab open.
  const panel = sessionId && tools?.target && tools.view === 'recap' && createPortal(
    <section aria-label="回顾详情" className="space-y-3 p-4 text-sm">
      <div className="flex items-center gap-2">
        {result?.timestamp && Number.isFinite(Date.parse(result.timestamp)) &&
          <time dateTime={new Date(result.timestamp).toISOString()} className="text-xs text-muted-foreground">{new Date(result.timestamp).toLocaleString()}</time>}
        <Button className="ml-auto" size="sm" variant="ghost" onClick={result?.pending ? close : refresh}>
          {result?.pending ? '取消回顾' : result ? '重新生成' : '生成会话回顾'}
        </Button>
      </div>
      {result && <p className="whitespace-pre-wrap break-words leading-relaxed">{result.text}</p>}
    </section>, tools.target);
  return { open, anchor, inline, panel };
}

function SessionRecap({ result, close, refresh }: { result: Recap; close: () => void; refresh?: () => void }) {
  const closeLabel = result.pending ? '取消回顾' : '关闭回顾';
  const action = 'grid size-6 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring mobile:size-8';
  return <section aria-label="会话回顾" className="group/recap my-3 flex min-w-0 items-start gap-2 text-sm leading-relaxed text-muted-foreground">
    <CornerDownRight aria-hidden="true" size={15} className="mt-1 shrink-0" />
    <strong className="shrink-0 font-semibold italic" title={result.turns ? `当前上下文 · ${result.turns} 轮` : undefined}>回顾</strong>
    <p role="status" className="min-w-0 flex-1 whitespace-pre-wrap italic [overflow-wrap:anywhere]">
      {result.incomplete && <span>根据已恢复的记录，</span>}{result.text}
    </p>
    <div className={`flex shrink-0 items-center transition-opacity ${result.pending ? '' : 'opacity-0 group-hover/recap:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100'}`}>
      {refresh && <button type="button" className={action} title="重新生成" aria-label="重新生成" onClick={refresh}><RotateCcw size={14} /></button>}
      <button type="button" className={action} title={closeLabel} aria-label={closeLabel} onClick={close}><X size={15} /></button>
    </div>
  </section>;
}
