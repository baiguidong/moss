import { ScrollStitcher } from '../../shared/scroll-capture.mjs';

let stitch;
self.onmessage = async ({ data }) => {
  try {
    if (data.action === 'finish') {
      const { width, height } = stitch;
      const pixels = stitch.pixels();
      // NativeImage.toBitmap is premultiplied BGRA on our little-endian platforms.
      for (let i = 0; i < pixels.length; i++) {
        const pixel = pixels[i];
        pixels[i] = (pixel & 0xff00ff00) | ((pixel & 255) << 16) | ((pixel >> 16) & 255);
      }
      const canvas = new OffscreenCanvas(width, height);
      const bytes = new Uint8ClampedArray(pixels.buffer, 0, pixels.byteLength);
      canvas.getContext('2d').putImageData(new ImageData(bytes, width, height), 0, 0);
      const blob = await canvas.convertToBlob();
      self.postMessage({ status: 'finished', blob, width, height });
      return;
    }
    let status;
    if (data.action === 'undo') {
      stitch.undo();
      status = 'undo';
    } else {
      stitch ??= new ScrollStitcher(data.width, data.height);
      status = stitch.push(new Uint32Array(data.buffer));
    }
    self.postMessage({ status, height: stitch.height, canUndo: !!stitch.undoState });
  } catch (error) {
    self.postMessage({ status: 'error', error: error.message });
  }
};
