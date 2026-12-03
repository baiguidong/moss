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

export function createWindowsStage({ root, quit, fullInstaller, hostdClient }) {
  let fallbackId;
  const versions = path.join(root, 'versions');
  function target(candidate) {
    if (!/^\d+\.\d+\.\d+$/.test(candidate.version) || !/^[a-f0-9]{64}$/.test(candidate.id)) throw Error('更新版本无效。');
    return path.join(versions, candidate.version);
  }
  const query = candidate => ({ installed: root, id: candidate.id, version: candidate.version, asset: candidate.asset });
  async function prepared(candidate) {
    const result = await hostdClient?.stageUpdate(query(candidate), { prepared: true });
    if (result !== undefined) return result.prepared;
    const dir = target(candidate);
    try {
      return (await fs.readFile(path.join(dir, '.moss-prepared'), 'utf8')) === candidate.id
        && (await fs.stat(path.join(dir, 'Moss.exe'))).size > 0;
    } catch { return false; }
  }
  return {
    async stage(candidate, setup) {
      const extract = async (staging, signal) => {
        if (path.relative(versions, path.dirname(staging)) || !/^\.stage-[a-zA-Z0-9]+$/.test(path.basename(staging))) throw Error('无效的安装暂存目录。');
        await run(setup, ['/S'], { windowsHide: true, timeout: 600000, signal,
          env: { ...process.env, MOSS_SETUP_STAGE: staging, MOSS_SETUP_STAGE_VERSION: candidate.version } });
      };
      try {
        if (await hostdClient?.stageUpdate(query(candidate), { extract })) return;
      } catch (error) {
        if (error.code === 'full_installer_required') fallbackId = candidate.id;
        throw error;
      }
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
        await extract(staging);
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
      const useInstaller = fullInstaller && fallbackId === candidate.id;
      if (!useInstaller && !await prepared(candidate)) throw Error('新版尚未准备好，请重新准备。');
      await hostdClient?.handoff(candidate);
      try {
        if (useInstaller) return await fullInstaller(candidate, error => { hostdClient?.resumeAfterHandoff(); onError?.(error); });
        const child = spawn(path.join(root, 'Moss.exe'), [], { detached: true, stdio: 'ignore',
          env: { ...process.env, MOSS_SWITCH_VERSION: candidate.version, MOSS_SWITCH_PID: String(process.pid) } });
        await once(child, 'spawn');
        child.unref();
        quit();
      } catch (error) { hostdClient?.resumeAfterHandoff(); throw error; }
    },
  };
}
