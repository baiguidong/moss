import { maxCapturePixels, maxScrollHeight, validSize } from './screen-capture-geometry.mjs';

const columns = 5;
const samplesPerColumn = 32;
const similar = (a, b) => Math.abs((a & 255) - (b & 255)) < 10 &&
  Math.abs((a >> 8 & 255) - (b >> 8 & 255)) < 10 && Math.abs((a >> 16 & 255) - (b >> 16 & 255)) < 10;

function fingerprint(frame, width, height) {
  const rows = new Uint32Array(height * columns);
  for (let y = 0; y < height; y++) {
    for (let i = 0; i < columns; i++) {
      let hash = 2166136261;
      for (let x = 0; x < samplesPerColumn; x++) {
        // Leave a narrow margin for scrollbars and window shadows.
        const u = (i + (x + 0.5) / samplesPerColumn) / columns;
        const pixel = frame[y * width + Math.floor(width * (0.02 + 0.96 * u))];
        hash = Math.imul(hash ^ (pixel & 0x00ffffff), 16777619);
      }
      rows[y * columns + i] = hash;
    }
  }
  return rows;
}

// Vote on unique rows in independent vertical strips. Common rows (blank lines,
// repeated list items) cannot choose a displacement on their own.
function estimateShift(before, after, height) {
  const votes = new Map();
  const repeats = new Map();
  for (let i = 0; i < columns; i++) {
    const locations = new Map();
    for (let y = 0; y < height; ++y) {
      const hash = before[y * columns + i];
      const previous = locations.get(hash);
      if (previous != null && previous >= 0) {
        const interval = y - previous;
        if (interval >= 8) repeats.set(interval, (repeats.get(interval) || 0) + 1);
      }
      locations.set(hash, previous == null ? y : -1);
    }
    for (let y = 0; y < height; ++y) {
      const index = y * columns + i;
      if (before[index] === after[index]) continue;
      const match = locations.get(after[index]);
      if (match == null || match < 0) continue;
      const shift = match - y;
      const candidate = votes.get(shift) || { shift, count: 0, columns: new Set() };
      candidate.columns.add(i);
      candidate.count++;
      votes.set(shift, candidate);
    }
  }
  const [best, second] = [...votes.values()].sort((a, b) => b.count - a.count);
  // A periodic pattern can still contain seemingly unique rows near its edges.
  for (const [period, count] of repeats) {
    if (height - period >= 24 && count > 0.8 * columns * Math.min(period, height - period)) return null;
  }
  if (!best || best.count < 5 || best.count < (second?.count || 0) * 1.5 ||
      (best.columns.size < 2 && best.count < 16)) return null;
  return best.shift;
}

export function matchFrames(previous, current, width, height) {
  const a = fingerprint(previous, width, height);
  const b = fingerprint(current, width, height);
  let start = 0;
  let end = height;
  const stationary = y => {
    for (let i = y * columns; i < (y + 1) * columns; i++) if (a[i] !== b[i]) return false;
    return true;
  };
  while (start < end && stationary(start)) start++;
  if (start === end) return { status: 'same' };
  while (end > start && stationary(end - 1)) end--;
  const shift = estimateShift(a, b, height);
  if (shift < 0) return { status: 'backward' };
  const overlap = end - start - shift;
  if (!shift || overlap < Math.max(24, height * 0.15)) return { status: 'uncertain' };

  // Independently verify the candidate against the moving body in RGB. Join in
  // the middle of the overlap, retaining just the first header and last footer.
  let errors = 0;
  let compared = 0;
  let badRows = 0;
  const x0 = Math.ceil(width * 0.02);
  const stride = Math.max(1, Math.floor(width / 300));
  for (let y = start; y < end - shift; y++) {
    let rowErrors = 0;
    for (let x = x0; x < width - x0; x += stride) {
      const offset = y * width + x;
      compared++;
      if (!similar(previous[offset + shift * width], current[offset])) rowErrors++;
    }
    if (rowErrors > 2) badRows++;
    errors += rowErrors;
  }
  if (errors > compared * 0.008 || badRows > overlap * 0.08) return { status: 'uncertain' };
  return { status: 'added', shift, join: start + Math.floor(overlap / 2) };
}

export class ScrollStitcher {
  constructor(width, height) {
    if (!validSize(width, height) || height > maxScrollHeight) throw new Error('长截图尺寸超出范围');
    this.width = width;
    this.frameHeight = height;
    this.height = 0;
    this.limit = Math.min(maxScrollHeight, Math.floor(maxCapturePixels / width));
  }

  push(frame) {
    const { width, height, frameHeight } = this;
    if (!(frame instanceof Uint32Array) || frame.length !== width * frameHeight) throw new Error('截图尺寸已变化');
    if (!this.last) {
      this.last = frame;
      this.buffer = frame.slice();
      this.height = frameHeight;
      return 'first';
    }
    const match = matchFrames(this.last, frame, width, frameHeight);
    if (match.status !== 'added') return match.status;
    const nextHeight = height + match.shift;
    if (nextHeight > this.limit) return 'limit';
    const replaceAt = (nextHeight - frameHeight + match.join) * width;
    if (this.buffer.length < nextHeight * width) {
      const newHeight = Math.min(this.limit, Math.max(nextHeight, Math.ceil(height * 1.5)));
      const grown = new Uint32Array(newHeight * width);
      grown.set(this.buffer.subarray(0, height * width));
      this.buffer = grown;
    }
    this.undoState = { height, last: this.last, replaceAt, removed: this.buffer.slice(replaceAt, height * width) };
    this.buffer.set(frame.subarray(match.join * width), replaceAt);
    this.last = frame;
    this.height = nextHeight;
    return 'added';
  }

  undo() {
    if (!this.undoState) return;
    const { height, last, replaceAt, removed } = this.undoState;
    this.buffer.set(removed, replaceAt);
    this.height = height;
    this.last = last;
    this.undoState = null;
  }

  pixels() {
    return this.buffer.subarray(0, this.height * this.width);
  }
}
