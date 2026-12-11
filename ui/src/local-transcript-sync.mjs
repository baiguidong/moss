import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';

export async function readTranscriptHistory(filePath, { isDisplayEntry, requireComplete = false }) {
  const history = [];
  function readLine(raw) {
    const line = raw.trim();
    if (!line) return true;
    let entry;
    try { entry = JSON.parse(line); } catch { return false; }
    if (isDisplayEntry(entry)) history.push(entry);
    return true;
  }

  // A single event can span multiple chunks (e.g. an attachment). Join its
  // fragments once, and release each complete batch of lines before reading on.
  const fragments = [];
  try {
    for await (const chunk of createReadStream(filePath, { encoding: 'utf8' })) {
      let start = 0;
      for (let end = chunk.indexOf('\n'); end !== -1; end = chunk.indexOf('\n', start)) {
        const line = chunk.slice(start, end);
        if (fragments.length) {
          fragments.push(line);
          readLine(fragments.join(''));
          fragments.length = 0;
        } else readLine(line);
        start = end + 1;
      }
      if (start < chunk.length) fragments.push(chunk.slice(start));
    }
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  if (fragments.length && !readLine(fragments.join('')) && requireComplete) return null;
  return history;
}

const fingerprint = (filePath, info) => `${filePath}:${info.ino}:${info.size}:${info.mtimeMs}:${info.ctimeMs}`;

// SQLite and renderer histories are caches. Poll only sessions opened in this
// desktop; read the JSONL again only when its file identity or contents change.
export function createLocalTranscriptSync({
  getPath, readHistory, applyHistory, invalidateRuntime,
  canSync = () => true, onError = () => {}, intervalMs = 1000,
}) {
  const entries = new Map();
  let timer = null;
  let disposed = false;

  function watch(record) {
    if (!entries.has(record)) entries.set(record, { fingerprint: null, pending: null, revision: 0 });
    if (!timer) {
      timer = setInterval(() => {
        for (const record of entries.keys()) void refresh(record).catch(error => onError(error, record));
      }, intervalMs);
      timer.unref?.();
    }
    return entries.get(record);
  }

  async function refresh(record, { duringPreparation = false } = {}) {
    if (disposed) return false;
    const filePath = getPath(record);
    if (!filePath || record.deleted) return false;
    const entry = watch(record);
    if (entry.pending) {
      const synced = await entry.pending;
      if (synced || !duringPreparation) return synced;
    }
    if (!canSync(record, duringPreparation)) return false;
    const revision = entry.revision;
    const isCurrent = () => entries.get(record) === entry && entry.revision === revision
      && !record.deleted && getPath(record) === filePath && canSync(record, duringPreparation);
    entry.pending = (async () => {
      let info;
      try { info = await stat(filePath); } catch (error) {
        if (error.code === 'ENOENT') return false;
        throw error;
      }
      if (!isCurrent()) return false;
      const nextFingerprint = fingerprint(filePath, info);
      if (entry.fingerprint === nextFingerprint) return true;
      const history = await readHistory(record);
      if (!Array.isArray(history) || !isCurrent()) return false;
      // A read can overlap an append, replacement or truncation. Retry on the
      // next poll instead of publishing a partial snapshot as authoritative.
      let afterRead;
      try { afterRead = await stat(filePath); } catch (error) {
        if (error.code === 'ENOENT') return false;
        throw error;
      }
      if (fingerprint(filePath, afterRead) !== nextFingerprint || !isCurrent()) return false;
      invalidateRuntime(record);
      applyHistory(record, history, { modifiedAt: info.mtimeMs });
      entry.fingerprint = nextFingerprint;
      return true;
    })();
    try { return await entry.pending; } finally { entry.pending = null; }
  }

  async function acknowledge(record) {
    if (disposed) return;
    const filePath = getPath(record);
    if (!filePath || record.deleted) return;
    const entry = watch(record);
    const revision = ++entry.revision;
    try {
      const info = await stat(filePath);
      if (entries.get(record) === entry && entry.revision === revision && getPath(record) === filePath) {
        entry.fingerprint = fingerprint(filePath, info);
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }

  function forget(record) {
    entries.delete(record);
    if (entries.size === 0 && timer) { clearInterval(timer); timer = null; }
  }

  function dispose() {
    disposed = true;
    entries.clear();
    if (timer) clearInterval(timer);
    timer = null;
  }

  return { refresh, acknowledge, forget, dispose };
}
