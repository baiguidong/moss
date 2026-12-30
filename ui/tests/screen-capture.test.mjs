import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  logicalSelection, mapSelection, moveSelection, scrollBarBounds, sourceForDisplay, validSelection,
} from '../src/shared/screen-capture-geometry.mjs';
import { ScrollStitcher } from '../src/shared/scroll-capture.mjs';

test('physical boundaries round once at fractional and mixed zoom, arrow keys move a source pixel', () => {
  const screen = { width: 3840, height: 2160 };
  const rect = { x: 17, y: 21, width: 600, height: 400 };
  for (const scale of [1, 1.25, 1.5, 2]) {
    const view = { width: 3840 / scale, height: 2160 / scale };
    const area = mapSelection(rect, view, screen);
    assert.equal(area.width, 600 * scale);
    assert.equal(area.height, 400 * scale);
    const moved = moveSelection(area, screen, 'ArrowDown', false);
    assert.equal(moved.y, area.y + 1);
    assert.deepEqual(mapSelection(logicalSelection(moved, screen, view), view, screen), moved);
  }
  assert.equal(validSelection({ ...rect, x: -1 }, screen), false);
  assert.equal(validSelection({ ...rect, height: Infinity }, screen), false);
  assert.equal(validSelection({ ...rect, width: 4000 }, screen), false);
});

test('select by stable ID, never substitute a different screen, keep controls outside the capture', () => {
  const left = { id: 4, x: -1440, y: -900, width: 1440, height: 900 };
  const fallback = { display_id: '' };
  const target = { display_id: '4' };
  assert.equal(sourceForDisplay([{ display_id: '1' }, target], left, 2), target);
  assert.equal(sourceForDisplay([fallback], left, 2), undefined);
  assert.equal(sourceForDisplay([fallback], left, 1), fallback);
  assert.equal(sourceForDisplay([{ display_id: '1' }], left, 1), undefined);
  assert.equal(scrollBarBounds({ ...left, x: 0, y: 0 }, left), null);
  const bar = scrollBarBounds({ x: 0, y: 0, width: 900, height: 850 }, left);
  assert.ok(bar.x > -540 && bar.x + bar.width <= 0);
});

function sample(width, height, top = 0, bottom = 0, offset = 0) {
  const pixels = new Uint32Array(width * height);
  for (let y = 0; y < height; y++) {
    const line = y < top ? y : y >= height - bottom ? y - height : offset + y;
    for (let x = 0; x < width; x++) {
      pixels[y * width + x] = (0xff000000 | ((line * 9137 ^ x * 6547) & 0xffffff)) >>> 0;
    }
  }
  return pixels;
}

for (const [top, bottom] of [[0, 0], [64, 40]]) {
  test('1200×800 overlapping scroll with fixed rows ' + top + '/' + bottom + ' exactly reconstructs 1200×2400', () => {
    const stitch = new ScrollStitcher(1200, 800);
    const statuses = [0, 320, 640, 640, 960, 1280, 1600].map(offset => stitch.push(sample(1200, 800, top, bottom, offset)));
    assert.deepEqual(statuses, ['first', 'added', 'added', 'same', 'added', 'added', 'added']);
    assert.equal(stitch.height, 2400);
    assert.ok(Buffer.from(stitch.pixels().buffer, 0, stitch.pixels().byteLength).equals(Buffer.from(sample(1200, 2400, top, bottom).buffer)));
    stitch.undo();
    assert.equal(stitch.height, 2080);
    assert.ok(Buffer.from(stitch.pixels().buffer, 0, stitch.pixels().byteLength).equals(Buffer.from(sample(1200, 2080, top, bottom).buffer)));
  });
}

test('ambiguous, reverse and oversize scrolls never append pixels', () => {
  const stitch = new ScrollStitcher(160, 180);
  stitch.push(sample(160, 180, 0, 0, 60));
  assert.equal(stitch.push(sample(160, 180)), 'backward');
  assert.equal(stitch.push(sample(160, 180, 0, 0, 500)), 'uncertain');
  assert.equal(stitch.push(new Uint32Array(160 * 180)), 'uncertain');
  stitch.limit = 200;
  assert.equal(stitch.push(sample(160, 180, 0, 0, 120)), 'limit');
  assert.equal(stitch.height, 180);
  const pattern = new ScrollStitcher(160, 180);
  const repeated = Uint32Array.from({length: 160 * 180}, (_, i) => i % 137);
  pattern.push(repeated);
  assert.equal(pattern.push(repeated.map(v => (v + 1) % 137)), 'uncertain');
});
