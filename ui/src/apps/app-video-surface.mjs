import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const mac = process.platform === 'darwin' && process.arch === 'arm64';

export function registerAppVideoSurface({ ipc, app, screen, getState, getEmbeddedBounds }) {
  const surfaces = new Map();
  const directory = app.isPackaged
    ? path.join(process.resourcesPath, 'hostd')
    : fileURLToPath(new URL('../../dist/hostd/', import.meta.url));
  const executable = path.join(directory, 'moss-hostd.exe');
  const addonPath = app.isPackaged
    ? path.join(process.resourcesPath, 'native-player', 'video-surface.node')
    : fileURLToPath(new URL('../../dist/native-player/video-surface.node', import.meta.url));

  function close(id) {
    const surface = surfaces.get(id);
    if (!surface) return;
    surfaces.delete(id);
    surface.detach();
    surface.close();
  }

  function park(surface) {
    surface.stopPlayback();
    surface.resize({ x: 0, y: 0, width: 0, height: 0 });
    surface.place(false);
    surface.inUse = false;
  }

  function update(surface, state, bounds) {
    const { webContents: contents } = state;
    const window = state.videoWindow || state.window;
    const { x, y, width, height } = bounds;
    if (![x, y, width, height].every(Number.isFinite)) throw new Error('Invalid video bounds');
    const scale = mac ? 1 : screen.getDisplayMatching(window.getBounds()).scaleFactor;
    const zoom = contents.getZoomFactor();
    const content = window.getContentBounds();
    const viewport = state.source?.embedId ? getEmbeddedBounds(state.source.embedId) : {
      x: 0, y: 0, width: content.width, height: content.height, visible: true,
    };
    const origin = viewport ? {
      x: viewport.x, y: viewport.y,
      right: Math.min(content.width, viewport.x + viewport.width),
      bottom: Math.min(content.height, viewport.y + viewport.height),
    } : { x: 0, y: 0, right: 0, bottom: 0 };
    const left = Math.min(origin.right, Math.max(0, origin.x, origin.x + x * zoom));
    const top = Math.min(origin.bottom, Math.max(0, origin.y, origin.y + y * zoom));
    const right = Math.min(origin.right, Math.max(left, origin.x + (x + width) * zoom));
    const bottom = Math.min(origin.bottom, Math.max(top, origin.y + (y + height) * zoom));
    const position = {
      x: Math.round(left * scale),
      y: Math.round(top * scale),
      width: viewport?.visible ? Math.round(right * scale) - Math.round(left * scale) : 0,
      height: viewport?.visible ? Math.round(bottom * scale) - Math.round(top * scale) : 0,
    };
    surface.applyBounds(position);
  }

  ipc.handle('app-ui:video-surface', async (event, input = {}) => {
    const contents = event.sender;
    const state = getState(contents);
    const window = state.videoWindow || state.window;
    const supported = state.id === 'moss.player' && !!window && !window.isDestroyed() &&
      event.senderFrame === contents.mainFrame &&
      (mac ? existsSync(addonPath) : process.platform === 'win32' && existsSync(executable));
    if (!supported || input.action === 'available') return { supported, canDetach: supported && mac };
    const id = contents.id;
    const existing = surfaces.get(id);
    if (input.action === 'close') {
      if (mac && existing) park(existing);
      else close(id);
      return {};
    }

    if (input.action === 'resize') {
      if (existing) existing.resize(input.bounds);
      return {};
    }
    if (input.action === 'place' && mac && existing) {
      existing.place(input.detached === true);
      if (input.bounds) existing.resize(input.bounds);
      return {};
    }
    if (input.action === 'fullscreen' && mac && existing) {
      existing.fullscreen();
      return {};
    }
    const preparing = input.action === 'prepare';
    if (preparing && (!mac || existing)) return {};
    if (!preparing && input.action !== 'open') throw new Error('Invalid video surface action');
    if (existing?.inUse || (existing && !mac)) throw new Error('Video surface already exists');

    if (mac) {
      if (existing) {
        existing.place(input.detached === true);
        if (input.bounds) existing.resize(input.bounds);
        existing.inUse = true;
        return { socketPath: existing.socketPath, reusable: true };
      }
      const addon = require(addonPath);
      const socketDir = '/tmp/moss-player-' + randomUUID();
      const socketPath = path.join(socketDir, 'mpv.sock');
      mkdirSync(socketDir, { mode: 0o700 });
      let handle;
      try {
        handle = addon.open(window.getNativeWindowHandle(), input.detached === true, socketPath);
        const surface = configureSurface(id, state, {
          socketPath,
          inUse: !preparing,
          applyBounds: ({ x, y, width, height }) => addon.resize(handle, x, y, width, height),
          place: detached => addon.place(handle, detached),
          fullscreen: () => addon.fullscreen(handle),
          stopPlayback: () => addon.stopPlayback(handle),
          close() {
            addon.close(handle);
            rmSync(socketDir, { recursive: true, force: true });
          },
        });
        if (input.bounds) surface.resize(input.bounds);
        return preparing ? {} : { socketPath, reusable: true };
      } catch (error) {
        if (surfaces.has(id)) close(id);
        else {
          if (handle) addon.close(handle);
          rmSync(socketDir, { recursive: true, force: true });
        }
        throw error;
      }
    }

    const parent = window.getNativeWindowHandle().readUInt32LE();
    const child = spawn(executable, ['app-video-surface', String(parent), String(process.pid)], {
      windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
    });
    child.stdin.on('error', () => {});
    child.on('error', () => {});
    const surface = configureSurface(id, state, {
      applyBounds: position => child.stdin.write(JSON.stringify(position) + '\n'),
      close: () => child.stdin.end(),
    });
    child.once('close', () => { if (surfaces.get(id) === surface) close(id); });
    try {
      const lines = createInterface({ input: child.stdout });
      const signal = AbortSignal.timeout(5000);
      const ready = Promise.race([
        once(lines, 'line', { signal }).then(([line]) => Number(line)),
        once(child, 'close', { signal }).then(() => { throw new Error('Video surface exited'); }),
      ]);
      try { surface.resize(input.bounds); }
      catch (error) { child.kill(); await ready.catch(() => {}); throw error; }
      const handle = await ready;
      if (!Number.isInteger(handle) || handle <= 0 || handle > 0xFFFFFFFF ||
        surfaces.get(id) !== surface) throw new Error('Video surface unavailable');
      return { handle };
    } catch (error) {
      if (surfaces.get(id) === surface) close(id);
      child.kill();
      throw error;
    }
  });
  function configureSurface(id, state, surface) {
    const window = state.videoWindow || state.window;
    let bounds;
    const reposition = () => { if (bounds && !window.isDestroyed()) update(surface, state, bounds); };
    Object.assign(surface, {
      resize(nextBounds) {
        update(surface, state, nextBounds);
        bounds = nextBounds;
      },
      reposition,
      detach() {
        window.off('resize', reposition);
        window.off('move', reposition);
      },
    });
    window.on('resize', reposition);
    window.on('move', reposition);
    surfaces.set(id, surface);
    return surface;
  }
  return { close, reposition: id => surfaces.get(id)?.reposition() };
}
