import { test } from 'node:test';
import { EventEmitter, once } from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createEditorCaptureController } from '../src/screen-capture-controller.mjs';
import { commitCapture } from '../src/screen-capture-output.mjs';

function png(width, height) {
  const bytes = Buffer.alloc(40);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

function image(bytes) {
  return {
    getScaleFactors: () => [1],
    getSize: () => ({width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20)}),
    toPNG: () => bytes,
    toBitmap: () => bytes,
    isEmpty: () => false,
  };
}

async function storage(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'moss-capture-unit-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const copies = [];
  return {
    copies, files: () => fs.readdir(path.join(dir, 'moss-screenshots')),
    app: { getPath: () => dir }, nativeImage: { createFromBuffer: image },
    clipboard: { writeImage: item => copies.push(item.getSize()) },
  };
}

test('split writes are atomic if a later part fails, the request expires, or the clipboard fails', async t => {
  const services = await storage(t);
  const payload = { png: png(100, 400), parts: [png(100, 200), png(100, 200)] };
  await assert.rejects(commitCapture(services, { png: new Uint8Array(20 * 1024 * 1024 + 1) }, () => true), /大小/);
  await assert.rejects(commitCapture(services, { png: png(6400, 6400) }, () => true), /数据/);
  await assert.rejects(commitCapture(services, { ...payload, parts: [payload.parts[0], png(0, 0)] }, () => true));
  assert.deepEqual(await services.files(), []);
  let calls = 0;
  await assert.rejects(commitCapture(services, payload, () => ++calls < 3), /取消/);
  assert.deepEqual(await services.files(), []);
  assert.deepEqual(services.copies, []);
  const denied = { writeImage() { throw new Error('locked'); } };
  await assert.rejects(commitCapture({ ...services, clipboard: denied }, payload, () => true), /locked/);
  assert.deepEqual(await services.files(), []);
  const result = await commitCapture(services, payload, () => true);
  assert.equal(result.files.length, 2);
  assert.deepEqual(services.copies, [{ width: 100, height: 400 }]);
});

async function fixture(t, options = {}) {
  const services = await storage(t);
  const screen = new EventEmitter();
  const display = { id: 12, size: { width: 1200, height: 800 }, bounds: { x: 0, y: 0, width: 1200, height: 800 }, scaleFactor: 1 };
  const owner = Object.assign(new EventEmitter(), {
    webContents: new EventEmitter(), visible: true, isDestroyed: () => false, isMinimized: () => false, isFocused: () => true,
    isVisible() { return this.visible; }, focus() {}, hide() { this.visible = false; }, showInactive() { this.visible = true; },
  });
  const windows = new EventEmitter();
  class Frame extends EventEmitter {
    webContents = Object.assign(new EventEmitter(), {
      setWindowOpenHandler() {}, send(event, ...data) { this.emit(event, ...data); },
    });
    isDestroyed() { return this.destroyed; }
    setVisibleOnAllWorkspaces() {}
    setAlwaysOnTop() {}
    setBounds() {}
    showInactive() { this.visible = true; }
    focus() {}
    destroy() { this.destroyed = true; this.emit('closed'); }
    async loadURL() { windows.emit('created', this); }
  }
  const desktopCapturer = {
    getSources: async () => [{ id: 'screen:12', display_id: '12', thumbnail: image(png(1200, 800)) }],
  };
  const controller = createEditorCaptureController({
    ...services, desktopCapturer, BrowserWindow: Frame, getMainWindow: () => owner,
    systemPreferences: { getMediaAccessStatus: () => 'granted' },
    screen: Object.assign(screen, {
      getAllDisplays: () => [display], getDisplayNearestPoint: () => display, getCursorScreenPoint: () => ({}),
    }),
    ...options,
  });
  return { ...services, controller, owner, screen, windows, desktopCapturer, display };
}

test('hover prepares a blank editor and a completed drag survives late pixels', async t => {
  const { controller, windows, desktopCapturer, screen } = await fixture(t);
  const created = once(windows, 'created');
  const gate = Promise.withResolvers();
  const real = desktopCapturer.getSources;
  let reads = 0;
  desktopCapturer.getSources = async () => { reads++; await gate.promise; return real(); };
  controller.prepare();
  controller.prepare();
  const [win] = await created;
  const sender = win.webContents;
  const init = controller.editor(sender, 'init');
  assert.ok(!win.visible && !controller.isActive() && !reads);
  const result = controller.capture();
  assert.ok(win.visible);
  const mouse = (type, x, y) => sender.emit('before-mouse-event', { preventDefault() {} }, { type, button: 'left', x, y });
  mouse('mouseDown', 900, 400);
  mouse('mouseMove', 700, 300);
  mouse('mouseUp', 300, 50);
  gate.resolve();
  assert.ok((await init).bitmap);
  const selection = once(sender, 'screen-capture:selection');
  await controller.editor(sender, 'ready');
  assert.deepEqual((await selection)[0], { x: 300, y: 50, width: 600, height: 350 });
  assert.equal(reads, 1);
  assert.equal(sender.listenerCount('before-mouse-event'), 0);
  await controller.editor(sender, 'cancel');
  assert.equal(await result, null);
  assert.equal(screen.listenerCount('display-removed'), 0);
});

test('unused preloads are discarded on display change or owner close without reading a screen', async t => {
  const { controller, windows, screen, owner, desktopCapturer } = await fixture(t);
  let reads = 0;
  desktopCapturer.getSources = async () => { reads++; return []; };
  for (const reason of ['display-metrics-changed', 'closed', 'destroyed']) {
    const created = once(windows, 'created');
    controller.prepare();
    const [win] = await created;
    const init = controller.editor(win.webContents, 'init');
    if (reason === 'destroyed') win.destroy();
    else (reason === 'closed' ? owner : screen).emit(reason);
    assert.equal(await init, null);
    assert.ok(win.isDestroyed());
    assert.equal(screen.listenerCount('display-metrics-changed'), 0);
  }
  assert.equal(reads, 0);
});

test('an empty thumbnail can recover, a missing second display cannot block a working one', async t => {
  const { controller, screen, windows, display, desktopCapturer } = await fixture(t);
  const entries = [];
  windows.on('created', win => entries.push(win));
  screen.getAllDisplays = () => [display, { ...display, id: 42 }];
  let reads = 0;
  const real = desktopCapturer.getSources;
  desktopCapturer.getSources = async () => ++reads === 1
    ? [{ id: 'screen:12', display_id: '12', thumbnail: { isEmpty: () => true } }] : real();
  const result = controller.capture();
  const [good, missing] = entries;
  const [frame, other] = await Promise.all(entries.map(win => controller.editor(win.webContents, 'init')));
  assert.ok(frame.bitmap && good.visible);
  assert.equal(other, null);
  await controller.editor(good.webContents, 'ready');
  assert.equal(await controller.editor(good.webContents, 'select'), true);
  assert.ok(missing.isDestroyed());
  await controller.editor(good.webContents, 'cancel');
  assert.equal(await result, null);
});

test('an unidentifiable screen never substitutes another image or blames recording permission', async t => {
  const { controller, desktopCapturer } = await fixture(t);
  desktopCapturer.getSources = async () => [{ display_id: '99', thumbnail: image(png(1200, 800)) }];
  await assert.rejects(controller.capture(), error => /找不到这块显示器/.test(error.message) && !/权限/.test(error.message));
  assert.equal(controller.isActive(), false);
});

test('a failed native read waits until the preview is clear before the Electron fallback', async t => {
  const { controller, windows, desktopCapturer } = await fixture(t, { captureNative: async () => null });
  const created = once(windows, 'created');
  let fallback = 0;
  const read = desktopCapturer.getSources;
  desktopCapturer.getSources = () => { fallback++; return read(); };
  const result = controller.capture();
  const [win] = await created;
  const cleared = once(win.webContents, 'screen-capture:clear-preview');
  const init = controller.editor(win.webContents, 'init');
  await cleared;
  assert.equal(fallback, 0);
  await controller.editor(win.webContents, 'transparent');
  assert.ok((await init).bitmap);
  assert.equal(fallback, 1);
  await controller.editor(win.webContents, 'cancel');
  assert.equal(await result, null);
});

test('escape cancels an in-flight read and a late reply cannot affect the next request', async t => {
  const gate = Promise.withResolvers();
  const started = Promise.withResolvers();
  const { controller, windows } = await fixture(t, { captureNative: async () => { started.resolve(); return gate.promise; } });
  const created = once(windows, 'created');
  const result = controller.capture();
  const [win] = await created;
  const init = controller.editor(win.webContents, 'init');
  await started.promise;
  win.webContents.emit('before-input-event', { preventDefault() {} }, { type: 'keyDown', key: 'Escape' });
  assert.equal(await result, null);
  assert.equal(await init, null);
  const next = controller.capture({ requestId: 'new' });
  gate.resolve(null);
  assert.equal(await controller.editor(win.webContents, 'ready'), null);
  assert.equal(controller.isActive(), true);
  controller.abort('new');
  assert.equal(await next, null);
});

test('repeated triggers, unrelated senders and delayed IPC cannot write into another request', async t => {
  const { controller, windows, copies, screen, owner } = await fixture(t);
  let stale;
  for (let i = 0; i < 30; ++i) {
    const created = once(windows, 'created');
    const capture = controller.capture({ hideMoss: i === 0, requestId: String(i) });
    assert.equal(await controller.capture(), null);
    const [win] = await created;
    const sender = win.webContents;
    assert.ok((await controller.editor(sender, 'init')).bitmap);
    await controller.editor(sender, 'ready');
    assert.equal(await controller.editor(stale || owner.webContents, 'complete', { png: png(10, 10) }), null);
    controller.abort('stale');
    assert.equal(controller.isActive(), true);
    if (i % 2) await controller.editor(sender, 'cancel');
    else controller.abort(String(i));
    assert.equal(await capture, null);
    assert.equal(controller.isActive(), false);
    assert.ok(owner.visible && win.isDestroyed());
    assert.equal(screen.listenerCount('display-removed'), 0);
    assert.equal(owner.webContents.listenerCount('did-start-navigation'), 0);
    stale = sender;
  }
  assert.deepEqual(copies, []);
});

test('disconnected monitors, renderer crashes and owner navigation release the capture and restore focus', async t => {
  const { controller, windows, owner, screen } = await fixture(t);
  for (const reason of ['display-removed', 'render-process-gone', 'navigation']) {
    const created = once(windows, 'created');
    const result = controller.capture({ hideMoss: true });
    const [win] = await created;
    assert.equal(owner.visible, false);
    if (reason === 'navigation') {
      owner.webContents.emit('did-start-navigation', null, '', false, true);
      assert.equal(await result, null);
    } else {
      (reason === 'display-removed' ? screen : win.webContents).emit(reason);
      await assert.rejects(result, /显示器|退出/);
    }
    assert.ok(win.isDestroyed() && owner.visible && !controller.isActive());
  }
});
