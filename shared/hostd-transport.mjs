import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const unavailable = error => [
  'ENOENT', 'ECONNREFUSED', 'ECONNRESET', 'EPIPE', 'EOF', 'service_stopping',
  'FailedToOpenSocket', 'ConnectionClosed', // Bun's Unix socket transport
].includes(error?.code);

export function getJson(socketPath, route, body, method = body ? 'PUT' : 'GET', owner, signal = AbortSignal.timeout(5000)) {
  return new Promise((resolve, reject) => {
    const request = http.request({ socketPath, path: route, method,
      headers: { ...(body && { 'Content-Type': 'application/json' }), ...(owner && { 'X-Moss-Owner': owner }) }, agent: false, signal }, response => {
      const chunks = [];
      let bytes = 0;
      response.on('error', reject);
      response.on('data', chunk => {
        bytes += chunk.length;
        if (bytes > 32 * 1024 * 1024) request.destroy(new Error('hostd 快照过大'));
        else chunks.push(chunk);
      });
      response.on('end', () => {
        try {
          if (response.statusCode === 204) return resolve();
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (response.statusCode < 200 || response.statusCode >= 300) throw Object.assign(new Error(body.message || body.code || 'hostd 请求失败'), { code: body.code });
          resolve(body);
        } catch (error) { reject(error); }
      });
    });
    request.on('error', reject);
    request.end(body ? JSON.stringify(body) : undefined);
  });
}

export function createHostdTransport({ home, executable, idle = undefined }) {
  const directory = path.join(home, 'hostd');
  let endpoint;
  let connecting;
  let switching = false;

  async function discover() {
    const info = await fs.lstat(directory);
    if (!info.isDirectory() || (process.platform !== 'win32' && (info.uid !== process.getuid() || (info.mode & 0o077)))) {
      throw new Error('hostd 运行目录权限无效');
    }
    const socket = await fs.readFile(path.join(directory, 'endpoint'), 'utf8');
    if (process.platform === 'win32' ? !/^\\\\\.\\pipe\\moss-hostd-[0-9a-f]{32}$/.test(socket) : !path.isAbsolute(socket)) {
      throw new Error('hostd 本地端点无效');
    }
    if (process.platform !== 'win32' && path.dirname(socket) !== directory) {
      const parent = await fs.lstat(path.dirname(socket));
      if (!parent.isDirectory() || parent.uid !== process.getuid() || (parent.mode & 0o077)) throw new Error('hostd socket 目录权限无效');
    }
    const health = await getJson(socket, '/v1/health');
    if (health.apiVersion !== 1) throw new Error(`hostd API 版本不兼容：Host 需要 v1，服务为 v${health.apiVersion}`);
    return socket;
  }

  async function connect() {
    try { return await discover(); } catch (error) { if (!unavailable(error)) throw error; }
    let failure;
    function startCandidate() {
      const child = spawn(executable, ['-home', home, ...(idle ? ['-idle', idle] : [])], {
        detached: true, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true,
      });
      child.unref();
      let diagnostic = '';
      child.stderr.on('data', chunk => { diagnostic = (diagnostic + chunk).slice(-2048); });
      child.stderr.unref();
      child.once('error', error => { failure = error; });
      child.once('exit', (code, signal) => {
        if (code !== 0) failure = new Error(diagnostic.trim() || `hostd 启动失败 (${code ?? signal})`);
      });
      return child;
    }
    let child = startCandidate();
    const deadline = Date.now() + 5000;
    let pause = 20;
    while (Date.now() < deadline) {
      if (failure) throw failure;
      try { return await discover(); } catch (error) { if (!unavailable(error)) throw error; }
      // A contender exits successfully when the retiring host still holds
      // the profile lock. Recheck discovery before starting its successor.
      if (child.exitCode === 0 && !switching) child = startCandidate();
      await delay(pause);
      pause = Math.min(200, pause * 2);
    }
    throw new Error('等待 hostd 启动超时');
  }

  async function request(route, body, method, owner, signal) {
    for (let attempt = 0; ; attempt++) {
      if (switching) throw new Error('正在切换桌面版本。');
      if (!endpoint) {
        connecting ??= connect().finally(() => { connecting = null; });
        endpoint = await connecting;
      }
      if (switching) throw new Error('正在切换桌面版本。');
      const current = endpoint;
      try { return await getJson(current, route, body, method, owner, signal); }
      catch (error) {
        if (!unavailable(error)) throw error;
        if (endpoint === current) endpoint = null;
        if (attempt) throw error;
        // An expiring instance can still own the lock until its last handler exits.
        if (error.code === 'service_stopping') await delay(100);
      }
    }
  }
  return {
    request,
    get endpoint() { return endpoint; },
    set endpoint(value) { endpoint = value; },
    get switching() { return switching; },
    set switching(value) { switching = value; },
    async shells(sessionId, operation, body, signal) {
      const health = await request('/v1/health');
      if (!health.capabilities?.includes('managedShells')) return null;
      return request('/v1/shells/' + operation, body, 'POST', sessionId, signal ?? AbortSignal.timeout(8500));
    },
  };
}
