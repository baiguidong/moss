import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';

const unavailable = error => ['ENOENT', 'ECONNREFUSED', 'ECONNRESET', 'EPIPE', 'service_stopping'].includes(error?.code);

function getJson(socketPath, route, body, method = body ? 'PUT' : 'GET', owner) {
  return new Promise((resolve, reject) => {
    const request = http.request({ socketPath, path: route, method,
      headers: { ...(body && { 'Content-Type': 'application/json' }), ...(owner && { 'X-Moss-Owner': owner }) }, agent: false, signal: AbortSignal.timeout(5000) }, response => {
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

export function createHostdClient({ home, executable, idle }) {
  const directory = path.join(home, 'hostd');
  let endpoint;
  let connecting;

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
    const child = spawn(executable, ['-home', home, ...(idle ? ['-idle', idle] : [])], {
      detached: true, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true,
    });
    child.unref();
    let failure;
    let diagnostic = '';
    child.stderr.on('data', chunk => { diagnostic = (diagnostic + chunk).slice(-2048); });
    child.stderr.unref();
    child.once('error', error => { failure = error; });
    child.once('exit', (code, signal) => {
      if (code !== 0) failure = new Error(diagnostic.trim() || `hostd 启动失败 (${code ?? signal})`);
    });
    const deadline = Date.now() + 5000;
    let pause = 20;
    while (Date.now() < deadline) {
      if (failure) throw failure;
      try { return await discover(); } catch (error) { if (!unavailable(error)) throw error; }
      await delay(pause);
      pause = Math.min(200, pause * 2);
    }
    throw new Error('等待 hostd 启动超时');
  }

  async function request(route, body, method, owner) {
    for (let attempt = 0; ; attempt++) {
      if (!endpoint) {
        connecting ??= connect().finally(() => { connecting = null; });
        endpoint = await connecting;
      }
      const current = endpoint;
      try { return await getJson(current, route, body, method, owner); }
      catch (error) {
        if (!unavailable(error)) throw error;
        if (endpoint === current) endpoint = null;
        if (attempt) throw error;
        // An expiring instance can still own the lock until its last handler exits.
        if (error.code === 'service_stopping') await delay(100);
      }
    }
  }
  const host = randomUUID();
  let pids = [];
  const register = () => request(`/v1/resources/targets/${host}`, { rootPid: process.pid, pids });
  return {
    async track(targets) { pids = targets; await register(); },
    async snapshot(since) {
      const route = `/v1/resources/snapshot?host=${host}` + (since === undefined ? '' : `&since=${since}`);
      const deadline = Date.now() + 5000;
      while (true) {
        try { return await request(route); } catch (error) {
          if (Date.now() >= deadline) throw error;
          if (error.code === 'unknown_host') await register();
          else if (error.code !== 'sample_unavailable') throw error;
          await delay(100);
        }
      }
    },
    async heartbeat(enabled, since) {
      // Resource registration owns discovery and restart. A diagnostic tick
      // (including shutdown) should only use an already connected collector.
      if (!endpoint) return [];
      return getJson(endpoint, `/v1/resources/heartbeat/${host}`, { enabled, since });
    },
    jobs: owner => request('/v1/jobs', undefined, 'GET', owner),
    job: (owner, id) => request(`/v1/jobs/${id}`, undefined, 'GET', owner),
    submit: (owner, spec) => request('/v1/jobs', spec, 'POST', owner),
    cancel: (owner, id) => request(`/v1/jobs/${id}/cancel`, undefined, 'POST', owner),
    release: (owner, id) => request(`/v1/jobs/${id}`, undefined, 'DELETE', owner),
    async events(owner, signal, onStatus) {
      await request('/v1/health');
      const response = await new Promise((resolve, reject) => {
        const req = http.get({ socketPath: endpoint, path: '/v1/events', agent: false, signal,
          headers: { 'X-Moss-Owner': owner } }, resolve);
        req.once('error', reject);
        req.setTimeout(35_000, () => req.destroy(new Error('hostd 事件流超时')));
      });
      try {
        if (response.statusCode !== 200) throw new Error('hostd 事件订阅失败');
        for await (const line of createInterface({ input: response, crlfDelay: Infinity })) {
          if (line.startsWith('data: ')) onStatus(JSON.parse(line.slice(6)));
        }
      } finally { response.destroy(); }
    },
    health: () => request('/v1/health'),
  };
}


export function desktopHostdClient(app, home) {
  const directory = app.isPackaged ? path.join(process.resourcesPath, 'hostd') : fileURLToPath(new URL('../../dist/hostd/', import.meta.url));
  return createHostdClient({ home, executable: path.join(directory, process.platform === 'win32' ? 'moss-hostd.exe' : 'moss-hostd') });
}
