import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';

const unavailable = error => ['ENOENT', 'ECONNREFUSED', 'ECONNRESET', 'EPIPE', 'EOF', 'service_stopping'].includes(error?.code);

function getJson(socketPath, route, body, method = body ? 'PUT' : 'GET', owner, signal = AbortSignal.timeout(5000)) {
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

async function stageWithInstaller(socketPath, query, extract) {
  const req = http.request({ socketPath, path: '/v1/updates/stage', method: 'POST', agent: false,
    headers: { 'Content-Type': 'application/x-ndjson' } });
  const controller = new AbortController();
  let response, extractionError;
  req.on('error', error => { controller.abort(error); response?.destroy(error); });
  try {
    const received = once(req, 'response');
    req.write(JSON.stringify(query) + '\n');
    [response] = await received;
    response.on('close', () => controller.abort());
    for await (const line of createInterface({ input: response, crlfDelay: Infinity })) {
      const message = JSON.parse(line);
      if (message.code) throw extractionError || Object.assign(new Error(message.message || message.code), { code: message.code });
      if (message.result) return message.result;
      if (!message.extractTo) throw new Error('hostd 返回无效的暂存请求。');
      try { await extract(message.extractTo, controller.signal); }
      catch (error) { extractionError = error; }
      req.end(JSON.stringify({ extracted: !extractionError }) + '\n');
    }
    throw extractionError || new Error('hostd 暂存请求已中断。');
  } finally {
    controller.abort();
    req.destroy();
    response?.destroy();
  }
}

export function createHostdClient({ home, executable, idle }) {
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
  const host = randomUUID();
  let pids = [];
  const register = () => request(`/v1/resources/targets/${host}`, { rootPid: process.pid, pids });
  return {
    async handoff(candidate) {
      const health = await request('/v1/health');
      if (!health.capabilities?.includes('updateHandoff')) return;
      const socket = endpoint;
      switching = true;
      try {
        // Do not auto-retry or reconnect the retiring binary after submitting.
        try {
          await getJson(socket, '/v1/updates/handoff', { instanceId: health.instanceId, executable,
            from: health.version, to: candidate.version, candidateId: candidate.id }, 'POST');
        } catch (error) {
          // Shutdown can close the response after the journal has been committed.
          const receipt = await fs.readFile(path.join(directory, 'update-handoff.json'), 'utf8')
            .then(JSON.parse).catch(() => null);
          if (receipt?.phase !== 'switching' || receipt.previousInstance !== health.instanceId
            || receipt.candidateId !== candidate.id || receipt.to !== candidate.version) throw error;
        }
        const deadline = Date.now() + 15_000;
        while (await fs.readFile(path.join(directory, 'endpoint'), 'utf8').catch(error => {
          if (error.code !== 'ENOENT') throw error;
        }) === socket) {
          if (Date.now() >= deadline) throw new Error('等待旧后台服务退出超时。');
          await delay(50);
        }
      } catch (error) {
        switching = false;
        throw error;
      } finally { endpoint = undefined; }
    },
    resumeAfterHandoff() { switching = false; },
    async ensureUpdateHost(version, acknowledge = false) {
      const deadline = Date.now() + 85_000;
      for (;;) {
        const health = await request('/v1/health');
        if (health.version === version && health.capabilities?.includes('updateHandoff')) {
          try {
            return await request(acknowledge ? '/v1/updates/ready' : '/v1/updates/identity',
              { instanceId: health.instanceId, executable, to: version }, 'POST');
          } catch (error) {
            if (!['instance_changed', 'update_binary_mismatch'].includes(error.code)) throw error;
          }
        }
        // Legacy hosts have no retirement API. Health probes do not renew the
        // lease. Let the old service finish work and release its process lock.
        if (Date.now() >= deadline) throw new Error('未能启动与新版桌面匹配的后台服务。');
        await delay(250);
      }
    },
    async stageUpdate(query, { prepared = false, extract } = {}) {
      const health = await request('/v1/health');
      if (!health.capabilities?.includes('updateStage')) return undefined;
      const route = prepared ? '/v1/updates/stage/prepared' : '/v1/updates/stage';
      try {
        if (!extract) return await getJson(endpoint, route, query, 'POST', undefined, new AbortController().signal);
        return await stageWithInstaller(endpoint, query, extract);
      } catch (error) {
        // Another desktop installation can already own this profile's daemon.
        if (error.code === 'stage_install_mismatch') return undefined;
        throw error;
      }
    },
    async verifyUpdate(filePath, asset, signal) {
      const health = await request('/v1/health');
      signal?.throwIfAborted();
      if (!health.capabilities?.includes('updateTransfer')) return undefined;
      return getJson(endpoint, '/v1/updates/verify', { path: filePath, size: asset.size, sha512: asset.sha512 },
        'POST', undefined, signal || new AbortController().signal);
    },
    async transferUpdate(options) {
      const health = await request('/v1/health');
      options.signal?.throwIfAborted();
      if (!health.capabilities?.includes('updateTransfer')) return undefined;
      const { transferUpdate } = await import('../hostd-update-transfer.mjs');
      return transferUpdate(endpoint, options);
    },
    marketNotices: (owner, operation, body, signal) =>
      request('/v1/apps/market-notices/' + operation, body, operation === 'state' ? 'GET' : 'POST', owner, signal),
    async waitForUpdateCheck(schedule, signal) {
      const health = await request('/v1/health');
      signal.throwIfAborted();
      if (!health.capabilities?.includes('updateSchedule')) return undefined;
      const result = await getJson(endpoint, '/v1/updates/schedule/next', schedule, 'POST', undefined, signal);
      if (!Number.isSafeInteger(result?.dueAt) || result.dueAt <= 0) throw new Error('hostd 返回无效的更新检查时间');
      return result.dueAt;
    },
    async discoverUpdate(operation, query, read) {
      const health = await request('/v1/health');
      if (!health.capabilities?.includes('updateDiscovery')) return undefined;
      const signal = AbortSignal.timeout(operation === 'withdrawn' ? 15_000 : 30_000);
      const req = http.request({ socketPath: endpoint, path: `/v1/updates/${operation}`, method: 'POST', agent: false,
        headers: { 'Content-Type': 'application/x-ndjson' }, signal });
      // Request errors can also arrive after the response headers (e.g. timeout).
      let response;
      req.on('error', error => response?.destroy(error));
      try {
        const received = once(req, 'response');
        req.write(JSON.stringify(query) + '\n');
        [response] = await received;
        if (response.statusCode !== 200) throw new Error(`hostd 更新请求失败（HTTP ${response.statusCode}）`);
        for await (const line of createInterface({ input: response, crlfDelay: Infinity })) {
          const message = JSON.parse(line);
          if (message.error) throw new Error(message.error);
          if (Object.hasOwn(message, 'result')) return message.result;
          let reply;
          try {
            reply = { body: await read(message.url, { api: message.api === true, signal }) };
          } catch (error) {
            reply = { status: error.status, error: error.message || String(error) };
          }
          req.write(JSON.stringify(reply) + '\n');
        }
        throw new Error('hostd 更新请求已中断。');
      } finally {
        req.end();
        response?.destroy();
        req.destroy();
      }
    },
    async stallFiles() {
      if (!(await request('/v1/health')).capabilities?.includes('stallRecords')) return null;
      return request('/v1/diagnostics/stalls');
    },
    async storeStall(id, entry) {
      if (!(await request('/v1/health')).capabilities?.includes('stallRecords')) return false;
      await request('/v1/diagnostics/stalls/' + id, entry, 'PUT');
      return true;
    },
    async exportStalls(summary, events) {
      if (!(await request('/v1/health')).capabilities?.includes('stallRecords')) return null;
      const req = http.request({ socketPath: endpoint, path: '/v1/diagnostics/stalls/export', method: 'POST',
        headers: { 'Content-Type': 'application/json' }, agent: false, signal: AbortSignal.timeout(30000) });
      const received = once(req, 'response');
      req.end(JSON.stringify({ summary, events }));
      const [res] = await received;
      const chunks = [];
      for await (const chunk of res) chunks.push(chunk);
      if (res.statusCode !== 200) throw new Error('hostd 诊断导出失败 (HTTP ' + res.statusCode + ')');
      return Buffer.concat(chunks);
    },
    async clearCaches() {
      if (!(await request('/v1/health')).capabilities?.includes('storageCacheRemoval')) return null;
      return getJson(endpoint, '/v1/storage/caches/clear', {}, 'POST', undefined, new AbortController().signal);
    },
    async storageUsage() {
      if (!(await request('/v1/health')).capabilities?.includes('storageUsage')) return null;
      return getJson(endpoint, '/v1/storage/usage', undefined, 'GET', undefined, new AbortController().signal);
    },
    async packageChecksums(root) {
      if (!(await request('/v1/health')).capabilities?.includes('appPackageChecksums')) return null;
      const values = await getJson(endpoint, '/v1/apps/packages/checksums', { root }, 'POST', undefined, new AbortController().signal);
      return Object.fromEntries(Object.entries(values).sort(([a], [b]) => a.localeCompare(b)));
    },
    async fingerprintSessions(ids, stamp, timeoutMs) {
      if (!(await request('/v1/health')).capabilities?.includes('sessionFiles')) return null;
      return getJson(endpoint, '/v1/storage/sessions/fingerprint', { ids, stamp, timeoutMs }, 'POST', undefined, new AbortController().signal);
    },
    async removeSessionFiles(sessionId, rootSessionId = sessionId) {
      if (!(await request('/v1/health')).capabilities?.includes('sessionFiles')) return false;
      // Core has already marked this incarnation deleted. Never replay a deletion after a lost response.
      return (await getJson(endpoint, '/v1/storage/sessions/remove', { sessionId, rootSessionId }, 'POST', undefined, new AbortController().signal)).removed;
    },
    async stageAppPackage(operation, spec) {
      if (!(await request('/v1/health')).capabilities?.includes('appPackageStage')) return false;
      const result = await getJson(endpoint, '/v1/apps/packages/stage/' + operation, spec, 'POST', undefined, new AbortController().signal);
      return result.staged;
    },
    async extractArchive(archive, destination, offline = false) {
      if (!(await request('/v1/health')).capabilities?.includes('appArchive')) return false;
      // Never replay extraction into a partially written staging tree.
      const result = await getJson(endpoint, '/v1/apps/packages/extract', { archive, destination, offline }, 'POST', undefined, new AbortController().signal);
      return result.extracted;
    },
    async appCatalogSnapshot(apps) {
      // Directory reads never wait for a daemon launch or reconnect.
      if (!endpoint || switching) return null;
      const socket = endpoint;
      const signal = AbortSignal.timeout(150);
      const health = await getJson(socket, '/v1/health', undefined, 'GET', undefined, signal);
      if (!health.capabilities?.includes('appCatalogSnapshot')) return null;
      return getJson(socket, '/v1/apps/catalog/snapshot', apps, 'POST', undefined, signal);
    },
    async commitInstallation(spec) {
      if (!(await request('/v1/health')).capabilities?.includes('appInstallation')) return null;
      // Retrying this exact ID can only replay the receipt or return a revision conflict.
      return request('/v1/apps/installation', spec, 'POST', undefined, new AbortController().signal);
    },
    async launchApp(spec) {
      if (!(await request('/v1/health')).capabilities?.includes('appProcessLaunch')) return null;
      const { launchHostdApp } = await import('./hostd-app-child.mjs');
      const socket = endpoint;
      const child = await launchHostdApp(socket, spec);
      if (child) child.waitForRestart = (retryAt, signal) =>
        getJson(socket, '/v1/apps/processes/restart/wait', { retryAt }, 'POST', undefined, signal);
      return child;
    },
    async appLease(operation, query) {
      if (operation === 'recover' && !(await request('/v1/health')).capabilities?.includes('appLeaseRecovery')) return null;
      if (operation === 'acquire' && !(await request('/v1/health')).capabilities?.includes('appProcessLeases')) return null;
      return request('/v1/apps/leases/' + operation, query, 'POST');
    },
    async inspectProcesses(queries) {
      if (!queries.length) return [];
      const health = await request('/v1/health');
      if (!health.capabilities?.includes('processInspection')) return null;
      const results = [];
      for (let i = 0; i < queries.length; i += 256) {
        const batch = queries.slice(i, i + 256);
        const rows = await request('/v1/processes/inspect', batch, 'POST');
        if (!Array.isArray(rows) || rows.length !== batch.length || rows.some((row, index) =>
          row?.pid !== batch[index].pid || !['alive', 'missing', 'unavailable'].includes(row.state) ||
          (row.state === 'alive' && (typeof row.started !== 'string' || !row.started.length)) || typeof row.markerMatches !== 'boolean')) {
          throw new Error('hostd 返回无效的进程核验结果');
        }
        results.push(...rows);
      }
      return results;
    },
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
