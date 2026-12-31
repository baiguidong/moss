import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startTerminalConnection, resolveAppTerminal, createModelProxyExtension } from '../src/apps/app-terminal.mjs';

test('uses distinct local credentials, streams Messages and revokes on connection changes', async t => {
  const upstream = http.createServer((req, res) => {
    assert.equal(req.url, '/gateway/v1/messages?beta=true');
    assert.equal(req.headers['x-api-key'], 'upstream-secret');
    assert.equal(req.headers.authorization, 'Bearer upstream-secret');
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write('data: first\n\n');
    res.end('data: second\n\n');
  });
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
  t.after(() => upstream.close());
  const settings = { model: 'm1', apiKey: 'upstream-secret', url: 'http://127.0.0.1:' + upstream.address().port + '/gateway/v1' };
  const broker = await startTerminalConnection({ command: 'claude', data: '/private', connection: () => settings });
  t.after(() => broker.close());
  const { MOSS_CLAUDE_ENDPOINT: base, MOSS_CLAUDE_TICKET: ticket } = broker.env;
  assert.equal((await fetch(base + '/connection')).status, 403);
  const info = await (await fetch(base + '/connection', { headers: { authorization: 'Bearer ' + ticket } })).json();
  assert.equal(info.model, 'm1');
  assert.ok(!JSON.stringify([info, broker.env]).includes(settings.apiKey));
  const ask = () => fetch(base + '/v1/messages?beta=true', { method: 'POST', headers: { authorization: 'Bearer ' + info.token }, body: '{}' });
  assert.equal(await (await ask()).text(), 'data: first\n\ndata: second\n\n');
  settings.apiKey = 'rotated';
  assert.equal((await ask()).status, 403);
});

test('checks live installation, grants, version and isolates custom credentials', async () => {
  const installation = { enabled: true, activeVersion: '1', grants: ['terminal:claude'] };
  const instance = { enabled: true, config: {}, incarnationId: 'first' };
  const runtime = {
    getInstallation: () => installation, instances: { get: () => instance },
    getActivePackage: () => ({ root: '/pkg', manifest: { version: '1', navigation: { terminal: 'claude' } }, checksums: { 'dist/bin/claude': 'hash', 'dist/bin/claude.cmd': 'hash' } }), currentOwner: () => ({ key: 'host' }),
    appDataPath: () => '/data', credentials: { get: () => ({ apiKey: 'custom-key' }) },
  };
  const extension = await resolveAppTerminal('claude', runtime, () => ({ model: 'moss', apiKey: 'moss-key' }));
  assert.equal((await extension.connection()).apiKey, 'moss-key');
  instance.config = { custom: true, url: 'http://localhost', model: 'custom-model' };
  assert.deepEqual(await extension.connection(), { ...instance.config, apiKey: 'custom-key' });
  installation.grants = [];
  await assert.rejects(extension.connection());
  assert.equal(await resolveAppTerminal('claude', runtime, () => ({})), null);
});

test('model proxy supplies the CLI endpoint for server-managed settings', async t => {
  const upstream = http.createServer((req, res) => {
    assert.equal(req.headers['x-api-key'], 'server-token');
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('{}');
  });
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
  t.after(() => upstream.close());
  const settings = { model: 'cloud-model', apiKey: 'server-token', url: 'http://127.0.0.1:' + upstream.address().port };
  const trustStore = { nodeTlsOptions: async () => ({}) };
  const extension = createModelProxyExtension(() => settings, '/node', trustStore);
  assert.equal(extension.trustStore, trustStore);
  const broker = await startTerminalConnection(extension);
  t.after(() => broker.close());
  assert.match(broker.env.MOSS_MODEL_BASE_URL, /^http:\/\/127\.0\.0\.1:/);
  const response = await fetch(broker.env.MOSS_MODEL_BASE_URL + '/v1/messages', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + broker.env.MOSS_MODEL_AUTH_TOKEN },
    body: '{}',
  });
  assert.equal(response.status, 200);
});

test('all managed terminal Apps can use the server model connection', async t => {
  const upstream = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('{}');
  });
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
  t.after(() => upstream.close());
  const settings = { model: 'cloud-model', apiKey: 'server-token', url: 'http://127.0.0.1:' + upstream.address().port };
  for (const command of ['codex', 'claude', 'opencode']) {
    const broker = await startTerminalConnection({ command, data: '/private', connection: () => settings });
    t.after(() => broker.close());
    const endpoint = broker.env['MOSS_' + command.toUpperCase() + '_ENDPOINT'];
    const ticket = broker.env['MOSS_' + command.toUpperCase() + '_TICKET'];
    const info = await (await fetch(endpoint + '/connection', {
      headers: { authorization: 'Bearer ' + ticket },
    })).json();
    const response = await fetch(endpoint + '/v1/messages', {
      method: 'POST', headers: { authorization: 'Bearer ' + info.token }, body: '{}',
    });
    assert.equal(response.status, 200, command);
  }
});
