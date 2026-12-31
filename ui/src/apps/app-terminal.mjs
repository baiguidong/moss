import http from 'node:http';
import https from 'node:https';
import { createHmac, randomBytes } from 'node:crypto';
import { pipeline } from 'node:stream';
import path from 'node:path';
import { defaultInstanceId } from '../../../packages/app-runtime/src/state/index.mjs';

export const terminalApps = Object.freeze({ claude: 'moss.claude-code', codex: 'moss.codex', opencode: 'moss.opencode' });

// The regular Moss CLI has no App launcher that can discover the server-issued
// model settings. It uses the same loopback proxy as managed terminal Apps.
export function createModelProxyExtension(getSettings, bin, trustStore) {
  return {
    command: 'model',
    bin,
    data: '',
    modelProxy: true,
    trustStore,
    validate() {},
    async connection() {
      return { ...getSettings(), custom: false };
    },
  };
}

export async function resolveAppTerminal(command, runtime, getMossConnection, trustStore) {
  if (!Object.hasOwn(terminalApps, command)) return null;
  const appId = terminalApps[command];
  const grant = 'terminal:' + command;
  const installation = runtime?.getInstallation(appId);
  if (!installation?.enabled || !installation.grants?.includes(grant)) return null;
  const instanceId = defaultInstanceId(appId);
  const instance = runtime.instances.get(instanceId);
  if (!instance?.enabled) return null;
  const pkg = await runtime.getActivePackage(appId);
  if (pkg.manifest.navigation?.terminal !== command) return null;
  const binEntries = Object.keys(pkg.checksums).filter(name => name.startsWith('dist/bin/'));
  if (binEntries.length !== 2 || !binEntries.includes('dist/bin/' + command) || !binEntries.includes('dist/bin/' + command + '.cmd')) return null;
  const owner = runtime.currentOwner().key;
  const data = runtime.appDataPath(runtime.dataDir, appId, 'instances', instanceId);
  function currentInstance() {
    const active = runtime.getInstallation(appId);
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
    command, trustStore, validate: currentInstance,
    async connection() {
      const { config } = currentInstance();
      if (!config?.custom) return { ...getMossConnection(), custom: false };
      const { apiKey } = await runtime.credentials.get(appId, instanceId);
      currentInstance();
      return { model: config.model, url: config.url, apiKey, custom: true };
    },
  };
}

// Each PTY owns its loopback endpoint. The shell receives a revocable local ticket.
// Upstream credentials stay in Core, including when a project changes Claude settings.
export async function startTerminalConnection(extension, onEvent = () => {}, onCliEvent) {
  const command = extension.command;
  const prefix = 'MOSS_' + command.toUpperCase() + '_';
  const ticket = randomBytes(32).toString('hex');
  const signingKey = randomBytes(32);
  const upstreamRequests = new Set();
  let closed = false;
  let cliState = 'pending';
  const server = http.createServer(async (req, res) => {
    const fail = (code, error) => {
      if (!res.headersSent) res.writeHead(code, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error }));
    };
    const route = req.url?.split('?')[0];
    if (onCliEvent && req.method === 'POST' && req.url === '/cli-event') {
      if (closed || req.headers.origin || req.headers.authorization !== 'Bearer ' + ticket) return fail(403, '终端未授权。');
      const event = req.headers['x-moss-cli-event'];
      const value = req.headers['x-moss-cli-code'];
      const signal = req.headers['x-moss-cli-signal'];
      if (cliState === 'pending' && (event === 'started' || event === 'spawn-failed')) {
        cliState = event;
        onCliEvent('cli-' + event, {});
      } else if (cliState === 'started' && event === 'exit') {
        if ((value == null) === (signal == null)
            || (value != null && !/^-?\d{1,10}$/.test(value))
            || (signal != null && !/^SIG[A-Z0-9]{1,12}$/.test(signal))) return fail(400, '无效的退出状态。');
        cliState = 'exited';
        onCliEvent('cli-exit', value == null ? { signal } : { code: Number(value) });
      } else return fail(409, '终端状态已变更。');
      res.writeHead(204);
      return res.end();
    }
    const info = req.method === 'GET' && req.url === '/connection';
    const responses = route === '/v1/responses' && command === 'codex';
    if (!info && (req.method !== 'POST' || (!responses && !['/v1/messages', '/v1/messages/count_tokens'].includes(route)))) return fail(404, '未知接口。');
    const auth = req.headers.authorization || (command === 'opencode' && req.headers['x-api-key'] ? 'Bearer ' + req.headers['x-api-key'] : '');
    if (req.headers.origin || !auth || (info && auth !== 'Bearer ' + ticket)) return fail(403, '终端未授权。');
    try {
      const { url, apiKey = '', model, fastModel, custom } = await extension.connection();
      if (closed || res.destroyed) return;
      if (!model?.trim() || !url?.trim()) return fail(409, '请先配置模型和 API URL。');
      const target = new URL(url);
      if (!['https:', 'http:'].includes(target.protocol) || target.username || target.password) return fail(400, '模型 API URL 无效。');
      const token = createHmac('sha256', signingKey).update(JSON.stringify([url, apiKey, model, fastModel, custom])).digest('hex');
      if (info) {
        res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        return res.end(JSON.stringify({ model, fastModel, token, custom: Boolean(custom) }));
      }
      const expectedAuth = extension.modelProxy ? 'Bearer ' + ticket : 'Bearer ' + token;
      if (auth !== expectedAuth) {
        onEvent('model-config-changed', { code: 403 });
        return fail(403, '模型配置已变更，请重新打开终端。');
      }
      if (command === 'codex' && responses !== Boolean(custom)) return fail(404, '模型连接协议不匹配。');
      target.pathname = target.pathname.replace(/\/+$/, '').replace(/\/v1$/, '') + route;
      for (const [key, value] of new URL(req.url, 'http://localhost').searchParams) {
        if (key === 'beta') target.searchParams.set(key, value);
      }
      const headers = { 'content-type': 'application/json' };
      for (const key of ['anthropic-version', 'anthropic-beta', 'accept']) {
        if (req.headers[key]) headers[key] = req.headers[key];
      }
      if (apiKey) {
        if (!responses) headers['x-api-key'] = apiKey;
        if (!custom || responses) headers.authorization = 'Bearer ' + apiKey;
      }
      const secure = target.protocol === 'https:';
      const tlsOptions = secure && extension.trustStore ? await extension.trustStore.nodeTlsOptions(target.hostname) : {};
      if (closed || res.destroyed) return;
      const upstream = (secure ? https : http).request(target, { method: 'POST', headers, ...tlsOptions }, reply => {
        if (reply.statusCode >= 400) onEvent('model-http-error', { code: reply.statusCode });
        const responseHeaders = { 'content-type': reply.headers['content-type'] || 'application/json' };
        for (const key of ['retry-after', 'x-should-retry']) {
          if (reply.headers[key]) responseHeaders[key] = reply.headers[key];
        }
        res.writeHead(reply.statusCode, responseHeaders);
        let interrupted = false;
        const interrupt = () => {
          if (!closed && !interrupted) onEvent('model-interrupted');
          interrupted = true;
        };
        reply.once('aborted', interrupt);
        pipeline(reply, res, error => {
          if (closed || interrupted) return;
          if (error) interrupt();
          else if (reply.statusCode < 400) onEvent('model-completed');
        });
      });
      upstreamRequests.add(upstream);
      upstream.once('close', () => upstreamRequests.delete(upstream));
      upstream.once('error', error => {
        if (closed || res.destroyed) return;
        onEvent('model-network-error');
        const code = /^[A-Z0-9_]+$/.test(error.code || '') ? error.code : 'NETWORK_ERROR';
        if (!res.headersSent) fail(502, `无法连接模型服务（${code}）。`);
        else res.destroy();
      });
      res.on('close', () => upstream.destroy());
      req.on('error', () => upstream.destroy());
      req.pipe(upstream);
    } catch {
      if (closed || res.destroyed) return;
      onEvent('model-config-error');
      fail(409, '无法读取模型配置，请检查 App 状态和模型连接。');
    }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  server.unref();
  return {
    env: extension.modelProxy
      ? { MOSS_MODEL_BASE_URL: 'http://127.0.0.1:' + server.address().port, MOSS_MODEL_AUTH_TOKEN: ticket }
      : { [prefix + 'ENDPOINT']: 'http://127.0.0.1:' + server.address().port, [prefix + 'TICKET']: ticket, [prefix + 'DATA']: extension.data },
    close() {
      if (closed) return;
      closed = true;
      if (cliState === 'started') onCliEvent('cli-exit-unknown', {});
      onEvent('proxy-closed');
      if (upstreamRequests.size) onEvent('model-cancelled');
      server.close();
      server.closeAllConnections();
      for (const request of upstreamRequests) request.destroy();
    },
  };
}
