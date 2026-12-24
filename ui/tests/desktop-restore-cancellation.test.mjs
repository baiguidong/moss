import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../src/main.mjs', import.meta.url), 'utf8');
const refreshSource = source.slice(source.indexOf('  const restoreAppConnectors ='), source.indexOf('  const installAppPackage ='));
const desktopStart = source.indexOf("    ipcMain.handle('host:renderer-ready'");
const desktopSource = source.slice(desktopStart, source.indexOf('\n  }\n  if (isWebHost', desktopStart));
const webStart = source.indexOf('    setTimeout(() => {', source.indexOf('const webRestoreSignal ='));
const webSource = source.slice(webStart, source.indexOf('\n  } else {', webStart));

for (const mode of ['desktop', 'web']) {
  for (const phase of [...(mode === 'desktop' ? ['catalog-read'] : []), 'register', 'restore', 'recover', 'mcp', 'connector', 'none']) {
    test(`${mode} startup cancellation at ${phase} preserves the service lifecycle`, async () => {
      let entered, release;
      const paused = new Promise(resolve => { entered = resolve; });
      const gate = new Promise(resolve => { release = resolve; });
      const calls = [];
      const step = async name => {
        calls.push(name);
        if (name === phase) { entered(); await gate; }
      };
      const controller = new AbortController();
      const apps = [{ id: 'test.app', currentVersion: '1', connectorApp: {}, manifest: { host: { protocols: ['agent'] } } }];
      const context = {
        restoreSignal: controller.signal, webRestoreSignal: controller.signal,
        mainWindow: { webContents: {} }, backgroundStarted: false,
        markStartup() {}, startup: {}, process,
        appRuntimeRestorePromise: null, appRuntimeRestorePending: true,
        listAllStoredApps: () => apps,
        listAllStoredAppsAsync: async () => { await step('catalog-read'); return apps; },
        registerStoredApps: () => step('register'),
        appRuntime: {
          restoreBackground: () => step('restore'),
          installations: { list: () => [{ appId: 'test.app', activeVersion: '1', enabled: true }] },
          instances: { list: () => [{ id: 'default', enabled: true }] }, packageCache: new Map(),
        },
        appExecutionHost: { recoverPending: () => step('recover') },
        appMcpHost: { refresh: () => step('mcp') },
        connectorAppHost: { refresh: () => step('connector'), finishUpgrade: () => ({ retired: false }) },
        agentChannelController: { onReady: () => calls.push('channel') },
        MOSS_AGENT_PROTOCOL: 'agent', webAutomationsPaused: false,
        initializeAgentMail: () => calls.push('mail-start'), startMossCronScheduler: () => calls.push('cron-start'),
        agentTeamsService: { start: () => calls.push('teams-start') },
        recoverInterruptedProjectCoordinatorTasks: () => calls.push('coordinator-start'),
        sessionTaskInbox: { recover: () => calls.push('task-notifications') },
        emitAppsChanged: () => calls.push('catalog'), mossLog: (...args) => { if (args[0] === 'error') assert.fail(args.join(' ')); },
        ipcMain: { handle: (_channel, fn) => { context.ready = fn; } },
        setTimeout: fn => fn(),
      };
      runInNewContext(refreshSource + (mode === 'desktop' ? desktopSource : webSource), context);
      if (mode === 'desktop') {
        assert.equal(context.ready({ sender: {} }), undefined);
        const firstReady = context.ready({ sender: context.mainWindow.webContents });
        assert.ok(firstReady);
        assert.equal(firstReady, context.appRuntimeRestorePromise);
        assert.equal(context.ready({ sender: context.mainWindow.webContents }), firstReady);
      }
      const pending = context.appRuntimeRestorePromise;
      if (phase === 'none') {
        await pending;
        assert.deepEqual(calls, [...(mode === 'desktop' ? ['catalog-read'] : []), 'register', 'restore', 'recover', 'mcp', 'channel', 'connector', 'task-notifications', 'mail-start', 'cron-start', 'teams-start', 'coordinator-start', ...(mode === 'desktop' ? ['catalog'] : [])]);
        return;
      }
      await paused;
      controller.abort();
      const beforeCancel = [...calls];
      release();
      await pending;
      assert.deepEqual(calls, beforeCancel, 'Canceled restoration must not schedule another stage');
    });
  }
}

test('catalog changes refresh running sessions and skip idle histories', async () => {
  const start = source.indexOf('function refreshActiveSessionModelResources()');
  const refresh = source.slice(start, source.indexOf('\n}', start) + 2);
  const records = [{ id: 'idle' }, { id: 'running', runtime: {} }, { id: 'busy', busy: true },
    { id: 'preparing', preparingPrompt: true }, { id: 'deleted', deleted: true, busy: true }];
  const refreshed = [];
  runInNewContext(refresh + '\nrefreshActiveSessionModelResources();', {
    sessions: new Map(records.map(record => [record.id, record])),
    refreshSessionModelResources: async record => { refreshed.push(record.id); },
  });
  assert.deepEqual(refreshed, ['running', 'busy', 'preparing']);
});

test('a failed connector restore does not block other Apps', async () => {
  const calls = [];
  const logs = [];
  const apps = [
    { id: 'broken.connector', connectorApp: { id: 'broken' }, manifest: null },
    { id: 'healthy.connector', connectorApp: { id: 'healthy' }, manifest: null },
  ];
  const pending = runInNewContext(refreshSource + '\nrefreshRestoredAppServices();', {
    appRuntime: {
      installations: { list: () => [] },
      instances: { list: () => [] },
    },
    appMcpHost: { refresh: async () => {} },
    connectorAppHost: {
      refresh: async appId => {
        calls.push(appId);
        if (appId === 'broken.connector') throw new Error('ENOENT');
      },
      finishUpgrade: () => ({ retired: false }),
    },
    agentChannelController: { onReady: () => {} },
    listAllStoredApps: () => apps,
    webAutomationsPaused: false,
    MOSS_AGENT_PROTOCOL: 'moss.agent/v1',
    mossLog: (...args) => logs.push(args),
  });
  await pending;
  assert.deepEqual(calls, ['broken.connector', 'healthy.connector']);
  assert.equal(logs.length, 1);
});
