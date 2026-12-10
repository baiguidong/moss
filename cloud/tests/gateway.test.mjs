import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { startWorkerRuntime } from '../worker-runtime.mjs';
const listen = async server => { await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); return `http://127.0.0.1:${server.address().port}`; };
const respond = (res, data) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)); };
test('gateway authenticates routing, strips client credentials, closes WS on logout, persists mapping', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-gateway-'));
  await fs.mkdir(path.join(dir, 'renderer')); await fs.writeFile(path.join(dir, 'renderer/index.html'), '<h1>Login</h1>');
  await fs.mkdir(path.join(dir, 'renderer/m'));
  await fs.writeFile(path.join(dir, 'renderer/m/index.html'), '<h1>Mobile</h1>');
  let revokedHost;
  const identity = user => ({ user: { id: user, name: `Server ${user}`, email: `${user}@example.test` }, organization: { id: 'org' } });
  const auth = http.createServer(async (req, res) => {
    if (req.url === '/oidc/token') return respond(res, { access_token: 'alice', expires_in: 3600 });
    if (req.url.endsWith('/login')) {
      let body = ''; for await (const chunk of req) body += chunk;
      const input = JSON.parse(body);
      if (input.password !== 'test' || !['alice','bob'].includes(input.username)) { res.writeHead(401); res.end('{}'); return; }
      respond(res, { access_token: input.username, expires_in: 3600 });
    } else {
      const user = req.headers.authorization?.replace('Bearer ', '');
      if (!['alice', 'bob'].includes(user)) { res.writeHead(401); res.end('{}'); return; }
      if (req.url === '/api/v1/managed-resources/manifest') return respond(res, { enabled: true, userId: user, resources: [] });
      if (req.url.startsWith('/api/v1/im/')) {
        let body = ''; for await (const chunk of req) body += chunk;
        return respond(res, { url: req.url, user, body: body ? JSON.parse(body) : null });
      }
      if (req.url === '/api/v1/managed-resources/skill/skill-1/download') return res.end(Buffer.from([80, 75, 0, 255]));
      respond(res, req.url === '/api/v1/hosts' ? { hosts: revokedHost ? [{ id: revokedHost, access: { allowed: false, reason: 'revoked' } }] : [] } : identity(user));
    }
  });
  const upstreamSockets = new Set();
  const host = http.createServer((req, res) => {
    if (req.url === '/api/auth') return respond(res, { authenticated: true });
    if (req.url === '/api/logout') return respond(res, { ok: true });
    res.setHeader('Set-Cookie', 'must-not-leak=1'); respond(res, { cookie: req.headers.cookie, control: req.headers['x-moss-control'] || null, authorization: req.headers.authorization || null });
  });
  host.on('upgrade', (req, socket) => { upstreamSockets.add(socket); socket.on('error', () => {}); socket.on('close', () => upstreamSockets.delete(socket)); socket.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n'); });
  const authBase = await listen(auth), hostBase = await listen(host);
  const env = { MOSS_CLOUD_STATE: dir, MOSS_WEB_ORIGIN: 'https://portal.example', MOSS_WEB_AUTH_SERVER: authBase, MOSS_WEB_IMAGE: 'test', MOSS_WEB_HOST: '127.0.0.1', MOSS_WEB_PORT: '0' };
  let gateway = await startWorkerRuntime({ env, docker: {}, rendererRoot: path.join(dir, 'renderer') });
  const adapters = () => {
    gateway.computers.ensure = async id => { const row = gateway.store.ensure(id); return gateway.store.update(row.id, { containerId: row.id, state: 'ready' }); };
    gateway.computers.target = async () => hostBase;
    gateway.computers.control = async row => ({ cookie: `moss_web=${row.userId}` });
  }; adapters();
  t.after(async () => { for (const s of upstreamSockets) s.destroy(); await gateway.close(); await Promise.all([new Promise(r => host.close(r)), new Promise(r => auth.close(r))]); await fs.rm(dir, { recursive: true, force: true }); });
  const base = () => `http://127.0.0.1:${gateway.server.address().port}`;
  const post = (route, body, cookie) => fetch(base() + route, { method: 'POST', headers: { Origin: env.MOSS_WEB_ORIGIN, Cookie: cookie || '' }, body: JSON.stringify(body) });
  assert.match(await (await fetch(base())).text(), /Login/);
  for (const route of ['/m', '/m/']) assert.match(await (await fetch(base() + route)).text(), /Mobile/);
  assert.equal((await fetch(base() + '/api/private')).status, 401);
  assert.equal((await fetch(base() + '/internal/status')).status, 403);
  assert.equal((await fetch(base() + '/_moss-auth/api/v1/auth/me')).status, 403);
  assert.equal((await fetch(base() + '/api/login', { method: 'POST', body: '{}' })).status, 403);
  assert.equal((await post('/api/login', { username: 'alice', password: 'bad' })).status, 401);
  const loginA = await post('/api/login', { username: 'alice', password: 'test' });
  assert.equal(loginA.status, 200); assert.match(loginA.headers.get('set-cookie'), /HttpOnly; SameSite=Strict; Secure/);
  const ca = loginA.headers.get('set-cookie').split(';')[0];
  assert.match(await (await fetch(base() + '/m', { headers: { Cookie: ca } })).text(), /Mobile/);
  for (const [returnTo, expected] of [['/m', '/m'], ['https://elsewhere.example/', '/']]) {
    const begin = await fetch(base() + '/api/login/oidc?' + new URLSearchParams({ returnTo }), { redirect: 'manual' });
    const state = new URL(begin.headers.get('location')).searchParams.get('state');
    const callback = await fetch(base() + '/api/oidc/callback?' + new URLSearchParams({ code: 'test', state }), { redirect: 'manual' });
    assert.equal(callback.status, 303);
    assert.equal(callback.headers.get('location'), expected);
    assert.match(callback.headers.get('set-cookie'), /HttpOnly; SameSite=Strict; Secure/);
    if (expected === '/m') assert.match(callback.headers.get('set-cookie'), /Max-Age=(35\d\d|3600)$/);
    else assert.doesNotMatch(callback.headers.get('set-cookie'), /Max-Age/);
  }
  const mobileLogin = await fetch(base() + '/api/login/oidc?returnTo=/m', { redirect: 'manual' });
  const mobileState = new URL(mobileLogin.headers.get('location')).searchParams.get('state');
  const cancel = await fetch(base() + '/api/oidc/callback?' + new URLSearchParams({ error: 'access_denied', state: mobileState }), { redirect: 'manual' });
  assert.equal(cancel.status, 303);
  assert.equal(cancel.headers.get('location'), '/m');
  assert.equal(cancel.headers.get('set-cookie'), null);
  assert.equal((await fetch(base() + '/api/oidc/callback?' + new URLSearchParams({ code: 'test', state: mobileState }))).status, 400);
  const desktopLogin = (token, origin = env.MOSS_WEB_ORIGIN) => fetch(base() + '/api/desktop/login', {
    method: 'POST', headers: { Origin: origin, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: '{}',
  });
  assert.equal((await desktopLogin()).status, 401);
  assert.equal((await desktopLogin('invalid')).status, 401);
  assert.equal((await desktopLogin('alice', 'https://attacker.example')).status, 403);
  const desktop = await desktopLogin('alice');
  assert.equal(desktop.status, 200);
  const desktopCookie = desktop.headers.get('set-cookie').split(';')[0];
  assert.equal(gateway.store.all().length, 1, 'Desktop reconnects to the same personal computer');
  assert.equal((await (await fetch(base() + '/api/private', { headers: { Cookie: desktopCookie } })).json()).cookie, 'moss_web=alice');
  const personal = gateway.store.all()[0];
  const managed = (route, method = 'GET') => fetch(base() + '/_moss-auth/api/v1/managed-resources/' + route, {
    method, headers: { 'X-Moss-Environment': personal.id, 'X-Moss-Host-Token': personal.controlToken, Authorization: 'Bearer alice' },
  });
  assert.deepEqual(await (await managed('manifest')).json(), { enabled: true, userId: 'alice', resources: [] });
  assert.deepEqual(new Uint8Array(await (await managed('skill/skill-1/download')).arrayBuffer()), Uint8Array.of(80, 75, 0, 255));
  assert.equal((await managed('skills/install', 'POST')).status, 404);
  const employeeRoute = (name, user = 'alice', method = 'GET', body = {}) => fetch(base() + '/_moss-auth/api/v1/' + name, {
    method, headers: { 'X-Moss-Environment': personal.id, 'X-Moss-Host-Token': personal.controlToken, Authorization: 'Bearer ' + user },
    ...(method === 'GET' ? {} : { body: JSON.stringify(body) }),
  });
  assert.equal((await employeeRoute('server-apps')).status, 200);
  assert.equal((await employeeRoute('server-apps', 'bob')).status, 403);
  assert.equal((await employeeRoute('admin/server-apps/market')).status, 404);
  assert.equal((await employeeRoute('server-app-bindings', 'bob', 'POST')).status, 403);
  assert.equal((await employeeRoute('server-apps/instance/mcp', 'alice', 'POST')).status, 200);
  for (const [name, body] of [['session', { platform_id: 7 }], ['direct-session', { user_id: 'bob' }], ['group-session', { user_ids: ['bob', 'carol'] }]]) {
    assert.deepEqual(await (await employeeRoute('im/' + name, 'alice', 'POST', body)).json(), { url: '/api/v1/im/' + name, user: 'alice', body });
  }
  assert.deepEqual(await (await employeeRoute('im/directory?limit=2&cursor=page2')).json(), { url: '/api/v1/im/directory?limit=2&cursor=page2', user: 'alice', body: null });
  assert.equal((await employeeRoute('im/session', 'bob', 'POST')).status, 403);
  assert.equal((await employeeRoute('im/session')).status, 404);
  const config = await fetch(base() + '/_moss-auth/web-config', { headers: { 'X-Moss-Environment': personal.id, 'X-Moss-Host-Token': personal.controlToken } });
  assert.equal((await config.json()).origin, env.MOSS_WEB_ORIGIN);
  const account = await (await fetch(base() + '/api/auth', { headers: { Cookie: ca } })).json();
  assert.deepEqual(account.account, { userName: 'Server alice', userEmail: 'alice@example.test' });
  for (const requestPath of ['//attacker.invalid/path', '/\\attacker.invalid/path', '/a/..//attacker.invalid/path']) {
    const status = await new Promise((resolve, reject) => {
      const req = http.request(base(), { path: requestPath, headers: { Cookie: ca } }, res => { res.resume(); resolve(res.statusCode); });
      req.on('error', reject); req.end();
    });
    assert.equal(status, 400);
  }

  const loginB = await post('/api/login', { username: 'bob', password: 'test' }); const cb = loginB.headers.get('set-cookie').split(';')[0];
  assert.equal(gateway.store.all().length, 2);
  const savedEnsure = gateway.computers.ensure, savedControl = gateway.computers.control;
  gateway.computers.ensure = async () => { throw new Error('Management login must not start the Host'); };
  let controls = 0;
  gateway.computers.control = async () => { controls++; throw new TypeError('Host unavailable'); };
  const recoveryLogin = await post('/api/login', { username: 'alice', password: 'test', management: true });
  assert.equal(recoveryLogin.status, 200);
  const recoveryCookie = recoveryLogin.headers.get('set-cookie').split(';')[0];
  assert.equal((await (await fetch(base() + '/api/auth?management=1', { headers: { Cookie: recoveryCookie } })).json()).authenticated, true);
  assert.equal((await fetch(base() + '/api/cloud/snapshots', { headers: { Cookie: recoveryCookie } })).status, 200);
  assert.equal(controls, 0);
  gateway.computers.ensure = savedEnsure; gateway.computers.control = savedControl;
  const response = await fetch(base() + '/api/private?environmentId=bob', { headers: { Cookie: ca, 'X-Moss-Control': 'spoof', Authorization: 'Bearer spoof' } });
  assert.deepEqual(await response.json(), { cookie: 'moss_web=alice', control: null, authorization: null });
  assert.equal(response.headers.get('set-cookie'), null);
  assert.equal((await (await fetch(base() + '/api/private', { headers: { Cookie: cb } })).json()).cookie, 'moss_web=bob');
  const socket = await new Promise((resolve, reject) => {
    const req = http.request(base() + '/api/ws', { headers: { Cookie: ca, Origin: env.MOSS_WEB_ORIGIN, Connection: 'Upgrade', Upgrade: 'websocket' } });
    req.on('upgrade', (_res, socket) => resolve(socket)); req.on('error', reject); req.end();
  });
  socket.on('error', () => {}); socket.resume();
  const closed = new Promise(resolve => socket.once('close', resolve));
  assert.equal((await post('/api/logout', {}, ca)).status, 200); await closed;
  assert.equal((await fetch(base() + '/api/private', { headers: { Cookie: ca } })).status, 401);
  assert.equal(gateway.store.all().length, 2);
  revokedHost = personal.id;
  assert.equal((await post('/api/login', { username: 'alice', password: 'test' })).status, 403);
  revokedHost = null;
  const ids = gateway.store.all().map(r => r.containerId);
  await gateway.close();
  gateway = await startWorkerRuntime({ env, docker: {}, rendererRoot: path.join(dir, 'renderer') }); adapters();
  assert.deepEqual(gateway.store.all().map(r => r.containerId), ids);
  assert.equal((await fetch(base() + '/api/auth', { headers: { Cookie: cb } })).status, 200);
  assert.equal((await (await fetch(base() + '/api/auth', { headers: { Cookie: cb } })).json()).authenticated, false);
});

test('gateway executable starts through the versioned image symlink', async t => {
  const { spawn } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-gateway-launch-'));
  const launcher = path.join(dir, 'gateway.mjs');
  await fs.symlink(fileURLToPath(new URL('../gateway.mjs', import.meta.url)), launcher);
  const child = spawn(process.execPath, [launcher], { env: { ...process.env, MOSS_CLOUD_STATE: path.join(dir, 'state'), MOSS_WEB_ORIGIN: 'http://localhost', MOSS_WEB_AUTH_SERVER: 'http://localhost', MOSS_WEB_IMAGE: 'unused-test-image', MOSS_LOCAL_WORKER_ENABLED: '0', MOSS_WEB_PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(async () => { child.kill(); await fs.rm(dir, { recursive: true, force: true }); });
  let errors = ''; child.stderr.on('data', data => errors += data);
  const exited = new Promise(resolve => child.once('exit', resolve));
  await new Promise((resolve, reject) => {
    child.stdout.on('data', data => { if (String(data).includes('Gateway ready')) resolve(); });
    child.once('error', reject); child.once('exit', code => reject(new Error(`Exited before listening: ${code}: ${errors}`)));
  });
  child.kill('SIGTERM'); assert.equal(await exited, 0);
});

test('opaque OAuth and resource routes select the registered Host without login cookies; port origins cannot route root APIs', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-gateway-callback-'));
  const received = [];
  const host = http.createServer((req, res) => {
    received.push({ path: req.url, cookie: req.headers.cookie, host: req.headers.host, method: req.method, range: req.headers.range });
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Range' }); res.end(); return; }
    if (req.headers.range === 'bytes=2-5') { res.writeHead(206, { 'Content-Range': 'bytes 2-5/10' }); res.end('2345'); return; }
    res.end('bound-host');
  });
  const hostBase = await listen(host);
  const env = { MOSS_CLOUD_STATE: dir, MOSS_WEB_ORIGIN: 'https://portal.example', MOSS_WEB_PREVIEW_DOMAIN: 'preview.example', MOSS_WEB_AUTH_SERVER: 'https://auth.example', MOSS_WEB_IMAGE: 'test', MOSS_WEB_HOST: '127.0.0.1', MOSS_WEB_PORT: '0' };
  const gateway = await startWorkerRuntime({ env, docker: {}, rendererRoot: dir });
  t.after(async () => { await gateway.close(); await new Promise(resolve => host.close(resolve)); await fs.rm(dir, { recursive: true, force: true }); });
  const row = gateway.store.ensure({ user: { id: 'alice' }, organization: { id: 'org' } });
  gateway.computers.target = async selected => { assert.equal(selected.id, row.id); return hostBase; };
  const base = `http://127.0.0.1:${gateway.server.address().port}`;
  const register = (kind, body, token = row.controlToken) => fetch(base + '/_moss-auth/' + kind + '/register', { method: 'POST', headers: { 'X-Moss-Environment': row.id, 'X-Moss-Host-Token': token }, body: JSON.stringify(body) });
  const state = 's'.repeat(43);
  assert.equal((await register('oauth', { state, expiresAt: Date.now() + 60000 }, 'wrong')).status, 403);
  assert.equal((await register('oauth', { state, expiresAt: Date.now() + 60000 })).status, 200);
  const callback = `/api/oauth/callback?state=${state}&code=test`;
  assert.equal(await (await fetch(base + callback)).text(), 'bound-host');
  assert.equal(received.at(-1).cookie, undefined);
  assert.equal((await fetch(base + callback)).status, 400);
  const resource = 'r'.repeat(43);
  assert.equal((await register('resources', { token: resource, expiresAt: Date.now() + 60000 })).status, 200);
  assert.equal(await (await fetch(base + `/_moss/resource/${resource}/assets/a.js`)).text(), 'bound-host');
  const ranged = await fetch(base + `/_moss/resource/${resource}/assets/a.js`, { headers: { Range: 'bytes=2-5' } });
  assert.equal(ranged.status, 206); assert.equal(ranged.headers.get('content-range'), 'bytes 2-5/10'); assert.equal(await ranged.text(), '2345');
  assert.equal(received.at(-1).range, 'bytes=2-5');
  const preflight = await fetch(base + `/_moss/resource/${resource}/assets/a.js`, { method: 'OPTIONS' });
  assert.equal(preflight.status, 204); assert.equal(received.at(-1).method, 'OPTIONS');
  assert.equal((await fetch(base + `/_moss/resource/${'x'.repeat(43)}/assets/a.js`)).status, 404);
  const port = 'a'.repeat(48);
  assert.equal((await register('ports', { token: port, expiresAt: Date.now() + 60000 })).status, 200);
  const preview = await new Promise((resolve, reject) => { const req = http.get(base + '/api/auth', { headers: { Host: port + '.preview.example', Cookie: 'moss_cloud=never-forward' } }, res => { let body = ''; res.on('data', chunk => body += chunk); res.on('end', () => resolve(body)); }); req.on('error', reject); });
  assert.equal(preview, 'bound-host'); assert.equal(received.at(-1).path, `/_moss/port/${port}/api/auth`); assert.equal(received.at(-1).cookie, undefined);
});

test('cloud heartbeat supplies a private streaming Router endpoint with the user key', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-router-'));
  const backend = http.createServer(async (req, res) => {
    if (req.url === '/api/v1/hosts/heartbeat') {
      return respond(res, { modelConfig: { model: 'example', apiKey: 'user-token', url: 'https://public.example' } });
    }
    assert.equal(req.url, '/v1/messages?beta=true');
    assert.equal(req.headers['x-api-key'], 'user-token');
    assert.equal(req.headers.cookie, undefined);
    let body = '';
    for await (const chunk of req) body += chunk;
    assert.deepEqual(JSON.parse(body), { model: 'example' });
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write('data: first\n\n');
    req.socket.once('close', () => res.destroy());
  });
  const upstream = await listen(backend);
  const gateway = await startWorkerRuntime({ env: {
    MOSS_WEB_ORIGIN: 'https://moss.example', MOSS_WEB_AUTH_SERVER: upstream, MOSS_WEB_IMAGE: 'test',
    MOSS_CLOUD_MODEL_UPSTREAM: upstream, MOSS_CLOUD_MODEL_PORT: '0', MOSS_CLOUD_STATE: dir,
    MOSS_WEB_HOST: '127.0.0.1', MOSS_WEB_PORT: '0',
  }, docker: {} });
  t.after(async () => {
    await gateway.close();
    backend.closeAllConnections();
    await new Promise(resolve => backend.close(resolve));
    await fs.rm(dir, { recursive: true, force: true });
  });
  const row = gateway.store.ensure({ user: { id: 'alice' }, organization: { id: 'org' } });
  const response = await fetch(`http://127.0.0.1:${gateway.server.address().port}/_moss-auth/api/v1/hosts/heartbeat`, {
    method: 'POST', headers: { 'X-Moss-Environment': row.id, 'X-Moss-Host-Token': row.controlToken },
    body: JSON.stringify({ id: row.id, kind: 'cloud' }),
  });
  const { modelConfig } = await response.json();
  const url = new URL(modelConfig.url);
  assert.equal(url.hostname, 'moss-cloud-gateway');
  url.hostname = '127.0.0.1';
  assert.equal((await fetch(new URL('/api/user', url))).status, 404);
  assert.equal((await fetch(new URL('/v1/models', url))).status, 401);
  const stream = await fetch(new URL('/v1/messages?beta=true', url), { method: 'POST',
    headers: { 'x-api-key': modelConfig.apiKey, cookie: 'private' }, body: JSON.stringify({ model: modelConfig.model }),
    signal: AbortSignal.timeout(5000) });
  const reader = stream.body.getReader();
  assert.equal(new TextDecoder().decode((await reader.read()).value), 'data: first\n\n');
  await reader.cancel();
});

test('the controller cannot allocate a local environment when its Worker pool is empty', async t => {
  const { startGateway } = await import('../gateway.mjs');
  const { DatabaseSync } = await import('node:sqlite');
  const state = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-controller-'));
  const auth = http.createServer((req, res) => respond(res, req.url === '/api/v1/auth/me' ? { user: { id: 'alice' } } : { hosts: [] }));
  const origin = 'https://portal.example';
  const gateway = await startGateway({ env: {
    MOSS_WEB_AUTH_SERVER: await listen(auth), MOSS_WEB_IMAGE: 'test', MOSS_LOCAL_WORKER_ENABLED: '0',
    MOSS_CLOUD_STATE: state, MOSS_WEB_ORIGIN: origin, MOSS_WEB_HOST: '127.0.0.1', MOSS_WEB_PORT: '0'
  } });
  t.after(async () => {
    await gateway.close();
    await new Promise(resolve => auth.close(resolve));
    await fs.rm(state, { recursive: true, force: true });
  });
  const base = 'http://127.0.0.1:' + gateway.server.address().port;
  const response = await fetch(base + '/api/desktop/login', {
    method: 'POST', headers: { Origin: origin, Authorization: 'Bearer test' }, body: '{}'
  });
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /没有可用的云电脑节点/);
  assert.equal((await fetch(base + '/v1/environments')).status, 404);
  assert.equal((await fetch(base + '/_moss-auth/web-config')).status, 404);
  const db = new DatabaseSync(path.join(state, 'environments.sqlite'), { readOnly: true });
  try {
    assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name='environments'").get(), undefined);
    assert.equal(db.prepare('SELECT count(*) AS n FROM worker_placements').get().n, 0);
  } finally { db.close(); }
});
