import { expect, test } from 'bun:test'
import { getPastedImagePaths } from './imagePaste.js'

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
