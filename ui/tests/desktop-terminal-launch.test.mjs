import test from 'node:test';
import assert from 'node:assert/strict';
import { createDesktopTerminalResolver } from '../src/desktop-terminal-launch.mjs';
import { normalizeDesktopSettings } from '../src/desktop-settings.mjs';
import { buildTerminalLaunch, registerTerminalIpc } from '../src/terminal-service.mjs';
import { EventEmitter } from 'node:events';

const session = { workspace: '/test', permissionMode: 'bypassPermissions', agentMode: 'local', underlyingSessionId: 'record' };
const extensions = ['codex', 'claude', 'opencode'].map(command => ({ command, bin: '/bin/' + command, launcher: '/' + command + '/launcher.mjs' }));

function setup(record = { ...session }, opts = {}) {
  const args = { session: record, nodePath: '/node', pythonPath: '/python', env: {}, extensions, modelSettings: { model: 'fixture' },
    fileExists: () => true, cliPath: '/cli.js', transcriptPath: '/test.jsonl' };
  const calls = [];
  const resolve = createDesktopTerminalResolver({
    getSession: () => record, getSettings: () => ({}),
    getHostPermissionMode: value => value, isReadOnly: () => false, isAppSession: () => false, assertAllowed() {},
    confirm: async dialog => { calls.push(dialog); return { response: 1 }; },
    resolveLaunch: async ({ action }) => buildTerminalLaunch({ ...args, action }), ...opts,
  });
  return { resolve, calls, args };
}

test('terminal preferences default to the system and survive partial updates', () => {
  const defaults = normalizeDesktopSettings({});
  assert.equal(defaults.terminalHost, 'system');
  assert.equal(defaults.codexScrollback, true);
  const saved = normalizeDesktopSettings({ terminalHost: 'builtin', codexScrollback: false });
  const updated = normalizeDesktopSettings({ language: 'english' }, saved);
  assert.equal(updated.terminalHost, 'builtin');
  assert.equal(updated.codexScrollback, false);
  assert.equal(normalizeDesktopSettings({ terminalHost: 'arbitrary' }).terminalHost, 'system');
});

test('only a confirmed main-session Codex launch inherits bypass, never the base App builder or other actions', async () => {
  const { resolve, calls, args } = setup();
  assert.deepEqual(buildTerminalLaunch({ ...args, action: 'codex' }).args, ['/codex/launcher.mjs']);
  for (const action of ['terminal', 'new', 'resume', 'codex', 'opencode', 'claude']) {
    const plan = await resolve({ action, sessionId: 'one' });
    assert.equal(plan.cwd, '/test');
    assert.equal(plan.args.includes('--yolo'), action === 'codex');
    assert.equal(plan.args.includes('--no-alt-screen'), action === 'codex');
    if (action === 'codex') assert.deepEqual(plan.args, ['/codex/launcher.mjs', '--no-alt-screen', '--yolo']);
  }
  assert.equal(calls.length, 1);
  assert.equal(calls[0].defaultId, 0);
  assert.match(calls[0].detail, /审批和沙箱/);
});

test('untrusted flags, missing modes, restricted sessions and policy cannot trigger bypass', async () => {
  for (const overrides of [
    ...['plan', 'default', 'acceptEdits', 'dontAsk', null, undefined].map(permissionMode => ({ permissionMode })),
    { isSubAgent: true }, { parentSessionId: 'parent' }, { resumeReadOnlyReason: 'read-only' },
    { readOnly: true }, { pendingPlanApproval: {} },
  ]) {
    const { resolve, calls } = setup({ ...session, ...overrides }, { getHostPermissionMode: () => 'bypassPermissions' });
    const plan = await resolve({ action: 'codex', permissionMode: 'bypassPermissions', args: ['--yolo'] });
    assert.deepEqual(plan.args, ['/codex/launcher.mjs', '--no-alt-screen']);
    assert.equal(calls.length, 0);
  }
  for (const opts of [{ getHostPermissionMode: () => 'default' }, { isAppSession: () => true }, { isReadOnly: () => true }]) {
    const { resolve, calls } = setup({ ...session }, opts);
    assert.equal((await resolve({ action: 'codex' })).args.includes('--yolo'), false);
    assert.equal(calls.length, 0);
  }
  const { resolve } = setup({ ...session }, { getSession: () => undefined });
  await assert.rejects(resolve({ action: 'codex' }), /会话已变更/);
});

test('checks again after confirmation and immediately before spawn, with cancel and protected choices', async () => {
  for (const response of [0, 2]) {
    const { resolve } = setup({ ...session }, {
      confirm: async () => ({ response }), getSettings: () => ({ codexScrollback: false }),
    });
    const plan = await resolve({ action: 'codex' });
    if (response === 0) assert.deepEqual(plan.args, ['/codex/launcher.mjs']);
    else assert.equal(plan, null);
  }
  const record = { ...session };
  const { resolve } = setup(record);
  const plan = await resolve({ action: 'codex' });
  record.permissionMode = 'default';
  assert.throws(() => plan.verify(), /权限已变更/);
  record.permissionMode = 'bypassPermissions';
  const changed = setup(record, { confirm: () => { record.permissionMode = 'plan'; return { response: 1 }; } });
  await assert.rejects(changed.resolve({ action: 'codex' }), /权限已变更/);
});

test('restart and interactive resume do not reuse previous approval or auto-select any transcript', async () => {
  const { resolve, calls } = setup();
  const payload = { action: 'codex' };
  assert.ok((await resolve(payload)).args.includes('--yolo'));
  assert.deepEqual((await resolve(payload, 'restart')).args, ['/codex/launcher.mjs', '--no-alt-screen']);
  assert.deepEqual((await resolve(payload, 'resume')).args, ['/codex/launcher.mjs', '--no-alt-screen', 'resume']);
  assert.equal(calls.length, 1);
});

test('only a trusted main frame can open the system terminal, with one-shot fallback on known failures', async () => {
  const mainWindow = { mainFrame: {} };
  const handlers = new Map();
  const ipcMain = { handle: (method, handler) => handlers.set(method, handler) };
  let windows = 0, prompts = 0, attempted = 0, canFallback = false;
  class BrowserWindow extends EventEmitter {
    webContents = Object.assign(new EventEmitter(), { id: ++windows, setWindowOpenHandler() {} });
    loadFile() {}
  }
  const manager = registerTerminalIpc({
    ipcMain, app: new EventEmitter(), BrowserWindow, canOpen: sender => sender === mainWindow,
    system: {
      async open(launch) {
        attempted++;
        assert.equal(launch.action, 'terminal');
        throw Object.assign(new Error('unavailable'), { canFallback });
      },
      hasActive: () => false, dispose() {},
    },
    resolveLaunch: ({ action }) => ({ action, title: 'test' }),
    confirm: async () => { prompts++; return { response: 0 }; },
  });
  const open = handlers.get('terminal:open');
  const event = { sender: mainWindow, senderFrame: mainWindow.mainFrame };
  await assert.rejects(open({ ...event, sender: {} }, { action: 'terminal' }), /主会话/);
  await assert.rejects(open({ ...event, senderFrame: {} }, { action: 'terminal' }), /主会话/);
  await assert.rejects(open(event, { action: 'terminal' }), /unavailable/);
  assert.equal(prompts, 0);
  canFallback = true;
  await open(event, { action: 'terminal', terminalHost: 'builtin' });
  assert.equal(attempted, 2);
  assert.equal(prompts, 1);
  assert.equal(windows, 1);
  assert.equal(manager.hasOpenTerminals(), true);
  manager.dispose();
});
