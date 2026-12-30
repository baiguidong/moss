import fs from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { commitCapture, decodeCapture } from './screen-capture-output.mjs';
import { mapSelection, scrollBarBounds, sourceForDisplay, validSelection, validSize } from './shared/screen-capture-geometry.mjs';

const displayEvents = ['display-added', 'display-removed', 'display-metrics-changed'];

function physicalSize(display) {
  return {
    width: Math.round(display.size.width * display.scaleFactor),
    height: Math.round(display.size.height * display.scaleFactor),
  };
}

function frameFor(sources, display, count, nativeImage) {
  const source = sourceForDisplay(sources, display, count);
  if (!source?.thumbnail || source.thumbnail.isEmpty()) throw new Error('无法确定截图所在的显示器，请检查屏幕录制权限');
  let image = source.thumbnail;
  const scale = Math.max(...image.getScaleFactors());
  if (scale !== 1) image = nativeImage.createFromBuffer(image.toPNG({ scaleFactor: scale }));
  const { width, height } = image.getSize();
  if (!validSize(width, height)) throw new Error('屏幕尺寸超出截图范围');
  const expected = physicalSize(display);
  if (Math.abs(width - expected.width) > 1 || Math.abs(height - expected.height) > 1) {
    throw new Error('无法获取显示器原始分辨率，请重新截图');
  }
  return { image, width, height, sourceId: source.id };
}

export function createEditorCaptureController({
  app, BrowserWindow, clipboard, desktopCapturer, dialog, nativeImage, screen,
  shell, systemPreferences, getMainWindow, preloadPath, editorUrl, isWebHost,
  allowScroll = true,
}) {
  let active = null;

  function settle(state, value, error) {
    if (active !== state) return;
    active = null;
    clearTimeout(state.timeout);
    for (const event of displayEvents) screen.off(event, state.displayChanged);
    state.owner.off('closed', state.quit);
    state.ownerContents.off('did-start-navigation', state.navigation);
    state.ownerContents.off('render-process-gone', state.quit);
    for (const win of [...state.windows.keys(), state.outline]) {
      if (win && !win.isDestroyed()) win.destroy();
    }
    state.windows.clear();
    if (!state.owner.isDestroyed() && state.wasVisible) {
      if (state.hideMoss && !state.wasMinimized) state.owner.showInactive();
      if (state.wasFocused) state.owner.focus();
    }
    if (error) state.reject(error);
    else state.resolve(value);
  }

  function armTimeout(state, ms = 5 * 60_000) {
    clearTimeout(state.timeout);
    state.timeout = setTimeout(() => settle(state, null, new Error('截图超时，请重新截图')), ms);
  }

  function captureScreens(displays, count = displays.length) {
    // Electron resizes every source to fit a single requested thumbnail size,
    // including upscaling smaller displays. Share a request only at equal resolution.
    const requests = new Map();
    return Promise.all(displays.map(async display => {
      const thumbnailSize = physicalSize(display);
      const key = thumbnailSize.width + 'x' + thumbnailSize.height;
      if (!requests.has(key)) {
        requests.set(key, desktopCapturer.getSources({ types: ['screen'], fetchWindowIcons: false, thumbnailSize }));
      }
      return { display, ...frameFor(await requests.get(key), display, count, nativeImage) };
    }));
  }

  function createWindow(bounds, outline = false) {
    const win = new BrowserWindow({
      ...bounds, title: outline ? '截图范围' : 'Moss 截图',
      frame: false, show: false, hasShadow: false, roundedCorners: false,
      alwaysOnTop: true, skipTaskbar: true, movable: false, resizable: false,
      minimizable: false, maximizable: false, fullscreenable: false, enableLargerThanScreen: true,
      acceptFirstMouse: true, transparent: outline, focusable: !outline,
      backgroundColor: outline ? '#00000000' : '#161917',
      webPreferences: {
        preload: outline ? undefined : preloadPath, sandbox: true, contextIsolation: true,
        nodeIntegration: false, backgroundThrottling: false, spellcheck: false,
      },
    });
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setBounds(bounds);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', event => event.preventDefault());
    return win;
  }

  async function start(state) {
    if (process.platform === 'darwin') {
      const permission = systemPreferences.getMediaAccessStatus('screen');
      if (permission === 'denied') {
        await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture');
        throw new Error('已打开屏幕录制权限设置，授权 Moss 后请重新截图');
      }
      if (permission === 'restricted') throw new Error('系统限制了屏幕录制权限，请联系设备管理员');
    }
    const displays = screen.getAllDisplays();
    const currentId = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id;
    if (state.hideMoss && state.wasVisible && !state.wasMinimized) state.owner.hide();
    // Wait for the composer menu (or the hidden owner) to leave the compositor.
    await delay(state.hideMoss ? 120 : 40);
    if (active !== state) return;
    const frames = await captureScreens(displays);
    if (active !== state) return;
    for (const frame of frames) {
      const win = createWindow(frame.display.bounds);
      state.windows.set(win, { ...frame, preferred: frame.display.id === currentId });
      win.once('closed', () => {
        if (state.windows.has(win)) settle(state, null);
      });
      win.webContents.once('render-process-gone', () => settle(state, null, new Error('截图编辑器已退出')));
      win.on('unresponsive', () => settle(state, null, new Error('截图编辑器未响应')));
      void win.loadURL(editorUrl).catch(error => settle(state, null, error));
    }
  }

  function capture({ hideMoss = false, requestId, dark = false } = {}) {
    if (isWebHost) throw new Error('网页模式请使用浏览器的屏幕共享入口截图');
    const owner = getMainWindow();
    if (!owner || owner.isDestroyed()) throw new Error('Moss 窗口不可用');
    if (active) return Promise.resolve(null);
    const state = {
      owner, ownerContents: owner.webContents, windows: new Map(), requestId, dark: dark === true, hideMoss: hideMoss === true,
      mode: 'opening', wasVisible: owner.isVisible(), wasFocused: owner.isFocused(), wasMinimized: owner.isMinimized(),
      displayChanged: () => settle(state, null, new Error('显示器已变化，请重新截图')),
      quit: () => settle(state, null),
      navigation: (_event, _url, inPlace, mainFrame) => { if (mainFrame && !inPlace) settle(state, null); },
    };
    active = state;
    owner.once('closed', state.quit);
    owner.webContents.on('did-start-navigation', state.navigation);
    owner.webContents.once('render-process-gone', state.quit);
    for (const event of displayEvents) screen.on(event, state.displayChanged);
    armTimeout(state, 30_000);
    return new Promise((resolve, reject) => {
      Object.assign(state, { resolve, reject });
      void start(state).catch(error => settle(state, null, error));
    });
  }

  function selectWindow(state, win) {
    if (state.selected && state.selected !== win) return false;
    if (!state.selected) {
      state.selected = win;
      for (const other of state.windows.keys()) {
        if (other === win) continue;
        state.windows.delete(other);
        other.destroy();
      }
      win.focus();
    }
    return true;
  }

  async function enterScroll(state, win, frame, selection) {
    if (!allowScroll || !validSelection(selection, frame) || selection.width < 96 || selection.height < 96) {
      throw new Error('请选择更大的滚动区域');
    }
    const display = frame.display.bounds;
    const region = mapSelection(selection, frame, display);
    const bar = scrollBarBounds(region, display);
    if (!bar) throw new Error('请在选区外为长截图工具条留出空间');
    state.mode = 'scroll';
    state.region = selection;
    win.hide();
    win.setBounds(bar);
    // A transparent screen-sized window can still occlude the control bar on macOS.
    const outline = createWindow({
      x: display.x + region.x - 4, y: display.y + region.y - 4,
      width: region.width + 8, height: region.height + 8,
    }, true);
    state.outline = outline;
    outline.setIgnoreMouseEvents(true);
    const style = 'position:fixed;inset:0;pointer-events:none;border:2px solid #1cad77';
    try {
      await outline.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(
        '<!DOCTYPE html><body style="margin:0;background:transparent"><div style="' + style + '"></div>',
      ));
      if (active !== state) return;
      outline.showInactive();
      win.showInactive();
      win.moveTop();
      await delay(130);
    } catch (error) {
      settle(state, null, error);
    }
  }

  async function nextFrame(state, frame) {
    if (state.reading) return null;
    state.reading = true;
    try {
      const displays = screen.getAllDisplays();
      const [next] = await captureScreens([frame.display], displays.length);
      if (active !== state || state.mode !== 'scroll') return null;
      if (next.sourceId !== frame.sourceId || next.width !== frame.width || next.height !== frame.height) {
        throw new Error('画面来源已变化，已暂停拼接');
      }
      return next.image.crop(state.region).toBitmap();
    } finally {
      state.reading = false;
    }
  }

  async function editor(sender, action, data) {
    const state = active;
    if (!state) return null;
    const win = [...state.windows.keys()].find(candidate => !candidate.isDestroyed() && candidate.webContents === sender);
    if (!win) return null;
    const frame = state.windows.get(win);
    if (action === 'cancel') {
      settle(state, null);
      return true;
    }
    if (state.busy) return null;
    if (action === 'init' && frame.image) {
      const png = frame.image.toPNG();
      frame.image = null;
      return { png, width: frame.width, height: frame.height, dark: state.dark, allowScroll };
    }
    if (action === 'ready' && state.mode === 'opening') {
      frame.ready = true;
      if ([...state.windows.values()].every(other => other.ready)) {
        state.mode = 'select';
        armTimeout(state);
        for (const candidate of state.windows.keys()) candidate.showInactive();
        const preferred = [...state.windows.keys()].find(other => state.windows.get(other).preferred);
        preferred?.focus();
      }
      return true;
    }
    if (state.mode === 'opening' || !selectWindow(state, win)) return null;
    if (action !== 'frame') armTimeout(state);
    if (action === 'select') return true;
    if (action === 'scroll' && state.mode === 'select') {
      await enterScroll(state, win, frame, data);
      return true;
    }
    if (state.mode === 'scroll') {
      if (action === 'frame') return nextFrame(state, frame);
      if (action === 'resume') {
        win.blur();
        return true;
      }
      if (action === 'review') {
        state.mode = 'review';
        if (state.outline && !state.outline.isDestroyed()) state.outline.destroy();
        state.outline = null;
        win.setBounds(frame.display.bounds);
        win.show();
        win.focus();
        return true;
      }
      return null;
    }
    if (action !== 'complete' && action !== 'save') return null;
    state.busy = true;
    try {
      if (action === 'save') {
        const { bytes } = decodeCapture(data, nativeImage);
        const save = await dialog.showSaveDialog(win, {
          defaultPath: 'screenshot-' + Date.now() + '.png', filters: [{ name: 'PNG', extensions: ['png'] }],
        });
        if (save.canceled || !save.filePath || active !== state) return false;
        await fs.writeFile(save.filePath, bytes);
        settle(state, null);
      } else {
        const result = await commitCapture({ app, nativeImage, clipboard }, data, () => active === state);
        settle(state, result);
      }
      return true;
    } finally {
      state.busy = false;
    }
  }

  function shortcut(hideMoss) {
    if (!active) return false;
    if (active.mode === 'scroll' && active.hideMoss === hideMoss) {
      const win = active.selected;
      if (win && !win.isDestroyed()) {
        win.show();
        win.focus();
        win.webContents.send('screen-capture:pause');
      }
    }
    return true;
  }

  return {
    capture, editor, shortcut,
    abort(requestId) {
      if (active && requestId && active.requestId === requestId) settle(active, null);
    },
    isActive: () => Boolean(active),
  };
}
