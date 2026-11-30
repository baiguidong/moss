import path from 'node:path';
import fs from 'node:fs/promises';
import { spawn, execFile } from 'node:child_process';
import { once } from 'node:events';
import { promisify } from 'node:util';

const run = promisify(execFile);

export function windowsInstallRoot(executable, version) {
  const directory = path.dirname(executable);
  return path.basename(directory) === version && path.basename(path.dirname(directory)) === 'versions'
    ? path.resolve(directory, '../..') : null;
}

export function createWindowsStage({ root, quit, fullInstaller }) {
  let fallbackId;
  const versions = path.join(root, 'versions');
  function target(candidate) {
    if (!/^\d+\.\d+\.\d+$/.test(candidate.version) || !/^[a-f0-9]{64}$/.test(candidate.id)) throw Error('更新版本无效。');
    return path.join(versions, candidate.version);
  }
  async function prepared(candidate) {
    const dir = target(candidate);
    try {
      return (await fs.readFile(path.join(dir, '.moss-prepared'), 'utf8')) === candidate.id
        && (await fs.stat(path.join(dir, 'Moss.exe'))).size > 0;
    } catch { return false; }
  }
  return {
    async stage(candidate, setup) {
      if (candidate.asset.windowsStage !== 1) {
        fallbackId = candidate.id;
        throw Error('此版本需要运行完整安装程序。点击安装并重启以继续。');
      }
      if (await prepared(candidate)) return;
      const staging = await fs.mkdtemp(path.join(versions, '.stage-')).catch(error => {
        if (['EPERM', 'EACCES'].includes(error.code)) fallbackId = candidate.id;
        throw Error('无法写入当前安装目录，可点击安装并重启，或从已下载位置运行完整安装包。', { cause: error });
      });
      try {
        await fs.writeFile(path.join(staging, '.moss-stage'), candidate.id);
        await run(setup, ['/S'], { windowsHide: true, timeout: 600000,
          env: { ...process.env, MOSS_SETUP_STAGE: staging, MOSS_SETUP_STAGE_VERSION: candidate.version } });
        const marker = await fs.readFile(path.join(staging, 'resources', 'moss-layout-version'), 'utf8');
        if (marker !== candidate.version) throw Error('安装包版本不匹配。');
        await fs.writeFile(path.join(staging, '.moss-prepared'), candidate.id);
        await fs.rename(staging, target(candidate));
      } finally { await fs.rm(staging, { recursive: true, force: true, maxRetries: 3 }); }
    },
    prepared,
    async prepareSwitch(candidate, setup) {
      if (fullInstaller && fallbackId === candidate.id) return;
      await this.stage(candidate, setup);
    },
    async install(candidate, onError) {
      if (fullInstaller && fallbackId === candidate.id) return fullInstaller(candidate, onError);
      if (!await prepared(candidate)) throw Error('新版尚未准备好，请重新准备。');
      const child = spawn(path.join(root, 'Moss.exe'), [], { detached: true, stdio: 'ignore',
        env: { ...process.env, MOSS_SWITCH_VERSION: candidate.version, MOSS_SWITCH_PID: String(process.pid) } });
      await once(child, 'spawn');
      child.unref();
      quit();
    },
  };
}
