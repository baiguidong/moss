import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { startTerminalConnection } from './app-terminal.mjs';

export function registerTerminalChat(ipc, resolveLaunch) {
  const turns = new Map();
  ipc.handle('app-ui:terminal-chat:stop', event => turns.get(event.sender)?.abort());
  ipc.handle('app-ui:terminal-chat:send', async (event, input) => {
    const owner = event.sender;
    if (typeof input?.message !== 'string' || !input.message.trim() || input.message.length > 128 * 1024
        || (input.sessionId != null && !/^[a-zA-Z0-9_-]{1,100}$/.test(input.sessionId))) throw new Error('消息或会话标识无效。');
    if (turns.has(owner)) throw new Error('请等待当前回复完成。');
    const controller = new AbortController();
    const stop = () => controller.abort();
    turns.set(owner, controller);
    owner.once('destroyed', stop);
    owner.once('did-start-navigation', stop);
    let connection;
    try {
      const launch = await resolveLaunch(event);
      const [extension] = launch.extensions;
      connection = await startTerminalConnection(extension);
      controller.signal.throwIfAborted();
      const script = path.join(path.dirname(extension.launcher), 'chat.mjs');
      const result = await new Promise((resolve, reject) => {
        const child = spawn(launch.shell, [script], { cwd: launch.cwd, env: { ...launch.env, ...connection.env },
          detached: process.platform !== 'win32', windowsHide: true, stdio: 'pipe' });
        function cancel() {
          if (!child.pid) return;
          if (process.platform === 'win32') execFile('taskkill.exe', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {});
          else { try { process.kill(-child.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') child.kill(); } }
        }
        let stdout = '', stderr = '', oversized = false;
        child.stdout.setEncoding('utf8').on('data', chunk => {
          if (oversized) return;
          stdout += chunk;
          if (stdout.length > 4 * 1024 * 1024) { oversized = true; cancel(); }
        });
        child.stderr.setEncoding('utf8').on('data', chunk => { stderr = (stderr + chunk).slice(-2000); });
        child.once('error', reject);
        child.once('close', code => {
          controller.signal.removeEventListener('abort', cancel);
          if (controller.signal.aborted) return reject(new Error('已停止回复。'));
          if (oversized) return reject(new Error('回复超过显示长度限制。'));
          if (code !== 0) return reject(new Error(stderr.trim() || '无法启动 App 对话。'));
          try { resolve(JSON.parse(stdout)); } catch { reject(new Error('App 返回了无效的对话消息。')); }
        });
        controller.signal.addEventListener('abort', cancel, { once: true });
        child.stdin.on('error', () => {});
        child.stdin.end(JSON.stringify({ message: input.message, sessionId: input.sessionId }));
      });
      return result;
    } finally {
      connection?.close();
      owner.removeListener('destroyed', stop);
      owner.removeListener('did-start-navigation', stop);
      turns.delete(owner);
    }
  });
}
