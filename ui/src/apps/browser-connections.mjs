import { createHash, randomUUID } from 'node:crypto';
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { resolveMcpLaunchConfig } from './mcp-launch-config.mjs';
import { validateMcpServerConfig } from '../desktop-mcp-settings.mjs';
import { probeBrowser } from './browser-probe.mjs';
import { certificateStore } from './browser-certificates.mjs';

const name = 'playwright-cdp';
const extension = 'mmlmfjhmonkocbjadbfplnigmagldckm';
const sha = data => createHash('sha256').update(data).digest('hex');
const mode = config => config.args.includes('--moss-embedded') ? 'embedded' :
  config.args.includes('--moss-managed-browser') ? 'managed' : config.args.includes('--extension') ? 'extension' : 'cdp';

async function detect() {
  const root = process.platform === 'darwin' ? path.join(homedir(), 'Library/Application Support/Google/Chrome')
    : process.platform === 'win32' ? path.join(process.env.LOCALAPPDATA || '', 'Google/Chrome/User Data')
    : path.join(homedir(), '.config/google-chrome');
  for (const p of await readdir(root).catch(() => [])) {
    if (!/^(Default|Profile \d+)$/.test(p)) continue;
    if ((await readdir(path.join(root, p, 'Extensions', extension)).catch(() => [])).length) return true;
  }
  return false;
}

export function browserConnections({ mcp, bridge, dialog, shell, decode, busy, probe = probeBrowser }) {
  const jobs = new Map();
  const verified = new Map();
  const stores = new Map();
  function certificates(provider) {
    const id = JSON.stringify([provider.owner.key, provider.dataDir]);
    if (!stores.has(id)) stores.set(id, certificateStore(provider));
    return stores.get(id);
  }
  function dispose(job) {
    if (!job) return;
    job.controller.abort();
    bridge?.revoke(job.id);
    void job.connection?.close();
  }
  const identity = p => JSON.stringify([p.owner.key, p.instanceId, p.version, p.instanceIncarnationId]);
  const reject = () => { throw Error('浏览器设置已变化或验证已过期，请重新验证。'); };
  function guard({ context, config, previous, revision }) {
    if (!previous) {
      if (bridge && mode(config) === 'managed') {
        config.args = config.args.map(a => a === '--moss-managed-browser' ? '--moss-embedded' : a);
      }
      return;
    }
    if (!context.browserJob) {
      if (!isDeepStrictEqual(config.args.slice(1), previous.args.slice(1)) ||
          !isDeepStrictEqual(config.env, previous.env)) reject();
      return;
    }
    const job = jobs.get(identity(context));
    if (!job || job !== context.browserJob || job.revision !== revision || job.expires <= Date.now()
      || !isDeepStrictEqual(job.config, config)) reject();
    if (busy()) throw Error('会话正在执行任务，请等待完成后再切换。');
    jobs.delete(identity(context));
  }
  async function operation({ pkg, instance, invoke, assertCurrent, action, values }) {
    const get = () => mcp.browserProvider(instance.id);
    const { provider, previous, revision, entry } = get();
    const key = identity(provider);
    const current = jobs.get(key);
    if (action === 'info') {
      const { values: state } = await invoke('browser.prepare', { action: 'status' });
      return { ...state, embedded: !!bridge, extension: await detect(), verified: verified.get(key) === revision,
        certificates: certificates(provider).list() };
    }
    if (action === 'untrust') {
      assertCurrent();
      await certificates(provider).revoke(values);
      return { certificates: certificates(provider).list() };
    }
    if (action === 'export') {
      const format = values.format === 'zip' ? 'zip' : 'crx';
      const file = 'playwright-extension.' + format;
      const data = await readFile(path.join(pkg.root, 'dist/playwright-cdp/extension', file));
      const hash = format === 'crx' ? '5d917cdc64b849d9f431c6e217a458bd84207dc7f78a78b873ba05f804d2d8ad' : '6f3a4dcf8142bd5e2917972757f40ba85c74b6e0cf25516bd11f85b740ac0064';
      if (sha(data) !== hash) throw Error('扩展包校验失败，请更新网页操控。');
      const result = await dialog.showSaveDialog({ defaultPath: file, filters: [{ name: 'Playwright Extension', extensions: [format] }] });
      if (result.canceled) return { canceled: true };
      assertCurrent();
      await writeFile(result.filePath, data);
      shell.showItemInFolder(result.filePath);
      return { exported: true };
    }
    if (action === 'start') {
      dispose(current);
      jobs.delete(key);
      const candidate = (await invoke('browser.candidate', values)).values;
      assertCurrent();
      if (candidate.updatedAt !== entry.updatedAt || get().revision !== revision) reject();
      const config = validateMcpServerConfig(candidate.config);
      if (config.command !== previous.command || config.args[0] !== previous.args[0] || mode(config) !== values.mode) reject();
      for (const k of Object.keys(config.env || {})) if (config.env[k] === '' && previous.env?.[k] !== undefined) config.env[k] = previous.env[k];
      const controller = new AbortController();
      const job = { id: randomUUID(), revision, config, controller, stage: '准备验证', expires: 0 };
      jobs.set(key, job);
      const active = () => jobs.get(key) === job && !controller.signal.aborted && mcp.active(provider) && mcp.sameOwner(provider);
      const run = async () => {
        if (values.mode === 'managed') {
          let status = (await invoke('browser.prepare', { action: 'start' })).values;
          while (status.stage && active()) {
            job.stage = status.stage;
            job.progress = status.total ? Math.round(status.received * 100 / status.total) : 0;
            await new Promise(resolve => setTimeout(resolve, 450));
            status = (await invoke('browser.prepare', { action: 'status' })).values;
          }
          delete job.progress;
          if (!status.installed) throw Error(status.error || '请重新下载浏览器。');
        }
        if (!active()) return;
        const launch = resolveMcpLaunchConfig(config, { appDataDir: provider.dataDir });
        if (values.mode === 'embedded') {
          if (!bridge) throw Error('当前环境没有内置浏览器。');
          launch.env.MOSS_BROWSER_ENDPOINT = bridge.endpoint(job.id, active, true);
        }
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(95000)]);
        // Embedded probes own temporary windows. Only external browsers need
        // a live connection for the final authorization check at commit.
        const embedded = values.mode === 'embedded';
        try {
          await probe(launch, signal, decode, stage => { job.stage = stage; },
            embedded ? undefined : connection => { job.connection = connection; });
        } finally {
          if (embedded) bridge.revoke(job.id);
        }
        assertCurrent();
        if (!active() || signal.aborted || get().revision !== revision) reject();
        job.stage = '验证通过';
        job.expires = Date.now() + 120000;
        if (mode(config) === mode(previous) && isDeepStrictEqual(config.args, previous.args) && !values.extensionToken) verified.set(key, revision);
      };
      void run().catch(error => {
        job.error = error.message || '验证失败，请重试。';
      }).finally(() => {
        if (job.error) dispose(job);
        const timer = setTimeout(() => { if (jobs.get(key) === job) { jobs.delete(key); dispose(job); } }, 120000);
        timer.unref();
      });
      return { id: job.id };
    }
    if (!current || current.id !== values.id || current.revision !== revision) reject();
    if (action === 'cancel') {
      dispose(current);
      jobs.delete(key);
      if (mode(current.config) === 'managed') await invoke('browser.prepare', { action: 'cancel' });
      return {};
    }
    if (action === 'status') {
      const { stage, error, expires, progress } = current;
      return { stage, error, expires, progress };
    }
    if (action !== 'commit' || current.expires <= Date.now()) reject();
    try {
      await current.connection?.check();
      assertCurrent();
      await mcp.handle('servers.save', { name, previousName: name, enabled: true, config: current.config },
        { ...provider, expectedToolRevision: revision, browserJob: current, signal: AbortSignal.timeout(15000) });
    } finally {
      if (jobs.get(key) === current) jobs.delete(key);
      dispose(current);
    }
    verified.set(key, get().revision);
    return { saved: true };
  }
  const checking = new Map();
  async function ensureEmbedded(found, active) {
    const { provider } = found;
    const key = identity(provider);
    const revision = mcp.toolRevision(provider, found);
    if (verified.get(key) === revision) return;
    if (checking.has(revision)) return checking.get(revision);
    const id = randomUUID();
    const config = structuredClone(found.config);
    config.env.MOSS_BROWSER_ENDPOINT = bridge.endpoint(id, active, true);
    const task = probe(config, AbortSignal.timeout(25000), decode).then(() => {
      if (!active()) reject();
      verified.set(key, revision);
    }).finally(() => { bridge.revoke(id); checking.delete(revision); });
    checking.set(revision, task);
    return task;
  }
  return { guard, operation, async ensureEmbedded(found, active) {
    await ensureEmbedded(found, active);
    return certificates(found.provider);
  } };
}
