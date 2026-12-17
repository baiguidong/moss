import { app, BrowserWindow, nativeImage } from 'electron';
import { browserWindows, createBrowserBridge } from '../src/apps/browser-cdp.mjs';
import { probeBrowser } from '../src/apps/browser-probe.mjs';
import { browserConnections } from '../src/apps/browser-connections.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

const home = mkdtempSync(join(tmpdir(), 'moss-bridge-'));
app.setPath('userData', home);
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
setTimeout(() => app.exit(2), 35000);
const unrelated = new BrowserWindow({ show: false });
await unrelated.loadURL('about:blank');
let opened = 0;
const visible = [];
const probes = [];
const openPage = browserWindows(BrowserWindow);
app.on('browser-window-created', (_event, window) => {
  window.on('show', () => visible.push(window.contentView.children.find(v => v.getVisible())?.webContents.getURL()));
});
const bridge = await createBrowserBridge({ openPage: async (...args) => {
  opened++;
  const page = await openPage(...args);
  if (args[2]) probes.push(page.contents);
  return page;
} });
try {
  const decode = data => !nativeImage.createFromBuffer(data).isEmpty();
  const config = { command: process.env.NODE_BINARY || 'node', args: [resolve(process.argv[2]), '--moss-embedded'], env: {} };
  const connections = browserConnections({ bridge, decode, mcp: { toolRevision: () => 'v1' } });
  const found = { config, provider: { owner: { key: 'test' }, dataDir: home, instanceId: 'default' } };
  const endpoint = bridge.endpoint('test', () => true, false, () => connections.ensureEmbedded(found, () => true));
  assert.equal(opened, 0);
  assert.equal((await fetch(new URL('/json/version', endpoint))).status, 404);
  let connection;
  await probeBrowser({ ...config, env: { MOSS_BROWSER_ENDPOINT: endpoint } },
    AbortSignal.timeout(25000), decode, console.log, live => { connection = live; });
  await connection.check();
  assert.equal(probes.length, 2);
  assert.ok(probes.every(contents => contents.isDestroyed()));
  assert.equal(visible.length, 1);
  assert.match(visible[0], /^http:\/\/127\.0\.0\.1:/);
  await connection.close();
  assert.equal(opened, 4);
  assert.equal(unrelated.webContents.debugger.isAttached(), false);
  bridge.revoke('test');
  assert.equal((await fetch(endpoint+'json/version')).status, 404);
  await delay(100);
  assert.deepEqual(BrowserWindow.getAllWindows().map(w => w.id), [unrelated.id]);

  const settings = browserConnections({ bridge, decode, mcp: {
    active: () => true, sameOwner: () => true,
    browserProvider: () => ({ provider: found.provider, previous: config, revision: 'v1', entry: { updatedAt: 1 } }),
  } });
  const operation = (action, values) => settings.operation({
    instance: { id: 'default' }, action, values, assertCurrent() {},
    invoke: async () => ({ values: { config, updatedAt: 1 } }),
  });
  const job = await operation('start', { mode: 'embedded' });
  let result;
  do {
    await delay(100);
    result = await operation('status', job);
    assert.ifError(result.error);
  } while (!result.expires);
  assert.equal(probes.length, 4);
  assert.ok(probes.every(contents => contents.isDestroyed()));
  assert.equal(visible.length, 1);
  assert.equal((await operation('info')).verified, true);
  await operation('cancel', job);
  console.log('PASS isolated Electron MCP');
} catch (error) { console.error(error); process.exitCode = 1; }
finally { bridge.close(); for (const w of BrowserWindow.getAllWindows()) w.destroy(); rmSync(home, { recursive: true, force: true }); app.exit(process.exitCode || 0); }
}).catch(error => { console.error(error); app.exit(1); });
