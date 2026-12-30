import * as React from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { Check, Copy, History, RotateCw, Square, Unplug } from 'lucide-react';
import '@xterm/xterm/css/xterm.css';

function exitStatus({ reason, signal, exitCode, cliExit }: {
  reason?: string; signal?: number; exitCode?: number; cliExit?: { signal?: string; code?: number };
}) {
  if (reason === 'permission-revoked') return 'App 授权已变更，终端已停止';
  if (reason === 'user-stop') return '已主动停止';
  if (reason === 'spawn-failed') return '启动失败';
  if (cliExit?.signal) return `已退出（CLI 信号 ${cliExit.signal}）`;
  if (cliExit?.code && cliExit.code !== exitCode) return `已退出（CLI 退出码 ${cliExit.code}）`;
  if (signal) return `已退出（信号 ${signal}）`;
  return exitCode == null ? '已退出（原因未知）' : `已退出（${exitCode}）`;
}

function modelStatus(issue?: { event: string; code?: number } | null) {
  if (!issue) return '';
  if (issue.event === 'model-http-error') return `模型请求失败（HTTP ${issue.code}）`;
  if (issue.event === 'model-config-changed' || issue.event === 'model-config-error') return '模型配置已变更或不可用';
  return '模型连接中断';
}

export default function TerminalWindow() {
  const hostRef = React.useRef<HTMLDivElement>(null);
  const [info, setInfo] = React.useState({ title: '终端', cwd: '', shell: '' });
  const [status, setStatus] = React.useState('正在启动…');
  const [error, setError] = React.useState('');
  const [model, setModel] = React.useState('');
  const [copied, setCopied] = React.useState(false);
  const [canResume, setCanResume] = React.useState(false);
  const currentRequest = React.useRef('');
  const [generation, setGeneration] = React.useState(0);

  const restartRef = React.useRef(false);
  const resumeRef = React.useRef(false);
  React.useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const requestId = crypto.randomUUID();
    currentRequest.current = requestId;
    const api = window.mossTerminal;
    let disposed = false;
    let running = false;
    let exited = false;
    let restoring = true;
    const pending: Array<{ data: string; sequence?: number }> = [];
    setError('');
    setModel('');
    setCopied(false);
    setStatus('正在启动…');
    const terminal = new Terminal({
      cursorBlink: true, fontSize: 14, fontFamily: 'Menlo, Consolas, monospace',
      scrollback: 10000, theme: { background: '#10151c', foreground: '#e2e8f0', cursor: '#86efac' },
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(host);
    const reportError = (reason: unknown) => {
      if (!disposed) setError(reason instanceof Error ? reason.message : String(reason));
    };
    const resize = () => {
      if (!host.clientWidth || !host.clientHeight || disposed) return;
      fit.fit();
      if (running) void api.resize({ requestId, cols: terminal.cols, rows: terminal.rows }).catch(reportError);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    const offData = api.onData((event) => {
      if (event.requestId !== requestId || disposed) return;
      if (restoring) pending.push(event);
      else terminal.write(event.data);
    });
    const offModel = api.onModel?.(event => {
      if (event.requestId === requestId && !disposed) setModel(modelStatus(event.issue));
    });
    const offExit = api.onExit((event) => {
      if (event.requestId !== requestId || disposed) return;
      exited = true;
      running = false;
      setStatus(exitStatus(event));
    });
    const input = terminal.onData((data) => {
      if (running) void api.write({ requestId, data }).catch(reportError);
    });
    terminal.attachCustomKeyEventHandler((event) => {
      const mac = /Mac/.test(navigator.platform);
      const modifier = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
      if (!modifier || event.altKey) return true;
      const key = event.key.toLowerCase();
      const copy = key === 'c' && terminal.hasSelection();
      const paste = key === 'v';
      if (!copy && !paste) return true;
      if (event.type === 'keydown') {
        event.preventDefault();
        if (copy) void navigator.clipboard.writeText(terminal.getSelection()).catch(reportError);
        else void navigator.clipboard.readText().then((text) => {
          if (!disposed) terminal.paste(text);
        }).catch(reportError);
      }
      return false;
    });
    // Defer startup so StrictMode's discarded mount never launches a second CLI.
    const timer = window.setTimeout(() => {
      void api.start({ requestId, cols: terminal.cols, rows: terminal.rows, restart: restartRef.current,
        ...(resumeRef.current && { resume: true }) }).then((result) => {
        if (disposed || !result) return;
        // Snapshot and live data can cross on IPC. Never feed replies to old
        // terminal queries back into a newly attached process.
        const restored = result.buffer || '';
        if (restored) terminal.write(restored, () => {
          if (!disposed && !exited) { running = true; resize(); }
        });
        restoring = false;
        for (const packet of pending.splice(0)) {
          if (packet.sequence == null || packet.sequence > (result.sequence ?? 0)) terminal.write(packet.data);
        }
        restartRef.current = false;
        resumeRef.current = false;
        setCanResume(Boolean(result.canResume));
        if (!exited) {
          exited = result.status === 'exited';
          setStatus(exited ? exitStatus(result) : '运行中');
        }
        running = !exited && !restored;
        setModel(modelStatus(result.issue));
        setInfo(result);
        document.title = `${result.title} - Moss`;
        resize();
        terminal.focus();
      }).catch((reason) => {
        reportError(reason);
        if (!disposed) setStatus('启动失败');
      });
    }, 0);
    const connection = (event: Event) => {
      if ((event as CustomEvent).detail !== 'connected') { running = false; setStatus('连接中断，等待重连…'); }
    };
    const reconnected = () => { if (!disposed) setGeneration(value => value + 1); };
    window.addEventListener('moss:connection', connection);
    window.addEventListener('moss:reconnected', reconnected);
    return () => {
      window.removeEventListener('moss:connection', connection);
      window.removeEventListener('moss:reconnected', reconnected);
      disposed = true;
      running = false;
      window.clearTimeout(timer);
      observer.disconnect();
      offData();
      offExit();
      offModel?.();
      input.dispose();
      terminal.dispose();
      void api.detach?.({ requestId }).catch(() => {});
    };
  }, [generation]);

  const reconnect = (restart: boolean, resume = false) => {
    restartRef.current = restart;
    resumeRef.current = resume;
    setGeneration(value => value + 1);
  };
  const copyDiagnostics = async () => {
    try {
      const trace = await window.mossTerminal.diagnostics?.();
      if (!trace) return;
      await navigator.clipboard.writeText(JSON.stringify(trace, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch { setError('复制诊断失败'); }
  };
  const stopped = status.startsWith('已退出') || status.includes('停止') || status === '启动失败';
  const actionClass = 'moss-terminal-action inline-flex shrink-0 items-center gap-1 rounded p-1.5 hover:bg-white/10';

  return (
    <main className="moss-terminal-window flex h-screen flex-col bg-[#10151c] text-slate-200">
      <header className="moss-terminal-header flex items-center gap-3 border-b border-white/10 px-4 py-2 text-xs">
        <strong className="max-w-[34%] truncate" title={info.title}>{info.title}</strong>
        <span className="moss-terminal-cwd min-w-0 flex-1 truncate text-slate-400" title={info.cwd}>{info.cwd}</span>
        <span className="moss-terminal-status shrink-0 text-slate-400">{status}</span>
        {window.mossWeb && <span className="moss-terminal-hint shrink-0 text-slate-400">关闭页面后继续运行</span>}
        {window.mossTerminal.diagnostics && <button className={actionClass} title="复制脱敏诊断" aria-label={copied ? '已复制诊断' : '复制诊断'} onClick={copyDiagnostics}>
          {copied ? <Check size={15} /> : <Copy size={15} />}
        </button>}
        {stopped && canResume && <button className={actionClass} onClick={() => reconnect(true, true)}>
          <History size={14} />恢复会话
        </button>}
        {stopped ? (
          <button className={actionClass} onClick={() => reconnect(true)}><RotateCw size={14} />重新启动</button>
        ) : <>
          {!window.mossWeb && <button className={actionClass} title="重新连接原进程" aria-label="重新连接" onClick={() => reconnect(false)}><Unplug size={15} /></button>}
          <button className={actionClass} title="终止终端" disabled={status !== '运行中'} onClick={() => {
            const api = window.mossTerminal;
            void (api.terminate ? api.terminate() : api.stop({ requestId: currentRequest.current })).catch(reason => setError(String(reason)));
          }}><Square size={13} />终止终端</button>
        </>}
      </header>
      {error && <div role="alert" className="px-4 py-2 text-sm text-red-300">{error}</div>}
      {model && !stopped && <div role="status" className="px-4 py-2 text-sm text-amber-300">{model}，终端进程仍在运行</div>}
      <div ref={hostRef} className="moss-terminal-host min-h-0 flex-1 overflow-hidden p-2" aria-label="交互式终端" />
    </main>
  );
}
