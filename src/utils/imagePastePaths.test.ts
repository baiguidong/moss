import { expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { asImageFilePath, getPastedImagePaths, tryReadImageFromPath } from './imagePaste.js'

test('only standalone image paths are attachments', () => {
  expect(getPastedImagePaths('/tmp/a b.png')).toEqual(['/tmp/a b.png'])
  expect(getPastedImagePaths('/tmp/a.png /tmp/b.webp')).toEqual(['/tmp/a.png', '/tmp/b.webp'])
  expect(getPastedImagePaths('photo.jpg')).toEqual(['photo.jpg'])
  for (const text of [
    '! open /tmp/a.png',
    '/review look at /tmp/a.png',
    'discuss\n/tmp/a.png',
    'https://example.invalid/photo.png',
    './photos/a.jpg',
  ]) expect(getPastedImagePaths(text)).toEqual([])
})

test('single-quoted drag paths can contain an escaped apostrophe', () => {
  if (process.platform === 'win32') return
  expect(asImageFilePath("'/tmp/it'\\''s.png'")).toBe("/tmp/it's.png")
  expect(asImageFilePath("/tmp/it\\'s.png")).toBe("/tmp/it's.png")
})

test('a failed decoder or an invalid image header leaves the original path as text', async () => {
  const root = mkdtempSync(join(tmpdir(), 'moss-image-'))
  try {
    const path = join(root, 'bad.png')
    for (const bytes of ['', 'broken', 'BMinvalid']) {
      writeFileSync(path, bytes)
      expect(await tryReadImageFromPath(path)).toBeNull()
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
