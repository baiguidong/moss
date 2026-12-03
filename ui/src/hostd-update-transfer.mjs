import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { createInterface } from 'node:readline';
import { fetchUpdateResource } from './update-release-service.mjs';

export async function transferUpdate(socketPath, { asset, destination, baseFile, oldMap, newMap, fetchImpl, signal, touch,
  onProgress, onVerifying }) {
  const part = path.join(path.dirname(destination), randomUUID() + '.part');
  const connection = new AbortController();
  const combined = signal ? AbortSignal.any([signal, connection.signal]) : connection.signal;
  const req = http.request({ socketPath, path: '/v1/updates/transfer', method: 'POST', agent: false,
    headers: { 'Content-Type': 'application/octet-stream' }, signal: combined });
  const write = chunk => new Promise((resolve, reject) => req.write(chunk, error => error ? reject(error) : resolve()));
  let response;
  req.on('error', error => { connection.abort(error); response?.destroy(error); });
  let downloadUrl = asset.url;
  let total, transferred = 0, lastProgress = 0;
  const started = Date.now();
  function progress() {
    onProgress?.({ transferred, total, percent: total ? 100 * transferred / total : 100,
      bytesPerSecond: transferred / Math.max(1, (Date.now() - started) / 1000) });
  }
  try {
    const received = once(req, 'response');
    req.write(JSON.stringify({ part, base: baseFile, size: asset.size, sha512: asset.sha512,
      oldMapBytes: oldMap?.length || 0, newMapBytes: newMap?.length || 0 }) + '\n');
    if (oldMap) req.write(oldMap);
    if (newMap) req.write(newMap);
    [response] = await received;
    if (response.statusCode !== 200) throw new Error(`hostd 更新包请求失败（HTTP ${response.statusCode}）`);
    for await (const line of createInterface({ input: response, crlfDelay: Infinity })) {
      combined.throwIfAborted();
      const event = JSON.parse(line);
      touch?.();
      if (event.error) throw new Error(event.error);
      if (event.copying) continue;
      if (Object.hasOwn(event, 'total')) {
        total = event.total;
        if (baseFile) progress();
        continue;
      }
      if (typeof event.complete === 'boolean') {
        if (event.complete) await fs.rename(part, destination);
        return event.complete;
      }
      const { start, end } = event;
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start || end > asset.size) {
        throw new Error('hostd 返回无效的更新包范围。');
      }
      const range = baseFile ? `bytes=${start}-${end - 1}` : undefined;
      const resource = await fetchUpdateResource(downloadUrl, { fetchImpl, signal: combined, range, onUrl: url => { downloadUrl = url; } });
      if (range && (resource.status !== 206 || resource.headers.get('content-range') !== `bytes ${start}-${end - 1}/${asset.size}`)) {
        await resource.body?.cancel();
        throw new Error('下载服务器未返回指定的数据范围。');
      }
      const length = resource.headers.get('content-length');
      if (!range && length && Number(length) !== asset.size) {
        await resource.body?.cancel();
        throw new Error('服务器返回的安装包大小不匹配。');
      }
      if (!resource.body) throw new Error('下载内容为空。');
      let position = start;
      const reader = resource.body.getReader();
      const abortRead = () => { void reader.cancel().catch(() => {}); };
      combined.addEventListener('abort', abortRead, { once: true });
      try {
        while (true) {
          combined.throwIfAborted();
          const { done, value } = await reader.read();
          if (done) break;
          position += value.length;
          if (position > end) throw new Error('更新分块超出预期大小。');
          await write(value);
          transferred += value.length;
          touch?.();
          if (transferred === total || Date.now() - lastProgress >= 250) {
            progress();
            lastProgress = Date.now();
          }
        }
      } finally {
        combined.removeEventListener('abort', abortRead);
        await reader.cancel().catch(() => {});
        reader.releaseLock();
      }
      combined.throwIfAborted();
      if (position !== end) throw new Error('更新分块不完整。');
      if (!baseFile) onVerifying?.();
    }
    throw new Error('hostd 更新包请求已中断。');
  } finally {
    req.destroy();
    response?.destroy();
    // Windows may hold the file briefly while hostd observes socket cancellation.
    for (let attempt = 0; ; attempt++) {
      try { await fs.unlink(part); break; }
      catch (error) {
        if (error.code === 'ENOENT') break;
        if (attempt >= 10 || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error;
        await delay(50);
      }
    }
  }
}
