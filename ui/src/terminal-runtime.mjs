import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { startTerminalConnection } from './apps/app-terminal.mjs';
import { prepareTerminalShell } from './terminal-shell.mjs';

export function createTerminalTrace(host, report = () => {}) {
  const terminalId = randomUUID();
  const events = [];
  let firstFailure;
  let cliExit;
  function record(event, { code, signal, requestId } = {}, failure = false) {
    const item = { time: new Date().toISOString(), event };
    if (Number.isInteger(code)) item.code = code;
    if (Number.isInteger(signal) || /^SIG[A-Z0-9]{1,12}$/.test(signal || '')) item.signal = signal;
    if (/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(requestId || '')) item.requestId = requestId;
    if (failure) firstFailure ??= item;
    if (event === 'cli-exit') cliExit = item;
    events.push(item);
    if (events.length > 48) events.shift();
    report({ terminalId, host, ...item });
  }
  return { terminalId, record, snapshot: () => ({ terminalId, host, firstFailure, cliExit, events: [...events] }) };
}

export async function prepareTerminalRuntime(launch, onModelEvent, trace) {
  const connections = new Map();
  let prepared;
  let observerDir;
  let args = launch.args;
  const cleanup = () => {
    for (const connection of connections.values()) connection.close();
    connections.clear();
    prepared?.cleanup?.();
    prepared = null;
    if (observerDir) {
      try { fs.rmSync(observerDir, { recursive: true, force: true, maxRetries: 2 }); }
      catch { trace.record('observer-cleanup-failed'); }
      observerDir = null;
    }
  };
  const revalidate = () => {
    for (const [extension, connection] of connections) {
      try { extension.validate?.(); }
      catch (error) {
        // A shell can expose several optional Apps. Revoke just the affected
        // endpoint unless the terminal itself runs that App.
        if (launch.action === extension.command) throw error;
        connections.delete(extension);
        connection.close();
      }
    }
  };
  try {
    launch.verify?.();
    for (const extension of launch.extensions || []) {
      extension.validate?.();
      let onCliEvent;
      if (trace && ['codex', 'opencode'].includes(launch.action) && extension.command === launch.action
          && extension.launcher && launch.args?.[0] === extension.launcher && launch.shell === launch.env.MOSS_NODE_PATH) {
        try {
          // Managed Node cannot load a module directly from Electron's app.asar.
          const base = process.platform === 'win32' ? process.env.LOCALAPPDATA || os.homedir() : os.tmpdir();
          observerDir = fs.mkdtempSync(path.join(base, 'moss-cli-'));
          const file = path.join(observerDir, 'observe.mjs');
          fs.writeFileSync(file, fs.readFileSync(new URL('./terminal-cli-observer.mjs', import.meta.url)), { mode: 0o600 });
          const url = pathToFileURL(file);
          url.searchParams.set('command', launch.action);
          args = ['--import', url.href, ...launch.args];
          onCliEvent = (event, details) => trace.record(event, details,
            event === 'cli-spawn-failed' || (event === 'cli-exit' && details.code !== 0));
        } catch { trace.record('observer-unavailable'); }
      }
      connections.set(extension, await startTerminalConnection(extension,
        (event, details) => onModelEvent?.(event, details, extension.modelProxy === true), onCliEvent));
    }
    const env = Object.assign({}, launch.env, ...Array.from(connections.values(), item => item.env));
    prepared = prepareTerminalShell({ ...launch, env, args });
    return { ...prepared, cleanup, revalidate };
  } catch (error) {
    cleanup();
    throw error;
  }
}

export function validateTerminalApps(launch) {
  for (const extension of launch.extensions || []) extension.validate?.();
}
