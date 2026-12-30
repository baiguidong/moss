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

async function fixture(t) {
  const services = await storage(t);
  const screen = new EventEmitter();
  const display = { id: 12, size: { width: 1200, height: 800 }, bounds: { x: 0, y: 0, width: 1200, height: 800 }, scaleFactor: 1 };
  const owner = Object.assign(new EventEmitter(), {
    webContents: new EventEmitter(), visible: true, isDestroyed: () => false, isMinimized: () => false, isFocused: () => true,
    isVisible() { return this.visible; }, focus() {}, hide() { this.visible = false; }, showInactive() { this.visible = true; },
  });
  const windows = new EventEmitter();
  class Frame extends EventEmitter {
    webContents = Object.assign(new EventEmitter(), { setWindowOpenHandler() {}, send() {} });
    isDestroyed() { return this.destroyed; }
    setVisibleOnAllWorkspaces() {}
    setAlwaysOnTop() {}
    setBounds() {}
    showInactive() {}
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
  });
  return { ...services, controller, owner, screen, windows };
}

test('repeated triggers, unrelated senders and delayed IPC cannot write into another request', async t => {
  const { controller, windows, copies, screen, owner } = await fixture(t);
  let stale;
  for (let i = 0; i < 30; ++i) {
    const created = once(windows, 'created');
    const capture = controller.capture({ hideMoss: i === 0, requestId: String(i) });
    assert.equal(await controller.capture(), null);
    const [win] = await created;
    const sender = win.webContents;
    assert.ok((await controller.editor(sender, 'init')).png);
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
