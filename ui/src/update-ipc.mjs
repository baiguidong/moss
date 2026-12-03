import { hostIpc as ipcMain } from './host/ipc.mjs';
import electron from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import log from 'electron-log';
import { getUpdateCapabilities } from './update-capabilities.mjs';
import { createReleaseService } from './update-release-service.mjs';
import { fetchElectronUpdate } from './update-electron-fetch.mjs';
import { createDownloadService, promoteMacUpdateBase, verifyUpdateFile } from './update-download-service.mjs';
import { createWindowsStage, windowsInstallRoot } from './windows-update-stage.mjs';
import { createMacUpdateService } from './mac-update-service.mjs';
import { createAutoUpdaterService } from './auto-updater-service.mjs';
import { startUpdateSchedule } from './update-schedule.mjs';
import { createUpdateCoordinator } from './update-coordinator.mjs';
import { registerUpdateHandlers } from './update-ipc-handlers.mjs';

const { app, shell, powerMonitor } = electron;
const DEFAULT_REPO = 'baiguidong/moss';
let mainWindow = null;
let coordinator;
let schedule;
let finishPromotion;

export async function confirmUpdateCache() {
  if (!finishPromotion) return;
  const promote = finishPromotion;
  finishPromotion = null;
  await promote();
}

export function setMainWindowRef(win) { mainWindow = win; }

export async function initUpdateIpcHandlers({ prepareForInstall, getInstallBlockers, hostdClient }) {
  const portable = Boolean(process.env.PORTABLE_EXECUTABLE_FILE || process.env.PORTABLE_EXECUTABLE_DIR);
  const root = process.platform === 'win32' && windowsInstallRoot(process.execPath, app.getVersion());
  const capabilities = getUpdateCapabilities({
    platform: process.platform, arch: process.arch, isPackaged: app.isPackaged, portable,
    hasNsisMarker: fs.existsSync(path.join(root || path.dirname(process.execPath), 'Uninstall Moss.exe')),
  });
  const currentVersion = app.getVersion();
  const prefsPath = path.join(app.getPath('userData'), 'update-preferences.json');
  let preferences = {};
  try {
    const saved = JSON.parse(fs.readFileSync(prefsPath, 'utf8'));
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) preferences = saved;
  } catch { /* Defaults on first launch. */ }
  const directory = process.platform === 'darwin'
    ? path.join(app.getPath('userData'), 'updates') : path.join(app.getPath('downloads'), 'Moss Updates');
  const attempt = preferences.installAttempt;
  const baseFile = process.platform === 'darwin' ? path.join(directory, `base-${process.arch}.zip`) : undefined;
  let baseVersion = preferences.baseVersion;
  let windowsUpdater;
  if (capabilities.mode === 'nativeUpdater' && process.platform === 'win32') {
    const { WindowsUpdateDownloader } = await import('./windows-update-downloader.mjs');
    windowsUpdater = new WindowsUpdateDownloader();
    windowsUpdater.hostdClient = hostdClient;
  }
  const verify = (file, asset, signal) => verifyUpdateFile(file, asset, signal, hostdClient);
  async function promote() {
    if (baseFile) {
      try {
        if (await promoteMacUpdateBase({ directory, arch: process.arch, currentVersion, attempt, verify })) baseVersion = currentVersion;
      } catch (error) { log.warn('Update base cache', error.message); }
    }
    if (windowsUpdater && root && attempt.version === currentVersion) {
      const helper = await windowsUpdater.getOrCreateDownloadHelper();
      const name = `Moss-Setup-${currentVersion}-${process.arch}.exe`;
      if (attempt.asset?.name === name && attempt.path === path.join(helper.cacheDirForPendingUpdate, name)) {
        await verify(attempt.path, attempt.asset);
        const base = path.join(helper.cacheDir, 'installer.exe');
        await fs.promises.copyFile(attempt.path, base + '.tmp');
        await fs.promises.rename(base + '.tmp', base);
      }
    }
    const latest = JSON.parse(fs.readFileSync(prefsPath, 'utf8'));
    if (latest.installAttempt?.candidateId === attempt.candidateId) delete latest.installAttempt;
    if (latest.ready?.from !== currentVersion) delete latest.ready;
    preferences = { ...latest, baseVersion };
    savePreferences(preferences);
  }
  if (attempt && attempt.from !== currentVersion) {
    if (process.env.MOSS_UPDATE_HEALTH) finishPromotion = promote;
    else await promote().catch(error => log.warn('Update cache promotion', error.message));
  }
  function savePreferences(next) {
    fs.mkdirSync(path.dirname(prefsPath), { recursive: true });
    const saved = { ...next, baseVersion };
    if (saved.installAttempt?.version === currentVersion) delete saved.installAttempt;
    if (saved.ready && saved.ready.from !== currentVersion) delete saved.ready;
    fs.writeFileSync(`${prefsPath}.tmp`, JSON.stringify(saved), { mode: 0o600 });
    fs.renameSync(`${prefsPath}.tmp`, prefsPath);
  }
  const expectedBase = finishPromotion && attempt.version === currentVersion ? currentVersion : baseVersion;
  const downloader = createDownloadService({ directory, hostdClient, baseVersion: expectedBase,
    baseFile: expectedBase === currentVersion ? baseFile : undefined, fetchImpl: fetchElectronUpdate });
  let nativeUpdater;
  if (capabilities.mode === 'nativeUpdater' && capabilities.platform === 'darwin') {
    nativeUpdater = createMacUpdateService({ hostdClient, executable: process.execPath, downloader, verify, quit: () => app.quit(),
      logPath: path.join(app.getPath('userData'), 'update-install.log') });
  } else if (capabilities.mode === 'nativeUpdater') {
    nativeUpdater = createAutoUpdaterService({ updater: windowsUpdater, verify, logger: log });
    if (root) Object.assign(nativeUpdater, createWindowsStage({ hostdClient, root, quit: () => app.quit(), fullInstaller: nativeUpdater.install }));
  }
  coordinator = createUpdateCoordinator({
    currentVersion, capabilities, releasePage: `https://github.com/${DEFAULT_REPO}/releases`, preferences,
    savePreferences,
    releases: createReleaseService({ hostdClient, repo: DEFAULT_REPO, currentVersion, capabilities, fetchImpl: fetchElectronUpdate }),
    downloader,
    nativeUpdater, prepareForInstall, getInstallBlockers,
    openPath: file => shell.openPath(file), showItemInFolder: file => shell.showItemInFolder(file),
    onState(state) {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('update:state', state);
    },
  });
  registerUpdateHandlers({ ipcMain, coordinator, getWindow: () => mainWindow, openExternal: url => shell.openExternal(url) });
}

export function startUpdateChecks(hostdClient) {
  if (!app.isPackaged || process.env.MOSS_DISABLE_AUTO_UPDATE === 'true' || process.env.CI === 'true' || schedule) return;
  schedule = startUpdateSchedule({
    client: hostdClient,
    check: () => coordinator.backgroundCheck(),
    onError: error => log.warn('Background update', error),
  });
  powerMonitor.on('resume', schedule.resume);
  app.once('will-quit', () => {
    powerMonitor.off('resume', schedule.resume);
    schedule.stop();
    coordinator.dispose();
  });
}
