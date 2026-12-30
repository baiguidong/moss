import { HistoryItemType, type Bounds, type History } from 'react-screenshots';
import { modelImageSide, validSize } from '../../shared/screen-capture-geometry.mjs';

export function renderCapture(image: HTMLImageElement, area: Bounds, selection: Bounds, history: History) {
  const { width, height } = area;
  if (!validSize(width, height)) throw new Error('选区尺寸无效');
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('截图画布不可用');
  ctx.drawImage(image, area.x, area.y, width, height, 0, 0, width, height);
  ctx.scale(width / selection.width, height / selection.height);
  for (const item of history.stack.slice(0, history.index + 1)) {
    if (item.type !== HistoryItemType.Source) continue;
    ctx.save();
    item.draw(ctx, { ...item, isSelected: false });
    ctx.restore();
  }
  return canvas;
}

export async function encodePng(canvas: HTMLCanvasElement) {
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('无法生成截图');
  return new Uint8Array(await blob.arrayBuffer());
}

export const segmentCount = (width: number, height: number) =>
  Math.ceil(height / modelImageSide) * Math.ceil(width / modelImageSide);

// Look for a low-contrast row close to a proposed break. Leave enough room for
// the remaining segments so the count shown before confirmation stays exact.
function breakRow(canvas: HTMLCanvasElement, y: number, remaining: number) {
  const target = y + Math.floor((canvas.height - y) / remaining);
  const from = Math.max(target - 48, canvas.height - (remaining - 1) * modelImageSide);
  const to = Math.min(target + 48, y + modelImageSide);
  const { data } = canvas.getContext('2d').getImageData(0, from, canvas.width, to - from + 1);
  let best = Infinity;
  let split = target;
  for (let row = from; row <= to; row++) {
    let score = Math.abs(row - target);
    const start = (row - from) * canvas.width * 4;
    for (let i = start + 4; i < start + canvas.width * 4; i += 4) {
      score += Math.abs(data[i] - data[i - 4]) + Math.abs(data[i + 1] - data[i - 3]) + Math.abs(data[i + 2] - data[i - 2]);
    }
    if (score < best) { best = score; split = row; }
  }
  return split;
}

export async function splitCapture(canvas: HTMLCanvasElement) {
  const tile = document.createElement('canvas');
  const parts: Uint8Array[] = [];
  let y = 0;
  for (let remaining = Math.ceil(canvas.height / modelImageSide); remaining > 0; remaining--) {
    const nextY = remaining === 1 ? canvas.height : breakRow(canvas, y, remaining);
    tile.height = nextY - y;
    for (let x = 0; x < canvas.width; x += modelImageSide) {
      tile.width = Math.min(modelImageSide, canvas.width - x);
      tile.getContext('2d').drawImage(canvas, x, y, tile.width, tile.height, 0, 0, tile.width, tile.height);
      parts.push(await encodePng(tile));
    }
    y = nextY;
  }
  return parts;
}
