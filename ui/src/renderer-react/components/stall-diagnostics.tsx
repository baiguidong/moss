import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { StallRecord } from '@/types';

export function useDiagnosticSetting() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true, revision = 0;
    const api = window.agentDesktop.diagnostics;
    const off = api.onChanged(value => { revision++; setEnabled(value); setError(''); });
    const read = () => {
      const request = ++revision;
      return api.status().then(value => {
      if (current && request === revision) { setEnabled(value); setError(''); }
    }).catch(reason => { if (current && request === revision) setError(String(reason)); });
    };
    void read();
    window.addEventListener('focus', read);
    window.addEventListener('moss:reconnected', read);
    return () => { current = false; off(); window.removeEventListener('focus', read); window.removeEventListener('moss:reconnected', read); };
  }, []);
  return { enabled, setEnabled, error, setError };
}

export function RendererStallObserver() {
  const { enabled } = useDiagnosticSetting();
  useEffect(() => {
    if (!enabled || !globalThis.PerformanceObserver?.supportedEntryTypes?.includes('longtask')) return;
    const observer = new PerformanceObserver(list => {
      if (document.visibilityState !== 'visible') return;
      for (const entry of list.getEntries()) {
        if (entry.duration >= 100) void window.agentDesktop.diagnostics.renderer({
          at: performance.timeOrigin + entry.startTime, durationMs: entry.duration,
        }).catch(() => {});
      }
    });
    observer.observe({ type: 'longtask' });
    return () => observer.disconnect();
  }, [enabled]);
  return null;
}

export function StallSetting() {
  const { enabled, setEnabled, error, setError } = useDiagnosticSetting();
  const [saving, setSaving] = useState(false);
  return <div>
    <label className="flex items-center justify-between gap-4 text-sm">
      <span>复现性能问题时开启，可在「概览」的「卡顿记录」中查看和导出。</span>
      <input type="checkbox" role="switch" aria-label="卡顿诊断" checked={enabled === true} disabled={saving || enabled === null}
        className="h-5 w-5 shrink-0 accent-primary" onChange={async event => {
          setSaving(true);
          try { setEnabled(await window.agentDesktop.diagnostics.configure(event.target.checked)); setError(''); }
          catch (reason) { setError(String(reason)); } finally { setSaving(false); }
        }} />
    </label>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}

const labels = { host: 'Host 主线程延迟', renderer: '页面长任务', request: '慢请求' };
export function StallRecords() {
  const [records, setRecords] = useState<StallRecord[]>([]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [loadError, setLoadError] = useState('');
  const [exportError, setExportError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true, pending = false;
    const load = async () => {
      if (pending) return;
      pending = true;
      try {
        const rows = await window.agentDesktop.diagnostics.list();
        if (alive) { setRecords(rows); setLoadError(''); }
      } catch (reason) { if (alive) setLoadError(String(reason)); }
      finally { pending = false; }
    };
    void load();
    const timer = setInterval(load, 3000);
    return () => { alive = false; clearInterval(timer); };
  }, []);

  const start = from ? new Date(from).getTime() : -Infinity;
  const endExclusive = to ? new Date(to).getTime() + 60_000 : Infinity;
  const invalidRange = start >= endExclusive;
  const visible = records.filter(record => record.at >= start && record.at < endExclusive);
  async function save() {
    setBusy(true); setExportError('');
    try {
      const data = atob(await window.agentDesktop.diagnostics.export(visible.map(r => r.id)));
      const blob = new Blob([Uint8Array.from(data, c => c.charCodeAt(0))], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'moss-diagnostics-' + new Date().toISOString().replace(/[:.]/g, '-') + '.zip'; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (reason) { setExportError(String(reason)); } finally { setBusy(false); }
  }
  const inputClass = 'h-8 rounded-md border border-border bg-background px-2 text-sm text-foreground mobile:h-10 mobile:min-w-0 mobile:w-full';
  return <section className="space-y-3 pt-4">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mobile:grid mobile:grid-cols-2 mobile:gap-2">
      <label className="flex items-center gap-2 text-xs text-muted-foreground mobile:col-span-2 mobile:grid mobile:grid-cols-[auto_minmax(0,1fr)]">
        开始时间
        <input type="datetime-local" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} className={inputClass} />
      </label>
      <label className="flex items-center gap-2 text-xs text-muted-foreground mobile:col-span-2 mobile:grid mobile:grid-cols-[auto_minmax(0,1fr)]">
        结束时间
        <input type="datetime-local" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} className={inputClass} />
      </label>
      {(from || to) && <Button variant="ghost" size="sm" onClick={() => { setFrom(''); setTo(''); }}>清除筛选</Button>}
      <Button size="sm" className="ml-auto mobile:col-end-3" onClick={save} disabled={busy || !visible.length}>
        {busy ? '正在导出…' : `导出诊断包（${visible.length}）`}
      </Button>
    </div>
    {(loadError || exportError) && <p role="alert" className="text-sm text-destructive">{loadError || exportError}</p>}
    {invalidRange ? <p role="alert" className="text-sm text-destructive">结束时间应晚于或等于开始时间。</p>
      : !visible.length ? <p className="py-6 text-center text-sm text-muted-foreground">{from || to ? '该时间段没有卡顿记录' : '暂无卡顿记录'}</p>
      : <ul className="divide-y divide-border border-y border-border">
        {visible.map(record => {
          const ops = record.operations.filter(op => op.start <= record.at + record.durationMs && op.end >= record.at);
          return <li key={record.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-1 py-2 text-sm">
            <time className="text-muted-foreground tabular-nums">{new Date(record.at).toLocaleString()}</time>
            <span>{labels[record.kind]}</span>
            <span className="tabular-nums">{record.durationMs} ms</span>
            {ops.length > 0 && <span className="break-all text-muted-foreground">
              同期操作 {ops.map(op => `${op.method}（${Math.round(op.end - op.start)} ms）`).join('、')}
            </span>}
          </li>;
        })}
      </ul>}
  </section>;
}
