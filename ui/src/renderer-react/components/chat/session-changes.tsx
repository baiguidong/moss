import * as React from 'react';
import { FileDiff } from 'lucide-react';
import type { SessionChanges } from '@/types';
import { SessionDialog } from '../session-dialog';
import { DiffViewer } from './diff-viewer';

export function SessionChangesButton({ sessionId, busy }: { sessionId: string; busy: boolean }) {
  const [open, setOpen] = React.useState(false);
  const [summary, setSummary] = React.useState<SessionChanges>();
  const [selected, setSelected] = React.useState('');
  const [detail, setDetail] = React.useState<SessionChanges['diff']>();
  const [error, setError] = React.useState('');
  const [revision, refresh] = React.useReducer((value: number) => value + 1, 0);
  React.useEffect(() => window.agentDesktop.onTurnObservation?.(event => {
    if (event.sessionId === sessionId) refresh();
  }), [sessionId]);
  React.useEffect(() => {
    let active = true;
    if (busy && !open) return;
    void window.agentDesktop.getSessionChanges?.({ sessionId }).then(value => {
      if (!active) return;
      setSummary(value);
      setError('');
      setSelected(previous => value.files.some(file => file.filePath === previous) ? previous : value.files[0]?.filePath || '');
    }).catch(reason => { if (active) { setError(String(reason)); setSummary(undefined); } });
    return () => { active = false; };
  }, [sessionId, busy, revision, open]);
  React.useEffect(() => {
    let active = true;
    setDetail(undefined);
    if (open && selected) void window.agentDesktop.getSessionChanges({ sessionId, filePath: selected })
      .then(value => { if (active) setDetail(value.diff ?? { detail: '这份差异已失效，请刷新' }); })
      .catch(reason => { if (active) setDetail({ detail: String(reason) }); });
    return () => { active = false; };
  }, [open, sessionId, selected, revision, summary]);
  const files = summary?.files || [];
  const confirmed = files.filter(file => !file.mixed);
  const counts = confirmed.reduce((sum, file) => [sum[0]! + file.additions, sum[1]! + file.deletions], [0, 0]);
  return <>
    <button type="button" aria-label="会话改动总览" title="会话改动总览" onClick={() => setOpen(true)}
      className="flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs hover:bg-muted">
      <FileDiff className="size-3.5" /><span className="hidden sm:inline">改动</span>
      {confirmed.length > 0 && <span className="tabular-nums">+{counts[0]} −{counts[1]}</span>}
    </button>
    {open && <SessionDialog wide draggable title="会话改动总览" onClose={() => setOpen(false)}>
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2 text-xs text-muted-foreground">
        <span>截至已完成轮次 · 工具涉及 {confirmed.length} 个文件</span>
        <button onClick={refresh} className="rounded px-2 py-1 hover:bg-muted">刷新</button>
      </div>
      {error || !summary ? <p role="status" className="p-4 text-sm">{error || '正在读取快照…'}</p> : <>
        {summary.partial && <p role="status" className="px-4 py-2 text-xs text-muted-foreground">部分文件或轮次缺少可比较的快照。</p>}
        {!files.length && <p className="p-4 text-sm">已观察范围内没有净改动。</p>}
        {files.map(file => <button key={file.filePath} type="button" aria-pressed={selected === file.filePath}
          className="flex w-full items-center gap-2 px-4 py-1.5 text-left text-xs hover:bg-muted aria-pressed:bg-muted" onClick={() => setSelected(file.filePath)}>
          <span className="min-w-0 flex-1 break-all font-mono">{file.path}</span>
          {file.mixed && <span className="text-muted-foreground">来源待确认</span>}
          <span>{{ added: '新增', deleted: '删除', modified: '修改' }[file.status]}</span>
          <span className="tabular-nums">+{file.additions} −{file.deletions}</span>
        </button>)}
        {selected && <div className="border-t border-border p-2">{detail?.structuredPatch
          ? <DiffViewer filePath={selected} structuredPatch={detail.structuredPatch} oldString="" newString="" variant="transcript" maxLines={120} />
          : <p role="status" className="p-2 text-xs text-muted-foreground">{detail?.detail || '正在读取差异…'}</p>}</div>}
      </>}
    </SessionDialog>}
  </>;
}
