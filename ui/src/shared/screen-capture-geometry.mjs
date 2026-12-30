export const maxCapturePixels = 32_000_000;
export const maxScrollHeight = 16_000;
export const maxAttachmentBytes = 20 * 1024 * 1024;
export const modelImageSide = 2000;

export function validSize(width, height) {
  return Number.isSafeInteger(width) && width > 0 && Number.isSafeInteger(height) && height > 0
    && width * height <= maxCapturePixels;
}

export function validSelection(rect, frame) {
  return Boolean(rect && Number.isInteger(rect.x) && Number.isInteger(rect.y) &&
    rect.x >= 0 && rect.y >= 0 && validSize(rect.width, rect.height) &&
    rect.x + rect.width <= frame.width && rect.y + rect.height <= frame.height);
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Convert edges separately. Rounding a width independently causes seams at fractional zoom.
export function mapSelection(rect, from, to) {
  const x = clamp(Math.round(rect.x * to.width / from.width), 0, to.width - 1);
  const y = clamp(Math.round(rect.y * to.height / from.height), 0, to.height - 1);
  const right = Math.round((rect.x + rect.width) * to.width / from.width);
  const bottom = Math.round((rect.y + rect.height) * to.height / from.height);
  return { x, y, width: clamp(right - x, 1, to.width - x), height: clamp(bottom - y, 1, to.height - y) };
}

// Never round back to logical pixels. At 125% one physical pixel is 0.8 CSS pixels.
export function logicalSelection(rect, frame, view) {
  return {
    x: rect.x * view.width / frame.width,
    y: rect.y * view.height / frame.height,
    width: rect.width * view.width / frame.width,
    height: rect.height * view.height / frame.height,
  };
}

export function moveSelection(rect, frame, key, resize) {
  const dx = Number(key === 'ArrowRight') - Number(key === 'ArrowLeft');
  const dy = Number(key === 'ArrowDown') - Number(key === 'ArrowUp');
  if (resize) return {
    ...rect,
    width: clamp(rect.width + dx, 1, frame.width - rect.x),
    height: clamp(rect.height + dy, 1, frame.height - rect.y),
  };
  return {
    ...rect,
    x: clamp(rect.x + dx, 0, frame.width - rect.width),
    y: clamp(rect.y + dy, 0, frame.height - rect.height),
  };
}

// The toolbar has to stay outside the sampled area even on systems which capture topmost windows.
export function scrollBarBounds(rect, display) {
  const width = 320;
  const height = 48;
  const gap = 10;
  const { x, y, width: w, height: h } = display;
  if (w < width || h < height) return null;
  const left = clamp(Math.round(rect.x + rect.width - width), 0, w - width);
  const top = clamp(Math.round(rect.y), 0, h - height);
  const candidates = [
    [left, Math.ceil(rect.y + rect.height + gap)],
    [left, Math.floor(rect.y - height - gap)],
    [Math.ceil(rect.x + rect.width + gap), top],
    [Math.floor(rect.x - width - gap), top],
  ];
  const position = candidates.find(([a, b]) => a >= 0 && b >= 0 && a + width <= w && b + height <= h);
  return position ? { x: x + position[0], y: y + position[1], width, height } : null;
}

export function sourceForDisplay(sources, display, displayCount) {
  const direct = sources.find(source => source.display_id && String(source.display_id) === String(display.id));
  if (direct) return direct;
  return displayCount === 1 && sources.length === 1 && !sources[0].display_id ? sources[0] : undefined;
}
