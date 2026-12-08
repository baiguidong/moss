import { useEffect, useRef, useState } from 'react';
import { Download, Grip, Laptop, Monitor, Smartphone, X } from 'lucide-react';
import { useDialogDrag } from '../lib/use-dialog-drag';
import './client-downloads.css';
import QRCode from 'qrcode';

type Asset = { name: string; size: number; browser_download_url: string };
type Release = { tag_name: string; draft: boolean; prerelease: boolean; assets: Asset[] };
const repository = 'https://github.com/baiguidong/moss';
const platforms = [
  { label: 'Windows', arch: '64 位 · 安装程序', file: /^Moss-Setup-[\d.]+-x64\.exe$/, icon: Monitor },
  { label: 'macOS', arch: 'Apple 芯片 · 磁盘映像', file: /^Moss-[\d.]+-arm64\.dmg$/, icon: Laptop },
  { label: 'Android', arch: 'APK 安装包', file: /^Moss-Android-[\d.]+\.apk$/, icon: Smartphone },
];
function validRelease(value: Release) {
  return value && /^v\d+\.\d+\.\d+$/.test(value.tag_name) && !value.draft && !value.prerelease && Array.isArray(value.assets);
}
function assetFor(release: Release, pattern: RegExp) {
  return release.assets.find(asset => pattern.test(asset.name) && asset.size > 0 &&
    asset.browser_download_url === repository + '/releases/download/' + release.tag_name + '/' + asset.name);
}
let cached: { release: Release; time: number } | undefined;

export function ClientDownloads({ androidOnly, openDownload, onClose }: {
  androidOnly: boolean;
  openDownload?: (url: string) => Promise<{ ok: boolean }>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const drag = useDialogDrag(dialog);
  const [downloadError, setDownloadError] = useState(false);
  const [release, setRelease] = useState(cached?.release);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [qr, setQR] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    if (!attempt && cached && Date.now() - cached.time < 10 * 60_000) return;
    let current = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    setBusy(true); setError('');
    (async () => {
      const response = await fetch('https://api.github.com/repos/baiguidong/moss/releases/latest', {
        signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer',
      });
      if (!response.ok) throw new Error();
      const data: Release = await response.json();
      if (!validRelease(data)) throw new Error();
      if (current) { cached = { release: data, time: Date.now() }; setRelease(data); }
    })().catch(() => { if (current) setError('暂时无法连接 GitHub 获取最新版本。'); })
      .finally(() => { clearTimeout(timeout); if (current) setBusy(false); });
    return () => { current = false; controller.abort(); clearTimeout(timeout); };
  }, [attempt]);
  const apk = release && assetFor(release, platforms[2].file);
  useEffect(() => {
    let current = true;
    setQR('');
    if (apk) QRCode.toDataURL(apk.browser_download_url, { width: 224, margin: 4, errorCorrectionLevel: 'M' })
      .then((url: string) => { if (current) setQR(url); })
      .catch(() => { if (current) setQR('error'); });
    return () => { current = false; };
  }, [apk]);
  return <dialog ref={dialog} style={drag.style} className="client-downloads" aria-labelledby="client-download-title"
    onClose={onClose} onClick={event => { if (event.target === dialog.current) {
      const box = dialog.current.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.current.close();
    } }}>
    <header {...drag.handleProps}><div><h2 id="client-download-title">{androidOnly ? '下载 Android 客户端' : '下载 Moss 客户端'}</h2>
      {release && <p>{error ? '上次获取' : '稳定版'} · {release.tag_name} · GitHub Releases</p>}</div>
      <Grip size={16} aria-label="拖动移动窗口" />
      <button type="button" aria-label="关闭下载窗口" autoFocus onClick={() => dialog.current?.close()}><X size={19} /></button></header>
    {busy && <p role="status">正在获取最新安装包…</p>}
    {error && <div role="alert" className="client-download-error">{error} <button onClick={() => setAttempt(value => value + 1)}>重试</button></div>}
    {release && <div>{platforms.filter(platform => !androidOnly || platform.label === 'Android').map(platform => {
      const asset = assetFor(release, platform.file);
      return <section key={platform.label}><div className="client-download-row"><platform.icon aria-hidden="true" size={21} />
        <div><h3>{platform.label}</h3><p>{platform.arch}{asset && ' · ' + (asset.size >= 1048576 ? Math.round(asset.size / 1048576) + ' MB' : Math.ceil(asset.size / 1024) + ' KB')}</p></div>
        {asset ? <a download={asset.name} href={asset.browser_download_url} onClick={openDownload && (async event => {
          event.preventDefault();
          setDownloadError(false);
          try { setDownloadError(!(await openDownload(asset.browser_download_url)).ok); }
          catch { setDownloadError(true); }
        })} aria-label={'下载 ' + platform.label + ' 安装包'}><Download size={15} />下载</a> : <small>本版未提供</small>}
      </div>{platform.label === 'Android' && apk && <div className="client-download-qr">
        {qr && qr !== 'error' && <img width="132" height="132" src={qr} alt="Android 安装包下载二维码" />}
        <p>{qr === 'error' ? '二维码暂不可用，请使用下载按钮。' : '用手机相机扫码下载 APK，也可以在本机直接下载。'}</p>
      </div>}</section>;
    })}</div>}
    {downloadError && <p role="alert">无法打开下载链接，请重试或用手机扫码。</p>}
  </dialog>;
}
