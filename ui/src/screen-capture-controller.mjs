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

function frameFor(sources, display, count) {
  const source = sourceForDisplay(sources, display, count);
  if (!source) throw new Error('暂时找不到这块显示器，请重新截图');
  const image = source.thumbnail;
  if (!image || image.isEmpty()) throw new Error('这块显示器暂时没有返回画面，请重新截图');
  const scaleFactor = Math.max(...image.getScaleFactors());
  const { width, height } = image.getSize(scaleFactor);
  if (!validSize(width, height)) throw new Error('屏幕尺寸超出截图范围');
  const expected = physicalSize(display);
  if (Math.abs(width - expected.width) > 1 || Math.abs(height - expected.height) > 1) {
    throw new Error('无法获取显示器原始分辨率，请重新截图');
  }
  return { image, scaleFactor, width, height, sourceId: source.id };
}

export function createEditorCaptureController({
  app, BrowserWindow, clipboard, desktopCapturer, dialog, nativeImage, screen,
  shell, systemPreferences, getMainWindow, preloadPath, editorUrl, isWebHost,
  allowScroll = true, captureNative,
}) {
  let active = null;
  let prepared = null;

  function releasePrepared(keep = false) {
    const pool = prepared;
    if (!pool) return;
    prepared = null;
    clearTimeout(pool.timer);
    pool.owner.off('closed', pool.discard);
    for (const event of displayEvents) screen.off(event, pool.discard);
    for (const { win } of pool.entries.values()) {
      if (win.isDestroyed()) continue;
      win.webContents.off('render-process-gone', pool.discard);
      win.off('closed', pool.discard);
      if (!keep) win.destroy();
    }
    pool.start.resolve(keep);
    if (keep) return pool.entries;
  }

  // Hover may prepare the empty editor, never a desktop image or permission prompt.
  function prepare() {
    if (isWebHost || active || prepared) return;
    const owner = getMainWindow();
    if (!owner || owner.isDestroyed()) return;
    const pool = { owner, start: Promise.withResolvers(), entries: new Map() };
    pool.discard = () => { if (prepared === pool) releasePrepared(); };
    prepared = pool;
    owner.once('closed', pool.discard);
    for (const event of displayEvents) screen.on(event, pool.discard);
    pool.timer = setTimeout(pool.discard, 8000);
    try {
      for (const display of screen.getAllDisplays()) {
        const win = createWindow(display.bounds);
        win.once('closed', pool.discard);
        win.webContents.once('render-process-gone', pool.discard);
        const loading = win.loadURL(editorUrl);
        pool.entries.set(display.id, { win, loading });
        void loading.catch(pool.discard);
      }
    } catch {
      pool.discard();
    }
  }

  function settle(state, value, error) {
    if (active !== state) return;
    active = null;
    releasePrepared();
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

  function captureDisplay(display, count, requests = new Map()) {
    // Electron resizes every source to fit a single requested thumbnail size,
    // including upscaling smaller displays. Share a request only at equal resolution.
    const thumbnailSize = physicalSize(display);
    const key = thumbnailSize.width + 'x' + thumbnailSize.height;
    if (!requests.has(key)) {
      requests.set(key, desktopCapturer.getSources({ types: ['screen'], fetchWindowIcons: false, thumbnailSize }));
    }
    return requests.get(key).then(sources => frameFor(sources, display, count));
  }

  function createWindow(bounds, outline = false) {
    const win = new BrowserWindow({
      ...bounds, title: outline ? '截图范围' : 'Moss 截图',
      frame: false, show: false, hasShadow: false, roundedCorners: false,
      alwaysOnTop: true, skipTaskbar: true, movable: false, resizable: false,
      minimizable: false, maximizable: false, fullscreenable: false, enableLargerThanScreen: true,
      acceptFirstMouse: true, transparent: true, focusable: !outline,
      backgroundColor: '#00000000',
      webPreferences: {
        preload: outline ? undefined : preloadPath, sandbox: true, contextIsolation: true,
        nodeIntegration: false, backgroundThrottling: false, spellcheck: false,
      },
    });
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setBounds(bounds);
    captureNative?.prepare?.(win);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', event => event.preventDefault());
    return win;
  }

  // Electron can receive a press before the first document has even committed.
  // Keep just the current drag, including a release that precedes the image.
  function listenWhileOpening(state, win, frame) {
    const contents = win.webContents;
    const { width, height } = frame.display.bounds;
    const mouse = (event, input) => {
      if (active !== state || !state.windows.has(win)) return;
      if (input.type === 'mouseDown' && input.button === 'right') {
        event.preventDefault();
        settle(state, null);
        return;
      }
      if (frame.confirm) return;
      const x = Math.max(0, Math.min(width, input.x));
      const y = Math.max(0, Math.min(height, input.y));
      if (input.type === 'mouseDown' && input.button === 'left') {
        event.preventDefault();
        if (frame.error) return settle(state, null, frame.error);
        frame.origin = { x, y };
        return;
      }
      if (!frame.origin || !['mouseMove', 'mouseUp'].includes(input.type)) return;
      event.preventDefault();
      const start = frame.origin;
      frame.bounds = x !== start.x && y !== start.y ? {
        x: Math.min(start.x, x), y: Math.min(start.y, y),
        width: Math.abs(start.x - x), height: Math.abs(start.y - y),
      } : null;
      if (input.type === 'mouseUp') frame.origin = null;
      if (frame.bounds) selectWindow(state, win);
      if (frame.preview && frame.initialized && !frame.ready) contents.send('screen-capture:preview', frame.bounds);
      if (frame.ready) {
        contents.send('screen-capture:selection', frame.bounds);
        if (!frame.origin) contents.off('before-mouse-event', mouse);
      }
    };
    frame.command = action => {
      if (frame.confirm || frame.origin) return;
      if (action === 'select-all') {
        if (frame.error) return settle(state, null, frame.error);
        frame.bounds = { x: 0, y: 0, width, height };
        selectWindow(state, win);
        if (frame.preview && frame.initialized) contents.send('screen-capture:preview', frame.bounds);
      } else if (action === 'confirm' && frame.bounds) frame.confirm = true;
    };
    const key = (event, input) => {
      if (active !== state || input.type !== 'keyDown' || input.isComposing || input.alt) return;
      if (input.key === 'Escape') settle(state, null);
      else if ((input.control || input.meta) && input.key.toLowerCase() === 'a') frame.command('select-all');
      else if (input.key === 'Enter') frame.command('confirm');
      else return;
      event.preventDefault();
    };
    contents.on('before-mouse-event', mouse);
    contents.on('before-input-event', key);
    frame.handoff = () => {
      contents.off('before-input-event', key);
      if (!frame.origin) contents.off('before-mouse-event', mouse);
      if (frame.bounds) contents.send('screen-capture:selection', frame.bounds, frame.confirm);
    };
  }

  async function loadFrame(state, win, frame, count, requests) {
    try {
      if (captureNative) {
        const size = physicalSize(frame.display);
        const bitmap = await captureNative(win, frame.display, size).catch(() => null);
        if (active !== state || !state.windows.has(win)) return;
        if (bitmap) {
          Object.assign(frame, size, { bitmap });
          frame.loaded.resolve();
          return;
        }
        // Electron can't reliably exclude a topmost window. Wait for a clean
        // compositor frame before falling back from ScreenCaptureKit.
        frame.preview = false;
        if (frame.initialized) {
          frame.clear = Promise.withResolvers();
          win.webContents.send('screen-capture:clear-preview');
          await frame.clear.promise;
          if (active !== state || !state.windows.has(win)) return;
        }
      }
      let result;
      try {
        result = await captureDisplay(frame.display, count, requests);
      } catch (error) {
        // A newly awakened monitor can briefly have an empty thumbnail. Do not
        // re-open the system picker on Wayland or retry an abandoned request.
        if (!allowScroll && process.platform === 'linux') throw error;
        if (active !== state || !state.windows.has(win)) return;
        result = await captureDisplay(frame.display, count);
      }
      if (active !== state || !state.windows.has(win)) return;
      Object.assign(frame, result);
      frame.loaded.resolve();
    } catch (error) {
      if (active !== state || !state.windows.has(win)) return;
      frame.error = error;
      frame.loaded.resolve();
      if (state.selected === win || frame.origin || [...state.windows.values()].every(other => other.error)) {
        settle(state, null, error);
      }
    }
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
    if (!displays.length) throw new Error('没有可用的显示器');
    const currentId = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id;
    if (prepared && (prepared.owner !== state.owner || prepared.entries.size !== displays.length ||
      displays.some(display => !prepared.entries.has(display.id)))) releasePrepared();
    const warm = releasePrepared(true);
    if (state.hideMoss && state.wasVisible && !state.wasMinimized) state.owner.hide();
    const compositor = delay(state.hideMoss ? 120 : 40);
    // The native path excludes its own window and can paint a live selection.
    // The Electron path stays transparent until its own frame has arrived.
    for (const display of displays.toSorted((a, b) => Number(b.id === currentId) - Number(a.id === currentId))) {
      const frame = { display, preview: Boolean(captureNative), loaded: Promise.withResolvers() };
      const entry = warm?.get(display.id);
      const win = entry?.win ?? createWindow(display.bounds);
      state.windows.set(win, frame);
      listenWhileOpening(state, win, frame);
      win.once('closed', () => {
        frame.loaded.resolve();
        frame.clear?.resolve();
        if (state.windows.has(win)) settle(state, null);
      });
      const fail = error => { if (state.windows.has(win)) settle(state, null, error); };
      win.webContents.once('render-process-gone', () => fail(new Error('截图编辑器已退出')));
      win.on('unresponsive', () => fail(new Error('截图编辑器未响应')));
      void (entry?.loading ?? win.loadURL(editorUrl)).catch(fail);
      win.showInactive();
      if (display.id === currentId) win.focus();
    }
    await compositor;
    if (active !== state) return;
    const requests = new Map();
    for (const [win, frame] of state.windows) {
      void loadFrame(state, win, frame, displays.length, requests);
    }
  }

  function capture({ hideMoss = false, requestId, dark = false } = {}) {
    if (isWebHost) throw new Error('网页模式请使用浏览器的屏幕共享入口截图');
    const owner = getMainWindow();
    if (!owner || owner.isDestroyed()) throw new Error('Moss 窗口不可用');
    if (active) return Promise.resolve(null);
    const state = {
      owner, ownerContents: owner.webContents, windows: new Map(), requestId, dark: dark === true, hideMoss: hideMoss === true,
      mode: 'select', wasVisible: owner.isVisible(), wasFocused: owner.isFocused(), wasMinimized: owner.isMinimized(),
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
      const next = await captureDisplay(frame.display, displays.length);
      if (active !== state || state.mode !== 'scroll') return null;
      // A direct macOS frame has a display ID, but no Electron stream ID yet.
      frame.sourceId ??= next.sourceId;
      if (next.sourceId !== frame.sourceId || next.width !== frame.width || next.height !== frame.height) {
        throw new Error('画面来源已变化，已暂停拼接');
      }
      const image = next.scaleFactor === 1 ? next.image : nativeImage.createFromBitmap(
        next.image.toBitmap({ scaleFactor: next.scaleFactor }), { width: next.width, height: next.height },
      );
      return image.crop(state.region).toBitmap();
    } finally {
      state.reading = false;
    }
  }

  async function editor(sender, action, data) {
    if (action === 'init' && prepared && [...prepared.entries.values()].some(entry => entry.win.webContents === sender)) {
      if (!await prepared.start.promise) return null;
    }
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
    if (!frame.ready && (action === 'select-all' || action === 'confirm')) {
      frame.command(action);
      return true;
    }
    if (action === 'transparent') {
      frame.clear?.resolve();
      return true;
    }
    if (action === 'init' && !frame.initialized) {
      frame.initialized = true;
      if (frame.preview) sender.send('screen-capture:preview', frame.bounds);
      await frame.loaded.promise;
      if (active !== state || !state.windows.has(win) || frame.error) return null;
      const bitmap = frame.bitmap ?? frame.image.toBitmap({ scaleFactor: frame.scaleFactor });
      frame.bitmap = null;
      frame.image = null;
      return { bitmap, width: frame.width, height: frame.height, dark: state.dark, allowScroll };
    }
    if (action === 'ready' && frame.initialized && frame.width && !frame.ready) {
      frame.ready = true;
      frame.handoff();
      armTimeout(state);
      return true;
    }
    if (!frame.ready || !selectWindow(state, win)) return null;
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
    prepare, capture, editor, shortcut,
    abort(requestId) {
      if (active && requestId && active.requestId === requestId) settle(active, null);
    },
    isActive: () => Boolean(active),
  };
}
