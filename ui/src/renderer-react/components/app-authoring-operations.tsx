import { createPortal } from 'react-dom';
import * as React from 'react';
import { Box, Wrench } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuSubContent, DropdownMenuPortal } from '@/components/ui/dropdown-menu';

type Operation = Awaited<ReturnType<typeof window.agentDesktop.getAppAuthoringOperations>>[number];
const terminal = new Set(['succeeded', 'failed', 'canceled', 'interrupted', 'closed']);
const names: Record<string, string> = { build: '构建', preview: '预览', test: '验证', release: '安装' };
const statuses: Record<string, string> = { queued: '排队中', running: '运行中', starting: '启动中', ready: '已打开', prepared: '待提交', committing: '安装中', succeeded: '已完成', failed: '失败', canceled: '已取消', interrupted: '已中断', closed: '已关闭' };

export function useAppAuthoringOperations(sessionId?: string) {
  const [items, setItems] = React.useState<Operation[]>([]);
  const [error, setError] = React.useState('');
  React.useEffect(() => {
    let current = true;
    setItems([]); setError('');
    if (!sessionId) return;
    const refresh = () => { void window.agentDesktop.getAppAuthoringOperations?.(sessionId).then(value => { if (current) setItems(value); }).catch(e => { if (current) setError(e.message); }); };
    refresh();
    const off = window.agentDesktop.onAppAuthoringOperation?.(event => { if (event.sessionId === sessionId) refresh(); });
    const timer = window.setInterval(refresh, 5000);
    return () => { current = false; off?.(); window.clearInterval(timer); };
  }, [sessionId]);
  return { items, error, setError, sessionId };
}

export function BuildContent({ target, operations }: { target: HTMLElement; operations: ReturnType<typeof useAppAuthoringOperations> }) {
  const { items, error, setError, sessionId } = operations;
  const ordered = [...items].reverse().sort((a,b) => Number(terminal.has(a.status)) - Number(terminal.has(b.status)));
  return createPortal(<div className="divide-y px-4 py-2 text-sm">
    {error && <p className="py-2 text-destructive" role="alert">{error}</p>}
    {ordered.map(item => {
      const logs = item.result?.logs ?? item.result?.log;
      const text = Array.isArray(logs) ? logs.filter(line => typeof line === 'string').join('\n') : typeof logs === 'string' ? logs : '';
      return <div key={item.operationRef} className="py-3">
        <div className="flex items-center gap-2">
          <span className={item.status === 'failed' ? 'text-destructive' : !terminal.has(item.status) ? 'text-primary' : ''}>
            {names[item.kind] || item.kind} · {statuses[item.status] || item.status}
          </span>
          {!terminal.has(item.status) && item.status !== 'committing' && <Button variant="ghost" size="sm" className="ml-auto"
            onClick={() => void window.agentDesktop.cancelAppAuthoringOperation(sessionId!,item.operationRef).catch(e => setError(e.message))}>
            {item.kind === 'preview' ? '关闭' : '取消'}
          </Button>}
        </div>
        {item.error && <p className="mt-1 break-words text-xs text-destructive">{item.error}</p>}
        <div className="mt-1 break-words text-xs text-muted-foreground">{String(item.result?.version || item.result?.appId || '')}</div>
        {text && <details className="mt-2"><summary className="cursor-pointer text-xs">日志</summary><pre className="mt-1 whitespace-pre-wrap break-all text-xs">{text}</pre></details>}
      </div>;
    })}
    {!ordered.length && !error && <p className="py-2 text-muted-foreground">暂无构建记录</p>}
  </div>, target);
}

export function AppAuthoringOperations({ operations, inMenu }: {
  operations: ReturnType<typeof useAppAuthoringOperations>; inMenu?: boolean;
}) {
  const { items, error, setError, sessionId } = operations;
  if (!items.length && !error) return null;
  const visible = items.filter(item => !terminal.has(item.status)).concat(items.filter(item => terminal.has(item.status)).slice(-3));
  const hasFailure = Boolean(error || visible.some(item => item.status === 'failed'));
  const content = <>
        <p className="px-2 py-1.5 font-medium text-muted-foreground">App 构建与调试</p>
        {visible.map(item => <div key={item.operationRef} className="flex items-start gap-2 px-2 py-1.5">
          <div className="min-w-0 flex-1">
            <div className={item.status === 'failed' ? 'text-destructive' : undefined}>{names[item.kind] || item.kind} · {statuses[item.status] || item.status}</div>
            <div className="mt-0.5 whitespace-pre-wrap break-words text-muted-foreground">{item.error || String(item.result?.version || item.result?.appId || '')}</div>
          </div>
          {!terminal.has(item.status) && item.status !== 'committing' && <Button size="sm" variant="ghost" className="h-6 text-xs" onClick={() => {
            void window.agentDesktop.cancelAppAuthoringOperation(sessionId!, item.operationRef).catch(e => setError(e.message));
          }}>{item.kind === 'preview' ? '关闭' : '取消'}</Button>}
        </div>)}
        {error && <div role="alert" className="break-words px-2 py-1.5 text-destructive">{error}</div>}
  </>;
  if (inMenu) return <DropdownMenuSub>
    <DropdownMenuSubTrigger><Box />App 构建与调试</DropdownMenuSubTrigger>
    <DropdownMenuPortal><DropdownMenuSubContent className="max-h-[60dvh] w-72 max-w-[85vw] overflow-y-auto text-xs">{content}</DropdownMenuSubContent></DropdownMenuPortal>
  </DropdownMenuSub>;
  return (
    <Popover key={sessionId}>
      <PopoverTrigger asChild>
        <button type="button" aria-label="查看 App 操作详情"
          title={hasFailure ? 'App 构建与调试 · 有操作失败' : 'App 构建与调试'}
          className="session-tool-button relative">
          <span aria-hidden="true" className="relative size-4">
            <Box size={16} />
            <Wrench className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-sm bg-background" />
          </span>
          {hasFailure && <span role="status" className="absolute right-0.5 top-0.5 size-1.5 rounded-full bg-destructive"><span className="sr-only">有 App 操作失败</span></span>}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" side="left" sideOffset={6} aria-label="App 操作详情"
        className="max-h-[min(20rem,var(--radix-popover-content-available-height))] w-96 max-w-[calc(100vw-2rem)] overflow-y-auto p-2 text-xs">
        {content}
      </PopoverContent>
    </Popover>
  );
}
