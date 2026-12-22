import { randomUUID } from 'node:crypto';
import { DELTA_UNAVAILABLE } from './update-differential.mjs';

const message = error => error instanceof Error ? error.message : String(error);

export function createUpdateCoordinator({
  currentVersion, capabilities, releasePage, releases, downloader, nativeUpdater,
  openPath, showItemInFolder, prepareForInstall, getInstallBlockers = () => [],
  preferences = {}, savePreferences = () => {}, onState = () => {}, installTimeout = 15_000,
}) {
  // Older clients also paused background retries when they selected a full download.
  const pausedVersion = preferences.pausedVersion === preferences.fullVersion ? undefined : preferences.pausedVersion;
  let prefs = { backgroundUpdates: preferences.backgroundUpdates !== false, pausedVersion, skippedVersion: preferences.skippedVersion || '', dismissedVersion: preferences.dismissedVersion || '', ready: preferences.ready, installAttempt: preferences.installAttempt };
  let state = { backgroundUpdates: prefs.backgroundUpdates, revision: 0, currentVersion, capabilities, phase: capabilities.mode === 'development' || capabilities.mode === 'unsupported' ? 'unsupported' : 'idle', reason: capabilities.reason, releasePage };
  const previous = prefs.installAttempt;
  if (capabilities.mode === 'nativeUpdater' && previous?.from === currentVersion && previous.path && previous.asset?.sha512) {
    state.recovery = { version: previous.version, path: previous.path, downloadId: randomUUID() };
  }
  let candidate = null;
  let filePath = null;
  let checkPromise = null;
  let downloadPromise = null;
  let installPromise = null;
  let controller = null;
  let opening = false;
  let installTimer;
  const snapshot = () => structuredClone(state);
  const publish = patch => {
    state = { ...state, ...patch, revision: state.revision + 1 };
    state.skipped = Boolean(state.version && state.version === prefs.skippedVersion);
    state.prompt = Boolean(state.version && !state.skipped && prefs.dismissedVersion !== state.version
      && ['available', 'downloaded'].includes(state.phase));
    onState(snapshot());
    return snapshot();
  };
  const fail = (error, retry) => publish({
    phase: 'error', error: message(error), retry,
    deltaUnavailable: retry === 'download' && error?.code === DELTA_UNAVAILABLE,
  });
  const requireCandidate = id => {
    if (!candidate || candidate.id !== id) throw new Error('更新候选已失效，请重新检查。');
  };
  const persist = next => { savePreferences(next); prefs = next; };

  const api = {
    getState: snapshot,
    setBackground(enabled) {
      if (typeof enabled !== 'boolean') throw Error('设置无效。');
      persist({ ...prefs, backgroundUpdates: enabled });
      if (!enabled && controller && state.phase === 'downloading') api.cancel();
      return publish({ backgroundUpdates: enabled });
    },
    async backgroundCheck() {
      const prepared = candidate;
      if (state.phase === 'downloaded' && prepared && await releases.withdrawn?.(prepared)
        && candidate === prepared && state.phase === 'downloaded' && !installPromise && !opening) {
        filePath = null;
        candidate = null;
        persist({ ...prefs, ready: undefined, installAttempt: undefined });
        publish({ phase: 'idle', downloadId: undefined, downloadPath: undefined });
      }
      const result = await api.check();
      if (result.phase === 'available' && !result.skipped && prefs.backgroundUpdates
        && prefs.pausedVersion !== result.version && capabilities.mode === 'nativeUpdater') {
        return api.download(result.candidateId);
      }
      return result;
    },
    check() {
      if (checkPromise) return checkPromise;
      if (downloadPromise || installPromise || filePath || state.phase === 'installing') return Promise.resolve(snapshot());
      if (!['manual', 'nativeUpdater'].includes(capabilities.mode)) return Promise.resolve(snapshot());
      publish({ phase: 'checking', error: undefined, retry: undefined, reason: undefined, candidateId: undefined, version: undefined, notes: undefined, progress: undefined, fullDownload: undefined, deltaUnavailable: undefined });
      checkPromise = (async () => {
        try {
          candidate = await releases.check();
          if (!candidate) return publish({ phase: 'upToDate', version: undefined, candidateId: undefined, notes: undefined });
          if (candidate.unsupported) return publish({ phase: 'unsupported', version: candidate.version, reason: candidate.reason, releasePage: candidate.htmlUrl, candidateId: undefined });
          const details = { version: candidate.version, candidateId: candidate.id, notes: candidate.notes, fileName: candidate.asset.name, fileSize: candidate.asset.size, releasePage: candidate.htmlUrl };
          const ready = prefs.ready;
          if (ready?.from === currentVersion && ready.id === candidate.id) {
            try {
              await downloader.verify(ready.path, candidate.asset);
              if (nativeUpdater?.restore) await nativeUpdater.restore(candidate, ready.path);
              filePath = ready.path;
              return publish({ ...details, phase: 'downloaded', downloadId: randomUUID(), downloadPath: filePath });
            } catch { /* A removed or replaced cache entry can be downloaded again. */ }
          }
          if (ready) persist({ ...prefs, ready: undefined });
          return publish({ ...details, phase: 'available', downloadId: undefined, progress: undefined });
        } catch (error) {
          candidate = null;
          return fail(error, 'check');
        } finally { checkPromise = null; }
      })();
      return checkPromise;
    },
    download(id, { full = false } = {}) {
      try { requireCandidate(id); } catch (error) { return Promise.reject(error); }
      if (downloadPromise) return downloadPromise;
      if (installPromise || state.phase === 'installing' || filePath) return Promise.resolve(snapshot());
      if (candidate.unsupported || checkPromise) return Promise.reject(new Error('请等待版本检查完成。'));
      if (prefs.skippedVersion === candidate.version) persist({ ...prefs, skippedVersion: '' });
      controller = new AbortController();
      const signal = controller.signal;
      publish({ phase: 'downloading', error: undefined, retry: undefined, fullDownload: full, deltaUnavailable: undefined,
        progress: { transferred: 0, total: candidate.asset.size, percent: 0, bytesPerSecond: 0 } });
      downloadPromise = (async () => {
        try {
          const service = capabilities.mode === 'nativeUpdater' ? nativeUpdater : downloader;
          filePath = await service.download(candidate, {
            signal, full, deltaOnly: capabilities.mode === 'nativeUpdater' && !full,
            onProgress: progress => publish({ progress }),
            onVerifying: () => publish({ phase: 'verifying' }),
          });
          signal.throwIfAborted();
          publish({ phase: 'verifying', downloadId: randomUUID(), downloadPath: filePath });
          if (capabilities.mode === 'nativeUpdater') {
            if (nativeUpdater.stage) {
              publish({ phase: 'staging' });
              await nativeUpdater.stage(candidate, filePath);
            }
            signal.throwIfAborted();
            persist({ ...prefs, ready: { id, from: currentVersion, path: filePath, candidate, staged: Boolean(nativeUpdater.stage) } });
          }
          return publish({ phase: 'downloaded', error: undefined });
        } catch (error) {
          if (filePath && !signal.aborted && error?.code !== 'INVALID_UPDATE_BUNDLE') return fail(error, 'install');
          filePath = null;
          if (prefs.ready) persist({ ...prefs, ready: undefined });
          publish({ downloadId: undefined, downloadPath: undefined });
          return signal.aborted ? publish({ phase: 'available', error: '下载已取消。', progress: undefined }) : fail(error, 'download');
        } finally { downloadPromise = null; controller = null; }
      })();
      return downloadPromise;
    },
    cancel() {
      if (controller && candidate && state.phase === 'downloading') {
        persist({ ...prefs, pausedVersion: candidate.version });
        controller.abort();
      }
      return snapshot();
    },
    dismiss(version) {
      if (version && version === state.version) persist({ ...prefs, dismissedVersion: version });
      return publish({});
    },
    skip(id) {
      requireCandidate(id);
      if (state.phase !== 'available' && !(state.phase === 'error' && state.retry === 'download')) throw new Error('请先取消下载，再跳过此版本。');
      persist({ ...prefs, skippedVersion: candidate.version });
      return publish({});
    },
    async open(downloadId, reveal = false) {
      if (installPromise || state.phase === 'installing') throw new Error('正在准备安装，请稍候。');
      if (reveal && downloadId && state.recovery?.downloadId === downloadId) {
        try { await downloader.verify(previous.path, previous.asset); }
        catch (error) {
          persist({ ...prefs, installAttempt: undefined });
          publish({ recovery: undefined });
          throw error;
        }
        await showItemInFolder(previous.path);
        return snapshot();
      }
      if (!filePath || !downloadId || state.downloadId !== downloadId) throw new Error('下载记录已失效，请重新下载。');
      if (!reveal && (capabilities.platform !== 'darwin' || capabilities.packageType !== 'dmg')) throw new Error('当前安装包仅支持在文件夹中显示。');
      if (opening) return snapshot();
      opening = true;
      try {
        try { await downloader.verify(filePath, candidate.asset); }
        catch (error) { filePath = null; publish({ downloadId: undefined, downloadPath: undefined }); return fail(error, 'download'); }
        try {
          if (reveal) { await showItemInFolder(filePath); return snapshot(); }
          const error = await openPath(filePath);
          if (error) throw new Error(error);
          return publish({ phase: 'downloaded', error: undefined, retry: undefined });
        } catch (error) {
          // A shell failure doesn't invalidate a verified package.
          return publish({ error: `无法打开安装包：${message(error)}` });
        }
      } finally { opening = false; }
    },
    install(id) {
      try {
        requireCandidate(id);
        if (downloadPromise) throw new Error('请等待更新准备完成。');
        if (opening) throw new Error('正在校验安装包，请稍候。');
        if (capabilities.mode !== 'nativeUpdater' || !filePath) throw new Error('当前版本尚不能自动安装。');
      } catch (error) { return Promise.reject(error); }
      if (installPromise || state.phase === 'installing') return installPromise || Promise.resolve(snapshot());
      installPromise = Promise.resolve().then(async () => {
        try {
          const blockers = getInstallBlockers();
          if (blockers.length) return publish({ phase: 'downloaded', error: `请先结束以下工作，再安装更新：${blockers.join('、')}` });
          publish({ phase: 'verifying', error: undefined });
          try { await downloader.verify(filePath, candidate.asset); }
          catch (error) { filePath = null; publish({ downloadId: undefined, downloadPath: undefined }); return fail(error, 'download'); }
          persist({ ...prefs, installAttempt: { from: currentVersion, version: candidate.version, path: filePath, asset: candidate.asset, candidateId: candidate.id } });
          if (nativeUpdater.prepareSwitch) await nativeUpdater.prepareSwitch(candidate, filePath);
          else if (nativeUpdater.stage) await nativeUpdater.stage(candidate, filePath);
          persist({ ...prefs, ready: undefined });
          publish({ phase: 'preparingInstall' });
          await prepareForInstall();
          publish({ phase: 'installing' });
          const failed = error => {
            clearTimeout(installTimer);
            fail(error, 'install');
          };
          installTimer = setTimeout(() => failed(new Error('安装请求后应用未退出。可重试安装，或退出 Moss 后手动运行安装包。')), installTimeout);
          installTimer.unref?.();
          await nativeUpdater.install(candidate, failed);
          return snapshot();
        } catch (error) {
          clearTimeout(installTimer);
          await nativeUpdater.discard?.();
          if (error?.code === 'INVALID_UPDATE_BUNDLE') {
            persist({ ...prefs, installAttempt: undefined });
            filePath = null;
            publish({ downloadId: undefined, downloadPath: undefined });
            return fail(error, 'download');
          }
          return fail(error, 'install');
        } finally { installPromise = null; }
      });
      return installPromise;
    },
    dispose() { controller?.abort(); clearTimeout(installTimer); },
  };
  return api;
}
