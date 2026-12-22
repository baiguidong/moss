import { afterEach, describe, expect, test } from 'bun:test';
import { createUpdateCoordinator } from '../src/update-coordinator.mjs';
import { DELTA_UNAVAILABLE } from '../src/update-differential.mjs';
import { createUpdateInstallPreparation } from '../src/update-install-lifecycle.mjs';

function deferred<T = void>() { let resolve!: (value: T) => void; let reject!: (error: Error) => void; const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
const candidate = { id: 'candidate', version: '1.2.0', asset: { name: 'Moss-1.2.0-arm64.dmg', size: 20 }, notes: 'release notes', htmlUrl: 'https://github.com/baiguidong/moss/releases/tag/v1.2.0' };
const created: any[] = [];
afterEach(() => created.splice(0).forEach(coordinator => coordinator.dispose()));
function setup(overrides: Record<string, any> = {}) {
  const calls = { checks: 0, downloads: 0, installs: 0, opens: 0, verifies: 0 };
  const states: any[] = [];
  const options = {
    currentVersion: '1.0.0', capabilities: { platform: 'darwin', arch: 'arm64', mode: 'manual', packageType: 'dmg' }, releasePage: 'https://github.com/baiguidong/moss/releases',
    releases: { check: async () => { calls.checks++; return candidate; } },
    downloader: { download: async () => { calls.downloads++; return '/verified.dmg'; }, verify: async () => { calls.verifies++; } },
    nativeUpdater: { download: async () => { calls.downloads++; return '/verified.exe'; }, install: () => { calls.installs++; } },
    openPath: async () => { calls.opens++; return ''; }, showItemInFolder: () => {}, prepareForInstall: async () => {}, onState: (state: any) => states.push(state), ...overrides,
  };
  const coordinator = createUpdateCoordinator(options);
  created.push(coordinator);
  return { coordinator, calls, states, options };
}
const nativeCaps = { platform: 'win32', arch: 'x64', mode: 'nativeUpdater', packageType: 'nsis' };

describe('update state and concurrency', () => {
  test('publishes why a background delta cannot run and identifies a failed full download', async () => {
    const reason = '发布服务器缺少 1.0.0 版本的增量更新文件。';
    const { coordinator } = setup({ capabilities: nativeCaps, nativeUpdater: {
      download: async (_candidate: unknown, { full }: { full: boolean }) => {
        if (full) throw new Error('下载长时间无响应，请重试。');
        throw Object.assign(new Error(reason), { code: DELTA_UNAVAILABLE });
      },
    } });
    expect(await coordinator.backgroundCheck()).toMatchObject({
      phase: 'error', error: reason, retry: 'download', deltaUnavailable: true, fullDownload: false,
    });
    expect(await coordinator.download(candidate.id, { full: true })).toMatchObject({
      phase: 'error', error: '下载长时间无响应，请重试。', retry: 'download', deltaUnavailable: false, fullDownload: true,
    });
  });

  test('check failure cannot become up-to-date', async () => {
    const { coordinator } = setup({ releases: { check: async () => { throw new Error('offline'); } } });
    await coordinator.check();
    expect(coordinator.getState()).toMatchObject({ phase: 'error', error: 'offline', currentVersion: '1.0.0', retry: 'check' });
  });
  test('checking and downloading are deduplicated; snapshots survive dismissal', async () => {
    const check = deferred<any>(); const download = deferred<string>();
    let downloads = 0;
    const { coordinator, states } = setup({ releases: { check: () => check.promise }, downloader: { download: () => { downloads++; return download.promise; } } });
    const firstCheck = coordinator.check();
    expect(coordinator.check()).toBe(firstCheck);
    check.resolve(candidate); await firstCheck;
    const firstDownload = coordinator.download(candidate.id);
    expect(coordinator.download(candidate.id)).toBe(firstDownload);
    coordinator.dismiss(candidate.version);
    await coordinator.check();
    expect(coordinator.getState().phase).toBe('downloading');
    download.resolve('/verified.dmg'); await firstDownload;
    expect(downloads).toBe(1);
    expect(coordinator.getState()).toMatchObject({ phase: 'downloaded', prompt: false, candidateId: candidate.id });
    const snapshot = coordinator.getState(); snapshot.phase = 'error';
    expect(coordinator.getState().phase).toBe('downloaded');
    expect(states.map(state => state.revision)).toEqual(states.map((_, index) => index + 1));
  });
  test('ready downloads cannot be replaced by a later check', async () => {
    const { coordinator, calls } = setup();
    await coordinator.check(); await coordinator.download(candidate.id); await coordinator.check();
    expect(calls.checks).toBe(1);
    expect(coordinator.getState().downloadId).toBeTruthy();
    await expect(coordinator.download('wrong-id')).rejects.toThrow('失效');
  });
  test('checks only fetch metadata, even with legacy automatic downloads enabled', async () => {
    for (const platform of ['win32', 'darwin']) {
      const { coordinator, calls } = setup({ capabilities: { ...nativeCaps, platform }, preferences: { autoDownload: true } });
      await coordinator.check();
      await Promise.resolve();
      expect(calls.downloads).toBe(0);
      expect(coordinator.getState()).toMatchObject({ phase: 'available', notes: candidate.notes, prompt: true });
      await coordinator.download(candidate.id);
      expect(calls.downloads).toBe(1);
    }
  });
  test('skip survives restart, permits a manual update and only suppresses that version', async () => {
    let saved = {};
    const { coordinator } = setup({ savePreferences: (next: object) => { saved = next; } });
    await coordinator.check();
    expect(coordinator.skip(candidate.id)).toMatchObject({ skipped: true, prompt: false });
    const restarted = setup({ preferences: saved }).coordinator;
    await restarted.check();
    expect(restarted.getState()).toMatchObject({ skipped: true, prompt: false });
    const newer = setup({ preferences: saved, releases: { check: async () => ({ ...candidate, id: 'next', version: '1.3.0' }) } }).coordinator;
    await newer.check();
    expect(newer.getState()).toMatchObject({ skipped: false, prompt: true });
    await restarted.download(candidate.id);
    expect(restarted.getState()).toMatchObject({ phase: 'downloaded', skipped: false });
  });
  test('macOS validates download IDs and files again before opening, never installs', async () => {
    const { coordinator, calls, options } = setup();
    await coordinator.check(); await coordinator.download(candidate.id);
    await expect(coordinator.open('unknown')).rejects.toThrow('失效');
    await coordinator.open(coordinator.getState().downloadId);
    expect(calls.opens).toBe(1); expect(calls.verifies).toBe(1);
    expect(coordinator.getState().phase).toBe('downloaded');
    await expect(coordinator.install(candidate.id)).rejects.toThrow('不能自动安装');
    options.downloader.verify = async () => { throw new Error('tampered'); };
    await coordinator.open(coordinator.getState().downloadId);
    expect(coordinator.getState()).toMatchObject({ phase: 'error', retry: 'download' });
    expect(coordinator.getState().downloadId).toBeUndefined();
    expect(calls.opens).toBe(1); expect(calls.installs).toBe(0);
  });
  test('shell errors retain the verified package and allow retry', async () => {
    const { coordinator } = setup({ openPath: async () => 'system blocked' });
    await coordinator.check(); await coordinator.download(candidate.id);
    const id = coordinator.getState().downloadId;
    await coordinator.open(id);
    expect(coordinator.getState()).toMatchObject({ phase: 'downloaded', downloadId: id, error: '无法打开安装包：system blocked' });
  });
});

describe('Windows installation', () => {
  test('blocks active work, then revalidates, awaits shutdown, installs exactly once', async () => {
    let busy = true; const shutdown = deferred();
    const { coordinator, calls } = setup({ capabilities: nativeCaps, getInstallBlockers: () => busy ? ['终端窗口'] : [], prepareForInstall: () => shutdown.promise });
    await coordinator.check(); await coordinator.download(candidate.id);
    await coordinator.install(candidate.id);
    expect(calls.installs).toBe(0); expect(coordinator.getState().error).toContain('终端窗口');
    busy = false;
    const install = coordinator.install(candidate.id);
    expect(coordinator.install(candidate.id)).toBe(install);
    await Promise.resolve(); await Promise.resolve();
    expect(coordinator.getState().phase).toBe('preparingInstall');
    expect(calls.installs).toBe(0);
    shutdown.resolve(); await install;
    await coordinator.install(candidate.id);
    expect(calls.installs).toBe(1);
    expect(coordinator.getState().phase).toBe('installing');
  });
  test('file reveal cannot race installation or reset the installing state', async () => {
    const verify = deferred();
    const { coordinator, options } = setup({ capabilities: nativeCaps });
    await coordinator.check(); await coordinator.download(candidate.id);
    options.downloader.verify = () => verify.promise;
    const opening = coordinator.open(coordinator.getState().downloadId, true);
    await expect(coordinator.install(candidate.id)).rejects.toThrow('正在校验');
    verify.resolve(); await opening;
    await coordinator.install(candidate.id);
    await expect(coordinator.open(coordinator.getState().downloadId, true)).rejects.toThrow('正在准备安装');
    expect(coordinator.getState().phase).toBe('installing');
  });
  test('preparation failures never start installer and retain download for retry', async () => {
    let fail = true;
    const { coordinator, calls } = setup({ capabilities: nativeCaps, prepareForInstall: async () => { if (fail) throw new Error('flush failed'); } });
    await coordinator.check(); await coordinator.download(candidate.id); await coordinator.install(candidate.id);
    expect(calls.installs).toBe(0);
    expect(coordinator.getState()).toMatchObject({ phase: 'error', retry: 'install', error: 'flush failed' });
    expect(coordinator.getState().downloadId).toBeTruthy();
    fail = false; await coordinator.install(candidate.id); expect(calls.installs).toBe(1);
  });
  test('install watchdog reports failure, not successful upgrade', async () => {
    const { coordinator } = setup({ capabilities: nativeCaps, installTimeout: 10 });
    await coordinator.check(); await coordinator.download(candidate.id); await coordinator.install(candidate.id);
    await new Promise(resolve => setTimeout(resolve, 25));
    expect(coordinator.getState()).toMatchObject({ phase: 'error', retry: 'install' });
  });
  test('preparation rechecks activity and blocks new work before asynchronous shutdown', async () => {
    let busy = true; let stops = 0; const done = deferred();
    const lifecycle = createUpdateInstallPreparation({ getBlockers: () => busy ? ['new task'] : [], shutdown: () => { stops++; return done.promise; } });
    await expect(lifecycle.prepare()).rejects.toThrow('new task');
    expect(lifecycle.isPreparing()).toBe(false);
    busy = false;
    const preparation = lifecycle.prepare();
    expect(lifecycle.isPreparing()).toBe(true);
    expect(lifecycle.prepare()).toBe(preparation);
    done.resolve(); await preparation; expect(stops).toBe(1);
  });
  test('late shutdown completion after a timeout cannot trigger installation', async () => {
    const done = deferred();
    const lifecycle = createUpdateInstallPreparation({ getBlockers: () => [], shutdown: () => done.promise, timeout: 10 });
    const { coordinator, calls } = setup({ capabilities: nativeCaps, prepareForInstall: lifecycle.prepare });
    await coordinator.check(); await coordinator.download(candidate.id); await coordinator.install(candidate.id);
    expect(coordinator.getState().error).toContain('超时');
    done.resolve(); await Promise.resolve();
    expect(calls.installs).toBe(0); expect(lifecycle.isPreparing()).toBe(true);
  });
});

test('failed installation retains the package after reveal and across restart', async () => {
  let saved: any;
  const shown: string[] = [];
  const { coordinator } = setup({ capabilities: nativeCaps,
    releases: { check: async () => ({ ...candidate, asset: { ...candidate.asset, sha512: 'verified' } }) },
    showItemInFolder: (file: string) => shown.push(file),
    savePreferences: (prefs: any) => { saved = prefs; }, prepareForInstall: async () => { throw Error('shutdown failed'); } });
  await coordinator.check(); await coordinator.download(candidate.id); await coordinator.install(candidate.id);
  const failure = coordinator.getState();
  expect(failure).toMatchObject({ phase: 'error', retry: 'install', downloadPath: '/verified.exe' });
  await coordinator.open(failure.downloadId, true);
  expect(coordinator.getState()).toEqual(failure);
  const restart = setup({ capabilities: nativeCaps, preferences: saved, showItemInFolder: (file: string) => shown.push(file) });
  const recovery = restart.coordinator.getState().recovery;
  expect(recovery.path).toBe(failure.downloadPath);
  await restart.coordinator.open(recovery.downloadId, true);
  expect(shown).toEqual(['/verified.exe', '/verified.exe']);
  expect(setup({ currentVersion: candidate.version, preferences: saved }).coordinator.getState().recovery).toBeUndefined();
});

test('ordinary retries remain delta-only until the user explicitly requests a full package', async () => {
  const attempts: boolean[] = [];
  const { coordinator } = setup({ capabilities: nativeCaps, nativeUpdater: {
    async download(_candidate: object, options: { full: boolean }) {
      attempts.push(options.full);
      if (!options.full) throw Error('连接中断');
      return '/verified.exe';
    },
  } });
  await coordinator.check();
  await coordinator.download(candidate.id);
  expect(attempts).toEqual([false]);
  expect(coordinator.getState().retry).toBe('download');
  await coordinator.download(candidate.id);
  expect(attempts).toEqual([false, false]);
  await coordinator.download(candidate.id, { full: true });
  expect(attempts).toEqual([false, false, true]);
  expect(coordinator.getState().phase).toBe('downloaded');
});

test('stages before announcing readiness, then restores an intact download without network transfer', async () => {
  let saved: any;
  let stages = 0;
  const { coordinator } = setup({ capabilities: { ...nativeCaps, platform: 'darwin' },
    savePreferences: (prefs: any) => { saved = prefs; },
    nativeUpdater: { download: async () => '/verified.zip', stage: async () => { stages++; } },
  });
  await coordinator.check(); await coordinator.download(candidate.id);
  expect(stages).toBe(1);
  expect(coordinator.getState().phase).toBe('downloaded');
  let restores = 0;
  const restart = setup({ capabilities: nativeCaps, preferences: saved, nativeUpdater: {
    restore: async () => { restores++; }, download: () => { throw Error('unexpected transfer'); },
  } });
  await restart.coordinator.check();
  expect(restores).toBe(1);
  expect(restart.coordinator.getState()).toMatchObject({ phase: 'downloaded', downloadPath: '/verified.zip' });
});

test('background and manual retries use deltas after a failure and across legacy fallback preferences', async () => {
  let prefs = {};
  const attempts: any[] = [];
  const opts = { capabilities: nativeCaps, savePreferences: (value: any) => { prefs = value; }, nativeUpdater: {
    download: async (_candidate: object, options: any) => {
      attempts.push([options.deltaOnly, options.full]);
      if (attempts.length < 3) throw Error('连接中断');
      return '/verified.exe';
    },
  } };
  const first = setup(opts).coordinator;
  await first.backgroundCheck();
  expect(first.getState().retry).toBe('download');
  const second = setup({ ...opts, preferences: { ...prefs, fullVersion: candidate.version, pausedVersion: candidate.version } }).coordinator;
  await second.backgroundCheck();
  expect(attempts).toEqual([[true, false], [true, false]]);
  await second.download(candidate.id);
  expect(attempts).toEqual([[true, false], [true, false], [true, false]]);
  expect(second.getState().phase).toBe('downloaded');
});

test('a pause without a legacy fallback marker still suppresses background downloads', async () => {
  const { coordinator, calls } = setup({ capabilities: nativeCaps, preferences: { pausedVersion: candidate.version } });
  await coordinator.backgroundCheck();
  expect(calls.downloads).toBe(0);
});

test('disabling background transfers still permits discovery', async () => {
  const { coordinator, calls } = setup({ capabilities: nativeCaps });
  coordinator.setBackground(false);
  await coordinator.backgroundCheck();
  expect(calls.downloads).toBe(0);
  expect(coordinator.getState().phase).toBe('available');
});
