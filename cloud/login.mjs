import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createHash, randomBytes } from 'node:crypto';
import { json, readJson } from './http.mjs';

const redirect = (res, location) => { res.writeHead(303, { Location: location, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }); res.end(); };

export const loginRoute = (method, pathname) => method === 'POST'
  ? ['/api/login', '/api/desktop/login'].includes(pathname)
  : method === 'GET' && ['/api/login/oidc', '/api/oidc/callback'].includes(pathname);

export function createLoginHandler({ env, origin, authBase, identityProvider, establishSession }) {
  const oidcLogins = new Map();
  const loginAttempts = new Map();
  function expire() {
    for (const [state, entry] of oidcLogins) if (entry.expiresAt < Date.now()) oidcLogins.delete(state);
    for (const [ip, attempts] of loginAttempts) if (attempts.until < Date.now()) loginAttempts.delete(ip);
  }
  async function handle(req, res, url) {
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
      const established = await establishSession(token.access_token, token.expires_in, false, res);
      const persistent = transaction.returnTo === '/m' ? `; Max-Age=${Math.max(0, Math.floor((established.expiresAt - Date.now()) / 1000))}` : '';
      res.setHeader('Set-Cookie', `moss_cloud=${established.id}; Path=/; HttpOnly; SameSite=Strict${origin.startsWith('https:') ? '; Secure' : ''}${persistent}`);
      return redirect(res, transaction.returnTo);
    }
    if (req.headers.origin !== origin) return json(res, 403, { error: '请求来源无效。' });
    const ip = req.socket.remoteAddress; let attempts = loginAttempts.get(ip);
    if (!attempts || attempts.until < Date.now()) { attempts = { count: 0, until: Date.now() + 60000 }; loginAttempts.set(ip, attempts); }
    if (++attempts.count > 100) return json(res, 429, { error: '登录尝试过多。' });
    const input = await readJson(req);
    const desktopToken = url.pathname === '/api/desktop/login' && authBase
      ? req.headers.authorization?.match(/^Bearer ([^\s]+)$/)?.[1] : null;
    if (url.pathname === '/api/desktop/login' && !desktopToken) return json(res, 401, { error: '需要企业账号授权。' });
    const token = desktopToken ? { access_token: desktopToken, expires_in: 3600 }
      : await identityProvider.request('/api/v1/auth/login', { username: input.username, password: input.password, token: input.token });
    const established = await establishSession(token.access_token, token.expires_in, input.management === true, res);
    res.setHeader('Set-Cookie', `moss_cloud=${established.id}; Path=/; HttpOnly; SameSite=Strict${origin.startsWith('https:') ? '; Secure' : ''}`);
    return json(res, 200, { ok: true, reload: true });
  }
  return { handle, expire };
}

export async function serveLoginAsset(req, res, origin, rendererRoot) {
  const pathname = decodeURIComponent(new URL(req.url, origin).pathname);
  const filename = path.resolve(rendererRoot, pathname === '/' ? 'index.html' : ['/m', '/m/'].includes(pathname) ? 'm/index.html' : `.${pathname}`);
  if (!filename.startsWith(path.resolve(rendererRoot) + path.sep)) return json(res, 403, { error: 'Forbidden' });
  const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.apk': 'application/vnd.android.package-archive' };
  try { if (!(await fsp.stat(filename)).isFile()) throw new Error('Not a file'); }
  catch { return json(res, 404, { error: 'Not found' }); }
  res.writeHead(200, { 'Content-Type': mime[path.extname(filename)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  await pipeline(fs.createReadStream(filename), res);
}

export async function checkHostAccess(authBase, token, row) {
  if (!authBase) return;
  const response = await fetch(`${authBase}/api/v1/hosts`, { headers: { Authorization: `Bearer ${token}` }, redirect: 'error', signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw Object.assign(new Error('无法验证云电脑访问权限'), { status: response.status });
  const host = (await response.json()).hosts?.find(host => host.id === row.id);
  if (host?.access?.allowed === false) throw Object.assign(new Error(host.access.reason || '云电脑已停用'), { status: 403 });
}
