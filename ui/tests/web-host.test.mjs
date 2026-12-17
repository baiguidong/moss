import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { WebSocket } from 'ws';
import { createDesktopTunnel } from '../src/web/desktop-tunnel.mjs';
import { startWebServer } from '../src/web/server.mjs';
import { createRequestRegistry } from '../src/host/request-registry.mjs';
import { createOperationStore } from '../src/web/operation-store.mjs';
import { createWebAuth } from '../src/web/auth.mjs';
import { getServerAccountMode, isServerAccountSignedIn } from '../src/shared/server-account-mode.mjs';
import { createMossClient } from '../src/client/moss-client.mjs';
import { createElectronTransport } from '../src/client/electron-transport.mjs';
import { stringifyWire, parseWire } from '../src/client/wire.mjs';

const token = 'test-only-access-key-with-enough-entropy';
function request(method, ...args) { return { type: 'request', id: randomUUID(), createdAt: Date.now(), method, args }; }
function mailbox(ws) {
  const queued = [];
  const waits = [];
  ws.on('message', data => {
    const message = parseWire(String(data));
    const index = waits.findIndex(entry => entry.match(message));
    if (index >= 0) waits.splice(index, 1)[0].resolve(message);
    else queued.push(message);
  });
  return (match = () => true) => {
    const index = queued.findIndex(match);
    if (index >= 0) return Promise.resolve(queued.splice(index, 1)[0]);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for WebSocket response')), 5000);
      waits.push({ match, resolve: value => { clearTimeout(timer); resolve(value); } });
    });
  };
}

test('authenticated Host: shared handlers, reconnect without duplicate execution, files and logout', async t => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-web-test-'));
  const renderer = path.join(home, 'renderer'); await fs.mkdir(renderer); await fs.writeFile(path.join(renderer, 'index.html'), '<h1>Moss</h1>');
  const registry = createRequestRegistry();
  let executions = 0; let finish;
  registry.handle('agent:send', async context => {
    assert.equal(context.transport, 'web'); assert.equal(context.sender, undefined);
    executions++; await new Promise(resolve => { finish = resolve; }); return { done: true };
  });
  registry.handle('agent:get-status', () => ({ local: true }));
  const server = await startWebServer({ registry, home, rendererRoot: renderer, env: { MOSS_WEB_TOKEN: token, MOSS_WEB_PORT: '0' } });
  const origin = `http://127.0.0.1:${server.address.port}`;
  const sockets = [];
  t.after(async () => { finish?.(); sockets.forEach(ws => ws.terminate()); await server.close(); await fs.rm(home, { recursive: true, force: true }); });
  assert.equal((await fetch(`${origin}/api/files?path=/etc/passwd`)).status, 401);
  assert.equal((await fetch(`${origin}/api/file-browser`)).status, 401);
  assert.equal((await fetch(`${origin}/api/login`, { method: 'POST', headers: { Origin: 'https://evil.example' }, body: JSON.stringify({ token }) })).status, 403);
  const login = await fetch(`${origin}/api/login`, { method: 'POST', headers: { Origin: origin }, body: JSON.stringify({ token }) });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.match(login.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  async function connect() {
    const ws = new WebSocket(origin.replace('http:', 'ws:') + '/api/ws', { headers: { Cookie: cookie, Origin: origin } }); sockets.push(ws);
    const next = mailbox(ws);
    await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
    ws.send(stringifyWire({ type: 'hello', version: 1 })); await next(message => message.type === 'ready');
    return { ws, next };
  }
  const first = await connect();
  const send = request('agent:send', { sessionId: 'one', prompt: 'hello' });
  first.ws.send(stringifyWire(send));
  while (!finish) await new Promise(resolve => setTimeout(resolve, 5));
  const concurrent = request('agent:send', { sessionId: 'one', prompt: 'another turn' });
  first.ws.send(stringifyWire(concurrent));
  assert.equal((await first.next(message => message.id === concurrent.id)).ok, false);
  assert.equal(executions, 1);
  first.ws.terminate();
  const second = await connect(); second.ws.send(stringifyWire(send));
  finish();
  assert.equal((await second.next(message => message.id === send.id)).value.done, true);
  assert.equal(executions, 1);
  second.ws.send(stringifyWire({ ...send, args: [{ prompt: 'different' }] }));
  assert.equal((await second.next(message => message.id === send.id)).ok, false);
  const blocked = request('update:install', {}); second.ws.send(stringifyWire(blocked));
  assert.equal((await second.next(message => message.id === blocked.id)).ok, false);
  registry.publish('agent:state', { busy: false });
  assert.equal((await second.next(message => message.type === 'event')).payload.busy, false);
  const upload = await fetch(`${origin}/api/upload?name=note.html`, { method: 'POST', headers: { Origin: origin, Cookie: cookie }, body: '<script>bad()</script>' });
  const file = await upload.json(); assert.equal(upload.status, 200);
  const download = await fetch(`${origin}/api/files?path=${encodeURIComponent(file.path)}`, { headers: { Cookie: cookie, Range: 'bytes=0-6' } });
  assert.equal(download.status, 206); assert.equal(await download.text(), '<script');
  assert.match(download.headers.get('content-disposition'), /^attachment/);
  assert.match(download.headers.get('content-security-policy'), /sandbox/);
  const browse = await fetch(`${origin}/api/file-browser?path=${encodeURIComponent(path.dirname(file.path))}`, { headers: { Cookie: cookie } });
  assert.equal(browse.status, 200);
  assert.equal((await browse.json()).entries[0].path, file.path);
  const selection = { method: 'POST', headers: { Cookie: cookie, Origin: origin }, body: JSON.stringify({ kind: 'file', paths: [file.path] }) };
  assert.equal((await fetch(`${origin}/api/file-browser/selection`, { ...selection, headers: { Cookie: cookie, Origin: 'https://evil.example' } })).status, 403);
  assert.equal((await (await fetch(`${origin}/api/file-browser/selection`, selection)).json())[0].path, file.path);
  assert.equal((await fetch(`${origin}/api/file-browser?path=relative`, { headers: { Cookie: cookie } })).status, 400);
  await fetch(`${origin}/api/logout`, { method: 'POST', headers: { Cookie: cookie, Origin: origin } });
  assert.equal((await fetch(`${origin}/api/files?path=${encodeURIComponent(file.path)}`, { headers: { Cookie: cookie } })).status, 401);
  assert.equal((await fetch(`${origin}/api/file-browser`, { headers: { Cookie: cookie } })).status, 401);
});

test('operation results persist across Host restart and cannot change payload', async t => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-web-ops-')); t.after(() => fs.rm(home, { recursive: true, force: true }));
  const file = path.join(home, 'ops.sqlite'); const principal = { userId: 'one' }; const req = request('agent:create-session', {});
  let store = createOperationStore(file); let count = 0;
  assert.deepEqual(await store.run(req, principal, () => ++count), { ok: true, value: 1 }); await store.close();
  store = createOperationStore(file);
  assert.deepEqual(await store.run(req, principal, () => ++count), { ok: true, value: 1 });
  assert.equal(count, 1); await store.close();
});

test('Moss Server authentication only accepts the configured owner', async () => {
  const routes = [];
  const auth = createWebAuth({ home: '/unused', env: { MOSS_WEB_AUTH_SERVER: 'https://auth.example', MOSS_WEB_OWNER_ID: 'owner' }, fetchImpl: async url => {
    routes.push(url);
    return Response.json(url.endsWith('/login') ? { access_token: 'token', expires_in: 100 } : { user: { id: 'another-user' } });
  } });
  await assert.rejects(auth.login({ username: 'another-user', password: 'secret' }), /不属于/);
  assert.deepEqual(routes, ['https://auth.example/api/v1/auth/login', 'https://auth.example/api/v1/auth/me']);
});

test('a persistent App uses a live portal login for owner requests without a browser request context', async () => {
  const auth = createWebAuth({ home: '/unused', env: { MOSS_WEB_AUTH_SERVER: 'https://cloud.example/_moss-auth', MOSS_WEB_OWNER_ID: 'owner',
    MOSS_WEB_OWNER_ORG_ID: 'org', MOSS_ENVIRONMENT_ID: 'personal', MOSS_WEB_CONTROL_TOKEN: 'host-token' }, fetchImpl: async (url, init) => {
    if (url.endsWith('/api/v1/auth/me')) return Response.json({ user: { id: 'owner' }, organization: { id: 'org' } });
    assert.equal(url, 'https://cloud.example/_moss-auth/api/v1/im/session');
    assert.equal(init.headers['X-Moss-Environment'], 'personal');
    assert.equal(init.headers['X-Moss-Host-Token'], 'host-token');
    assert.equal(init.method, 'POST');
    assert.equal(init.redirect, 'error');
    assert.deepEqual(JSON.parse(init.body), { platform_id: 7 });
    return Response.json({ bearer: init.headers.Authorization });
  } });
  const issue = async () => (await auth.fetchAsOwner('/api/v1/im/session', { method: 'POST', body: JSON.stringify({ platform_id: 7 }) })).json();
  await assert.rejects(issue(), /请登录/);
  const login = accessToken => auth.login({ accessToken }, { trustedToken: true });
  const first = await login('first'), second = await login('second');
  await auth.login({ accessToken: 'expired', expiresIn: -1 }, { trustedToken: true });
  assert.deepEqual(await issue(), { bearer: 'Bearer second' });
  const logout = id => auth.logout({ headers: { cookie: 'moss_web=' + id } });
  logout(second);
  assert.deepEqual(await issue(), { bearer: 'Bearer first' });
  logout(first);
  await assert.rejects(issue(), /请登录/);
});

test('Moss Server account name comes from the authenticated user profile', async () => {
  const auth = createWebAuth({ home: '/unused', env: { MOSS_WEB_AUTH_SERVER: 'https://auth.example', MOSS_WEB_OWNER_ID: 'owner' }, fetchImpl: async url =>
    Response.json(url.endsWith('/login') ? { access_token: 'token', expires_in: 100 } : { user: { id: 'owner', name: 'Server Owner', email: 'owner@example.test' } }),
  });
  const id = await auth.login({ username: 'owner', password: 'secret' });
  const principal = await auth.authenticate({ headers: { cookie: `moss_web=${id}` } });
  assert.deepEqual(principal.account, { userName: 'Server Owner', userEmail: 'owner@example.test' });
});

test('shared client preserves Electron subscriptions and binary document values', async () => {
  const listeners = new Map(); const calls = [];
  const client = createMossClient(createElectronTransport({
    invoke: async (...args) => { calls.push(args); return { ok: true }; },
    on: (method, fn) => listeners.set(method, fn), removeListener: method => listeners.delete(method),
  }));
  await client.createSession({ title: 'hello' }); assert.equal(calls[0][0], 'agent:create-session');
  let value; const off = client.onState(payload => { value = payload; });
  listeners.get('agent:state')({ sender: 'electron-only' }, { busy: true }); assert.deepEqual(value, { busy: true });
  off(); assert.equal(listeners.size, 0);
  const data = new Uint8Array([1, 255, 3]).buffer;
  assert.deepEqual(new Uint8Array(parseWire(stringifyWire({ data })).data), new Uint8Array(data));
  const args = parseWire(stringifyWire([undefined]));
  assert.equal(args[0], undefined);
  assert.equal(((payload = {}) => payload.includeArchived)(...args), undefined);
});

test('maintenance requires control token and blocks active uploads and new RPCs', async t => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-web-drain-'));
  const registry = createRequestRegistry(); registry.handle('agent:get-status', () => ({ local: true }));
  const secret = 'test-control'; let blockers = ['pending permission', 'terminal'];
  const server = await startWebServer({ registry, home, rendererRoot: home, getBlockers: () => blockers,
    env: { MOSS_WEB_TOKEN: token, MOSS_WEB_PORT: '0', MOSS_WEB_CONTROL_TOKEN: secret } });
  t.after(async () => { await server.close(); await fs.rm(home, { recursive: true, force: true }); });
  const origin = `http://127.0.0.1:${server.address.port}`;
  const control = route => fetch(`${origin}/internal/${route}`, { method: route === 'status' ? 'GET' : 'POST', headers: { 'X-Moss-Control': secret } });
  assert.equal((await fetch(`${origin}/internal/status`)).status, 403);
  assert.equal((await control('drain')).status, 400); blockers = [];
  const login = await fetch(`${origin}/api/login`, { method: 'POST', headers: { Origin: origin }, body: JSON.stringify({ token }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  let streamController;
  const body = new ReadableStream({ start(c) { streamController = c; c.enqueue(new TextEncoder().encode('first')); } });
  const upload = fetch(`${origin}/api/upload?name=slow`, { method: 'POST', headers: { Origin: origin, Cookie: cookie }, body, duplex: 'half' });
  for (let attempt = 0; ; attempt++) { if ((await (await control('status')).json()).blockers.length) break; assert.ok(attempt < 100); await new Promise(r => setTimeout(r, 10)); }
  assert.equal((await control('drain')).status, 400);
  streamController.close(); assert.equal((await upload).status, 200);
  assert.equal((await control('drain')).status, 200);
  const ws = new WebSocket(origin.replace('http:', 'ws:') + '/api/ws', { headers: { Cookie: cookie, Origin: origin } });
  t.after(() => ws.terminate()); const next = mailbox(ws);
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  ws.send(stringifyWire({ type: 'hello', version: 1 })); await next(m => m.type === 'ready');
  const req = request('agent:get-status'); ws.send(stringifyWire(req));
  assert.match((await next(m => m.id === req.id)).error, /维护/);
  assert.equal((await control('resume')).status, 200);
  const allowed = request('agent:get-status'); ws.send(stringifyWire(allowed)); assert.equal((await next(m => m.id === allowed.id)).ok, true);
  ws.terminate();
});

test('session text and raster images validate independently, including live events and older history', async t => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-web-images-'));
  const registry = createRequestRegistry();
  const data = Buffer.from('image fixture').toString('base64');
  const event = {
    type: 'user', toolUseResult: { file: { base64: data, type: 'image/jpeg' } },
    message: { content: [{ type: 'tool_result', content: [{ type: 'image', source: { type: 'base64', data, media_type: 'image/jpeg' } }] }] },
  };
  const detail = { id: 'one', sessionId: 'model-transcript-id', history: [event] };
  registry.handle('agent:get-session', (_context, { sessionId }) => sessionId === 'one' ? detail : { id: sessionId, history: [] });
  const server = await startWebServer({ registry, home, rendererRoot: home, env: { MOSS_WEB_TOKEN: token, MOSS_WEB_PORT: '0' } });
  const origin = 'http://127.0.0.1:' + server.address.port;
  t.after(async () => { await server.close(); await fs.rm(home, { recursive: true, force: true }); });
  const login = await fetch(origin + '/api/login', { method: 'POST', headers: { Origin: origin }, body: JSON.stringify({ token }) });
  const headers = { Cookie: login.headers.get('set-cookie').split(';')[0] };
  const url = origin + '/api/session-detail?session=one';
  const response = await fetch(url, { headers });
  const conditional = { ...headers, 'If-None-Match': response.headers.get('etag') };
  const text = await response.text();
  assert.ok(!text.includes(data));
  const projected = parseWire(text).history[0];
  const image = origin + projected.toolUseResult.file.url;
  assert.equal(new URL(image).searchParams.get('session'), detail.id);
  assert.equal(image, origin + projected.message.content[0].content[0].source.url);
  assert.equal((await fetch(image)).status, 401);
  assert.equal((await fetch(image.replace('session=one', 'session=other'), { headers })).status, 404);
  assert.equal(await (await fetch(image, { headers })).text(), 'image fixture');
  assert.equal((await fetch(url, { headers: conditional })).status, 304);
  detail.history.push({ type: 'assistant', message: { content: 'new text' } });
  assert.match(await (await fetch(url, { headers: conditional })).text(), /new text/);
  const ws = new WebSocket(origin.replace('http:', 'ws:') + '/api/ws', { headers: { ...headers, Origin: origin } });
  const next = mailbox(ws);
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  ws.send(stringifyWire({ type: 'hello', version: 1, sessionImages: true }));
  await next(m => m.type === 'ready');
  registry.publish('agent:event', { sessionId: 'one', payload: event });
  assert.deepEqual((await next(m => m.type === 'event')).payload.payload, projected);
  assert.equal(event.toolUseResult.file.base64, data);
  ws.terminate();
});


test('workspace access and Moss account credentials have distinct lifetimes', () => {
  const account = { userName: 'Host user', userEmail: '' };
  assert.equal(isServerAccountSignedIn(getServerAccountMode(null), { enterpriseAccountAccessToken: 'desktop-token' }, null), true);
  assert.equal(isServerAccountSignedIn(getServerAccountMode({ mode: 'server' }), {}, null), true);
  assert.equal(isServerAccountSignedIn(getServerAccountMode({ mode: 'token', account }), {}, null), false);

  const tunnel = getServerAccountMode({ tunnelMode: true, mode: 'server', account });
  assert.equal(tunnel, 'tunnel');
  assert.equal(isServerAccountSignedIn(tunnel, { serverSignedIn: false }, account), false);
  assert.equal(isServerAccountSignedIn(tunnel, { serverSignedIn: true }, null), false);
  assert.equal(isServerAccountSignedIn(tunnel, { serverSignedIn: true }, account), true);
});

test('Web Host routes Moss login according to the workspace authentication mode', async t => {
  const issuer = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(req.url === '/api/v1/auth/login' ? { access_token: 'fixture-token' } : { user: { id: 'owner', name: 'Web User' } }));
  });
  await new Promise(resolve => issuer.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => issuer.close(resolve)));
  for (const { serverLogin, tunnelMode, remoteOAuth, canOpen } of [
    { serverLogin: true, tunnelMode: false, remoteOAuth: true, canOpen: false },
    { serverLogin: false, tunnelMode: true, remoteOAuth: false, canOpen: true },
    { serverLogin: false, tunnelMode: false, remoteOAuth: false, canOpen: false },
    { serverLogin: false, tunnelMode: false, remoteOAuth: true, canOpen: true },
  ]) {
    const home = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-web-account-'));
    const registry = createRequestRegistry();
    let opens = 0;
    registry.handle('agent:remote-authenticate', () => { opens++; return { serverSignedIn: true }; });
    const server = await startWebServer({ registry, home, rendererRoot: home, oauth: { enabled: remoteOAuth },
      env: { MOSS_WEB_TOKEN: token, MOSS_WEB_PORT: '0', MOSS_WEB_TUNNEL_MODE: tunnelMode ? '1' : '0',
        ...(serverLogin ? { MOSS_WEB_AUTH_SERVER: 'http://127.0.0.1:' + issuer.address().port, MOSS_WEB_OWNER_ID: 'owner' } : {}) } });
    t.after(async () => { await server.close(); await fs.rm(home, { recursive: true, force: true }); });
    const origin = 'http://127.0.0.1:' + server.address.port;
    const login = await fetch(origin + '/api/login', { method: 'POST', headers: { Origin: origin }, body: JSON.stringify(serverLogin ? { username: 'owner', password: 'fixture' } : { token }) });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const status = await (await fetch(origin + '/api/auth', { headers: { Cookie: cookie } })).json();
    assert.equal(status.authenticated, true);
    assert.equal(status.mode, serverLogin ? 'server' : 'token');
    assert.deepEqual(status.account, serverLogin ? { userName: 'Web User', userEmail: '' } : null);
    assert.equal(status.tunnelMode, tunnelMode);
    const ws = new WebSocket(origin.replace('http:', 'ws:') + '/api/ws', { headers: { Cookie: cookie, Origin: origin } });
    t.after(() => ws.terminate());
    const next = mailbox(ws);
    await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
    ws.send(stringifyWire({ type: 'hello', version: 1 }));
    await next(message => message.type === 'ready');
    const auth = request('agent:remote-authenticate', { serverUrl: 'https://intranet.example' });
    ws.send(stringifyWire(auth));
    const result = await next(message => message.id === auth.id);
    assert.equal(result.ok, canOpen);
    assert.equal(opens, canOpen ? 1 : 0);
    ws.terminate();
  }
});

test('desktop tunnel shares live sessions and keeps accepted work across restart', { timeout: 10000 }, async t => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-tunnel-'));
  const registry = createRequestRegistry();
  const owner = { appId: 'moss.frp', instanceId: 'test' };
  const origin = 'https://example.test';
  const settings = { enterpriseAccountAccessToken: 'secret', enterpriseAccount: { userPassword: 'secret' }, runtimeModel: { apiKey: 'secret' } };
  const turn = Promise.withResolvers();
  const accepted = Promise.withResolvers();
  let count = 0;
  registry.handle('agent:get-settings', () => settings);
  registry.handle('agent:send', async () => { count++; accepted.resolve(); return turn.promise; });
  registry.handle('agent:get-session', () => ({ id: 'one', history: [], busy: true }));
  const host = createDesktopTunnel({ home, registry, rendererRoot: home, assertWorkAllowed() {},
    createApps: () => ({ handlers: [], close() {}, disconnect() {} }), createBrowser: () => null });
  t.after(async () => { turn.resolve(); await host.shutdown(); await fs.rm(home, { recursive: true, force: true }); });
  const connect = async (info, previous) => {
    const url = 'http://127.0.0.1:' + info.port;
    if (previous) assert.equal((await (await fetch(url + '/api/auth', { headers: { Cookie: previous } })).json()).authenticated, false);
    const response = await fetch(url + '/api/login', { method: 'POST', headers: { Origin: origin }, body: JSON.stringify({ token: info.token }) });
    const cookie = response.headers.get('set-cookie').split(';')[0];
    const ws = new WebSocket(url.replace('http:', 'ws:') + '/api/ws', { headers: { Origin: origin, Cookie: cookie } });
    const next = mailbox(ws);
    await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
    ws.send(stringifyWire({ type: 'hello', version: 1 }));
    await next(message => message.type === 'ready');
    const invoke = req => { ws.send(stringifyWire(req)); return next(msg => msg.id === req.id); };
    return { invoke, next, ws, cookie };
  };
  const first = await connect(await host.start({ origin, owner }));
  const session = { sessionId: 'one' };
  assert.equal((await first.invoke(request('agent:get-session', session))).value.busy, true);
  registry.publish('agent:settings-changed', settings);
  assert.doesNotMatch(JSON.stringify(await first.next()), /secret/);
  assert.doesNotMatch(JSON.stringify(await first.invoke(request('agent:get-settings'))), /secret/);
  assert.equal(settings.enterpriseAccountAccessToken, 'secret');
  assert.equal((await first.invoke(request('app:update-instance', { appId: 'moss.frp' }))).ok, false);
  const send = request('agent:send', session);
  first.ws.send(stringifyWire(send));
  await accepted.promise;
  await assert.rejects(registry.invoke('agent:send', {}, session), /正在处理/);
  await host.stop();
  const second = await connect(await host.start({ origin, owner }), first.cookie);
  turn.resolve({ done: true });
  assert.deepEqual((await second.invoke(send)).value, { done: true });
  assert.equal(count, 1);
});
