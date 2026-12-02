import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { createProcessSampler } from './process-sampler.mjs';

export const HISTORY_MS = 15 * 60_000;
export const SAMPLE_INTERVAL_MS = 10_000;
const identity = row => `${row.pid}:${row.started}`;
const validMetric = value => Number.isFinite(value) && value >= 0;

export function selectMossProcesses(rows, labels, rootPid, previous = new Map(), scoped = false) {
  const byPid = new Map(rows.map(row => [row.pid, row]));
  const byLabel = new Map(labels.filter(row => row.pid).map(row => [row.pid, row]));
  const selected = new Map();
  for (const row of rows) {
    const label = byLabel.get(row.pid);
    if (label || row.pid === rootPid) selected.set(row.pid, {
      ...row, kind: row.pid === rootPid ? 'main' : 'helper', state: 'running',
      ...(label || {}), id: identity(row), pid: row.pid, started: row.started,
    });
  }
  const expand = () => {
    let changed = true;
    while (changed) {
      changed = false;
      for (const row of rows) {
        const parent = selected.get(row.ppid);
        if (!parent || selected.has(row.pid)) continue;
        selected.set(row.pid, {
          ...row, id: identity(row), kind: 'child', state: 'running',
          appId: parent.appId, appName: parent.appName, parentName: parent.name,
          orphaned: Boolean(parent.orphaned),
        });
        changed = true;
      }
    }
  };
  expand();
  // Continue tracking known children after their parent exits. Never match by executable name.
  for (const row of rows) {
    const old = previous.get(identity(row));
    if (!selected.has(row.pid) && old) selected.set(row.pid, {
      ...old, ...row, id: identity(row), state: 'running', canManage: false, orphaned: true,
    });
  }
  expand();
  // hostd already verified membership, including surviving children discovered
  // while the view was closed. Rows with no current business label still count.
  if (scoped) {
    for (const row of rows) {
      if (!selected.has(row.pid)) selected.set(row.pid, { ...row, id: identity(row), kind: 'child', state: 'running' });
    }
  }
  for (const label of labels) {
    if (label.kind !== 'app' || (label.pid && byPid.has(label.pid))) continue;
    selected.set(`app:${label.targetKey}`, {
      ...label, id: `app:${label.targetKey}`, pid: null, cpuSeconds: null, memoryBytes: null,
    });
  }
  return [...selected.values()];
}

export function createResourceMonitor({
  rootPid = process.pid, readProcesses = createProcessSampler(), getLabels = () => [],
  now = Date.now, monotonic = () => performance.now(), onAlert = () => {}, getLoopDelay = () => null,
} = {}) {
  let previous = new Map();
  let previousMono = null;
  let previousTime = null;
  let previousInstance = null;
  let history = [];
  let events = [];
  const active = new Map();
  const highSince = new Map();
  const heartbeatBaseline = new Map();
  let pending = null;
  let timer = null;
  let running = false;
  let snapshot = {
    sampledAt: 0, lastSuccessAt: 0, cpuPercent: null, memoryBytes: null,
    cpuCount: os.cpus().length, processCount: 0, processes: [], loopDelayMs: null,
    collectionMs: 0, error: '', alerts: [], events: [],
  };

  function reconcileAlerts(conditions, time, interrupted = false) {
    const current = new Set();
    for (const { targetKey, ...condition } of conditions) {
      const key = `${targetKey ? `app:${targetKey}` : condition.processId}:${condition.kind}`;
      current.add(key);
      const existing = active.get(key);
      if (existing) {
        existing.processId = condition.processId;
        existing.name = condition.name;
        existing.message = condition.message;
        if (validMetric(condition.peakCpu)) existing.peakCpu = Math.max(existing.peakCpu ?? 0, condition.peakCpu);
        continue;
      }
      const event = { ...condition, id: `${key}:${time}`, detectedAt: time, endedAt: null };
      active.set(key, event);
      events.push(event);
      try { onAlert({ ...event, phase: 'started' }); } catch {}
    }
    for (const [key, event] of active) {
      if (current.has(key)) continue;
      event.endedAt = interrupted ? Math.max(event.startedAt, snapshot.lastSuccessAt) : time;
      event.endReason = interrupted ? '采样中断' : '已结束';
      active.delete(key);
      try { onAlert({ ...event, phase: 'ended' }); } catch {}
    }
    events = events.filter(event => event.endedAt === null || event.endedAt >= time - HISTORY_MS).slice(-100);
  }

  function applyFrame(raw, labels, time, end, collectionMs, restarted, isLatest, fromService = false) {
    if (!raw.some(row => row.pid === rootPid)) throw new Error('未能读取 Moss 主进程');
    const dt = previousMono === null ? null : (end - previousMono) / 1000;
    // Sleep, missed samples and clock changes must not create a fake continuous high-CPU interval.
    const continuous = !restarted && dt !== null && dt > 0 && dt <= 30 && previousTime !== null
      && time > previousTime && time - previousTime <= 30_000;
    const selected = selectMossProcesses(raw, labels, rootPid, previous, fromService);
    const conditions = [];
    const next = new Map();
    const heartbeatIds = new Set();
    const processes = selected.map(row => {
      const old = previous.get(row.id);
      let cpuPercent = row.pid ? row.cpuPercent ?? null : null;
      if (!fromService) {
        cpuPercent = continuous && old && validMetric(row.cpuSeconds) && validMetric(old.cpuSeconds) && row.cpuSeconds >= old.cpuSeconds
          ? (row.cpuSeconds - old.cpuSeconds) / dt * 100 : null;
      }
      const memoryBytes = validMetric(row.memoryBytes) ? row.memoryBytes : null;
      if (cpuPercent !== null && cpuPercent >= 80) {
        if (!highSince.has(row.id)) highSince.set(row.id, previousTime);
      } else highSince.delete(row.id);
      const highAt = highSince.get(row.id);
      const cpuHighSince = highAt !== undefined && time - highAt >= 60_000 ? highAt : null;
      const issue = (kind, message, startedAt = time) => conditions.push({
        processId: row.id, name: row.name, kind, message, startedAt, peakCpu: cpuPercent,
        targetKey: row.kind === 'app' && !row.orphaned && ['crash', 'runtime', 'heartbeat'].includes(kind) ? row.targetKey : null,
      });
      if (cpuHighSince !== null) issue('cpu', 'CPU ≥ 80% 已持续至少 1 分钟', cpuHighSince);
      if (row.state === 'crash-loop') issue('crash', 'App 反复崩溃，已停止自动重启');
      else if (row.recentCrashCount >= 2) issue('crash', `最近 5 分钟异常退出 ${row.recentCrashCount} 次`);
      if (row.state === 'error') issue('runtime', row.lastError || 'App 运行异常');
      if (row.state === 'stale') issue('runtime', 'App 后台已退出，仍有占用记录');
      if (row.state === 'other-host') issue('runtime', 'App 后台由另一个 Moss 窗口管理');
      if (row.state === 'orphan') issue('orphan', '后台进程仍在占用 App');
      if (row.state === 'running' && row.lastHeartbeatAt) {
        const heartbeatId = row.targetKey || row.id;
        heartbeatIds.add(heartbeatId);
        if (!continuous && snapshot.lastSuccessAt) heartbeatBaseline.set(heartbeatId, time);
        const heartbeatDeadline = Math.max(
          row.lastHeartbeatAt + row.healthCheckTimeoutMs,
          (heartbeatBaseline.get(heartbeatId) || 0) + row.healthCheckTimeoutMs,
          row.healthCheckDeadlineAt || 0,
        );
        if (time > heartbeatDeadline) issue('heartbeat', 'App 心跳超时');
      }
      if (row.orphaned) issue('orphan', '父进程退出后仍在运行');
      const result = { ...row, cpuPercent, memoryBytes, cpuHighSince };
      if (row.pid) next.set(row.id, result);
      // Only public, bounded metadata crosses IPC. Raw cumulative counters stay in the collector.
      const { cpuSeconds, started, owner, ...publicRow } = result;
      return publicRow;
    });
    for (const id of highSince.keys()) if (!next.has(id)) highSince.delete(id);
    for (const id of heartbeatBaseline.keys()) if (!heartbeatIds.has(id)) heartbeatBaseline.delete(id);
    if (isLatest) reconcileAlerts(conditions, time, !continuous);
    const live = processes.filter(row => row.pid);
    // New or short-lived child processes lack a CPU baseline for one sample.
    // Keep the total for processes with valid measurements instead of hiding
    // it whenever one child enters or exits.
    const sum = key => {
      const measured = live.filter(row => validMetric(row[key]));
      return measured.length ? measured.reduce((total, row) => total + row[key], 0) : null;
    };
    snapshot = {
      ...snapshot, sampledAt: time, lastSuccessAt: time, processes, processCount: live.length,
      cpuPercent: sum('cpuPercent'), memoryBytes: sum('memoryBytes'),
      loopDelayMs: isLatest ? getLoopDelay() : null, collectionMs, error: '',
    };
    previous = next;
    previousMono = end;
    previousTime = time;
    appendFrame(time);
  }

  function appendFrame(time) {
    const frame = {
      timestamp: time, cpuPercent: snapshot.cpuPercent, memoryBytes: snapshot.memoryBytes,
      processes: snapshot.processes.filter(row => row.pid).map(({ id, cpuPercent, memoryBytes }) => ({ id, cpuPercent, memoryBytes })),
    };
    history = [...history.filter(point => point.timestamp > time - HISTORY_MS), frame].slice(-460);
    snapshot.alerts = [...active.values()].map(event => ({ ...event }));
    snapshot.events = events.map(event => ({ ...event }));
  }

  async function collect() {
    const begin = monotonic();
    const time = now();
    try {
      const [labels, sample] = await Promise.all([getLabels(), readProcesses(snapshot.lastSuccessAt)]);
      if (Array.isArray(sample)) {
        const end = monotonic();
        applyFrame(sample, labels, time, end, end - begin, false, true);
        return;
      }
      const restarted = previousInstance !== sample.instanceId;
      if (restarted) {
        previousMono = null;
        highSince.clear();
        previousInstance = sample.instanceId;
      }
      // Historical samples contain only the registered tree. Current App state
      // and permissions belong to the live frame, never to earlier timestamps.
      for (const frame of [...(sample.history || []), sample]) {
        if (!restarted && frame.sampledAt === previousTime) continue;
        const latest = frame === sample;
        const frameLabels = latest ? labels : [];
        applyFrame(frame.processes, frameLabels, frame.sampledAt, frame.sampledAt, frame.collectionMs, previousMono === null, latest, true);
      }
    } catch (error) {
      previousMono = null;
      previousTime = null;
      highSince.clear();
      reconcileAlerts([], time, true);
      snapshot = {
        ...snapshot, sampledAt: time, cpuPercent: null, memoryBytes: null, loopDelayMs: null,
        collectionMs: monotonic() - begin, error: `进程采集失败：${error.message || String(error)}`,
        processes: snapshot.processes.map(row => ({ ...row, cpuPercent: null, memoryBytes: null, cpuHighSince: null })),
      };
    }
    if (snapshot.error) appendFrame(time);
  }

  function schedule() {
    if (!running) return;
    clearTimeout(timer);
    timer = setTimeout(() => void sample(), SAMPLE_INTERVAL_MS);
    timer.unref?.();
  }

  function sample() {
    if (pending) return pending;
    pending = collect().finally(() => { pending = null; schedule(); });
    return pending;
  }

  return {
    start() { if (!running) { running = true; void sample(); } },
    stop() { running = false; clearTimeout(timer); },
    sample,
    async getSnapshot({ since = 0 } = {}) {
      if (!snapshot.sampledAt || now() - snapshot.sampledAt >= (snapshot.cpuPercent === null && !snapshot.error ? 1000 : SAMPLE_INTERVAL_MS - 100)) await sample();
      const cursor = Number.isFinite(since) && since <= snapshot.sampledAt ? since : 0;
      return { ...snapshot, history: history.filter(point => point.timestamp > cursor) };
    },
  };
}
