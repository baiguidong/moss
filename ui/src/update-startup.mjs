import fs from 'node:fs/promises';
import path from 'node:path';
import semver from 'semver';
import { createMacUpdateService } from './mac-update-service.mjs';
import { createWindowsStage, windowsInstallRoot } from './windows-update-stage.mjs';

export async function applyPreparedUpdate({ app, platform, executable, hostdClient }) {
  const directory = app.getPath('userData');
  const prefsPath = path.join(directory, 'update-preferences.json');
  const prefs = JSON.parse(await fs.readFile(prefsPath, 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return '{}';
  }));
  const ready = prefs.ready;
  const candidate = ready?.candidate;
  const version = app.getVersion();
  if (!ready?.staged || ready.from !== version || !candidate || !semver.valid(candidate.version)
    || !semver.gt(candidate.version, version) || ready.id !== candidate.id || !/^[a-f0-9]{64}$/.test(ready.id)) return false;
  const quit = () => app.exit(0);
  const root = platform === 'win32' && windowsInstallRoot(executable, version);
  const service = root ? createWindowsStage({ root, quit, hostdClient }) : platform === 'darwin'
    ? createMacUpdateService({ executable, hostdClient, downloader: {}, quit, logPath: path.join(directory, 'update-install.log') }) : null;
  if (!service) return false;
  // Consume this automatic attempt before handing off, including after crashes.
  delete prefs.ready;
  prefs.installAttempt = { from: version, version: candidate.version, candidateId: candidate.id, path: ready.path, asset: candidate.asset };
  await fs.writeFile(prefsPath + '.tmp', JSON.stringify(prefs), { mode: 0o600 });
  await fs.rename(prefsPath + '.tmp', prefsPath);
  if (!await service.prepared(candidate)) return false;
  await service.install(candidate);
  return true;
}

export async function acknowledgeUpdateWindow({ app, platform, executable, token, hostdClient }) {
  if (!/^[a-f0-9]{32}$/i.test(token || '')) return;
  const directory = platform === 'win32' ? path.dirname(executable) : app.getPath('userData');
  await hostdClient.ensureUpdateHost(app.getVersion(), true);
  await fs.writeFile(path.join(directory, '.ready-' + token), app.getVersion(), { flag: 'wx', mode: 0o600 });
}
