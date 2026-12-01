import http from 'node:http';
import https from 'node:https';
import { createHmac, randomBytes } from 'node:crypto';
import { pipeline } from 'node:stream';
import path from 'node:path';
import { defaultInstanceId } from '../../../packages/app-runtime/src/state/index.mjs';

export const CLAUDE_APP = 'moss.claude-code';
const grant = 'terminal:claude';

export async function resolveClaudeTerminal(runtime, getMossConnection, trustStore) {
  const installation = runtime?.getInstallation(CLAUDE_APP);
  if (!installation?.enabled || !installation.grants?.includes(grant)) return null;
  const instanceId = defaultInstanceId(CLAUDE_APP);
  const instance = runtime.instances.get(instanceId);
  if (!instance?.enabled) return null;
  const pkg = await runtime.getActivePackage(CLAUDE_APP);
  if (pkg.manifest.navigation?.terminal !== 'claude') return null;
  const binEntries = Object.keys(pkg.checksums).filter(name => name.startsWith('dist/bin/'));
  if (binEntries.length !== 2 || !binEntries.includes('dist/bin/claude') || !binEntries.includes('dist/bin/claude.cmd')) return null;
  const owner = runtime.currentOwner().key;
  const data = runtime.appDataPath(runtime.dataDir, CLAUDE_APP, 'instances', instanceId);
  function currentInstance() {
    const active = runtime.getInstallation(CLAUDE_APP);
    const current = runtime.instances.get(instanceId);
    if (runtime.currentOwner().key !== owner || !active?.enabled || !active.grants?.includes(grant)
        || active.activeVersion !== pkg.manifest.version || !current?.enabled || current.incarnationId !== instance.incarnationId) {
      throw new Error('App 安装或授权已变更，请重新打开终端。');
    }
    return current;
  }
  currentInstance();
  return {
    bin: path.join(pkg.root, 'dist', 'bin'), launcher: path.join(pkg.root, 'dist', 'launcher.mjs'), data,
    trustStore,
    async connection() {
      const { config } = currentInstance();
      if (!config?.custom) return { ...getMossConnection(), custom: false };
      const { apiKey } = await runtime.credentials.get(CLAUDE_APP, instanceId);
      currentInstance();
      return { model: config.model, url: config.url, apiKey, custom: true };
    },
  };
}

// Each PTY owns its loopback endpoint. The shell receives a revocable local ticket.
// Upstream credentials stay in Core, including when a project changes Claude settings.
export async function startClaudeConnection(extension) {
  const ticket = randomBytes(32).toString('hex');
  const signingKey = randomBytes(32);
  const upstreamRequests = new Set();
  const server = http.createServer(async (req, res) => {
    const fail = (code, error) => {
      if (!res.headersSent) res.writeHead(code, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error }));
    };
    const route = req.url?.split('?')[0];
    const info = req.method === 'GET' && req.url === '/connection';
    if (!info && (req.method !== 'POST' || !['/v1/messages', '/v1/messages/count_tokens'].includes(route))) return fail(404, '未知接口。');
    const auth = req.headers.authorization;
    if (req.headers.origin || !auth || (info && auth !== 'Bearer ' + ticket)) return fail(403, '终端未授权。');
    try {
      const { url, apiKey = '', model, fastModel, custom } = await extension.connection();
      if (!model?.trim() || !url?.trim()) return fail(409, '请先配置模型和 API URL。');
      const target = new URL(url);
      if (!['https:', 'http:'].includes(target.protocol) || target.username || target.password) return fail(400, '模型 API URL 无效。');
      const token = createHmac('sha256', signingKey).update(JSON.stringify([url, apiKey, model, fastModel, custom])).digest('hex');
      if (info) {
        res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        return res.end(JSON.stringify({ model, fastModel, token }));
      }
      if (auth !== 'Bearer ' + token) return fail(403, '模型配置已变更，请重新运行 claude。');
      target.pathname = target.pathname.replace(/\/+$/, '').replace(/\/v1$/, '') + route;
      for (const [key, value] of new URL(req.url, 'http://localhost').searchParams) {
        if (key === 'beta') target.searchParams.set(key, value);
      }
      const headers = { 'content-type': 'application/json' };
      for (const key of ['anthropic-version', 'anthropic-beta', 'accept']) {
        if (req.headers[key]) headers[key] = req.headers[key];
      }
      if (apiKey) {
        headers['x-api-key'] = apiKey;
        if (!custom) headers.authorization = 'Bearer ' + apiKey;
      }
      const secure = target.protocol === 'https:';
      const tlsOptions = secure && extension.trustStore ? await extension.trustStore.nodeTlsOptions(target.hostname) : {};
      if (res.destroyed) return;
      const upstream = (secure ? https : http).request(target, { method: 'POST', headers, ...tlsOptions }, reply => {
        res.writeHead(reply.statusCode, { 'content-type': reply.headers['content-type'] || 'application/json' });
        pipeline(reply, res, () => {});
      });
      upstreamRequests.add(upstream);
      upstream.once('close', () => upstreamRequests.delete(upstream));
      upstream.once('error', error => {
        const code = /^[A-Z0-9_]+$/.test(error.code || '') ? error.code : 'NETWORK_ERROR';
        if (!res.headersSent) fail(502, `无法连接模型服务（${code}）。`);
        else res.destroy();
      });
      res.on('close', () => upstream.destroy());
      req.on('error', () => upstream.destroy());
      req.pipe(upstream);
    } catch {
      fail(409, '无法读取模型配置，请检查 App 状态和模型连接。');
    }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  server.unref();
  return {
    env: { MOSS_CLAUDE_ENDPOINT: 'http://127.0.0.1:' + server.address().port, MOSS_CLAUDE_TICKET: ticket, MOSS_CLAUDE_DATA: extension.data },
    close() {
      server.close();
      server.closeAllConnections();
      for (const request of upstreamRequests) request.destroy();
    },
  };
}
