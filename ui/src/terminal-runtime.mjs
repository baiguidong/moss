import { randomUUID } from 'node:crypto';
import { startTerminalConnection } from './apps/app-terminal.mjs';
import { prepareTerminalShell } from './terminal-shell.mjs';

export function createTerminalTrace(host, report = () => {}) {
  const terminalId = randomUUID();
  const events = [];
  let firstFailure;
  function record(event, { code, signal, requestId } = {}, failure = false) {
    const item = { time: new Date().toISOString(), event };
    if (Number.isInteger(code)) item.code = code;
    if (Number.isInteger(signal) || /^SIG[A-Z0-9]{1,12}$/.test(signal || '')) item.signal = signal;
    if (/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(requestId || '')) item.requestId = requestId;
    if (failure) firstFailure ??= item;
    events.push(item);
    if (events.length > 48) events.shift();
    report({ terminalId, host, ...item });
  }
  return { terminalId, record, snapshot: () => ({ terminalId, host, firstFailure, events: [...events] }) };
}

export async function prepareTerminalRuntime(launch, onModelEvent) {
  const connections = new Map();
  let prepared;
  const cleanup = () => {
    for (const connection of connections.values()) connection.close();
    connections.clear();
    prepared?.cleanup?.();
    prepared = null;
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
      connections.set(extension, await startTerminalConnection(extension, onModelEvent));
    }
    const env = Object.assign({}, launch.env, ...Array.from(connections.values(), item => item.env));
    prepared = prepareTerminalShell({ ...launch, env });
    return { ...prepared, cleanup, revalidate };
  } catch (error) {
    cleanup();
    throw error;
  }
}

export function validateTerminalApps(launch) {
  for (const extension of launch.extensions || []) extension.validate?.();
}
