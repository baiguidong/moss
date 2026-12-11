import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import os from 'node:os';
import { MOSS_METHODS } from '../client/methods.mjs';

const methods = new Set([...MOSS_METHODS, 'package.verify', 'workspace.scan', 'transcript.read', 'session.restore']);
const kinds = { host: 'Host 主线程延迟', renderer: '页面长任务', request: '慢请求' };
const namePattern = /^\d{13}-[a-f0-9-]{36}\.json$/;
const numeric = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const threshold = 100;
const limit = 100;
function cleanRecord(raw) {
  if (!raw || typeof raw.kind !== 'string' || !Object.hasOwn(kinds, raw.kind) || !numeric(raw.at) || raw.at > 8.64e15 || !numeric(raw.durationMs)) return null;
  return {
    kind: raw.kind, at: raw.at, durationMs: raw.durationMs,
    version: typeof raw.version === 'string' && /^[\da-z.+-]{1,40}$/i.test(raw.version) ? raw.version : 'unknown',
    platform: ['darwin', 'win32', 'linux'].includes(raw.platform) ? raw.platform : 'unknown',
    release: typeof raw.release === 'string' && /^[\d.\-]{1,40}$/.test(raw.release) ? raw.release : 'unknown',
    timeline: (Array.isArray(raw.timeline) ? raw.timeline : []).slice(-64)
      .filter(x => x && typeof x.kind === 'string' && Object.hasOwn(kinds, x.kind) && numeric(x.at) && numeric(x.durationMs))
      .map(x => ({ kind: x.kind, at: x.at, durationMs: x.durationMs })),
    operations: (Array.isArray(raw.operations) ? raw.operations : []).slice(-64)
      .filter(x => x && methods.has(x.method) && numeric(x.start) && numeric(x.end))
      .map(x => ({ method: x.method, start: x.start, end: x.end })),
    samples: (Array.isArray(raw.samples) ? raw.samples : []).slice(-32).filter(x => x && numeric(x.sampledAt))
      .map(x => ({ sampledAt: x.sampledAt, cpuPercent: numeric(x.cpuPercent) ? x.cpuPercent : null,
        memoryBytes: numeric(x.memoryBytes) ? x.memoryBytes : null })),
  };
}

export function createStallDiagnostics({ home, version, onError = () => {}, heartbeat, hostdClient }) {
  const dir = path.join(home, 'stall-diagnostics');
  const flag = path.join(dir, 'enabled');
  let enabled = false, timer, lastTick, suspended = false, heartbeatPending = false, lastBeat = 0, generation = 0;
  let operations = [], samples = [], signals = [];
  const active = new Set();
  const incidents = new Map();
  let writes = Promise.resolve();
  const files = async () => {
    const names = await hostdClient?.stallFiles();
    if (names) return names;
    try { return (await fs.readdir(dir)).filter(n => namePattern.test(n)).sort().reverse(); }
    catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  };
  function persist(id, record) {
    const entry = cleanRecord(record);
    writes = writes.then(async () => {
      if (await hostdClient?.storeStall(id, entry)) return;
      await fs.mkdir(dir, { recursive: true, mode: 0o700 });
      const target = path.join(dir, id);
      await fs.writeFile(target + '.tmp', JSON.stringify(entry), { mode: 0o600 });
      await fs.rename(target + '.tmp', target);
      const stale = (await files()).slice(limit);
      await Promise.all(stale.map(n => fs.rm(path.join(dir,n), { force: true })));
    }).catch(onError);
  }
  function capture(incident) {
    const end = incident.at + incident.durationMs;
    const overlaps = x => x.start <= end + 2000 && x.end >= incident.at - 5000;
    const timeline = [...operations, ...[...active].map(x => ({ method: x.method, start: x.start, end: Date.now() }))];
    incident.operations = timeline.filter(overlaps).slice(-64);
    incident.timeline = signals.filter(x => x.at <= end + 2000 && x.at + x.durationMs >= incident.at - 5000);
    incident.samples = samples.filter(x => x.sampledAt >= incident.at - 15000 && x.sampledAt <= end + 2000);
    persist(incident.id, incident);
  }
  function incident(kind, at, durationMs) {
    if (!enabled || suspended || !numeric(durationMs) || !numeric(at)) return;
    const end = at + durationMs;
    signals = [...signals.filter(x => x.at + x.durationMs >= end - 30000), { kind, at: Math.round(at), durationMs: Math.round(durationMs) }].slice(-160);
    const prior = incidents.get(kind);
    if (prior && kind !== 'request' && at >= prior.at && at <= prior.at + prior.durationMs + 100) {
      prior.durationMs = Math.max(prior.durationMs, end - prior.at);
      return;
    }
    if (prior) capture(prior);
    const record = { id: Math.trunc(at) + '-' + randomUUID() + '.json', at: Math.round(at),
      durationMs: Math.round(durationMs), kind, version, platform: process.platform, release: os.release().match(/^\d+(?:\.\d+){0,3}/)?.[0] || 'unknown' };
    incidents.set(kind, record);
    capture(record);
  }
  function resetClock() { lastTick = performance.now(); lastBeat = 0; }
  function tick() {
    const now = performance.now();
    const delay = now - lastTick - 50;
    lastTick = now;
    if (suspended) return;
    if (delay >= threshold) incident('host', Date.now() - delay, delay);
    if (heartbeat && !heartbeatPending && now - lastBeat >= 250) {
      lastBeat = now;
      const epoch = generation;
      heartbeatPending = true;
      Promise.resolve().then(() => heartbeat(true, samples.at(-1)?.sampledAt || 0)).then(rows => {
        if (!enabled || epoch !== generation) return;
        samples = [...samples, ...(rows || [])].slice(-32);
      }).catch(() => {}).finally(() => { heartbeatPending = false; });
    }
    for (const [kind, record] of incidents) {
      if (Date.now() >= record.at + record.durationMs + 2000) {
        capture(record); incidents.delete(kind);
      }
    }
  }
  function switchTo(value) {
    if (enabled === value) return;
    generation++;
    enabled = value;
    if (enabled) {
      resetClock();
      timer = setInterval(tick, 50); timer.unref();
    } else {
      clearInterval(timer);
      for (const item of incidents.values()) capture(item);
      incidents.clear(); operations = []; samples = []; signals = []; active.clear();
      if (heartbeat) void Promise.resolve().then(() => heartbeat(false, 0)).catch(() => {});
    }
  }
  // The preference is read before Electron opens its first window.
  if (existsSync(flag)) switchTo(true);
  async function read(id) {
    if (!namePattern.test(id)) throw new Error('无效的诊断记录');
    try { return cleanRecord(JSON.parse(await fs.readFile(path.join(dir,id),'utf8'))); }
    catch (error) { if (error.code === 'ENOENT' || error instanceof SyntaxError) return null; throw error; }
  }
  return {
    get enabled() { return enabled; },
    async configure(value) {
      if (typeof value !== 'boolean') throw new Error('无效的诊断设置');
      if (value) { await fs.mkdir(dir,{ recursive:true, mode:0o700 }); await fs.writeFile(flag,'1',{mode:0o600}); }
      else await fs.rm(flag,{force:true});
      switchTo(value);
      return enabled;
    },
    begin(method) {
      if (!enabled || suspended || !methods.has(method) || method.startsWith('diagnostics:') || active.size >= 128) return;
      const op = { method, start: Date.now() }, start = performance.now();
      active.add(op);
      return () => {
        if (!active.delete(op)) return;
        const elapsed = performance.now() - start;
        if (elapsed < 5) return;
        const end = op.start + Math.round(elapsed);
        operations = [...operations.filter(x => x.end >= end - 30000), { ...op, end }].slice(-160);
        if (elapsed >= 1000 && MOSS_METHODS.includes(method)) incident('request', op.start, elapsed);
      };
    },
    renderer(at, durationMs) {
      if (numeric(at) && numeric(durationMs) && durationMs >= threshold && durationMs <= 120000 &&
          Math.abs(Date.now() - (at + durationMs)) <= 5000) incident('renderer', at, durationMs);
    },
    suspend() { suspended = true; active.clear(); },
    resume() { suspended = false; resetClock(); },
    async list() {
      await writes;
      const records = await Promise.all((await files()).slice(0,limit).map(async id => {
        const r = await read(id);
        return r && { id, at:r.at, durationMs:r.durationMs, kind:r.kind, operations:r.operations };
      }));
      return records.filter(Boolean);
    },
    async bundle(ids) {
      if (!Array.isArray(ids) || !ids.length || ids.length > limit || !ids.every(id => typeof id === 'string' && namePattern.test(id))) throw new Error('请选择有效的卡顿记录');
      await writes;
      const records = await Promise.all([...new Set(ids)].map(read));
      if (records.some(r => !r)) throw new Error('记录已过期，请刷新后重新选择');
      const lines = records.map(r => {
        const end = r.at + r.durationMs;
        const during = r.operations.filter(x => x.start <= end && x.end >= r.at);
        const names = [...new Set(during.map(x => x.method))].join('、');
        return new Date(r.at).toISOString() + '  ' + kinds[r.kind] + ' ' + r.durationMs + ' ms  Moss ' + r.version + '  ' + r.platform + ' ' + r.release + (names ? '  同期操作 ' + names : '');
      });
      const summary = 'Moss 卡顿诊断（UTC）\n' + lines.join('\n') + '\n';
      const events = JSON.stringify({ schemaVersion:1, records }, null, 2);
      const exported = await hostdClient?.exportStalls(summary, events);
      if (exported) return exported;
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      zip.file('summary.txt', summary);
      zip.file('events.json', events);
      return zip.generateAsync({ type:'nodebuffer', compression:'DEFLATE' });
    },
    stop() { switchTo(false); return writes; },
  };
}
