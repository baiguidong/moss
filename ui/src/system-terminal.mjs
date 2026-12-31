import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { systemTerminalCommands, terminalScript } from './system-terminal-command.mjs';
import { createTerminalTrace, prepareTerminalRuntime, validateTerminalApps } from './terminal-runtime.mjs';

function stageHelper(launch) {
  const windows = process.platform === 'win32';
  const parent = windows ? process.env.LOCALAPPDATA || os.homedir() : '/tmp';
  const root = fs.mkdtempSync(path.join(parent, 'moss-terminal-'));
  const cleanup = () => fs.rmSync(root, { recursive: true, force: true, maxRetries: 2 });
  try {
    const nonce = randomBytes(32).toString('hex');
    const endpoint = windows ? '\\\\.\\pipe\\moss-terminal-' + randomBytes(20).toString('hex') : path.join(root, 'control.sock');
    const node = launch.env.MOSS_NODE_PATH;
    const helper = path.join(root, 'helper.mjs');
    const script = path.join(root, 'Moss.command');
    fs.writeFileSync(helper, fs.readFileSync(new URL('./system-terminal-helper.mjs', import.meta.url)), { mode: 0o600 });
    fs.writeFileSync(path.join(root, 'handshake.json'), JSON.stringify({ endpoint, nonce }), { mode: 0o600 });
    if (process.platform === 'darwin') fs.writeFileSync(script, terminalScript(node, helper), { mode: 0o700 });
    return { endpoint, nonce, node, helper, script, host: launch.terminalHost, cleanup };
  } catch (error) {
    cleanup();
    throw error;
  }
}

function invoke({ file, args, windowsHide }) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    !/^(?:NODE_OPTIONS$|NODE_PATH$|ELECTRON_|MOSS_|OPENAI_|ANTHROPIC_|CLAUDE_|CODEX_|OPENCODE_)/i.test(key)));
  const processHandle = spawn(file, args, { env, stdio: 'ignore', windowsHide });
  processHandle.unref();
  return processHandle;
}

function unavailable(message, canFallback = true) {
  return Object.assign(new Error(message), { canFallback });
}

function isShellClose(action, { code, signal }) {
  if (!['terminal', 'new', 'resume'].includes(action)) return false;
  // A shell may report 128 + signal, or Windows STATUS_CONTROL_C_EXIT.
  return ['SIGHUP', 'SIGINT', 'SIGTERM'].includes(signal)
    || [129, 130, 143, 0xc000013a, -1073741510].includes(code);
}

export function createSystemTerminals({
  commands = systemTerminalCommands, open = invoke, timeoutMs, retryDelayMs = 5000, report, onFailure,
} = {}) {
  const active = new Set();
  let disposed = false;
  async function launchInWindow(launch, entry) {
    const { trace } = entry;
    let stage;
    let runtime;
    let server;
    let channel;
    let timer;
    let retryTimer;
    let started = false;
    let done = false;
    const sockets = new Set();
    const releaseStage = () => {
      clearTimeout(retryTimer);
      server?.close();
      server = null;
      for (const socket of sockets) if (socket !== channel) socket.destroy();
      try { stage?.cleanup(); } catch { trace.record('helper-cleanup-failed', {}, true); }
      stage = null;
    };
    const { promise, resolve, reject } = Promise.withResolvers();
    const finish = (reason, error, details = {}) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      active.delete(entry);
      trace.record(reason, details, Boolean(error));
      channel?.destroy();
      releaseStage();
      runtime?.cleanup();
      if (!started && reason === 'window-closed') resolve({ ok: false });
      else if (!started) reject(error || new Error('终端启动已取消。'));
      else if (error && !disposed) entry.onFailure?.(trace.snapshot(), error.message, reason);
    };
    entry.stop = (reason = 'host-quit') => finish(reason, reason === 'permission-revoked'
      ? new Error('App 授权已变更，终端已停止。') : undefined);
    const lost = () => finish('helper-disconnected', unavailable('终端连接已中断，请检查原窗口后重新打开。', false));
    const receive = (socket, message) => {
      if (!channel) {
        if (!stage || message?.nonce !== stage.nonce) return socket.destroy();
        channel = socket;
        releaseStage();
        try {
          launch.verify?.();
          validateTerminalApps(launch);
        } catch (error) {
          return finish('permission-revoked', error);
        }
        trace.record('helper-connected');
        const { shell, args, cwd, env } = runtime;
        socket.write(JSON.stringify({ shell, args, cwd, env, terminalId: trace.terminalId }) + '\n');
      } else if (socket === channel) {
        if (message.event === 'window-closed') {
          finish('window-closed', null, message);
        } else if (message.event === 'started' && !started) {
          started = true;
          clearTimeout(timer);
          trace.record('process-started');
          resolve({ ok: true, terminalId: trace.terminalId });
        } else if (message.event === 'failed' && !started) {
          finish('spawn-failed', unavailable('系统终端无法启动指定程序。'));
        } else if (message.event === 'exit' && started) {
          const error = message.code === 0 || isShellClose(launch.action, message) ? null : new Error('终端进程异常退出。');
          finish('process-exit', error, message);
        } else lost();
      }
    };
    function connect(socket) {
      if (done || channel || sockets.size >= 8) return socket.destroy();
      sockets.add(socket);
      socket.setEncoding('utf8');
      let buffer = '';
      socket.on('data', chunk => {
        buffer += chunk;
        if (buffer.length > 1024) return socket.destroy();
        while (!done && buffer.includes('\n')) {
          const index = buffer.indexOf('\n');
          const line = buffer.slice(0, index);
          buffer = buffer.slice(index + 1);
          let message;
          try { message = JSON.parse(line); } catch { return socket.destroy(); }
          if (!message || typeof message !== 'object') return socket.destroy();
          receive(socket, message);
        }
      });
      socket.on('error', () => socket.destroy());
      socket.once('close', hadError => {
        sockets.delete(socket);
        if (socket !== channel || done) return;
        // Windows can close the whole console before the helper can send its final event.
        if (process.platform === 'win32' && started && !hadError && !buffer
            && ['terminal', 'new', 'resume'].includes(launch.action)) finish('helper-disconnected');
        else lost();
      });
    }
    function tryCommand(remaining) {
      if (done || channel) return;
      const command = remaining.shift();
      if (!command) return finish('terminal-unavailable', unavailable('未找到可用的系统终端或启动失败。'));
      let opener;
      try { opener = open(command); } catch { return tryCommand(remaining); }
      let retried = false;
      const retry = () => {
        if (retried || done || channel) return;
        retried = true;
        clearTimeout(retryTimer);
        tryCommand(remaining);
      };
      opener.once('error', retry);
      // open, wt and other clients can return well before their window closes.
      opener.once('exit', code => { if (code !== 0) retry(); });
      // A rapidly closing Windows Terminal can lose a new-window request.
      // Retry the opener once, sharing the original single-use handshake.
      // The first authenticated helper closes the listener before delivery.
      if (command.retryHandshake) {
        retryTimer = setTimeout(() => {
          if (retried || done || channel) return;
          trace.record('window-retry');
          remaining.unshift({ ...command, retryHandshake: false });
          retry();
        }, retryDelayMs);
      }
    }
    const setup = async () => {
      const prepared = await prepareTerminalRuntime(launch, (event, details) =>
        trace.record(event, details, !done && event !== 'model-completed'), trace);
      if (done) return prepared.cleanup();
      runtime = prepared;
      entry.revalidate = prepared.revalidate;
      let remaining;
      try {
        stage = stageHelper(launch);
        const { node, helper, script, host } = stage;
        remaining = commands({ node, helper, script, host });
      } catch {
        return finish('setup-failed', unavailable('无法准备系统终端启动文件。'));
      }
      // iTerm2 may ask the user to approve opening the .command file.
      const iterm = launch.terminalHost === 'iterm2' && process.platform === 'darwin';
      timer = setTimeout(() => finish('handshake-timeout', channel
        ? unavailable('未收到启动结果，请检查系统终端。', false)
        : unavailable(iterm ? 'iTerm2 连接超时。请取消过期的运行确认，重新打开时留意 iTerm2 提示。'
          : '系统终端未在限定时间内连接。')), timeoutMs ?? (iterm ? 60000 : 15000));
      server = net.createServer(connect);
      server.on('error', () => finish('channel-error', unavailable('无法创建终端本地连接。', !channel)));
      server.listen(stage.endpoint, () => tryCommand(remaining));
    };
    setup().catch(error => finish('setup-failed', error));
    return promise;
  }
  return {
    open(launch, failureHandler = onFailure) {
      if (disposed) throw new Error('Moss 正在退出。');
      const entry = { trace: createTerminalTrace('system', report), onFailure: failureHandler };
      active.add(entry);
      entry.trace.record('open');
      return launchInWindow(launch, entry);
    },
    hasActive: () => active.size > 0,
    revalidate() {
      for (const entry of active) {
        try { entry.revalidate?.(); } catch { entry.stop('permission-revoked'); }
      }
    },
    dispose() {
      disposed = true;
      for (const entry of active) entry.stop();
    },
  };
}
