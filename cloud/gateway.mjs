import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomBytes } from 'node:crypto';
import { ControllerStore } from './store.mjs';
import { WorkerPool } from './worker-pool.mjs';
import { createIdentityProvider } from './identity.mjs';
import { checkHostAccess, createLoginHandler, loginRoute, serveLoginAsset } from './login.mjs';
import { json, readJson } from './http.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
const renderer = fileURLToPath(new URL('../ui/dist/renderer', import.meta.url));

export async function startGateway({ env = process.env, rendererRoot = renderer } = {}) {
  const origin = env.MOSS_WEB_ORIGIN;
  const authBase = env.MOSS_WEB_AUTH_SERVER?.replace(/\/$/, '');
  if (!origin || new URL(origin).origin !== origin) throw new Error('MOSS_WEB_ORIGIN must be an exact origin');
  if (!authBase) throw new Error('Worker router requires Moss account authentication');
  if (!env.MOSS_WEB_IMAGE) throw new Error('MOSS_WEB_IMAGE is required');
  const capacity = Number(env.MOSS_CLOUD_MAX_USERS ?? 20);
  if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > 10000) throw new Error('Invalid Worker capacity');
  const stateRoot = env.MOSS_CLOUD_STATE || '/state';
  const store = new ControllerStore(stateRoot, { maxUsers: capacity });
  store.acquire();
  const pool = new WorkerPool(store, stateRoot, env);
  pool.registerLocal();
  const identityProvider = await createIdentityProvider({ stateRoot, authBase });
  const sessions = new Map();
  const sockets = new Set();
  let closing = false;

  function forget(id) {
    const session = sessions.get(id);
    if (session) for (const socket of session.sockets) socket.destroy();
    sessions.delete(id);
  }
  async function establishSession(token, expiresIn, management) {
    if (!token) throw Object.assign(new Error('认证中心未返回凭据'), { status: 401 });
    const identity = await identityProvider.request('/api/v1/auth/me', null, token);
    const owner = JSON.stringify([identity.organization?.id || '', identity.user.id]);
    const environmentId = 'env-' + hash(owner).slice(0, 24);
    await checkHostAccess(authBase, token, { id: environmentId });
    const node = await pool.place(identity);
    const cookie = await pool.login(node, token, management);
    const id = randomBytes(32).toString('base64url');
    const expiresAt = Date.now() + Math.min(Number(expiresIn) || 3600, 43200) * 1000;
    if (sessions.size >= 1000) forget(sessions.keys().next().value);
    sessions.set(id, { nodeId: node.id, environmentId, cookie, expiresAt, sockets: new Set() });
    return { id, expiresAt };
  }
  const login = createLoginHandler({ env, origin, authBase, identityProvider, establishSession });
  function sessionFor(req) {
    const id = /(?:^|;\s*)moss_cloud=([\w-]+)/.exec(req.headers.cookie || '')?.[1];
    const session = sessions.get(id);
    if (session && session.expiresAt > Date.now()) return { id, session };
    if (session) forget(id);
  }
  const previewDomain = env.MOSS_WEB_PREVIEW_DOMAIN?.toLowerCase();
  async function route(req, url) {
    const hostname = String(req.headers.host || '').split(':')[0].toLowerCase();
    let key, kind;
    if (previewDomain && hostname.endsWith('.' + previewDomain)) {
      kind = 'port';
      key = /^([a-f0-9]{48})$/.exec(hostname.slice(0, -previewDomain.length - 1))?.[1];
    } else if (url.pathname === '/api/oauth/callback') {
      kind = 'oauth';
      key = /^[\w-]{16,256}$/.exec(url.searchParams.get('state') || '')?.[0];
    } else if (url.pathname.startsWith('/_moss/resource/')) {
      kind = 'resource';
      key = /^\/_moss\/resource\/([\w-]{43})\//.exec(url.pathname)?.[1];
    }
    if (kind) {
      const node = key && await pool.publicRoute(hash(key), kind);
      if (!node) throw Object.assign(new Error('云电脑链接已失效'), { status: kind === 'oauth' ? 400 : 404 });
      return { node };
    }
    if (['/api/login','/api/desktop/login','/api/login/oidc','/api/oidc/callback','/healthz'].includes(url.pathname)) return;
    const auth = sessionFor(req);
    if (auth) return { ...auth, node: pool.get(auth.session.nodeId) };
  }
  function requestURL(req) {
    store.assertLease();
    if (closing) throw Object.assign(new Error('Gateway is restarting'), { status: 503 });
    if (!req.url.startsWith('/') || req.url.startsWith('//')) throw Object.assign(new Error('Invalid request URL'), { status: 400 });
    const url = new URL(req.url, origin);
    if (url.origin !== origin || url.pathname.startsWith('//')) throw Object.assign(new Error('Invalid request URL'), { status: 400 });
    if (url.pathname.startsWith('/v1/') || url.pathname.startsWith('/_moss-auth/')) throw Object.assign(new Error('Not found'), { status: 404 });
    if (url.pathname.startsWith('/internal/') || url.pathname.startsWith('/_cloud/')) throw Object.assign(new Error('Forbidden'), { status: 403 });
    return url;
  }
  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    try {
      const url = requestURL(req);
      if (url.pathname === '/_moss/worker-join' && req.method === 'POST') {
        const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization || '');
        if (!token) return json(res, 403, { error: '需要加入凭据' });
        return json(res, 200, await pool.redeem(token[1], await readJson(req)));
      }
      const remote = await route(req, url);
      if (remote) {
        // Management and mobile pages belong to the gateway renderer. Personal
        // computers may run a different release and serve their own assets.
        if (remote.session && ['GET', 'HEAD'].includes(req.method)) {
          if ((url.pathname === '/' && url.searchParams.get('window') === 'cloud-environment') ||
              ['/m', '/m/', '/m/index.html', '/m/Moss-Android.apk'].includes(url.pathname))
            return await serveLoginAsset(req, res, origin, rendererRoot);
          if (url.pathname.startsWith('/assets/') && await fsp.stat(path.join(rendererRoot, url.pathname.slice(1))).then(info => info.isFile(), () => false))
            return await serveLoginAsset(req, res, origin, rendererRoot);
        }
        if (remote.id && url.pathname === '/api/logout' && req.method === 'POST' && req.headers.origin === origin) {
          forget(remote.id);
          res.setHeader('Set-Cookie', 'moss_cloud=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0');
        }
        return pool.forward(remote.node, req, res, remote.session?.cookie);
      }
      if (url.pathname === '/healthz') return json(res, 200, { ok: true, mode: 'cloud' });
      if (loginRoute(req.method, url.pathname)) return await login.handle(req, res, url);
      if (!['GET', 'HEAD'].includes(req.method) && req.headers.origin !== origin) return json(res, 403, { error: '请求来源无效。' });
      if (url.pathname === '/api/auth') return json(res, 200, { authenticated: false, mode: 'server', managed: true, hostUnavailable: false, account: null, environment: null });
      if (url.pathname === '/api/logout' && req.method === 'POST') {
        res.setHeader('Clear-Site-Data', '"cache", "storage"');
        res.setHeader('Set-Cookie', 'moss_cloud=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0');
        return json(res, 200, { ok: true });
      }
      if (url.pathname.startsWith('/api/') || !['GET', 'HEAD'].includes(req.method)) return json(res, 401, { error: '请先登录。' });
      return await serveLoginAsset(req, res, origin, rendererRoot);
    } catch (error) {
      if (res.headersSent) res.destroy();
      else json(res, error.status || 503, { error: error.message });
    }
  });
  server.on('upgrade', async (req, socket, head) => {
    try {
      const remote = await route(req, requestURL(req));
      if (!remote || closing || socket.destroyed) return socket.destroy();
      sockets.add(socket);
      remote.session?.sockets.add(socket);
      socket.once('close', () => { sockets.delete(socket); remote.session?.sockets.delete(socket); });
      pool.forward(remote.node, req, socket, remote.session?.cookie, head);
    } catch { socket.destroy(); }
  });
  async function manage(req, res, nodesOnly) {
    try {
      store.assertLease();
      if (closing) return json(res, 503, { error: 'Gateway is restarting' });
      if (req.url === '/workers' && req.method === 'GET') return json(res, 200, await pool.status());
      if (req.url === '/workers' && req.method === 'POST') return json(res, 200, await pool.add(await readJson(req)));
      if (req.url === '/workers' && req.method === 'PATCH') {
        const { id, capacity, accepting } = await readJson(req);
        return json(res, 200, pool.configure(id, capacity, accepting));
      }
      if (req.url === '/workers/tickets' && req.method === 'POST') return json(res, 201, pool.issueTicket());
      if ((req.url === '/workers/environments' || (!nodesOnly && req.url === '/environments')) && req.method === 'GET')
        return json(res, 200, await pool.environments());
      if (!nodesOnly && req.method === 'POST' && ['/stop', '/upgrade'].includes(req.url)) {
        const { id, image } = await readJson(req);
        const placement = pool.placements().find(row => row.id === id);
        if (!placement) return json(res, 404, { error: '没有找到此云电脑的 Worker 分配记录' });
        const result = await pool.json(pool.get(placement.workerId), '/v1' + req.url, { id, image }, {}, 600000);
        if (req.url === '/stop') for (const [key, s] of sessions) if (s.environmentId === id) forget(key);
        return json(res, 200, result.body);
      }
      if (req.url === '/workers') return json(res, 405, { error: 'Method not allowed' });
      return json(res, 404, { error: 'Unknown command' });
    } catch (error) { json(res, 409, { error: error.message }); }
  }
  async function adminSocket(socketPath, nodesOnly) {
    await fsp.rm(socketPath, { force: true });
    const listener = http.createServer((req, res) => manage(req, res, nodesOnly));
    await new Promise((resolve, reject) => { listener.once('error', reject); listener.listen(socketPath, resolve); });
    await fsp.chmod(socketPath, 0o600);
    return listener;
  }
  const admin = await adminSocket(path.join(stateRoot, 'admin.sock'), false);
  const workerAdmin = env.MOSS_WORKER_ADMIN_SOCKET && await adminSocket(env.MOSS_WORKER_ADMIN_SOCKET, true);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(Number(env.MOSS_WEB_PORT || 43128), env.MOSS_WEB_HOST || '0.0.0.0', resolve);
  });
  const cleanup = setInterval(() => {
    login.expire();
    for (const [id, session] of sessions) if (session.expiresAt < Date.now()) forget(id);
  }, 10000);
  let syncing = false;
  async function syncTargets() {
    if (syncing || closing || !env.MOSS_WEB_IMAGE_ID) return;
    syncing = true;
    try {
      await Promise.all(pool.nodes().map(async ({ id }) => {
        try { await pool.syncTarget(pool.get(id)); }
        catch (error) { console.error('[cloud release]', id, error.message); }
      }));
    } finally { syncing = false; }
  }
  void syncTargets();
  const targetTimer = setInterval(syncTargets, 60000);
  return { server, pool, async close() {
    closing = true;
    clearInterval(cleanup);
    clearInterval(targetTimer);
    for (const socket of sockets) socket.destroy();
    await Promise.all([server, admin, workerAdmin].filter(Boolean).map(s => new Promise(resolve => s.close(resolve))));
    store.close();
  } };
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const gateway = await startGateway();
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => { await gateway.close(); process.exit(0); });
  console.log('[moss-cloud] Gateway ready');
}
