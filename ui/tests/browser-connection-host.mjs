// Run with Node and a freshly packaged browser-use ZIP.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { browserConnections } from '../src/apps/browser-connections.mjs';
import { AppRuntimeHost } from '../../packages/app-runtime/src/host/index.mjs';
import { AppMcpHost, createMcpProtocolDefinition, MCP_METHODS, MCP_PROTOCOL } from '../src/apps/app-mcp-host.mjs';

const home = process.env.MOSS_HOME = await mkdtemp(join(tmpdir(), 'moss-browser-host-'));
const { AppCredentialAdapter, installAppArchive } = await import('../src/apps/app-runtime.mjs');
const { registerAppRuntimeIpc } = await import('../src/apps/app-runtime-ipc.mjs');
const runtime = new AppRuntimeHost({ rootDir: home, nodeExecutable: process.execPath, credentialAdapter: new AppCredentialAdapter(home),
  hostCapabilityOptions: { protocols: [createMcpProtocolDefinition()] } });
const mcp = new AppMcpHost({ getRuntime: () => runtime });
let fails = true;
mcp.browserConnections = browserConnections({ mcp, bridge: { endpoint: () => 'http://127.0.0.1:0', revoke() {} }, busy: () => false,
  dialog: { showSaveDialog: async ({ defaultPath }) => ({ filePath: join(home, defaultPath) }) },
  shell: { showItemInFolder() {} },
  probe: async () => { if (fails) throw Error('test failure'); } });
for (const method of MCP_METHODS) runtime.registerHostHandler(MCP_PROTOCOL, method, (input, context) => mcp.handle(method, input, context));
const handlers = new Map();
registerAppRuntimeIpc({ ipcMain: { handle: (k, v) => handlers.set(k, v) }, getRuntime: () => runtime, getMcpHost: () => mcp });
const pinned = JSON.parse(await readFile(new URL('../../packages/app-sdk/src/builtin-apps.json', import.meta.url), 'utf8')).versions['moss.browser-use'];
const form = (operation, values, version = pinned) => handlers.get('app:settings-form')({}, { appId: 'moss.browser-use', version, settingId: 'connection', operation, values });
const action = async (action, input) => (await form('browser', { action, input })).values;
const extensionToken = process.argv.includes('--no-token') ? '' : 'upgrade-fixture';
try {
  await runtime.initialize();
  if (process.argv[3]) {
    await installAppArchive(runtime, resolve(process.argv[3]));
    const old = await form('read', {}, '0.1.11');
    await form('save', { mode: 'extension', outputDirectory: old.values.outputDirectory, extensionToken }, '0.1.11');
  }
  await installAppArchive(runtime, resolve(process.argv[2]));
  if (process.argv[3]) await runtime.activateVersion('moss.browser-use', pinned);
  const read = async () => (await form('read')).values;
  const first = await read();
  const initial = process.argv[3] ? 'extension' : 'embedded';
  assert.equal(first.mode, initial);
  const server = () => Object.values(mcp.enabledServers())[0];
  if (process.argv[3]) {
    assert.ok(server().args[0].split(/[/\\]/).includes(pinned));
    assert.deepEqual((await form('read')).configuredFields, extensionToken ? ['extensionToken'] : []);
    await assert.rejects(form('save', { mode: 'extension', outputDirectory: first.outputDirectory, extensionToken: 'changed' }), /请重新验证/);
    assert.equal(server().env.PLAYWRIGHT_MCP_EXTENSION_TOKEN, extensionToken || undefined);
  }
  assert.equal((await action('info')).embedded, true);
  for (const format of ['crx', 'zip']) {
    await action('export', { format });
    assert.ok((await stat(join(home, 'playwright-extension.' + format))).size > 130000);
  }
  const candidate = { mode: initial === 'extension' ? 'embedded' : 'extension', outputDirectory: first.outputDirectory };
  await assert.rejects(form('save', candidate));
  const failed = await action('start', candidate);
  await delay(50);
  assert.equal((await action('status', failed)).error, 'test failure');
  await assert.rejects(action('commit', failed));
  assert.equal((await read()).mode, initial);
  fails = false;
  const ready = await action('start', candidate);
  await delay(50);
  assert.ok((await action('status', ready)).expires > Date.now());
  assert.equal((await read()).mode, initial);
  await action('commit', ready);
  assert.equal((await read()).mode, candidate.mode);
  await assert.rejects(action('commit', ready));
  console.log('PASS packaged browser settings and commit guard');
} finally {
  await runtime.shutdown();
  await rm(home, { recursive: true, force: true, maxRetries: 10 });
}
