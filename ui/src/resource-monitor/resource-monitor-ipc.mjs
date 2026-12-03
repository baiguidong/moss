import { MOSS_HOME } from '../moss-home.mjs';
import { desktopHostdClient } from './hostd-client.mjs';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { createResourceMonitor } from './resource-monitor.mjs';

export function buildProcessLabels({ app, webContents, getWindow, getRuntime, getAppStates, getApps }) {
  const labels = new Map();
  const names = new Map(getApps().map(app => [app.id || app.name, app.displayName || app.title || app.id || app.name]));
  for (const metric of app.getAppMetrics()) {
    const kind = metric.pid === process.pid ? 'main' : metric.type === 'Tab' ? 'renderer' : 'helper';
    labels.set(metric.pid, {
      pid: metric.pid, kind, state: 'running', startedAt: metric.creationTime,
      name: kind === 'main' ? 'Moss 主进程（含本地 Agent）' : metric.type === 'GPU' ? 'GPU 进程'
        : metric.name || metric.serviceName || (kind === 'renderer' ? '界面进程' : `Electron ${metric.type}`),
    });
  }
  for (const contents of webContents.getAllWebContents()) {
    if (contents.isDestroyed()) continue;
    const pid = contents.getOSProcessId();
    const label = labels.get(pid);
    if (label?.kind !== 'renderer') continue;
    if (contents === getWindow()?.webContents) label.name = 'Moss 主界面';
    else if (label.name === '界面进程') label.name = '预览 / 浏览器 / 终端界面';
  }
  const runtime = getRuntime();
  const runtimes = new Set(runtime ? [runtime] : []);
  for (const state of getAppStates()) {
    if (state.runtime) runtimes.add(state.runtime);
    if (state.webContents?.isDestroyed()) continue;
    const pid = state.webContents?.getOSProcessId();
    if (!pid) continue;
    const name = state.manifest?.displayName || names.get(state.id) || state.id;
    labels.set(pid, {
      ...labels.get(pid), pid, kind: 'renderer', state: 'running', appId: state.id, appName: name,
      name: `${name} · ${state.source?.mode === 'preview' ? '预览界面' : '界面'}`,
    });
  }
  const stopped = [];
  let runtimeIndex = 0;
  for (const host of runtimes) {
    const ownerKey = host.currentOwner().key;
    for (const status of host.supervisor.listStatuses()) {
      const name = names.get(status.appId) || status.appId;
      const manageable = host === runtime && status.owner?.key === ownerKey;
      const installation = manageable ? host.installations.get(status.appId) : null;
      const instance = manageable ? host.instances.get(status.instanceId) : null;
      const label = {
        ...status, targetKey: `${runtimeIndex}:${status.key}`, kind: 'app', appName: name,
        name: `${name} · ${host === runtime ? '后端' : '预览后端'}`,
        canManage: Boolean(manageable && instance),
        canRestart: Boolean(manageable && installation?.enabled && instance?.enabled),
      };
      if (label.pid) labels.set(label.pid, label);
      else stopped.push(label);
    }
    runtimeIndex += 1;
  }
  return [...labels.values(), ...stopped];
}

function includeBackendOccupancy(labels, runtime, apps, occupants) {
  for (const occupant of occupants) {
    if (occupant.state === 'owned') continue;
    const name = apps.find(app => (app.id || app.name) === occupant.appId)?.displayName || occupant.appId;
    const index = labels.findIndex(label => label.kind === 'app' && label.instanceId === occupant.instanceId);
    const occupancy = {
      ...labels[index], ...occupant, kind: 'app',
      targetKey: labels[index]?.targetKey || `occupancy:${occupant.appId}`,
      name: `${name} · 后端`, appName: name,
      canRelease: occupant.state !== 'other-host' && Boolean(runtime.installations.get(occupant.appId)),
      canRestart: false,
    };
    if (index < 0) labels.push(occupancy);
    else labels[index] = occupancy;
  }
  return labels;
}

export function registerResourceMonitorIpc(options) {
  const { ipcMain, app, getWindow, log = () => {}, createMonitor = createResourceMonitor, createLag = monitorEventLoopDelay } = options;
  const lag = createLag({ resolution: 100 });
  let appNames = [];
  let namesReadAt = 0;
  const client = options.hostdClient || desktopHostdClient(app, MOSS_HOME);
  let occupancy;
  function currentOccupancy(runtime) {
    const owner = runtime?.currentOwner().key;
    if (!occupancy || occupancy.runtime !== runtime || occupancy.owner !== owner) {
      occupancy = { runtime, owner, rows: [], updatedAt: 0, pending: null };
    }
    return occupancy;
  }
  function refreshOccupancy(state) {
    if (!state.pending && (!state.updatedAt || Date.now() - state.updatedAt >= 10_000)) {
      state.pending = Promise.resolve().then(() => state.runtime?.supervisor.listUnmanagedOccupants(state.owner, client.inspectProcesses))
        .then(rows => { state.rows = rows || []; })
        .catch(error => log('warn', 'resource-monitor', `后台占用状态刷新失败：${error.message || error}`))
        .finally(() => { state.updatedAt = Date.now(); state.pending = null; });
    }
    return state.pending;
  }
  const getApps = () => {
    if (!namesReadAt || Date.now() - namesReadAt >= 30_000) {
      appNames = options.getApps();
      namesReadAt = Date.now();
    }
    return appNames;
  };
  const getLabels = () => {
    const runtime = options.getRuntime();
    const labels = buildProcessLabels({ ...options, getApps });
    const state = currentOccupancy(runtime);
    void refreshOccupancy(state);
    return includeBackendOccupancy(labels, runtime, appNames, state.rows);
  };
  const background = process.env.MOSS_RESOURCE_SAMPLER !== 'legacy';
  const service = createMonitor({
    readProcesses: background ? client.snapshot : undefined,
    getLabels,
    getLoopDelay: () => { const value = Math.max(0, lag.max / 1e6 - 100); lag.reset(); return value; },
    onAlert: event => log(event.phase === 'started' ? 'warn' : 'info', 'resource-monitor', event.message, event),
  });
  let reporting = false;
  let stopped = false;
  let lastError = '';
  const renewTargets = async () => {
    if (reporting || stopped) return;
    reporting = true;
    try {
      // Use the Host's live handles for renewals. Full Electron metrics and
      // display labels are only needed while assembling a user-facing snapshot.
      const runtime = options.getRuntime();
      const runtimes = new Set([runtime]);
      for (const state of options.getAppStates()) runtimes.add(state.runtime);
      const pids = new Set();
      for (const contents of options.webContents.getAllWebContents()) {
        if (!contents.isDestroyed()) pids.add(contents.getOSProcessId());
      }
      for (const host of runtimes) {
        if (!host) continue;
        for (const row of host.supervisor.listStatuses()) {
          if (row.owner?.key === host.currentOwner().key) pids.add(row.pid);
        }
      }
      const state = currentOccupancy(runtime);
      const orphanPids = () => state.rows.filter(row => row.state === 'orphan' && row.pid > 0).map(row => row.pid);
      const live = [...pids].filter(pid => Number.isInteger(pid) && pid > 0);
      const known = orphanPids();
      // Register live handles immediately, even while a Windows CIM probe is starting.
      await client.track([...new Set([...live, ...known])]);
      if (runtime && (!state.updatedAt || known.length)) {
        await refreshOccupancy(state);
        const found = orphanPids();
        if (!stopped && currentOccupancy(options.getRuntime()) === state &&
            (found.length !== known.length || found.some(pid => !known.includes(pid)))) {
          await client.track([...new Set([...live, ...found])]);
        }
      }
      lastError = '';
    } catch (error) {
      if (error.message !== lastError) log('warn', 'resource-monitor', error.message);
      lastError = error.message;
    } finally { reporting = false; }
  };
  let renewal;
  if (background) {
    void renewTargets();
    renewal = setInterval(renewTargets, 15_000);
    renewal.unref();
  }
  const assertOwner = event => {
    const window = getWindow();
    const webOwner = event?.transport === 'web' && Boolean(event.principal?.userId);
    if (!webOwner && (!window || window.isDestroyed() || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame)) {
      throw new Error('资源监控请求来源无效');
    }
  };
  if (options.diagnostics) {
    const diagnostics = options.diagnostics;
    ipcMain.handle('diagnostics:status', event => { assertOwner(event); return diagnostics.enabled; });
    ipcMain.handle('diagnostics:configure', async (event, value) => {
      assertOwner(event);
      const enabled = await diagnostics.configure(value);
      options.diagnosticSettingChanged(enabled);
      return enabled;
    });
    ipcMain.handle('diagnostics:renderer', (event, value) => {
      assertOwner(event);
      diagnostics.renderer(value?.at, value?.durationMs);
    });
    ipcMain.handle('diagnostics:list', event => { assertOwner(event); return diagnostics.list(); });
    ipcMain.handle('diagnostics:export', async (event, ids) => {
      assertOwner(event);
      const zip = await diagnostics.bundle(ids);
      return zip.toString('base64');
    });
  }
  ipcMain.handle('resource-monitor:snapshot', (event, payload = {}) => {
    assertOwner(event);
    lag.enable();
    return service.getSnapshot({ since: Number(payload?.since) || 0, active: payload?.active !== false });
  });
  ipcMain.handle('resource-monitor:release', event => {
    assertOwner(event);
    lag.disable(); lag.reset(); service.stop();
  });
  ipcMain.handle('resource-monitor:release-backend', async (event, { appId, leaseId } = {}) => {
    assertOwner(event);
    if (typeof appId !== 'string' || typeof leaseId !== 'string') throw new Error('缺少 App 占用信息。');
    const runtime = options.getRuntime();
    if (!runtime) throw new Error('App 服务尚未就绪。');
    await runtime.releaseBackendOccupancy(appId, leaseId);
    occupancy = undefined;
    await refreshOccupancy(currentOccupancy(runtime));
    await service.sample();
  });
  app.once('will-quit', () => { stopped = true; clearInterval(renewal); service.stop(); lag.disable(); });
  return service;
}
