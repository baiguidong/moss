import * as React from 'react';
import { createPortal } from 'react-dom';
import { CornerDownRight, RotateCcw, X } from 'lucide-react';
import { SessionToolsContext } from '../session-tools';
import { Button } from '@/components/ui/button';
import { cleanIpcErrorMessage } from '@/lib/app-notifications';
import type { AgentEvent } from '@/types';
import { latestAutomaticRecap } from '@/lib/session-tools';

type Recap = {
  text: string;
  timestamp?: string;
  pending?: boolean;
  turns?: number;
  incomplete?: boolean;
};

type RecapState = {
  key: string;
  request?: string;
  result?: Recap;
};

export function useSessionRecap({ sessionId, turnId, automaticRecap, history, reveal }: {
  sessionId?: string;
  turnId?: string;
  automaticRecap?: Recap & { id: string };
  history?: readonly AgentEvent[];
  reveal: () => void;
}) {
  const tools = React.useContext(SessionToolsContext);
  const key = JSON.stringify([sessionId, turnId, automaticRecap?.id]);
  const [state, setState] = React.useState<RecapState>();
  const current = state?.key === key ? state : undefined;
  const result = current ? current.result : automaticRecap;
  const generate = (refresh = false) => {
    if (!sessionId || current?.request) return;
    const id = crypto.randomUUID();
    // The host persists the reply even after navigation. Never overwrite a newer request.
    const show = (result: Recap) => setState(previous => previous?.request === id ? { key, result } : previous);
    setState({ key, request: id, result: { pending: true, text: '正在生成…' } });
    void window.agentDesktop.sessionRecap({ sessionId, id, refresh }).then(reply => {
      if (reply?.text) show({ ...reply, timestamp: new Date().toISOString() });
      else show({ text: '还没有可回顾的已完成对话。' });
    }).catch(error => {
      show({ text: cleanIpcErrorMessage(error) });
    });
  };
  const dismiss = (id: string) => {
    if (sessionId) void window.agentDesktop.sessionRecap({ sessionId, id, dismiss: true }).catch(() => {});
  };
  const close = () => {
    if (sessionId && current?.request) {
      void window.agentDesktop.sessionRecap({ sessionId, id: current.request, cancel: true }).catch(() => {});
      setState(undefined);
      return;
    }
    if (automaticRecap) dismiss(automaticRecap.id);
    setState({ key });
  };
  const open = sessionId ? () => {
    tools?.showConversation();
    if (!result) generate();
    requestAnimationFrame(reveal);
  } : undefined;
  const refresh = () => generate(true);
  const inline = sessionId && result && <SessionRecap result={result} close={close}
    refresh={!result.pending ? refresh : undefined} />;
  const previousRecaps = React.useMemo(() => {
    const saved = new Map<string, Recap & { id: string }>();
    for (const event of history ?? []) {
      if (!event.recapTurnId || event.recapTurnId === turnId) continue;
      const recap = latestAutomaticRecap([event]);
      if (recap) saved.set(event.recapTurnId, recap);
    }
    return saved;
  }, [history, turnId]);
  const afterTurn = new Map<string, React.ReactNode>();
  if (sessionId) {
    for (const [anchor, saved] of previousRecaps) {
      afterTurn.set(anchor, <SessionRecap result={saved} close={() => dismiss(saved.id)} />);
    }
    if (turnId && inline) afterTurn.set(turnId, inline);
  }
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
  return { open, afterTurn, footer: !turnId && inline, panel };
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
