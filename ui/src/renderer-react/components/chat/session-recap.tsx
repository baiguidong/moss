import * as React from 'react';
import { Button } from '@/components/ui/button';
import { cleanIpcErrorMessage } from '@/lib/app-notifications';

export const SessionRecap = React.forwardRef<{ open: () => void }, { sessionId: string }>(function SessionRecap({ sessionId }, ref) {
  const [notice, setNotice] = React.useState<{ title: string; text: string }>();
  const [pending, setPending] = React.useState(false);
  const active = React.useRef<string | null>(null);
  const cancel = React.useCallback(() => {
    const id = active.current;
    active.current = null;
    if (id) void window.agentDesktop.sessionRecap({ sessionId, id, cancel: true }).catch(() => {});
  }, [sessionId]);
  React.useEffect(() => cancel, [cancel]);
  React.useImperativeHandle(ref, () => ({
    open() {
      if (active.current) return;
      const id = crypto.randomUUID();
      active.current = id;
      setPending(true);
      setNotice({ title: '会话回顾', text: '正在生成…' });
      void window.agentDesktop.sessionRecap({ sessionId, id }).then(result => {
        if (!result || active.current !== id) return;
        setNotice({
          title: result.text ? `会话回顾 · ${result.incomplete ? '根据已恢复的记录' : '当前上下文'}${result.turns ? ` · ${result.turns} 轮` : ''}` : '会话回顾',
          text: result.text || '还没有可回顾的已完成对话。',
        });
      }).catch(error => {
        if (active.current === id) setNotice({ title: '无法生成会话回顾', text: cleanIpcErrorMessage(error) });
      }).finally(() => { if (active.current === id) { active.current = null; setPending(false); } });
    },
  }), [sessionId]);
  if (!notice) return null;
  return <section aria-label="会话回顾" className="mb-2 rounded-lg border border-border bg-background px-3 py-2 text-sm">
    <div className="flex items-center justify-between gap-2"><strong>{notice.title}</strong>
      <Button size="sm" variant="ghost" onClick={() => { cancel(); setPending(false); setNotice(undefined); }}>{pending ? '取消回顾' : '关闭回顾'}</Button>
    </div><p role="status" className="whitespace-pre-wrap break-words">{notice.text}</p>
  </section>;
});
