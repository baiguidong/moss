import fs from 'node:fs';
import { terminalApps } from './apps/app-terminal.mjs';
import path from 'node:path';
import { boundTerminalHistory, createTerminalCommandHistory, terminalSnapshot } from './terminal-command-history.mjs';
import { createTerminalTrace, prepareTerminalRuntime, validateTerminalApps } from './terminal-runtime.mjs';
import { createSystemTerminals } from './system-terminal.mjs';

const ACTION_TITLES = { terminal: '终端', new: '新会话', resume: '跟随会话', claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode' };
const quoteShell = (value) => `'${String(value).replace(/'/g, "'\\''")}'`;
const quotePowerShell = (value) => `'${String(value).replace(/'/g, "''")}'`;
const dimension = (value, fallback) => Number.isFinite(value)
  ? Math.min(500, Math.max(2, Math.floor(value))) : fallback;

export function buildTerminalLaunch({
  action, session, modelSettings, transcriptPath, cliPath, nodePath, pythonPath, mossHome, extensions = [],
  env = process.env, platform = process.platform, fileExists = fs.existsSync,
}) {
  if (!Object.hasOwn(ACTION_TITLES, action)) throw new Error('未知终端操作。');
  if (!session || session.agentMode === 'remote-direct') {
    throw new Error('终端仅支持本地会话。');
  }
  const cwd = session.workspace;
  if (!cwd || !fileExists(cwd)) throw new Error('会话工作目录不存在。');
  const shell = platform === 'win32'
    ? (env.SystemRoot ? path.win32.join(env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe') : 'powershell.exe')
    : env.SHELL || '/bin/bash';
  const terminalEnv = Object.fromEntries(Object.entries(env).filter(([, value]) => typeof value === 'string'));
  // The desktop host may use NO_COLOR for its own non-interactive output.
  // Do not leak that setting into an interactive terminal where ANSI colors
  // are supported by the shell or the embedded xterm.js renderer.
  for (const key of ['ELECTRON_RUN_AS_NODE', 'NODE_OPTIONS', 'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'NO_COLOR']) {
    delete terminalEnv[key];
  }
  terminalEnv.TERM = 'xterm-256color';
  terminalEnv.COLORTERM = 'truecolor';
  if (!nodePath || !fileExists(nodePath)) throw new Error('Node.js 运行时尚未就绪。');
  const hasPython = Boolean(pythonPath && fileExists(pythonPath));
  const isApp = Object.hasOwn(terminalApps, action);
  const selected = extensions.find(extension => extension.command === action);
  if (isApp && (!selected || !fileExists(selected.launcher))) throw new Error('请先安装并启用对应的终端 App。');
  if (!hasPython && !isApp && !(action === 'terminal' && extensions.length)) throw new Error('Python 运行时尚未就绪。');
  const pathImpl = platform === 'win32' ? path.win32 : path.posix;
  const runtimeDirs = [...new Set([...extensions.map(item => item.bin), pathImpl.dirname(nodePath), ...(hasPython ? [pathImpl.dirname(pythonPath)] : []),
    ...(hasPython && platform === 'win32' ? [pathImpl.join(pathImpl.dirname(pythonPath), 'Scripts')] : []),
  ])];
  const pathKey = Object.keys(terminalEnv).find((key) => key.toUpperCase() === 'PATH') || 'PATH';
  terminalEnv[pathKey] = [...runtimeDirs, ...(terminalEnv[pathKey] || '').split(pathImpl.delimiter)
    .filter((entry) => entry && !runtimeDirs.includes(entry))].join(pathImpl.delimiter);
  terminalEnv.MOSS_NODE_PATH = nodePath;
  if (hasPython) terminalEnv.MOSS_PYTHON_PATH = pythonPath;
  if (mossHome) terminalEnv.MOSS_HOME = mossHome;
  let cliArgs = [];
  if (isApp) {
    return { action, shell: nodePath, args: [selected.launcher], cwd, env: terminalEnv,
      extensions: [selected], title: ACTION_TITLES[action] + ' · ' + (session.title || 'Moss') };
  }
  const model = modelSettings?.model?.trim();
  const fastModel = modelSettings?.fastModel?.trim() || model;
  if (action !== 'terminal') {
    if (!cliPath || !fileExists(cliPath)) throw new Error('Moss CLI 尚未构建，请先运行桌面构建。');
    cliArgs = [nodePath, cliPath, '--trust-directory', cwd];
    if (action === 'resume') {
      if (session.busy) throw new Error('请等待当前回复完成后再跟随会话。');
      if (session.resumeReadOnlyReason) throw new Error(session.resumeReadOnlyReason);
      if (!session.underlyingSessionId || !transcriptPath || !fileExists(transcriptPath)) {
        throw new Error('当前会话尚无可恢复的记录。');
      }
      cliArgs.push('--resume', transcriptPath);
    }
    if (!model) throw new Error('请先为当前会话配置文本模型。');
    cliArgs.push('--model', model);
  }
  // Apply again after user profiles, which can change PATH, runtime variables and cwd.
  const runtimeEnv = { MOSS_NODE_PATH: nodePath, ...(hasPython ? { MOSS_PYTHON_PATH: pythonPath } : {}),
    ...(mossHome ? { MOSS_HOME: mossHome } : {}),
    // Manual CLI starts, agent aliases and background requests share the session's routes.
    ...(model ? {
      CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST: '1',
      ANTHROPIC_MODEL: model,
      ANTHROPIC_DEFAULT_SONNET_MODEL: model,
      ANTHROPIC_DEFAULT_OPUS_MODEL: model,
      ANTHROPIC_DEFAULT_HAIKU_MODEL: fastModel,
      ANTHROPIC_SMALL_FAST_MODEL: fastModel,
    } : {}),
  };
  Object.assign(terminalEnv, runtimeEnv);
  let args;
  let startup;
  if (platform === 'win32') {
    const command = [
      ...Object.entries(runtimeEnv).map(([key, value]) => `$env:${key} = ${quotePowerShell(value)}`),
      ...extensions.map(({ command }) => `Remove-Item Alias:${command},Function:${command} -ErrorAction SilentlyContinue`),
      `$env:Path = ${quotePowerShell(`${runtimeDirs.join(';')};`)} + $env:Path`,
      `Set-Location -LiteralPath ${quotePowerShell(cwd)}`,
      ...(cliArgs.length ? [`& ${cliArgs.map(quotePowerShell).join(' ')}`] : []),
    ].join('; ');
    args = ['-NoLogo', '-NoExit', '-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')];
  } else if (path.basename(shell) === 'fish') {
    const command = [
      ...Object.entries(runtimeEnv).map(([key, value]) => `set -gx ${key} ${quoteShell(value)}`),
      ...extensions.map(({ command }) => 'functions --erase ' + command),
      `set -gx PATH ${runtimeDirs.map(quoteShell).join(' ')} $PATH`,
      `cd -- ${quoteShell(cwd)}`,
      ...(cliArgs.length ? [cliArgs.map(quoteShell).join(' ')] : []),
    ].join('; ');
    args = ['-l', '-i', '-C', command];
  } else {
    args = ['-l', '-i'];
    startup = [
      ...Object.entries(runtimeEnv).map(([key, value]) => `export ${key}=${quoteShell(value)}`),
      ...extensions.flatMap(({ command }) => [`unalias ${command} 2>/dev/null || :`, `unset -f ${command} 2>/dev/null || :`]),
      `export PATH=${quoteShell(runtimeDirs.join(':'))}:"$PATH"`,
      `cd -- ${quoteShell(cwd)}`,
      ...(cliArgs.length ? [cliArgs.map(quoteShell).join(' ')] : []),
    ].join('\n');
  }
  return { action, shell, args, cwd, env: terminalEnv, startup, extensions,
    ...(action === 'terminal' && session.id ? { terminalSessionId: session.id } : {}),
    title: `${ACTION_TITLES[action]} · ${session.title || 'Moss'}` };
}

export function createTerminalManager({ loadPty = () => import('node-pty'), report } = {}) {
  const windows = new Map();

  function getEntry(owner) {
    const entry = windows.get(owner.id);
    if (!entry || entry.owner !== owner || owner.isDestroyed()) throw new Error('终端窗口已关闭。');
    return entry;
  }

  function detach(entry, reason) {
    if (!entry.requestId) return;
    entry.trace.record(reason, entry, reason === 'renderer-gone' || reason === 'send-failed');
    entry.requestId = null;
  }

  function send(entry, channel, payload) {
    if (!entry.requestId || entry.owner.isDestroyed()) return;
    try { entry.owner.send(channel, { requestId: entry.requestId, ...payload }); }
    catch { detach(entry, 'send-failed'); }
  }

  function finish(entry, reason, details = {}) {
    const { pty, trace } = entry;
    const natural = reason === 'process-exit';
    trace.record(reason, details, natural ? Boolean(details.code || details.signal) : reason === 'permission-revoked');
    entry.starting = null;
    entry.pty = null;
    entry.history = null;
    entry.status = 'exited';
    const cliExit = natural && trace.snapshot().cliExit;
    entry.exit = { reason, exitCode: details.code, signal: details.signal,
      ...(cliExit && { cliExit: { code: cliExit.code, signal: cliExit.signal } }) };
    if (pty && !natural) {
      try { pty.kill(); } catch { trace.record('kill-failed', {}, true); }
    }
    entry.cleanup?.();
    entry.cleanup = null;
    entry.revalidate = null;
    send(entry, 'terminal:exit', entry.exit);
  }

  function snapshot(entry) {
    const { title, cwd, shell } = entry.launch;
    return { title, cwd, shell, terminalId: entry.trace.terminalId, status: entry.status, ...entry.exit,
      canResume: entry.launch.action === 'codex' && Boolean(entry.renew),
      buffer: entry.buffer, sequence: entry.sequence, issue: entry.issue };
  }

  async function spawn(entry, attempt, cols, rows, restart, resume) {
    if (restart && entry.renew) {
      const next = await entry.renew(resume ? 'resume' : 'restart');
      if (!next || entry.starting !== attempt) return;
      entry.launch = next;
    }
    const module = await loadPty();
    if (entry.starting !== attempt) return;
    const { launch, trace } = entry;
    const history = launch.terminalSessionId && path.basename(launch.shell) === 'zsh' && launch.startup
      ? createTerminalCommandHistory(launch.cwd, () => {
        boundTerminalHistory([...windows.values()].filter(item => item.launch.terminalSessionId === launch.terminalSessionId));
      }) : null;
    const prepared = await prepareTerminalRuntime(history
      ? { ...launch, startup: launch.startup + '\n' + history.startup } : launch, (event, details, handledByMossCli) => {
      const active = entry.pty && entry.trace === trace;
      trace.record(event, details, Boolean(active && event !== 'model-completed'));
      // Moss CLI handles retries and reports the result of the turn in the terminal.
      if (!active || handledByMossCli) return;
      entry.issue = event === 'model-completed' ? null : { event, code: details?.code };
      send(entry, 'terminal:model', { issue: entry.issue });
    }, trace);
    if (entry.starting !== attempt) { prepared.cleanup(); return; }
    const { shell, args, cwd, env } = prepared;
    let pty;
    try {
      launch.verify?.();
      validateTerminalApps(launch);
      pty = (module.default || module).spawn(shell, args, {
        name: 'xterm-256color', cols: dimension(cols, 100), rows: dimension(rows, 30), cwd, env,
      });
    } catch (error) {
      prepared.cleanup();
      throw error;
    }
    entry.pty = pty;
    entry.cleanup = prepared.cleanup;
    entry.revalidate = prepared.revalidate;
    entry.history = history;
    entry.status = 'running';
    entry.exit = null;
    entry.issue = null;
    entry.buffer = '';
    entry.sequence = 0;
    trace.record('process-started');
    pty.onData(data => {
      if (entry.pty !== pty) return;
      entry.history?.data(data);
      entry.buffer = (entry.buffer + data).slice(-512 * 1024);
      send(entry, 'terminal:data', { data, sequence: ++entry.sequence });
    });
    pty.onExit(({ exitCode, signal }) => {
      const details = { code: exitCode, signal };
      if (entry.pty !== pty) trace.record('pty-terminated', details);
      else finish(entry, 'process-exit', details);
    });
  }

  return {
    attach(owner, launch, renew) {
      const entry = { owner, launch, renew, status: 'ready', requestId: null, buffer: '', sequence: 0,
        trace: createTerminalTrace('builtin', report) };
      windows.set(owner.id, entry);
      entry.trace.record('open');
      owner.once('destroyed', () => {
        if (!windows.delete(owner.id)) return;
        const { requestId } = entry;
        entry.requestId = null;
        finish(entry, 'window-closed', { requestId });
      });
      owner.on('did-navigate', () => detach(entry, 'navigation'));
      owner.on('render-process-gone', () => detach(entry, 'renderer-gone'));
    },
    async start(owner, { requestId, cols, rows, restart, resume } = {}) {
      if (typeof requestId !== 'string' || !requestId) throw new Error('缺少终端请求 ID。');
      const entry = getEntry(owner);
      if (restart === true && entry.status === 'exited' && !entry.starting) {
        entry.trace = createTerminalTrace('builtin', report);
        entry.trace.record(resume ? 'resume' : 'restart');
      }
      entry.requestId = requestId;
      entry.trace.record('attach', entry);
      if (!entry.pty && !entry.starting && (entry.status === 'ready' || restart === true)) {
        const attempt = {};
        entry.starting = attempt;
        attempt.promise = spawn(entry, attempt, cols, rows, entry.status !== 'ready', resume === true)
          .catch(error => {
            if (entry.starting !== attempt) return;
            entry.trace.record('spawn-failed', {}, true);
            entry.status = 'exited';
            entry.exit = { reason: 'spawn-failed' };
            throw error;
          }).finally(() => {
            if (entry.starting === attempt) entry.starting = null;
          });
      }
      await entry.starting?.promise;
      if (entry.requestId !== requestId || owner.isDestroyed()) return null;
      return snapshot(entry);
    },
    write(owner, { requestId, data } = {}) {
      const entry = getEntry(owner);
      if (requestId && entry.requestId === requestId && typeof data === 'string') {
        entry.history?.input();
        entry.pty?.write(data);
      }
    },
    resize(owner, { requestId, cols, rows } = {}) {
      const entry = getEntry(owner);
      if (requestId && entry.requestId === requestId) entry.pty?.resize(dimension(cols, 100), dimension(rows, 30));
    },
    detach(owner, { requestId } = {}) {
      const entry = getEntry(owner);
      if (entry.requestId === requestId) detach(entry, 'detach');
    },
    stop(owner, { requestId } = {}) {
      const entry = getEntry(owner);
      if (!requestId || entry.requestId !== requestId || (!entry.pty && !entry.starting)) return;
      finish(entry, 'user-stop');
      entry.requestId = null;
    },
    diagnostics(owner) {
      return getEntry(owner).trace.snapshot();
    },
    snapshot(session, options) {
      const entries = [...windows.values()].filter(entry => entry.pty && entry.launch.terminalSessionId === session.id && entry.launch.cwd === session.workspace);
      return terminalSnapshot(entries, options);
    },
    revalidate() {
      for (const entry of windows.values()) {
        try { entry.revalidate?.(); } catch { finish(entry, 'permission-revoked'); }
      }
    },
    dispose() {
      for (const entry of windows.values()) finish(entry, 'host-quit');
      windows.clear();
    },
  };
}

export function registerTerminalIpc({
  ipcMain, app, BrowserWindow, canOpen, resolveLaunch, preloadPath, rendererHtml, rendererDevServerUrl,
  confirm, report, copyDiagnostics, system = createSystemTerminals({ report }),
}) {
  const manager = createTerminalManager({ report });
  const terminalWindows = new Set();
  async function openWindow(launch, renew) {
    const window = new BrowserWindow({
      width: 1080, height: 720, minWidth: 600, minHeight: 360,
      title: launch.title, backgroundColor: '#10151c', autoHideMenuBar: true,
      webPreferences: { preload: preloadPath, contextIsolation: true, nodeIntegration: false, sandbox: false },
    });
    terminalWindows.add(window);
    window.once('closed', () => terminalWindows.delete(window));
    manager.attach(window.webContents, launch, renew);
    window.webContents.on('render-process-gone', () => {
      if (window.isDestroyed()) return;
      void confirm({
        type: 'warning', title: '内置终端', message: '终端界面已断开，重新连接原终端？',
        buttons: ['重新连接', '关闭终端'], defaultId: 0, cancelId: 1,
      }).then(({ response }) => {
        // Chromium is still detaching observers while dispatching a crash.
        // A fast response must not recreate the renderer in that callback.
        setImmediate(() => {
          if (window.isDestroyed()) return;
          if (response === 0) window.reload();
          else window.close();
        });
      }).catch(() => {});
    });
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (navigation) => navigation.preventDefault());
    try {
      if (rendererDevServerUrl) {
        const url = new URL(rendererDevServerUrl);
        url.searchParams.set('window', 'terminal');
        await window.loadURL(url.toString());
      } else {
        await window.loadFile(rendererHtml, { query: { window: 'terminal' } });
      }
      return { ok: true };
    } catch (error) {
      window.destroy();
      throw error;
    }
  }
  ipcMain.handle('terminal:open', async (event, { sessionId, action } = {}) => {
    const sender = event.sender;
    if (!canOpen(sender) || event.senderFrame !== sender.mainFrame) throw new Error('请从主会话打开终端。');
    const renew = async mode => {
      if (!canOpen(sender)) throw new Error('当前无法打开终端。');
      const launch = await resolveLaunch({ sessionId, action }, mode);
      if (!canOpen(sender)) throw new Error('正在退出，无法打开终端。');
      return launch;
    };
    const showFailure = async (trace, message, reason) => {
      if (!canOpen(sender)) return;
      const canResume = action === 'codex' && reason === 'process-exit';
      const exit = trace.events.findLast(item => item.event === 'process-exit');
      const details = [trace.cliExit?.signal ? 'CLI 退出信号：' + trace.cliExit.signal
        : trace.cliExit?.code != null ? 'CLI 退出码：' + trace.cliExit.code : '',
        exit?.signal ? '进程退出信号：' + exit.signal : exit?.code != null ? '进程退出码：' + exit.code : '',
        '终端 ID：' + trace.terminalId].filter(Boolean).join('\n');
      const { response } = await confirm({
        type: 'warning', title: '系统终端', message, detail: details,
        buttons: ['关闭', '复制诊断', ...(canResume ? ['恢复 Codex 会话'] : [])], defaultId: 0, cancelId: 0,
      });
      if (response === 1) copyDiagnostics(JSON.stringify(trace, null, 2));
      if (response === 2 && canResume) await openPlan('resume');
    };
    const openPlan = async mode => {
      const launch = await renew(mode);
      if (!launch) return { ok: false };
      if (launch.terminalHost === 'builtin') return openWindow(launch, renew);
      try {
        return await system.open(launch, (...args) => {
          void showFailure(...args).catch(() => {
            if (canOpen(sender)) void confirm({ type: 'error', message: '终端操作失败，请从主会话重新打开。' }).catch(() => {});
          });
        });
      } catch (error) {
        if (!error.canFallback || !canOpen(sender)) throw error;
        const { response } = await confirm({
          type: 'warning', title: '系统终端', message: error.message,
          detail: '是否仅本次使用 Moss 内置终端？',
          buttons: ['使用内置终端', '取消'], defaultId: 0, cancelId: 1,
        });
        if (response !== 0 || !canOpen(sender)) return { ok: false };
        launch.verify?.();
        return openWindow(launch, renew);
      }
    };
    return openPlan('open');
  });
  for (const method of ['start', 'write', 'resize', 'detach', 'stop', 'diagnostics']) {
    ipcMain.handle(`terminal:${method}`, (event, payload) => manager[method](event.sender, payload));
  }
  const dispose = () => { system.dispose(); manager.dispose(); };
  app.on('will-quit', dispose);
  return {
    ...manager, openWindow, dispose,
    revalidate() { manager.revalidate(); system.revalidate(); },
    hasOpenTerminals: () => terminalWindows.size > 0 || system.hasActive(),
  };
}
