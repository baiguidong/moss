import { createRequire } from 'node:module';
import path from 'node:path';

export function loadMacScreenCapture(app) {
  if (process.platform !== 'darwin' || parseInt(process.getSystemVersion(), 10) < 14) return null;
  const require = createRequire(import.meta.url);
  let capture;
  try {
    capture = require(app.isPackaged
      ? path.join(process.resourcesPath, 'native', 'screen-capture.node')
      : '../dist/native/screen-capture.node');
  } catch {
    // A source checkout or an older bundle may only have Electron's capturer.
    return null;
  }
  const windowId = win => Number(win.getMediaSourceId().split(':')[1]);
  const read = (win, display, size) => new Promise(resolve => {
    const timer = setTimeout(() => resolve(null), 900);
    capture(display.id, windowId(win), size.width, size.height, pixels => {
      clearTimeout(timer);
      resolve(pixels?.byteLength === size.width * size.height * 4 ? pixels : null);
    });
  });
  read.prepare = win => capture.prepare(windowId(win));
  return read;
}
