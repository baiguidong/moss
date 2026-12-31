// Materialized outside app.asar for managed Node. Keep this file standalone.
import fs from 'node:fs';
import net from 'node:net';
import { execFile, spawn } from 'node:child_process';
import path from 'node:path';
import { createInterface } from 'node:readline';

let child;
let socket;
let finished = false;

function disconnected(signal) {
  if (finished) return;
  finished = true;
  if (signal === 'SIGHUP' || signal === 'SIGTERM') {
    // Flush a close notification before tearing down the control channel.
    if (socket?.writable) socket.end(JSON.stringify({ event: 'window-closed', signal }) + '\n');
  } else {
    process.exitCode = 1;
    console.error('\nMoss 终端连接已关闭，请从 Moss 重新打开终端。');
    socket?.destroy();
  }
  if (child?.pid && child.exitCode === null && child.signalCode === null) {
    if (process.platform === 'win32') {
      const taskkill = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe');
      execFile(taskkill, ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, timeout: 3000 }, error => {
        if (error && child.exitCode === null && child.signalCode === null) child.kill();
      });
      return;
    }
    child.kill('SIGTERM');
    const timer = setTimeout(() => child.kill('SIGKILL'), 3000);
    timer.unref();
    child.once('exit', () => clearTimeout(timer));
  }
}

function report(event) {
  if (!finished && socket.writable) socket.write(JSON.stringify(event) + '\n');
}

function start({ shell, args, cwd, env, terminalId }) {
  // Keep the real terminal's capabilities, not the Electron process's TTY.
  for (const key of ['TERM', 'COLORTERM', 'TERM_PROGRAM', 'TERM_PROGRAM_VERSION', 'WT_SESSION', 'TERM_SESSION_ID']) {
    if (process.env[key]) env[key] = process.env[key];
  }
  child = spawn(shell, args, { cwd, env, stdio: 'inherit' });
  child.once('spawn', () => report({ event: 'started' }));
  child.once('error', () => {
    report({ event: 'failed' });
    disconnected();
  });
  child.once('exit', (code, signal) => {
    if (finished) return;
    report({ event: 'exit', code, signal });
    finished = true;
    process.exitCode = code ?? 1;
    if (code !== 0) console.error('\nMoss 终端 ' + terminalId + ' 已退出（' + (signal || code) + '）。');
    socket.end();
  });
}

try {
  const { endpoint, nonce } = JSON.parse(fs.readFileSync(new URL('./handshake.json', import.meta.url), 'utf8'));
  socket = net.createConnection(endpoint);
  socket.once('connect', () => report({ nonce }));
  socket.on('error', disconnected);
  socket.once('close', disconnected);
  const reader = createInterface({ input: socket });
  reader.once('line', line => {
    if (finished) return;
    try { start(JSON.parse(line)); } catch { disconnected(); }
  });
  // Interactive interrupts already reach the foreground process through the terminal.
  process.on('SIGINT', () => {});
  process.on('SIGTERM', () => disconnected('SIGTERM'));
  process.on('SIGHUP', () => disconnected('SIGHUP'));
} catch {
  disconnected();
}
