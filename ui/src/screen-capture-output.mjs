import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { maxAttachmentBytes, validSize } from './shared/screen-capture-geometry.mjs';

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export function decodeCapture(value, nativeImage, limit = 128 * 1024 * 1024) {
  if (!(value instanceof Uint8Array) || value.byteLength < 33 || value.byteLength > limit) {
    throw new Error('截图文件大小无效');
  }
  const bytes = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (!bytes.subarray(0, 8).equals(pngSignature) || !validSize(width, height)) {
    throw new Error('截图数据无效');
  }
  const image = nativeImage.createFromBuffer(bytes);
  if (image.isEmpty() || image.getSize().width !== width || image.getSize().height !== height) {
    throw new Error('无法读取截图');
  }
  return { image, bytes, width, height };
}

// Keep the original on the clipboard. Only the explicitly chosen files enter the draft.
export async function commitCapture({ nativeImage, clipboard, app }, payload, stillActive) {
  const parts = payload.parts;
  if (parts != null && (!Array.isArray(parts) || parts.length < 1 || parts.length > 48)) {
    throw new Error('分段数量无效');
  }
  const original = decodeCapture(payload.png, nativeImage, parts ? undefined : maxAttachmentBytes);
  const dir = path.join(app.getPath('temp'), 'moss-screenshots');
  const files = [];
  const stem = 'screenshot-' + Date.now();
  const contents = parts || [original.bytes];
  try {
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    let pixels = 0;
    for (const [index, content] of contents.entries()) {
      if (!stillActive()) throw new Error('截图已取消');
      const item = parts ? decodeCapture(content, nativeImage, maxAttachmentBytes) : original;
      pixels += item.width * item.height;
      if (pixels > original.width * original.height) throw new Error('分段尺寸无效');
      const name = stem + (parts ? '-' + String(index + 1).padStart(2, '0') : '') + '.png';
      const file = { name, path: path.join(dir, randomUUID() + '-' + name), size: item.bytes.length };
      const handle = await fs.open(file.path, 'wx', 0o600);
      files.push(file);
      try {
        await handle.writeFile(item.bytes);
      } finally {
        await handle.close();
      }
    }
    if (pixels !== original.width * original.height) throw new Error('分段内容不完整');
    if (!stillActive()) throw new Error('截图已取消');
    clipboard.writeImage(original.image);
    return parts ? { files } : files[0];
  } catch (error) {
    await Promise.allSettled(files.map(file => fs.unlink(file.path)));
    throw error;
  }
}
