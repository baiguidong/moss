import { Readable } from 'node:stream';
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, randomUUID, createHash, timingSafeEqual } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { createModelProxy } from './model-proxy.mjs';
import { WorkerPool } from './worker-pool.mjs';
import { Docker } from './docker.mjs';
import { EnvironmentStore } from './store.mjs';
import { Environments } from './environments.mjs';
import { json, readJson } from './http.mjs';

import { adoptStandalone } from './adoption.mjs';
import { createIdentityProvider } from './identity.mjs';
import { Snapshots } from './snapshots.mjs';
import { normalizeSnapshotPolicy } from '../shared/webui-snapshot-policy.mjs';

const redirect = (res, location) => { res.writeHead(303, { Location: location, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }); res.end(); };
const publicOperation = op => op ? Object.fromEntries(['id', 'environmentId', 'input', 'snapshotId', 'protectionId', 'status', 'phase', 'createdAt', 'updatedAt', 'transferredBytes', 'error', 'resumeError', 'cleanupError'].map(key => [key, op[key]])) : null;
const hash = value => createHash('sha256').update(String(value || '')).digest();
const sameIdentity = (identity, row) => identity.user?.id === row.userId && (identity.organization?.id || '') === row.orgId;
const publicAccount = identity => {
  const user = identity?.user;
  if (!user) return null;
  const userName = [user.name, user.username, user.email, user.id].find(value => typeof value === 'string' && value.trim())?.trim() || '';
  return { userName, userEmail: typeof user.email === 'string' ? user.email.trim() : '' };
};
const publicEnvironment = row => ({ id: row.id, userId: row.userId, orgId: row.orgId, containerId: row.containerId, state: row.state, desiredState: row.desiredState, version: row.version, generation: row.generation || 0, operation: row.operation, automationsPaused: row.automationsPaused, error: row.error, createdAt: row.createdAt });
const number = (value, fallback, min, max) => { const n = Number(value ?? fallback); if (!Number.isFinite(n) || n < min || n > max) throw new Error('Invalid cloud resource limit'); return n; };

export async function startGateway({ env = process.env, docker = new Docker(), rendererRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../ui/dist/renderer') } = {}) {
  const stateRoot = env.MOSS_CLOUD_STATE || '/state';
  const origin = env.MOSS_WEB_ORIGIN;
  if (!origin || new URL(origin).origin !== origin) throw new Error('MOSS_WEB_ORIGIN must be an exact origin');
  const authBase = env.MOSS_WEB_AUTH_SERVER?.replace(/\/$/, '');
  if (!env.MOSS_WEB_IMAGE) throw new Error('MOSS_WEB_IMAGE is required');
  const modelProxy = env.MOSS_CLOUD_MODEL_UPSTREAM ? createModelProxy(env.MOSS_CLOUD_MODEL_UPSTREAM) : null;
  const store = new EnvironmentStore(stateRoot, { maxUsers: number(env.MOSS_CLOUD_MAX_USERS, 20, 1, 10000) });
  store.acquire();
  const workerRuntime = env.MOSS_CLOUD_NODE_RUNTIME === '1';
  const pool = workerRuntime ? null : new WorkerPool(store, stateRoot, env);
  const installationPath = path.join(stateRoot, 'installation-id');
  let installation;
  try { installation = await fsp.readFile(installationPath, 'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; installation = randomUUID().replaceAll('-', ''); await fsp.writeFile(installationPath, installation, { flag: 'wx', mode: 0o600 }); }
  if (!/^[a-f0-9]{32}$/.test(installation)) throw new Error('Invalid installation identity');
  const identityProvider = await createIdentityProvider({ stateRoot, authBase, token: env.MOSS_WEB_TOKEN });
  const authRequest = (_base, endpoint, body, token) => identityProvider.request(endpoint, body, token);
  const computers = new Environments({ store, docker, installation, gatewayContainer: env.MOSS_CLOUD_GATEWAY_CONTAINER || env.HOSTNAME,
    image: env.MOSS_WEB_IMAGE, origin, previewDomain: env.MOSS_WEB_PREVIEW_DOMAIN, cpu: number(env.MOSS_CLOUD_CPUS, 1, 0.1, 256), memoryMb: number(env.MOSS_CLOUD_MEMORY_MB, 1024, 256, 1048576), pids: number(env.MOSS_CLOUD_PIDS, 512, 64, 65536), startupTimeoutMs: number(env.MOSS_CLOUD_STARTUP_TIMEOUT_SECONDS, 300, 30, 900) * 1000 });
  await computers.reconnectNetworks();
  let closing = false;
  const portRoutes = new Map();
  const previewSockets = new Set();
  const previewHeaders = req => {
    const headers = { ...req.headers }; delete headers.authorization;
    const cookie = headers.cookie?.split(';').filter(value => !/^\s*moss_(?:web|cloud)=/i.test(value)).join(';');
    if (cookie) headers.cookie = cookie; else delete headers.cookie;
    for (const key of Object.keys(headers)) if (key.startsWith('x-moss-') || key === 'proxy-authorization') delete headers[key];
    return headers;
  };
  const previewDomain = env.MOSS_WEB_PREVIEW_DOMAIN?.toLowerCase();
  const previewRoute = req => {
    if (!previewDomain) return null;
    const hostname = String(req.headers.host || '').split(':')[0].toLowerCase();
    if (!hostname.endsWith('.' + previewDomain)) return null;
    const token = hostname.slice(0, -(previewDomain.length + 1)), entry = portRoutes.get(token);
    if (!/^[a-f0-9]{48}$/.test(token) || !entry || entry.expiresAt < Date.now()) throw new Error('端口预览已失效');
    const row = store.get(entry.environmentId); if (!row || row.operation || row.desiredState !== 'running') throw new Error('云电脑已停止');
    return { token, row, origin: `https://${hostname}` };
  };
  const resourceRoutes = new Map();
  const oauthCallbacks = new Map();
  const activeProxies = new Map();
  function fence(id) {
    for (const [key, session] of sessions) if (session.environmentId === id) { for (const socket of sockets.get(key) || []) socket.destroy(); session.hostCookie = null; }
    for (const proxy of activeProxies.get(id) || []) proxy.destroy();
    for (const routes of [portRoutes, resourceRoutes, oauthCallbacks]) for (const [key, value] of routes) if (value.environmentId === id) routes.delete(key);
    for (const socket of previewSockets) socket.destroy();
  }
  const snapshots = new Snapshots({ computers, root: env.MOSS_CLOUD_SNAPSHOTS || path.join(stateRoot, 'snapshots'), onFence: fence, getPolicy: async accessToken => {
    if (authBase) try {
      const response = await fetch(`${authBase}/api/v1/webui/snapshot-policy`, { headers: { Authorization: `Bearer ${accessToken}` }, redirect: 'error', signal: AbortSignal.timeout(1500) });
      if (response.ok) { const value = await response.json(); return { policy: normalizeSnapshotPolicy(value), source: value && Object.keys(normalizeSnapshotPolicy()).some(key => Number.isSafeInteger(value[key]) && value[key] > 0) ? 'server' : 'default' }; }
    } catch {}
    return { policy: normalizeSnapshotPolicy(), source: 'default' };
  } });
  const sessions = new Map(); const sockets = new Map(); const loginAttempts = new Map(); const oidcLogins = new Map();
  const getCookie = req => /(?:^|;\s*)moss_cloud=([A-Za-z0-9_-]+)/.exec(req.headers.cookie || '')?.[1];
  function removeSession(id) { sessions.delete(id); for (const socket of sockets.get(id) || []) socket.destroy(); sockets.delete(id); }
  const cleanup = setInterval(() => {
    for (const [id, session] of sessions) if (session.expiresAt < Date.now()) removeSession(id);
    for (const [token, entry] of portRoutes) if (entry.expiresAt < Date.now()) portRoutes.delete(token);
    for (const [token, entry] of resourceRoutes) if (entry.expiresAt < Date.now()) resourceRoutes.delete(token);
    for (const [state, entry] of oauthCallbacks) if (entry.expiresAt < Date.now()) oauthCallbacks.delete(state);
    for (const [state, entry] of oidcLogins) if (entry.expiresAt < Date.now()) oidcLogins.delete(state);
    for (const [ip, attempts] of loginAttempts) if (attempts.until < Date.now()) loginAttempts.delete(ip);
  }, 10000); cleanup.unref();
  async function checkHostAccess(token, row) {
    if (!authBase) return;
    const response = await fetch(`${authBase}/api/v1/hosts`, { headers: { Authorization: `Bearer ${token}` }, redirect: 'error', signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw Object.assign(new Error('无法验证云电脑访问权限'), { status: response.status });
    const host = (await response.json()).hosts?.find(host => host.id === row.id);
    if (host?.access?.allowed === false) throw Object.assign(new Error(host.access.reason || '云电脑已停用'), { status: 403 });
  }
  async function authenticated(req) {
    store.assertLease();
    const id = getCookie(req), session = sessions.get(id);
    if (!session || session.expiresAt < Date.now()) { if (id) removeSession(id); return null; }
    const row = store.get(session.environmentId);
    if (!row) { removeSession(id); return null; }
    if (session.checkedAt + 30000 < Date.now()) {
      try { const identity = await authRequest(authBase, '/api/v1/auth/me', null, session.accessToken); if (!sameIdentity(identity, row)) throw new Error('Identity changed'); await checkHostAccess(session.accessToken, row); session.account = publicAccount(identity); session.checkedAt = Date.now(); }
      catch (error) { if (error.status === 401 || error.status === 403) { removeSession(id); return null; } }
    }
    return { id, session, row };
  }
  async function grant(session, row) {
    await checkHostAccess(session.accessToken, row);
    if (row.generation) await computers.control(row, 'generation', { generation: row.generation });
    session.hostCookie = (await computers.control(row, 'login', { accessToken: session.accessToken })).cookie;
    session.hostGeneration = row.generation || 0;
  }
  async function establishSession(accessToken, expiresIn, management = false) {
    if (!accessToken) throw Object.assign(new Error('认证中心未返回凭据'), { status: 401 });
    const identity = await authRequest(authBase, '/api/v1/auth/me', null, accessToken);
    if (pool && authBase) {
      const environmentId = 'env-' + createHash('sha256').update(JSON.stringify([identity.organization?.id || '', identity.user.id])).digest('hex').slice(0,24);
      await checkHostAccess(accessToken, {id: environmentId});
      const node = await pool.place(identity);
      if (node) {
        const cookie = await pool.login(node, accessToken, management);
        const id = randomBytes(32).toString('base64url');
        const expiresAt = Date.now() + Math.min(Number(expiresIn) || 3600, 43200) * 1000;
        if (sessions.size >= 1000) removeSession(sessions.keys().next().value);
        sessions.set(id, {nodeId:node.id, cookie, environmentId, expiresAt});
        return {id, expiresAt};
      }
    }
    let row = store.ensure(identity);
    await checkHostAccess(accessToken, row);
    if (!management || !row.containerId) {
      try { row = await computers.ensure(identity); }
      catch (error) { row = store.get(row.id); store.update(row.id, { state: row.operation ? row.state : 'error', error: error.message }); }
    }
    const id = randomBytes(32).toString('base64url');
    const session = { environmentId: row.id, accessToken, account: publicAccount(identity), checkedAt: Date.now(), expiresAt: Date.now() + Math.min(Number(expiresIn) || 3600, 43200) * 1000 };
    if (!management && !row.operation && row.state === 'ready') await grant(session, row).catch(() => {});
    if (sessions.size >= 1000) removeSession(sessions.keys().next().value);
    sessions.set(id, session);
    return { id, row, expiresAt: session.expiresAt };
  }
  function proxyHeaders(req, session) {
    const headers = { ...req.headers, cookie: session.hostCookie, host: 'moss-host' };
    // Do not allow Connection tokens to strip credentials or smuggle control headers.
    const upgraded = req.headers.upgrade?.toLowerCase() === 'websocket';
    for (const key of String(headers.connection || '').toLowerCase().split(',').map(s => s.trim())) {
      if (key && key !== 'upgrade') delete headers[key];
    }
    delete headers['transfer-encoding']; delete headers['proxy-connection'];
    headers.connection = upgraded ? 'Upgrade' : 'close';
    headers.cookie = session.hostCookie;
    for (const key of Object.keys(headers)) if (key.startsWith('x-moss-') || key === 'authorization' || key === 'proxy-authorization') delete headers[key];
    return headers;
  }
  async function serveLoginAsset(req, res) {
    const pathname = decodeURIComponent(new URL(req.url, origin).pathname);
    const filename = path.resolve(rendererRoot, pathname === '/' ? 'index.html' : ['/m', '/m/'].includes(pathname) ? 'm/index.html' : `.${pathname}`);
    if (!filename.startsWith(path.resolve(rendererRoot) + path.sep)) return json(res, 403, { error: 'Forbidden' });
    const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.apk': 'application/vnd.android.package-archive' };
    try { if (!(await fsp.stat(filename)).isFile()) throw new Error('Not a file'); }
    catch { return json(res, 404, { error: 'Not found' }); }
    res.writeHead(200, { 'Content-Type': mime[path.extname(filename)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    await pipeline(fs.createReadStream(filename), res);
  }
  function publicLookup(req) {
    const url = new URL(req.url, origin);
    const hostname = String(req.headers.host || '').split(':')[0].toLowerCase();
    if (previewDomain && hostname.endsWith('.' + previewDomain)) {
      const key = hostname.slice(0,-previewDomain.length-1);
      if (/^[a-f0-9]{48}$/.test(key) && !portRoutes.has(key)) return {key,kind:'port'};
    }
    if (url.pathname === '/api/oauth/callback') {
      const key = url.searchParams.get('state');
      if (/^[\w-]{16,256}$/.test(key || '') && !oauthCallbacks.has(key)) return {key,kind:'oauth'};
    }
    const token = /^\/_moss\/resource\/([\w-]{43})\//.exec(url.pathname)?.[1];
    if (token && !resourceRoutes.has(token)) return {key:token,kind:'resource'};
  }
  async function remoteRoute(req) {
    if (!pool || !req.url.startsWith('/') || req.url.startsWith('//')) return null;
    const pathname = new URL(req.url,origin).pathname;
    if (pathname.startsWith('/v1/') || pathname.startsWith('/_moss-auth/')) return null;
    const lookup = publicLookup(req);
    if (lookup) {
      const node = await pool.publicRoute(hash(lookup.key).toString('hex'),lookup.kind);
      return node ? {node} : null;
    }
    if (pathname === '/api/oauth/callback' || pathname.startsWith('/_moss/resource/') ||
        (previewDomain && String(req.headers.host || '').split(':')[0].toLowerCase().endsWith('.' + previewDomain))) return null;
    if (['/api/login','/api/desktop/login','/api/login/oidc','/api/oidc/callback','/healthz'].includes(pathname)) return null;
    const id=getCookie(req), session=sessions.get(id);
    if (session?.nodeId && session.expiresAt > Date.now()) return {node:pool.get(session.nodeId),cookie:session.cookie,id};
    return null;
  }
  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer');
    try {
      store.assertLease();
      if (closing) return json(res, 503, { error: 'Gateway is restarting' });
      if (!req.url.startsWith('/') || req.url.startsWith('//')) return json(res, 400, { error: 'Invalid request URL' });
      const pathname = new URL(req.url,origin).pathname;
      if (workerRuntime && !['127.0.0.1','::ffff:127.0.0.1','::1'].includes(req.socket.remoteAddress) && !pathname.startsWith('/_moss-auth/')) return json(res,403,{error:'Worker transport required'});
      if (pathname === '/_moss/worker-join' && pool && req.method === 'POST') {
        const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization || '');
        if (!token) return json(res,403,{error:'需要加入凭据'});
        return json(res,200,await pool.redeem(token[1],await readJson(req)));
      }
      if (pathname.startsWith('/v1/')) {
        if (workerRuntime && pathname === '/v1/environments' && req.method === 'GET')
          return json(res,200,store.all().map(publicEnvironment));
        if (workerRuntime && req.method === 'POST' && ['/v1/stop','/v1/upgrade'].includes(pathname)) {
          const {id,image}=await readJson(req);
          const result=pathname === '/v1/stop' ? await computers.stop(id) : await computers.upgrade(id,image);
          if (pathname === '/v1/stop') for (const [key,session] of sessions) if (session.environmentId===id) removeSession(key);
          return json(res,200,publicEnvironment(result));
        }
        if (workerRuntime && req.method === 'POST' && pathname === '/v1/route') {
          const {key,kind} = await readJson(req);
          const routes = {port:portRoutes,resource:resourceRoutes,oauth:oauthCallbacks}[kind];
          return json(res,200,{found:routes instanceof Map && [...routes.keys()].some(k=>hash(k).toString('hex')===key)});
        }
        return json(res,404,{error:'Not found'});
      }
      const remote = await remoteRoute(req);
      if (remote) {
        if (pathname === '/api/logout' && req.method === 'POST' && req.headers.origin === origin) {
          removeSession(remote.id);
          res.setHeader('Set-Cookie','moss_cloud=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0');
        }
        pool.forward(remote.node, req, res, remote.cookie); return;
      }
      const preview = previewRoute(req);
      if (preview) {
        if (!['GET', 'HEAD'].includes(req.method) && req.headers.origin !== preview.origin) return json(res, 403, { error: 'Invalid preview origin' });
        const target = new URL(`/_moss/port/${preview.token}${req.url}`, await computers.target(preview.row));
        const headers = previewHeaders(req);
        const upstream = http.request(target, { method: req.method, headers }, response => { res.writeHead(response.statusCode, response.headers); response.on('error', () => res.destroy()); response.pipe(res); });
        upstream.on('error', () => { if (!res.headersSent) json(res, 502, { error: 'Port unavailable' }); else res.destroy(); });
        upstream.setTimeout(60000, () => upstream.destroy()); req.on('aborted', () => upstream.destroy()); res.on('close', () => upstream.destroy()); req.pipe(upstream); return;
      }
      const url = new URL(req.url, origin);
      if (url.origin !== origin || url.pathname.startsWith('//')) return json(res, 400, { error: 'Invalid request URL' });
      if (url.pathname === '/healthz') {
        return json(res, 200, workerRuntime ? { ok: true, mode: 'worker', protocol: 1, capacity:store.maxUsers } : { ok: true, mode:'cloud' });
      }
      if (req.method === 'GET' && url.pathname === '/api/login/oidc') {
        if (!authBase) return json(res, 400, { error: '当前部署未配置 Moss 账号认证。' });
        const state = randomBytes(32).toString('base64url');
        const verifier = randomBytes(48).toString('base64url');
        const challenge = createHash('sha256').update(verifier, 'ascii').digest('base64url');
        const redirectUri = `${origin}/api/oidc/callback`;
        const returnTo = url.searchParams.get('returnTo') === '/m' ? '/m' : '/';
        oidcLogins.set(state, { verifier, redirectUri, returnTo, expiresAt: Date.now() + 10 * 60_000 });
        const authorization = new URL(`${env.MOSS_OIDC_ISSUER || origin}/oidc/authorize`);
        authorization.search = new URLSearchParams({ client_id: env.MOSS_OIDC_WEB_CLIENT_ID || 'moss-web', redirect_uri: redirectUri, response_type: 'code', scope: 'openid profile email', state, code_challenge: challenge, code_challenge_method: 'S256' }).toString();
        return redirect(res, authorization.toString());
      }
      if (req.method === 'GET' && url.pathname === '/api/oidc/callback') {
        const state = url.searchParams.get('state') || '', transaction = oidcLogins.get(state);
        if (url.search.length > 8192 || url.searchParams.getAll('state').length !== 1 || url.searchParams.getAll('code').length > 1) return json(res, 400, { error: 'OIDC 回调格式无效。' });
        oidcLogins.delete(state);
        if (!transaction || transaction.expiresAt < Date.now()) return json(res, 400, { error: 'OIDC 登录已过期，请重试。' });
        if (transaction.returnTo === '/m' && url.searchParams.get('error') === 'access_denied') return redirect(res, '/m');
        if (url.searchParams.get('error')) return json(res, 400, { error: url.searchParams.get('error_description') || 'OIDC 登录未完成。' });
        const response = await fetch(`${authBase}/oidc/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', client_id: env.MOSS_OIDC_WEB_CLIENT_ID || 'moss-web', ...(env.MOSS_OIDC_WEB_CLIENT_SECRET ? { client_secret: env.MOSS_OIDC_WEB_CLIENT_SECRET } : {}), code: url.searchParams.get('code') || '', redirect_uri: transaction.redirectUri, code_verifier: transaction.verifier }).toString(), redirect: 'error', signal: AbortSignal.timeout(10000) });
        const token = await response.json();
        if (!response.ok || !token.access_token) return json(res, 401, { error: token.error || 'OIDC 登录失败。' });
        const established = await establishSession(token.access_token, token.expires_in, false);
        const persistent = transaction.returnTo === '/m' ? `; Max-Age=${Math.max(0, Math.floor((established.expiresAt - Date.now()) / 1000))}` : '';
        res.setHeader('Set-Cookie', `moss_cloud=${established.id}; Path=/; HttpOnly; SameSite=Strict${origin.startsWith('https:') ? '; Secure' : ''}${persistent}`);
        return redirect(res, transaction.returnTo);
      }
      if (['GET', 'HEAD'].includes(req.method) && ['/m', '/m/', '/m/index.html', '/m/Moss-Android.apk'].includes(url.pathname)) return await serveLoginAsset(req, res);
      if (url.pathname.startsWith('/_moss-auth/')) {
        const row = store.get(String(req.headers['x-moss-environment'] || ''));
        if (!row || !timingSafeEqual(hash(row.controlToken), hash(req.headers['x-moss-host-token']))) return json(res, 403, { error: 'Forbidden' });
        const endpoint = url.pathname.slice('/_moss-auth'.length);
        if (req.method === 'GET' && endpoint === '/web-config') return json(res, 200, { previewDomain: env.MOSS_WEB_PREVIEW_DOMAIN || null, origin });
        if (req.method === 'POST' && endpoint === '/ports/register') {
          const { token, expiresAt } = await readJson(req);
          if (!previewDomain || !/^[a-f0-9]{48}$/.test(token) || !Number.isFinite(expiresAt) || expiresAt <= Date.now() || expiresAt > Date.now() + 25 * 3600_000 || portRoutes.has(token) || portRoutes.size >= 1000) return json(res, 400, { error: 'Invalid port preview' });
          portRoutes.set(token, { environmentId: row.id, expiresAt }); return json(res, 200, { ok: true });
        }
        if (req.method === 'POST' && endpoint === '/resources/register') {
          const { token, expiresAt } = await readJson(req);
          if (!/^[\w-]{43}$/.test(token) || !Number.isFinite(expiresAt) || expiresAt <= Date.now() || expiresAt > Date.now() + 25 * 3600_000 || resourceRoutes.has(token) || resourceRoutes.size >= 10000) return json(res, 400, { error: 'Invalid resource' });
          resourceRoutes.set(token, { environmentId: row.id, expiresAt });
          return json(res, 200, { ok: true });
        }
        if (req.method === 'POST' && endpoint === '/oauth/register') {
          const { state, expiresAt } = await readJson(req);
          if (typeof state !== 'string' || !/^[\w-]{16,256}$/.test(state) || !Number.isFinite(expiresAt) || expiresAt <= Date.now() || expiresAt > Date.now() + 11 * 60_000 || oauthCallbacks.has(state) || oauthCallbacks.size >= 1000) return json(res, 400, { error: 'Invalid transaction' });
          oauthCallbacks.set(state, { environmentId: row.id, expiresAt });
          return json(res, 200, { ok: true });
        }
        // Only this environment may report or enroll itself. The device token
        // is independently bound to the Host by the control plane.
        if (authBase && req.method === 'POST' && (['/api/v1/hosts/enroll', '/api/v1/hosts/heartbeat'].includes(endpoint)
          || endpoint === `/api/v1/hosts/${row.id}/usage` || new RegExp(`^/api/v1/hosts/${row.id}/commands/[a-zA-Z0-9:_-]+$`).test(endpoint))) {
          const input = await readJson(req);
          if (['/api/v1/hosts/enroll', '/api/v1/hosts/heartbeat'].includes(endpoint)) {
            if (input.id !== row.id || input.kind !== 'cloud') return json(res, 403, { error: 'Host ownership mismatch' });
            if (endpoint.endsWith('/enroll')) {
              const identity = await authRequest(authBase, '/api/v1/auth/me', null, req.headers.authorization?.replace(/^Bearer /, ''));
              if (!sameIdentity(identity, row)) return json(res, 403, { error: 'Host ownership mismatch' });
            }
          }
          const response = await fetch(`${authBase}${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: req.headers.authorization || '' }, body: JSON.stringify(input), redirect: 'error', signal: AbortSignal.timeout(15000) });
          const payload = await response.json();
          if (modelProxy && response.ok && payload.modelConfig && (endpoint.endsWith('/heartbeat') || endpoint.endsWith('/enroll'))) {
            payload.modelConfig.url = `http://moss-cloud-gateway:${modelProxy.address().port}`;
          }
          return json(res, response.status, payload);
        }
        const appMcp = req.method === 'POST' && /^\/api\/v1\/server-apps\/[a-zA-Z0-9_-]+\/mcp$/.test(endpoint);
        if (authBase && (appMcp || (req.method === 'GET' && endpoint === '/api/v1/server-apps') ||
          (['POST', 'DELETE'].includes(req.method) && endpoint === '/api/v1/server-app-bindings'))) {
          const authorization = req.headers.authorization || '';
          if (!appMcp) {
            const identity = await authRequest(authBase, '/api/v1/auth/me', null, authorization.replace(/^Bearer /, ''));
            if (!sameIdentity(identity, row)) return json(res, 403, { error: 'Host ownership mismatch' });
          }
          const controller = new AbortController();
          res.once('close', () => controller.abort());
          const response = await fetch(authBase + endpoint, { method: req.method, redirect: 'error',
            headers: { Authorization: authorization, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
              ...(req.headers['mcp-protocol-version'] ? { 'MCP-Protocol-Version': req.headers['mcp-protocol-version'] } : {}) },
            ...(req.method === 'GET' ? {} : { body: JSON.stringify(await readJson(req)) }),
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]) });
          res.writeHead(response.status, { 'Content-Type': response.headers.get('content-type') || 'application/json', 'Cache-Control': 'no-store' });
          if (response.body) await pipeline(Readable.fromWeb(response.body), res);
          else res.end();
          return;
        }
        if (!authBase && req.method === 'GET' && endpoint === '/api/v1/bootstrap') return json(res, 200, { capabilities: {} });
        if (authBase && req.method === 'GET' && (endpoint === '/api/v1/managed-resources/manifest' ||
          /^\/api\/v1\/managed-resources\/(skill|expert)\/[a-zA-Z0-9_-]+\/download$/.test(endpoint))) {
          const response = await fetch(`${authBase}${endpoint}`, { headers: { Authorization: req.headers.authorization || '' }, redirect: 'error', signal: AbortSignal.timeout(30000) });
          res.writeHead(response.status, { 'Content-Type': response.headers.get('content-type') || 'application/octet-stream', 'Cache-Control': 'private, no-store' });
          if (response.body) await pipeline(Readable.fromWeb(response.body), res);
          else res.end();
          return;
        }
        if (authBase && (endpoint.startsWith('/api/v1/agent-mail/') || endpoint === '/api/v1/bootstrap')) {
          const response = await fetch(`${authBase}${endpoint}${url.search}`, { method: req.method,
            headers: { 'Content-Type': 'application/json', Authorization: req.headers.authorization || '' },
            ...(['GET','HEAD'].includes(req.method) ? {} : { body: JSON.stringify(await readJson(req)) }),
            redirect: 'error', signal: AbortSignal.timeout(30000) });
          return json(res, response.status, await response.json());
        }
        if (!(req.method === 'POST' && endpoint === '/api/v1/auth/login') && !(req.method === 'GET' && endpoint === '/api/v1/auth/me')) return json(res, 404, { error: 'Not found' });
        const result = await authRequest(authBase, endpoint, req.method === 'POST' ? await readJson(req) : null, req.headers.authorization?.replace(/^Bearer /, ''));
        return json(res, 200, result);
      }
      if (url.pathname.startsWith('/_moss/resource/')) {
        const token = /^\/_moss\/resource\/([\w-]{43})\//.exec(url.pathname)?.[1], entry = resourceRoutes.get(token);
        if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) || !entry || entry.expiresAt < Date.now()) return json(res, 404, { error: 'Resource expired' });
        const row = store.get(entry.environmentId);
        if (!row || row.operation || row.desiredState !== 'running') return json(res, 410, { error: 'Host stopped' });
        const headers = req.headers.range && ['GET', 'HEAD'].includes(req.method) ? { range: req.headers.range } : {};
        const upstream = http.request(new URL(url.pathname + url.search, await computers.target(row)), { method: req.method, headers }, response => {
          res.writeHead(response.statusCode, response.headers); response.on('error', () => res.destroy()); response.pipe(res);
        });
        upstream.setTimeout(30000, () => upstream.destroy()); upstream.on('error', () => { if (!res.headersSent) json(res, 502, { error: 'Resource unavailable' }); else res.destroy(); });
        res.on('close', () => upstream.destroy()); upstream.end(); return;
      }
      // OAuth returns from another site without the Strict login cookie. Only an
      // opaque, pre-registered one-time state may route this exact callback.
      if (url.pathname === '/api/oauth/callback') {
        const state = url.searchParams.get('state'), entry = oauthCallbacks.get(state);
        if (req.method !== 'GET' || url.search.length > 8192 || url.searchParams.getAll('state').length !== 1 || !entry || entry.expiresAt < Date.now()) return json(res, 400, { error: '授权回调已失效。' });
        const row = store.get(entry.environmentId);
        if (!row || row.operation || row.desiredState !== 'running') return json(res, 410, { error: '云电脑已停止。' });
        oauthCallbacks.delete(state);
        const response = await fetch(new URL(url.pathname + url.search, await computers.target(row)), { redirect: 'error', signal: AbortSignal.timeout(10_000) });
        res.writeHead(response.status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'" });
        res.end(await response.text()); return;
      }
      if (url.pathname.startsWith('/internal/') || url.pathname.startsWith('/_cloud/')) return json(res, 403, { error: 'Forbidden' });
      if (!['GET', 'HEAD'].includes(req.method) && req.headers.origin !== origin) return json(res, 403, { error: '请求来源无效。' });
      if (['/api/login', '/api/desktop/login'].includes(url.pathname) && req.method === 'POST') {
        const ip = req.socket.remoteAddress; let attempts = loginAttempts.get(ip);
        if (!attempts || attempts.until < Date.now()) { attempts = { count: 0, until: Date.now() + 60000 }; loginAttempts.set(ip, attempts); }
        if (++attempts.count > 100) return json(res, 429, { error: '登录尝试过多。' });
        const input = await readJson(req);
        const desktopToken = url.pathname === '/api/desktop/login' && authBase
          ? req.headers.authorization?.match(/^Bearer ([^\s]+)$/)?.[1] : null;
        if (url.pathname === '/api/desktop/login' && !desktopToken) return json(res, 401, { error: '需要企业账号授权。' });
        const token = desktopToken ? { access_token: desktopToken, expires_in: 3600 }
          : await authRequest(authBase, '/api/v1/auth/login', { username: input.username, password: input.password, token: input.token });
        const established = await establishSession(token.access_token, token.expires_in, input.management === true);
        res.setHeader('Set-Cookie', `moss_cloud=${established.id}; Path=/; HttpOnly; SameSite=Strict${origin.startsWith('https:') ? '; Secure' : ''}`);
        return json(res, 200, { ok: true, reload: true });
      }
      const auth = await authenticated(req);
      if (url.pathname === '/api/auth') {
        let hostUnavailable = false;
        if (url.searchParams.get('management') !== '1' && auth && !auth.row.operation && auth.row.desiredState === 'running') {
          try {
            const response = auth.session.hostCookie ? await fetch(`${await computers.target(auth.row)}/api/auth`, { headers: { cookie: auth.session.hostCookie }, signal: AbortSignal.timeout(3000) }) : null;
            if (!response || !(await response.json()).authenticated || auth.session.hostGeneration !== (auth.row.generation || 0)) await grant(auth.session, auth.row);
          }
          catch { hostUnavailable = true; }
        }
        return json(res, 200, { authenticated: !!auth, mode: identityProvider.mode, managed: true, hostUnavailable,
          account: auth?.session.account || null,
          environment: auth ? publicEnvironment(auth.row) : null });
      }

      if (url.pathname === '/api/logout' && req.method === 'POST') {
        if (auth) {
          await fetch(`${await computers.target(auth.row)}/api/logout`, { method: 'POST', headers: { cookie: auth.session.hostCookie, origin }, signal: AbortSignal.timeout(5000) }).catch(() => {});
          removeSession(auth.id);
        }
        res.setHeader('Clear-Site-Data', '"cache", "storage"');
        res.setHeader('Set-Cookie', `moss_cloud=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${origin.startsWith('https:') ? '; Secure' : ''}`);
        return json(res, 200, { ok: true });
      }
      if (!auth) {
        if (url.pathname.startsWith('/api/') || !['GET', 'HEAD'].includes(req.method)) return json(res, 401, { error: '请先登录。' });
        return await serveLoginAsset(req, res);
      }
      if (url.pathname.startsWith('/api/cloud/')) {
        const id = auth.row.id;
        if (req.method === 'GET' && url.pathname === '/api/cloud/environment') {
          const result = await snapshots.environment(id, auth.session.accessToken); result.operation = publicOperation(result.operation);
          return json(res, 200, result);
        }
        if (req.method === 'GET' && url.pathname === '/api/cloud/snapshots') return json(res, 200, snapshots.list(id));
        const operationMatch = /^\/api\/cloud\/operations\/([a-f0-9-]{36})$/.exec(url.pathname);
        if (operationMatch && req.method === 'GET') return json(res, 200, publicOperation(snapshots.store.operation(id, operationMatch[1])));
        if (req.headers['x-moss-generation'] !== String(auth.row.generation || 0)) return json(res, 409, { code: 'ENVIRONMENT_CHANGED', error: '环境已恢复，请刷新后继续' });
        if (url.pathname === '/api/cloud/snapshots/preflight' && req.method === 'POST') return json(res, 200, await snapshots.preflight(id, await readJson(req), auth.session.accessToken));
        if (url.pathname === '/api/cloud/operations/retry' && req.method === 'POST') return json(res, 200, publicOperation(await snapshots.retry(id)));
        if (url.pathname === '/api/cloud/automations/resume' && req.method === 'POST') {
          if (auth.row.operation) throw new Error('请先完成环境恢复');
          await computers.control(auth.row, 'resume-automations', {});
          store.update(id, { automationsPaused: false }); return json(res, 200, { ok: true });
        }
        const match = /^\/api\/cloud\/snapshots\/([a-f0-9-]{36})(\/restore)?$/.exec(url.pathname);
        if ((url.pathname === '/api/cloud/snapshots' && req.method === 'POST') || (match && (req.method === 'DELETE' && !match[2] || req.method === 'POST' && match[2]))) {
          const input = await readJson(req);
          const op = await snapshots.submit(id, { ...input, action: match ? match[2] ? 'restore' : 'delete' : 'create', snapshotId: match?.[1] }, auth.session.accessToken);
          return json(res, 202, publicOperation(op));
        }
        return json(res, 404, { error: 'Unknown management operation' });
      }
      if (url.pathname === '/' && (url.searchParams.get('window') === 'cloud-environment' || auth.row.operation || auth.row.state !== 'ready')) return await serveLoginAsset(req, res);
      if (url.pathname.startsWith('/assets/') && await fsp.stat(path.join(rendererRoot, url.pathname.slice(1))).then(info => info.isFile(), () => false)) return await serveLoginAsset(req, res);
      if (auth.row.operation || auth.row.desiredState !== 'running') return json(res, 503, { code: 'ENVIRONMENT_MAINTENANCE', error: '云电脑正在维护，请在环境快照页面查看进度' });
      if (!['GET', 'HEAD'].includes(req.method) && String(req.headers['x-moss-generation'] ?? '0') !== String(auth.row.generation || 0)) return json(res, 409, { code: 'ENVIRONMENT_CHANGED', error: '环境已恢复，请刷新页面；旧请求不会重放' });
      if (!auth.session.hostCookie) await grant(auth.session, auth.row);
      const target = new URL(await computers.target(auth.row)); target.pathname = url.pathname; target.search = url.search;
      const upstream = http.request(target, { method: req.method, headers: proxyHeaders(req, auth.session) }, response => {
        const headers = { ...response.headers }; delete headers['set-cookie']; delete headers['clear-site-data'];
        headers['cache-control'] = 'no-store';
        res.writeHead(response.statusCode, headers); response.on('error', () => res.destroy()); response.pipe(res);
        response.on('error', () => res.destroy());
      });
      if (!activeProxies.has(auth.row.id)) activeProxies.set(auth.row.id, new Set());
      activeProxies.get(auth.row.id).add(upstream); upstream.on('close', () => activeProxies.get(auth.row.id)?.delete(upstream));
      upstream.setTimeout(300000, () => upstream.destroy(new Error('Upstream timed out')));
      upstream.on('error', error => { if (!res.headersSent && req.method === 'GET' && url.pathname === '/') { res.writeHead(303, { Location: '/?window=cloud-environment' }); res.end(); } else if (!res.headersSent) json(res, 503, { error: error.message }); else res.destroy(); });
      res.on('close', () => upstream.destroy());
      upstream.setTimeout(3600000, () => upstream.destroy());
      req.on('aborted', () => upstream.destroy()); req.pipe(upstream);
    } catch (error) { if (!res.headersSent) json(res, error.status || 503, { error: error.message }); else res.destroy(); }
  });
  server.on('upgrade', async (req, socket, head) => {
    try {
      if (workerRuntime && !['127.0.0.1','::ffff:127.0.0.1','::1'].includes(req.socket.remoteAddress)) throw new Error('Worker transport required');
      const remote = await remoteRoute(req);
      if (remote) { pool.forward(remote.node, req, socket, remote.cookie, head); return; }
      const preview = previewRoute(req);
      if (preview) {
        if (closing || req.headers.origin !== preview.origin || !req.url.startsWith('/') || req.url.startsWith('//')) throw new Error('Forbidden');
        const headers = previewHeaders(req);
        const upstream = http.request(new URL(`/_moss/port/${preview.token}${req.url}`, await computers.target(preview.row)), { headers });
        upstream.on('upgrade', (response, peer, peerHead) => {
          upstream.setTimeout(0); peer.setTimeout(0);
          if (closing || socket.destroyed) { peer.destroy(); socket.destroy(); return; }
          previewSockets.add(socket);
          socket.write(`HTTP/1.1 101 Switching Protocols\r\n${Object.entries(response.headers).flatMap(([key, value]) => (Array.isArray(value) ? value : [value]).map(value => `${key}: ${value}`)).join('\r\n')}\r\n\r\n`);
          if (peerHead.length) socket.write(peerHead); if (head.length) peer.write(head);
          const timer = setInterval(() => { if (closing || !portRoutes.has(preview.token) || store.get(preview.row.id)?.desiredState !== 'running') socket.destroy(); }, 30000);
          socket.on('close', () => { clearInterval(timer); previewSockets.delete(socket); peer.destroy(); }); peer.on('close', () => socket.destroy()); socket.on('error', () => peer.destroy()); peer.on('error', () => socket.destroy()); socket.pipe(peer).pipe(socket);
        });
        socket.on('close', () => upstream.destroy()); socket.on('error', () => upstream.destroy());
        upstream.on('response', response => { response.resume(); socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); }); upstream.on('error', () => socket.destroy()); upstream.setTimeout(10000, () => upstream.destroy()); upstream.end(); return;
      }
      if (closing || new URL(req.url, origin).pathname !== '/api/ws' || req.headers.origin !== origin) throw new Error('Forbidden');
      const auth = await authenticated(req); if (!auth) throw new Error('Not signed in');
      if (auth.row.operation || auth.row.desiredState !== 'running' || (new URL(req.url, origin).searchParams.get('generation') || '0') !== String(auth.row.generation || 0)) throw new Error('Environment changed or in maintenance');
      if (!auth.session.hostCookie) await grant(auth.session, auth.row);
      const upstream = http.request(new URL('/api/ws', await computers.target(auth.row)), { headers: proxyHeaders(req, auth.session) });
      upstream.on('upgrade', (response, peer, peerHead) => {
        upstream.setTimeout(0); peer.setTimeout(0);
        if (!sessions.has(auth.id) || closing || store.get(auth.row.id)?.operation || (store.get(auth.row.id)?.generation || 0) !== (auth.row.generation || 0)) { peer.destroy(); socket.destroy(); return; }
        const headers = Object.entries(response.headers).filter(([key]) => key !== 'set-cookie').map(([key, value]) => `${key}: ${value}`).join('\r\n');
        socket.write(`HTTP/1.1 101 Switching Protocols\r\n${headers}\r\n\r\n`);
        if (peerHead.length) socket.write(peerHead); if (head.length) peer.write(head);
        if (!sockets.has(auth.id)) sockets.set(auth.id, new Set()); sockets.get(auth.id).add(socket);
        const check = setInterval(() => { void authenticated(req).then(active => { if (!active) socket.destroy(); }).catch(() => socket.destroy()); }, 30000);
        socket.on('close', () => { clearInterval(check); sockets.get(auth.id)?.delete(socket); peer.destroy(); });
        peer.on('close', () => socket.destroy()); socket.on('error', () => peer.destroy()); peer.on('error', () => socket.destroy());
        socket.pipe(peer).pipe(socket);
      });
      upstream.on('response', response => { response.resume(); socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n'); });
      upstream.setTimeout(10000, () => upstream.destroy());
      socket.on('error', () => upstream.destroy());
      upstream.on('error', () => socket.destroy()); upstream.end();
    } catch { socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n'); }
  });
  await snapshots.recover();
  await snapshots.collectRetired();
  await snapshots.reapHelpers().catch(error => console.error('[snapshot helpers]', error.message));
  const garbageCollection = setInterval(() => { if (!closing) void snapshots.collectRetired().catch(error => console.error('[snapshot cleanup]', error.message)); }, 3600_000); garbageCollection.unref();
  async function manageWorkers(req,res) {
    try {
      store.assertLease();
      if (closing || !pool) return json(res,503,{error:'Worker management unavailable'});
      if (req.url === '/workers/environments' && req.method === 'GET') {
        const local = store.all().map(row => ({ ...publicEnvironment(row), workerId: 'local' }));
        return json(res,200,[...local,...await pool.environments()]);
      }
      if (req.url === '/workers/tickets' && req.method === 'POST') return json(res,201,pool.issueTicket());
      if (req.url !== '/workers') return json(res,404,{error:'Not found'});
      if (req.method === 'GET') return json(res,200,await pool.status());
      if (req.method === 'POST') return json(res,200,await pool.add(await readJson(req)));
      if (req.method === 'PATCH') {
        const {id,capacity,accepting}=await readJson(req);
        return json(res,200,pool.configure(id,capacity,accepting));
      }
      return json(res,405,{error:'Method not allowed'});
    } catch(error) { json(res,409,{error:error.message}); }
  }
  let workerAdmin;
  if (pool && env.MOSS_WORKER_ADMIN_SOCKET) {
    const socketPath = env.MOSS_WORKER_ADMIN_SOCKET;
    await fsp.rm(socketPath,{force:true});
    workerAdmin = http.createServer(manageWorkers);
    await new Promise((resolve,reject)=>{ workerAdmin.once('error',reject);workerAdmin.listen(socketPath,resolve); });
    await fsp.chmod(socketPath,0o600);
  }
  const adminPath = path.join(stateRoot, 'admin.sock'); await fsp.rm(adminPath, { force: true });
  const admin = http.createServer(async (req, res) => {
    try {
      store.assertLease();
      if (closing) return json(res, 503, { error: 'Gateway is restarting' });
      if (pool && ['/workers','/workers/tickets'].includes(req.url)) return await manageWorkers(req,res);
      if (req.method === 'GET' && req.url === '/environments') return json(res, 200, [...store.all().map(publicEnvironment),...(pool ? await pool.environments() : [])]);
      if (req.method !== 'POST') return json(res, 404, { error: 'Unknown command' });
      const { id, image } = await readJson(req);
      if (pool && ['/stop','/upgrade'].includes(req.url)) {
        const remote=pool.placements().find(row=>row.id===id);
        if (remote) {
          const result=await pool.json(pool.get(remote.workerId),'/v1'+req.url,{id,image},{},600000);
          if (req.url === '/stop') for (const [key,session] of sessions) if (session.environmentId===id) removeSession(key);
          return json(res,200,result.body);
        }
      }
      if (req.url === '/adopt') {
        if (identityProvider.mode !== 'token') throw new Error('接管命令只用于明确的本地单用户部署');
        return json(res, 200, publicEnvironment(await adoptStandalone(computers, id)));
      }
      if (req.url === '/stop') { const result = await computers.stop(id); for (const [key, session] of sessions) if (session.environmentId === id) removeSession(key); return json(res, 200, publicEnvironment(result)); }
      if (req.url === '/upgrade') return json(res, 200, publicEnvironment(await computers.upgrade(id, image)));
      return json(res, 404, { error: 'Unknown command' });
    } catch (error) { json(res, 409, { error: error.message }); }
  });
  await new Promise((resolve, reject) => { admin.once('error', reject); admin.listen(adminPath, resolve); });
  await fsp.chmod(adminPath, 0o600);
  if (modelProxy) await new Promise((resolve, reject) => {
    modelProxy.once('error', reject);
    modelProxy.listen(Number(env.MOSS_CLOUD_MODEL_PORT || 43129), env.MOSS_WEB_HOST || '0.0.0.0', resolve);
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(Number(env.MOSS_WEB_PORT || 43128), env.MOSS_WEB_HOST || '0.0.0.0', resolve); });
  return { server, store, computers, snapshots, identityProvider, async close() { closing = true; if (workerAdmin) await new Promise(resolve=>workerAdmin.close(resolve)); if (modelProxy) { modelProxy.close(); modelProxy.closeAllConnections(); } clearInterval(cleanup); clearInterval(garbageCollection); for (const socket of previewSockets) socket.destroy(); for (const id of sessions.keys()) removeSession(id); await new Promise(resolve => server.close(resolve)); await new Promise(resolve => admin.close(resolve)); await Promise.allSettled([...computers.locks.values()]); store.close(); } };
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const gateway = await startGateway();
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => { await gateway.close(); process.exit(0); });
  console.log('[moss-cloud] Gateway ready');
}
