import * as React from 'react';
import { createPortal } from 'react-dom';
import { SessionToolsContext } from '../session-tools';
import { Button } from '@/components/ui/button';
import { cleanIpcErrorMessage } from '@/lib/app-notifications';

export const SessionRecap = React.forwardRef<{ open: () => void }, { sessionId: string; automaticRecap?: { id: string; text: string; timestamp?: string } }>(function SessionRecap({ sessionId, automaticRecap }, ref) {
  const tools = React.useContext(SessionToolsContext);
  const [notice, setNotice] = React.useState<{ title: string; text: string; timestamp?: string }>();
  const [pending, setPending] = React.useState(false);
  const active = React.useRef<string | null>(null);
  const cancel = React.useCallback(() => {
    const id = active.current;
    active.current = null;
    if (id) void window.agentDesktop.sessionRecap({ sessionId, id, cancel: true }).catch(() => {});
  }, [sessionId]);
  React.useEffect(() => cancel, [cancel]);
  const open = React.useCallback(() => {
      if (active.current) return;
      const id = crypto.randomUUID();
      active.current = id;
      setPending(true);
      setNotice({ title: '会话回顾', text: '正在生成…' });
      void window.agentDesktop.sessionRecap({ sessionId, id }).then(result => {
        if (!result || active.current !== id) return;
        setNotice({
          timestamp: new Date().toISOString(),
          title: result.text ? `会话回顾 · ${result.incomplete ? '根据已恢复的记录' : '当前上下文'}${result.turns ? ` · ${result.turns} 轮` : ''}` : '会话回顾',
          text: result.text || '还没有可回顾的已完成对话。',
        });
      }).catch(error => {
        if (active.current === id) setNotice({ title: '无法生成会话回顾', text: cleanIpcErrorMessage(error) });
      }).finally(() => { if (active.current === id) { active.current = null; setPending(false); } });
  }, [sessionId]);
  React.useImperativeHandle(ref, () => ({ open }), [open]);
  React.useEffect(() => {
    if (automaticRecap) { cancel(); setPending(false); setNotice(undefined); }
  }, [automaticRecap?.id, cancel]);
  if (tools) {
    if (!tools.target || tools.view !== 'recap') return null;
    const current = notice || automaticRecap;
    const date = current?.timestamp && new Date(current.timestamp);
    return createPortal(<section aria-label="会话回顾" className="space-y-3 p-4 text-sm">
      <div className="flex items-center gap-2">
        {date && Number.isFinite(date.getTime()) && <time dateTime={date.toISOString()} className="text-xs text-muted-foreground">{date.toLocaleString()}</time>}
        <Button className="ml-auto" size="sm" variant="ghost" onClick={pending ? () => {
          cancel(); setPending(false); setNotice(undefined);
        } : open}>{pending ? '取消回顾' : current ? '重新生成' : '生成会话回顾'}</Button>
      </div>
      {current && <p role="status" className="whitespace-pre-wrap break-words leading-relaxed">{current.text}</p>}
    </section>, tools.target);
  }
  if (!notice) return null;
  const content = <section aria-label="会话回顾" className={tools ? 'p-3 text-sm' : 'mb-2 rounded-lg border border-border bg-background px-3 py-2 text-sm'}>
    <div className="flex items-center justify-between gap-2"><strong>{notice.title}</strong>
      <Button size="sm" variant="ghost" onClick={() => { cancel(); setPending(false); setNotice(undefined); }}>{pending ? '取消回顾' : '关闭回顾'}</Button>
    </div><p role="status" className="whitespace-pre-wrap break-words">{notice.text}</p>
  </section>;
  return content;
});
