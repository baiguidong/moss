import { expect, test } from 'bun:test';
import { buildProcessLabels, registerResourceMonitorIpc } from '../src/resource-monitor/resource-monitor-ipc.mjs';

test('monitor IPC only accepts the desktop main frame and stops sampling on quit', async () => {
  const handlers = new Map();
  const frame = {};
  const sender = { mainFrame: frame };
  let destroyed = false;
  let quit: () => void;
  let starts = 0;
  let stops = 0;
  let enables = 0;
  let disables = 0;
  let resets = 0;
  const requests: any[] = [];
  registerResourceMonitorIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    app: { once: (_event, callback) => { quit = callback; } },
    getWindow: () => ({ webContents: sender, isDestroyed: () => destroyed }),
    createLag: () => ({ max: 0, enable: () => enables++, disable: () => disables++, reset: () => resets++ }),
    createMonitor: () => ({ start: () => starts++, stop: () => stops++, getSnapshot: payload => { requests.push(payload); return {}; } }),
  });
  try {
    const handler = handlers.get('resource-monitor:snapshot');
    expect(() => handler({ sender: {}, senderFrame: frame }, {})).toThrow('来源无效');
    expect(() => handler({ sender, senderFrame: {} }, {})).toThrow('来源无效');
    destroyed = true;
    expect(() => handler({ sender, senderFrame: frame }, {})).toThrow('来源无效');
    destroyed = false;
    await handler({ sender, senderFrame: frame }, { since: 1234, pid: 99, active: false });
    expect(requests).toEqual([{ since: 1234, active: false }]);
    expect(enables).toBe(1);
    expect(starts).toBe(0);
    const release = handlers.get('resource-monitor:release');
    expect(() => release({ sender: {}, senderFrame: frame })).toThrow('来源无效');
    release({ sender, senderFrame: frame });
    expect(stops).toBe(1);
    expect(disables).toBe(1);
    expect(resets).toBe(1);
  } finally { quit!(); }
  expect(stops).toBe(2);
  expect(disables).toBe(2);
});

test('maps App backends and renderers to names and only allows management of the current desktop owner', () => {
  const contents = { isDestroyed: () => false, getOSProcessId: () => 200 };
  const preview = {
    currentOwner: () => ({ key: 'host' }),
    supervisor: { listStatuses: () => [{ key: 'preview', pid: 300, appId: 'example', instanceId: 'preview', owner: { key: 'host' }, state: 'running' }] },
  };
  const runtime = {
    currentOwner: () => ({ key: 'host' }),
    installations: { get: () => ({ enabled: true }) }, instances: { get: () => ({ enabled: true }) },
    supervisor: { listStatuses: () => [
      { key: 'live', pid: 100, appId: 'example', instanceId: 'default', owner: { key: 'host' }, state: 'running' },
      { key: 'foreign', pid: 400, appId: 'foreign', instanceId: 'other', owner: { key: 'another-owner' }, state: 'running' },
      { key: 'stopped', pid: null, appId: 'stopped', instanceId: 'default', owner: { key: 'host' }, state: 'crash-loop' },
    ] },
  };
  const labels = buildProcessLabels({
    app: { getAppMetrics: () => [{ pid: 200, type: 'Tab', creationTime: 123 }] },
    webContents: { getAllWebContents: () => [contents] }, getWindow: () => null,
    getRuntime: () => runtime, getAppStates: () => [{ id: 'example', runtime: preview, webContents: contents, source: { mode: 'preview' } }],
    getApps: () => [{ id: 'example', displayName: 'Example App' }],
  });
  expect(labels.find(row => row.pid === 100)).toMatchObject({ name: 'Example App · 后端', canManage: true, canRestart: true });
  expect(labels.find(row => row.pid === 200)).toMatchObject({ name: 'Example App · 预览界面', kind: 'renderer', appId: 'example' });
  expect(labels.find(row => row.pid === 300)?.canManage).toBe(false);
  expect(labels.find(row => row.pid === 400)?.canManage).toBe(false);
  expect(labels.find(row => row.key === 'stopped')).toMatchObject({ pid: null, state: 'crash-loop' });
});

test('Host registers owned process IDs before any resource view requests a snapshot', async () => {
  let quit;
  const registrations = [];
  const runtime = {
    currentOwner: () => ({ key: 'current' }),
    supervisor: {
      listStatuses: () => [
        { pid: 123, owner: { key: 'current' } },
        { pid: 789, owner: { key: 'another' } },
      ],
      listUnmanagedOccupants: async () => [{ pid: 555, state: 'orphan' }, { pid: 888, state: 'other-host' }],
    },
  };
  registerResourceMonitorIpc({
    ipcMain: { handle() {} }, app: { once: (_, callback) => { quit = callback; } },
    getRuntime: () => runtime, getAppStates: () => [],
    webContents: { getAllWebContents: () => [{ isDestroyed: () => false, getOSProcessId: () => 456 }] },
    hostdClient: { track: async pids => registrations.push(pids) },
  });
  try {
    await new Promise(resolve => setImmediate(resolve));
    expect(registrations).toEqual([[456, 123], [456, 123, 555]]);
  } finally { quit(); }
});

test('snapshots return Go measurements while a shared occupancy query is still pending', async () => {
  const handlers = new Map();
  const sender = { mainFrame: {} };
  const owner = { sender, senderFrame: sender.mainFrame };
  let quit;
  let finish;
  let scans = 0;
  const runtime = {
    currentOwner: () => ({ key: 'owner' }), installations: { get: () => ({ enabled: true }) },
    supervisor: {
      listStatuses: () => [],
      listUnmanagedOccupants: () => { scans++; return new Promise(resolve => { finish = resolve; }); },
    },
  };
  const service = registerResourceMonitorIpc({
    ipcMain: { handle: (name, fn) => handlers.set(name, fn) },
    app: { once: (_, fn) => { quit = fn; }, getAppMetrics: () => [] },
    getRuntime: () => runtime, getAppStates: () => [], getApps: () => [],
    webContents: { getAllWebContents: () => [] }, getWindow: () => ({ isDestroyed: () => false, webContents: sender }),
    hostdClient: { track: async () => {}, snapshot: async () => ({
      instanceId: 'go', sampledAt: Date.now(), collectionMs: 1,
      processes: [{ pid: process.pid, started: 'root', memoryBytes: 100 }],
    }) },
  });
  try {
    const result = await handlers.get('resource-monitor:snapshot')(owner);
    expect(result.memoryBytes).toBe(100);
    expect(scans).toBe(1);
    finish([{ appId: 'test', instanceId: 'default', leaseId: 'test-lease', state: 'stale' }]);
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setTimeout(resolve, 2));
    await service.sample();
    const updated = await handlers.get('resource-monitor:snapshot')(owner);
    expect(updated.processes.some(row => row.leaseId === 'test-lease')).toBe(true);
    expect(scans).toBe(1);
  } finally { quit(); }
});
