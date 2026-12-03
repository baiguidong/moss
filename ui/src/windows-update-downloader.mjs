import path from 'node:path';
import updater from 'electron-updater';
import { downloadDifferential } from './update-differential.mjs';
import { fetchElectronUpdate } from './update-electron-fetch.mjs';

// Keep NSIS's installed-package cache, verification and install handoff. Use
// Moss's range transport for per-hop validation, progress and explicit fallback.
export class WindowsUpdateDownloader extends updater.NsisUpdater {
  // Route an explicit full download through the same NsisUpdater task hook.
  // NsisUpdater still verifies the publisher and publishes its own pending file.
  doDownloadUpdate(options) {
    if (!options.disableDifferentialDownload || !this.hostdClient) return super.doDownloadUpdate(options);
    return super.doDownloadUpdate({ ...options, disableDifferentialDownload: false, mossFullDownload: true });
  }

  async differentialDownloadInstaller(file, options, destination, _provider, oldInstallerFileName) {
    const token = options.cancellationToken;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    token.once('cancel', cancel);
    if (token.cancelled) cancel();
    let timer;
    const touch = () => {
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort(new Error('增量下载超时，请重试。')), 60_000);
      timer.unref();
    };
    try {
      touch();
      const url = file.url.href;
      const asset = { ...file.info, url, name: decodeURIComponent(path.posix.basename(file.url.pathname)) };
      const transfer = { asset, destination, signal: controller.signal, fetchImpl: fetchElectronUpdate, touch,
        onProgress: progress => this.emit('download-progress', progress) };
      if (options.mossFullDownload) {
        // Older hostd returns undefined. Let NsisUpdater perform its normal full transfer.
        return !await this.hostdClient.transferUpdate(transfer);
      }
      const complete = await downloadDifferential({
        ...transfer,
        version: options.updateInfoAndProvider.info.version, baseVersion: this.currentVersion.version,
        baseFile: path.join(this.downloadedUpdateHelper.cacheDir, oldInstallerFileName), hostdClient: this.hostdClient,
      });
      if (!complete && this.deltaOnly) throw new Error('当前版本没有可复用的安装包数据。');
      return !complete;
    } finally { clearTimeout(timer); token.off('cancel', cancel); }
  }
}
