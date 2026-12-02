import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const digest = value => createHash('sha256').update(value).digest('hex');
const finished = job => ['succeeded', 'failed', 'canceled'].includes(job.state);
const reasons = {
  interrupted: '下载服务已重启，请重新下载。',
  size_mismatch: '安装包大小与预期不符。',
  digest_mismatch: '安装包 SHA-256 校验失败。',
  download_failed: '下载失败，请检查网络后重试。',
  storage_error: '无法保存安装包，请检查磁盘空间。',
};

export function createMarketplaceDownloads({ home, client, getOwner, catalog }) {
  const streams = new Map();
  const observations = new Set();
  const ownerId = () => digest(getOwner());
  const tagFor = (appId, version, artifact) => digest(JSON.stringify([catalog, appId, version, artifact.downloadUrl, artifact.size, artifact.sha256]));
  const intentDir = owner => path.join(home, 'app-market', 'downloads', owner);

  // One stream per owner. The server sends current snapshots on subscription,
  // including terminal states missed while disconnected.
  function wait(owner, job, report) {
    if (finished(job)) return Promise.resolve(job);
    let stream = streams.get(owner);
    if (!stream || stream.controller.signal.aborted) {
      stream = { watchers: new Set(), controller: new AbortController() };
      streams.set(owner, stream);
      void pump(owner, stream);
    }
    return new Promise((resolve, reject) => {
      const watcher = { id: job.jobId, revision: -1, report, resolve, reject };
      stream.watchers.add(watcher);
      // A second watcher can join an already-connected stream after its event.
      void client.job(owner, job.jobId).then(status => deliver(stream, watcher, status), error => {
        stream.watchers.delete(watcher);
        reject(error);
        if (!stream.watchers.size) stream.controller.abort();
      });
    });
  }
  function deliver(stream, watcher, job) {
    if (!stream.watchers.has(watcher) || job.jobId !== watcher.id || job.revision <= watcher.revision) return;
    watcher.revision = job.revision;
    watcher.report(job);
    if (finished(job)) {
      stream.watchers.delete(watcher);
      watcher.resolve(job);
      if (!stream.watchers.size) stream.controller.abort();
    }
  }
  async function pump(owner, stream) {
    const { signal } = stream.controller;
    let backoff = 100;
    while (!signal.aborted) {
      try {
        await client.events(owner, signal, job => {
          backoff = 100;
          for (const watcher of stream.watchers) deliver(stream, watcher, job);
        });
      } catch { /* Reconcile by ID before resubscribing. */ }
      if (signal.aborted) break;
      await delay(backoff);
      backoff = Math.min(3000, backoff * 2);
      for (const watcher of [...stream.watchers]) {
        try { deliver(stream, watcher, await client.job(owner, watcher.id)); }
        catch (error) {
          if (error.code === 'unknown_job') { stream.watchers.delete(watcher); watcher.reject(error); }
        }
      }
      if (!stream.watchers.size) stream.controller.abort();
    }
    if (streams.get(owner) === stream) streams.delete(owner);
  }

  async function latest(owner) {
    const jobs = new Map();
    for (const job of await client.jobs(owner)) {
      if (!jobs.has(job.tag) || jobs.get(job.tag).createdAt < job.createdAt) jobs.set(job.tag, job);
    }
    return jobs;
  }
  async function available() {
    return (await client.health()).capabilities?.includes('downloadJobs');
  }
  return {
    async statuses() {
      const owner = ownerId();
      const directory = intentDir(owner);
      let files;
      try { files = await fs.readdir(directory); } catch (error) { if (error.code === 'ENOENT') return new Map(); throw error; }
      const intents = files.filter(name => /^[a-f0-9]{64}\.json$/.test(name));
      if (!intents.length || !await available()) return new Map();
      const jobs = await latest(owner);
      const result = new Map();
      for (const name of intents) {
        const tag = name.slice(0, -5);
        if (jobs.has(tag)) result.set(tag, jobs.get(tag));
        else {
          // A concurrent submission may still be between recording intent and POST.
          const file = path.join(directory, name);
          const stat = await fs.stat(file).catch(() => null);
          if (stat && Date.now() - stat.mtimeMs > 48 * 3600_000) await fs.rm(file, { force: true });
        }
      }
      return result;
    },
    tagFor,
    observe(job, callback) {
      const owner = ownerId();
      if (finished(job) || observations.has(job.jobId)) return;
      observations.add(job.jobId);
      const report = status => { if (ownerId() === owner) callback(status); };
      void wait(owner, job, report).catch(() => {}).finally(() => observations.delete(job.jobId));
    },
    async cancel(id) { return client.cancel(ownerId(), id); },
    async acquire({ appId, version, artifact, destination, onStatus }) {
      const owner = ownerId();
      if (!await available()) return null;
      const tag = tagFor(appId, version, artifact);
      const previous = (await latest(owner)).get(tag);
      const retry = previous && ['failed', 'canceled'].includes(previous.state);
      const key = retry ? digest(tag + previous.jobId) : tag;
      const directory = intentDir(owner);
      const intent = path.join(directory, tag + '.json');
      await fs.mkdir(directory, { recursive: true, mode: 0o700 });
      if (!previous || retry) {
        const temp = intent + '.' + randomUUID();
        await fs.writeFile(temp, JSON.stringify({ catalog, appId, version, tag, requestKey: key }), { mode: 0o600 });
        await fs.rename(temp, intent);
      }
      const job = previous && !retry ? previous : await client.submit(owner, {
        kind: 'download', requestKey: key, tag, url: artifact.downloadUrl, size: artifact.size, sha256: artifact.sha256,
      });
      if (retry) await client.release(owner, previous.jobId).catch(error => {
        if (error.code !== 'unknown_job') throw error;
      });
      const result = await wait(owner, job, status => {
        if (ownerId() === owner) onStatus(status);
      });
      if (owner !== ownerId()) throw new Error('当前账户已变化，请重新打开应用市场。');
      if (result.state === 'canceled') throw Object.assign(new Error('下载已取消'), { code: 'MOSS_APP_MARKET_INSTALL_CANCELED' });
      if (result.state !== 'succeeded') throw new Error(reasons[result.errorCode] || '安装包下载失败。');
      if (!/^[a-f0-9]{64}$/.test(result.jobId) || result.artifact !== result.jobId + '.data') throw new Error('无效的下载产物。');
      // Give this install its own file before validation, including across volumes.
      await fs.copyFile(path.join(home, 'hostd', 'jobs', result.artifact), destination);
      return async () => {
        await client.release(owner, result.jobId);
        await fs.rm(intent, { force: true });
      };
    },
  };
}
