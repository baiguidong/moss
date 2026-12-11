import * as React from 'react';
import { Button } from '@/components/ui/button';

export function SessionHistoryNotices({ sessionId, saveNotice, incompleteHistory }: {
  sessionId: string; saveNotice?: string | null; incompleteHistory?: boolean;
}) {
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState('');
  async function retry() {
    setPending(true);
    setError('');
    try { await window.agentDesktop.retrySessionSave({ sessionId }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setPending(false); }
  }
  return <>
    {saveNotice && <div role="alert" className="flex items-center justify-between gap-3 border-b border-border bg-muted px-4 py-2 text-sm text-foreground">
      <div><p>{saveNotice}</p><p className="text-muted-foreground">关闭 Moss 前请重试保存，以免丢失本次更改。</p>{error && <p>{error}</p>}</div>
      <Button size="sm" variant="outline" disabled={pending} onClick={retry}>{pending ? '正在保存…' : '重试保存'}</Button>
    </div>}
    {incompleteHistory && <p role="status" className="border-b border-border bg-muted px-4 py-2 text-sm text-foreground">
      Agent 只恢复了部分会话。它可能看不到聊天记录中较早的消息，请在继续时补充必要的背景。
    </p>}
  </>;
}
