import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function overlayHtml() {
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; }
  html, body { width: 100%; height: 100%; margin: 0; overflow: hidden; background: #111; }
  body { cursor: crosshair; user-select: none; }
  canvas { display: block; width: 100vw; height: 100vh; }
  #hint { position: fixed; top: 18px; left: 50%; transform: translateX(-50%); padding: 8px 14px;
    border: 1px solid rgba(255,255,255,.25); border-radius: 999px; color: white;
    background: rgba(20,20,20,.72); font: 13px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
    pointer-events: none; box-shadow: 0 4px 20px rgba(0,0,0,.3); }
</style></head><body>
<canvas id="canvas"></canvas><div id="hint">拖拽选择区域 · Esc 取消</div>
<script>
(() => {
  const canvas = document.getElementById('canvas');
  const context = canvas.getContext('2d');
  let image = null;
  let dragging = false;
  let start = null;
  let current = null;
  let submitted = false;

  function point(event) {
    const bounds = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(canvas.width, (event.clientX - bounds.left) * canvas.width / bounds.width)),
      y: Math.max(0, Math.min(canvas.height, (event.clientY - bounds.top) * canvas.height / bounds.height)),
    };
  }

  function rect(a, b) {
    return {
      x: Math.min(a.x, b.x), y: Math.min(a.y, b.y),
      width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y),
    };
  }

  function paint(selection) {
    if (!image) return;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    context.fillStyle = 'rgba(0,0,0,.46)';
    context.fillRect(0, 0, canvas.width, canvas.height);
    if (!selection) return;
    context.clearRect(selection.x, selection.y, selection.width, selection.height);
    context.drawImage(image, selection.x, selection.y, selection.width, selection.height,
      selection.x, selection.y, selection.width, selection.height);
    context.strokeStyle = '#36a3ff';
    context.lineWidth = Math.max(2, canvas.width / 1600);
    context.strokeRect(selection.x, selection.y, selection.width, selection.height);
  }

  function cancel() {
    if (submitted) return;
    submitted = true;
    void window.screenCapture.cancel();
  }

  window.screenCapture.onInit(payload => {
    image = new Image();
    image.onload = () => {
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      paint(null);
    };
    image.src = payload.dataUrl;
  });

  canvas.addEventListener('pointerdown', event => {
    if (submitted) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    dragging = true;
    start = point(event);
    current = null;
  });
  canvas.addEventListener('pointermove', event => {
    if (!dragging || !start || submitted) return;
    event.preventDefault();
    current = rect(start, point(event));
    paint(current);
  });
  canvas.addEventListener('pointerup', event => {
    if (!dragging || !start || submitted) return;
    event.preventDefault();
    dragging = false;
    current = rect(start, point(event));
    if (current.width < 4 || current.height < 4) {
      paint(null);
      start = null;
      current = null;
      return;
    }
    submitted = true;
    void window.screenCapture.complete(current);
  });
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      cancel();
    }
  }, true);
})();
</script></body></html>`;
}

const previewFrameInset = 2;
const previewButtonSize = 30;
const previewButtonGap = 6;
const previewFooterHeight = previewButtonSize + 8;

function confirmationHtml() {
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; }
  html, body, main { width: 100%; height: 100%; margin: 0; overflow: hidden; background: transparent; }
  body { font: 13px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; }
  main { display: grid; grid-template-rows: minmax(0, 1fr) ${previewFooterHeight}px; justify-items: end; padding: ${previewFrameInset}px; }
  img { display: block; align-self: end; max-width: 100%; max-height: 100%;
    outline: 1px solid #303030; box-shadow: 0 0 0 ${previewFrameInset}px #fff; }
  footer { display: flex; align-items: end; gap: ${previewButtonGap}px; }
  button { display: grid; place-items: center; width: ${previewButtonSize}px; height: ${previewButtonSize}px;
    border: 0; border-radius: 6px; padding: 0; color: #f5f5f5; background: #3b3d42;
    font: 600 20px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; cursor: pointer; box-shadow: 0 1px 4px rgba(0,0,0,.25); }
  button:hover { background: #51545b; }
  #save { color: #fff; background: #1677ff; }
  #save:hover { background: #3388ff; }
</style></head><body>
<main><img id="image" alt="截图预览" draggable="false">
<footer><button id="cancel" type="button" aria-label="取消">×</button>
<button id="save" type="button" aria-label="保存到剪贴板">✓</button></footer></main>
<script>
(() => {
  let submitted = false;
  function cancel() {
    if (submitted) return;
    submitted = true;
    void window.screenCapture.cancel();
  }
  document.getElementById('save').addEventListener('click', () => {
    if (submitted) return;
    submitted = true;
    void window.screenCapture.save();
  });
  document.getElementById('cancel').addEventListener('click', cancel);
  window.screenCapture.onInit(payload => {
    document.getElementById('image').src = payload.dataUrl;
  });
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      cancel();
    }
  }, true);
})();
</script></body></html>`;
}

export function createScreenCaptureController({
  app,
  BrowserWindow,
  desktopCapturer,
  clipboard,
  nativeImage,
  screen,
  systemPreferences,
  shell,
  getMainWindow,
  preloadPath,
  isWebHost = false,
}) {
  let active = null;

  function restoreMainWindow(state) {
    const mainWindow = getMainWindow();
    if (!state?.wasVisible || !mainWindow || mainWindow.isDestroyed()) return;
    if (state.wasMinimized) mainWindow.restore();
    if (state.hideMoss) mainWindow.show();
    if (state.wasFocused) mainWindow.focus();
  }

  function settle(state, value, error, discardCapture = false) {
    if (!state || active !== state) return;
    active = null;
    if (state.nativeProcess && state.nativeProcess.exitCode === null && !state.nativeProcess.killed) {
      state.nativeProcess.kill();
    }
    if (state.overlay && !state.overlay.isDestroyed()) state.overlay.close();
    if ((error || discardCapture) && state.capture?.path) {
      try { fs.unlinkSync(state.capture.path); } catch {}
    }
    restoreMainWindow(state);
    if (error) state.reject(error);
    else state.resolve(value);
  }

  function showConfirmation(state, image) {
    if (!active || active !== state || image.isEmpty()) {
      settle(state, null, new Error('截图结果不可用'));
      return;
    }
    const previousOverlay = state.overlay;
    state.overlay = null;
    if (previousOverlay && !previousOverlay.isDestroyed()) {
      previousOverlay.removeAllListeners('closed');
      previousOverlay.close();
    }
    const bounds = state.display.workArea;
    const size = image.getSize();
    const frame = 2 * previewFrameInset;
    const maxImageWidth = Math.max(1, Math.min(520, bounds.width - frame));
    const maxImageHeight = Math.max(1, Math.min(390, bounds.height - frame - previewFooterHeight));
    const scale = Math.min(1, maxImageWidth / size.width, maxImageHeight / size.height);
    // Narrow selections share their right edge with the wider row of buttons below.
    const footerWidth = 2 * previewButtonSize + previewButtonGap;
    const width = Math.min(bounds.width, Math.max(footerWidth, Math.ceil(size.width * scale)) + frame);
    const height = Math.min(bounds.height, Math.ceil(size.height * scale) + frame + previewFooterHeight);
    const overlay = new BrowserWindow({
      x: Math.round(bounds.x + Math.max(0, (bounds.width - width) / 2)),
      y: Math.round(bounds.y + Math.max(0, (bounds.height - height) / 2)),
      width,
      height,
      frame: false,
      transparent: true,
      roundedCorners: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      hasShadow: false,
      show: false,
      backgroundColor: '#00000000',
      webPreferences: {
        preload: preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
        backgroundThrottling: false,
      },
    });
    state.overlay = overlay;
    overlay.setAlwaysOnTop(true, 'floating');
    overlay.setVisibleOnAllWorkspaces?.(true, { visibleOnFullScreen: true });
    overlay.webContents.once('did-finish-load', () => {
      if (!active || active !== state || overlay.isDestroyed()) return;
      overlay.webContents.send('screen-capture:init', { dataUrl: image.toDataURL() });
      overlay.show();
      overlay.focus();
    });
    overlay.webContents.once('did-fail-load', (_event, errorCode, errorDescription) => {
      if (active === state) settle(state, null, new Error(`截图确认层加载失败：${errorDescription || errorCode}`));
    });
    overlay.on('closed', () => {
      if (active === state) settle(state, null, null, true);
    });
    void overlay.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(confirmationHtml())}`);
  }

  function previewCapture(state, image) {
    const dir = path.join(app.getPath('temp'), 'moss-screenshots');
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const name = `screenshot-${Date.now()}.png`;
    const filePath = path.join(dir, `${randomUUID()}-${name}`);
    const bytes = image.toPNG();
    fs.writeFileSync(filePath, bytes, { mode: 0o600 });
    state.capture = { name, path: filePath, size: bytes.length };
    showConfirmation(state, image);
  }

  function startNativeCapture(state) {
    const dir = path.join(app.getPath('temp'), 'moss-screenshots');
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const name = `screenshot-${Date.now()}.png`;
    const filePath = path.join(dir, `${randomUUID()}-${name}`);
    state.nativePath = filePath;
    state.nativeProcess = spawn('/usr/sbin/screencapture', ['-i', '-s', '-x', filePath], {
      stdio: ['ignore', 'ignore', 'ignore'],
    });
    state.nativeProcess.once('error', error => {
      if (active === state) settle(state, null, error);
    });
    state.nativeProcess.once('close', code => {
      if (active !== state) return;
      if (code !== 0 || !fs.existsSync(filePath)) {
        settle(state, null, null, true);
        return;
      }
      let size;
      try {
        size = fs.statSync(filePath).size;
      } catch {
        settle(state, null, new Error('截图结果不可用'));
        return;
      }
      if (size === 0) {
        settle(state, null, null, true);
        return;
      }
      state.capture = { name, path: filePath, size };
      showConfirmation(state, nativeImage.createFromPath(filePath));
    });
  }

  async function checkPermission() {
    if (process.platform !== 'darwin') return;
    const permission = systemPreferences.getMediaAccessStatus('screen');
    if (permission === 'denied' || permission === 'restricted') {
      if (permission === 'denied') {
        await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture');
      }
      throw new Error(permission === 'restricted'
        ? '系统限制了屏幕录制权限，请联系设备管理员'
        : '已打开屏幕录制权限设置，授权 Moss 后请重新截图');
    }
  }

  async function capture({ hideMoss = false } = {}) {
    if (isWebHost) throw new Error('网页模式请使用浏览器的屏幕共享入口截图');
    if (active) return active.promise;
    const mainWindow = getMainWindow();
    if (!mainWindow || mainWindow.isDestroyed()) throw new Error('Moss 窗口不可用');
    await checkPermission();
    if (active) return active.promise;

    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const state = {
      hideMoss: hideMoss === true,
      wasVisible: mainWindow.isVisible(),
      wasMinimized: mainWindow.isMinimized(),
      wasFocused: mainWindow.isFocused(),
      display,
      overlay: null,
      resolve: null,
      reject: null,
      promise: null,
    };
    state.promise = new Promise((resolve, reject) => {
      state.resolve = resolve;
      state.reject = reject;
    });
    active = state;

    try {
      if (state.hideMoss) {
        mainWindow.hide();
        await sleep(100);
      }
      if (process.platform === 'darwin') {
        startNativeCapture(state);
        return state.promise;
      }
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: {
          width: Math.min(1920, Math.max(1, Math.round(display.size.width))),
          height: Math.min(1080, Math.max(1, Math.round(display.size.height))),
        },
        fetchWindowIcons: false,
      });
      const source = sources.find(item => String(item.display_id) === String(display.id) && !item.thumbnail.isEmpty())
        || sources.find(item => !item.thumbnail.isEmpty());
      if (!source || source.thumbnail.isEmpty()) throw new Error('未找到可截图的显示器');
      const captureDisplay = screen.getAllDisplays().find(item => String(item.id) === String(source.display_id)) || display;
      state.display = captureDisplay;
      state.source = source.thumbnail;

      const overlay = new BrowserWindow({
        x: captureDisplay.bounds.x,
        y: captureDisplay.bounds.y,
        width: captureDisplay.bounds.width,
        height: captureDisplay.bounds.height,
        frame: false,
        transparent: false,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        hasShadow: false,
        show: false,
        webPreferences: {
          preload: preloadPath,
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: false,
          backgroundThrottling: false,
        },
      });
      state.overlay = overlay;
      overlay.setAlwaysOnTop(true, 'floating');
      overlay.setVisibleOnAllWorkspaces?.(true, { visibleOnFullScreen: true });
      overlay.webContents.once('did-finish-load', () => {
        if (!active || active !== state || overlay.isDestroyed()) return;
        overlay.webContents.send('screen-capture:init', {
          dataUrl: source.thumbnail.toDataURL(),
          width: source.thumbnail.getSize().width,
          height: source.thumbnail.getSize().height,
        });
        overlay.show();
        overlay.focus();
      });
      overlay.webContents.once('did-fail-load', (_event, errorCode, errorDescription) => {
        if (active === state) settle(state, null, new Error(`截图选择层加载失败：${errorDescription || errorCode}`));
      });
      overlay.on('closed', () => {
        if (active === state) settle(state, null, null, true);
      });
      await overlay.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(overlayHtml())}`);
    } catch (error) {
      settle(state, null, error instanceof Error ? error : new Error(String(error)));
    }
    return state.promise;
  }

  function complete(payload, sender) {
    if (!active || !active.overlay || sender !== active.overlay.webContents) return null;
    const source = active.source;
    if (!source) return null;
    const size = source.getSize();
    const x = clamp(Math.floor(Number(payload?.x) || 0), 0, size.width - 1);
    const y = clamp(Math.floor(Number(payload?.y) || 0), 0, size.height - 1);
    const width = clamp(Math.floor(Number(payload?.width) || 0), 1, size.width - x);
    const height = clamp(Math.floor(Number(payload?.height) || 0), 1, size.height - y);
    if (width < 4 || height < 4) return null;
    try {
      previewCapture(active, source.crop({ x, y, width, height }));
    } catch (error) {
      settle(active, null, error);
      return null;
    }
    return { ok: true };
  }

  function save(sender) {
    if (!active?.overlay || sender !== active.overlay.webContents || !active.capture?.path) return null;
    const image = nativeImage.createFromPath(active.capture.path);
    if (image.isEmpty()) {
      settle(active, null, new Error('截图结果不可用'));
      return null;
    }
    try {
      clipboard.writeImage(image);
    } catch (error) {
      settle(active, null, error instanceof Error ? error : new Error(String(error)));
      return null;
    }
    const result = active.capture;
    settle(active, result, null);
    return { ok: true };
  }

  function cancel(sender) {
    if (!active || !active.overlay || sender !== active.overlay.webContents) return null;
    settle(active, null, null, true);
    return { ok: true };
  }

  return {
    capture,
    complete,
    save,
    cancel,
    isActive: () => Boolean(active),
  };
}
