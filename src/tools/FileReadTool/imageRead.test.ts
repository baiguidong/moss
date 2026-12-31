import { expect, test } from 'bun:test'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { symlinkSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import sharp from 'sharp'
import { FileReadTool } from './FileReadTool.js'
import { getEmptyToolPermissionContext, type ToolUseContext } from '../../Tool.js'
import { createFileStateCacheWithSizeLimit } from '../../utils/fileStateCache.js'
import { getFsImplementation, setFsImplementation } from '../../utils/fsOperations.js'
import { readImageWithTokenBudget } from './FileReadTool.js'
import { MAX_IMAGE_READ_BYTES } from './limits.js'
import { createImageMetadataText, maybeResizeAndDownsampleImageBuffer } from '../../utils/imageResizer.js'

test('Read coordinate hints follow the model patch limit and actual encoded image', async () => {
  for (const [model, width, height, expectedWidth, expectedHeight] of [
    ['claude-sonnet-5-5', 2000, 2000, 1932, 1932],
    ['claude-haiku-5-5', 2700, 2698, 1932, 1931],
    ['claude-opus-4-7', 2698, 2700, 1931, 1932],
    ['claude-sonnet-5-5', 2000, 1848, 2000, 1848],
    ['claude-sonnet-5-5', 2000, 1849, 1999, 1848],
    ['claude-sonnet-4-6', 2000, 2000, 2000, 2000],
    ['custom', 2700, 2698, 2000, 1999],
    ['claude-sonnet-5-5', 8200, 300, 1995, 73],
  ] as const) {
    const png = await sharp({ create: { width, height, channels: 3, background: 'black' } }).png().toBuffer()
    const result = await maybeResizeAndDownsampleImageBuffer(png, png.length, 'png', model)
    const actual = await sharp(result.buffer).metadata()
    expect([actual.width, actual.height]).toEqual([expectedWidth, expectedHeight])
    expect(result.dimensions).toEqual({ originalWidth: width, originalHeight: height, displayWidth: actual.width, displayHeight: actual.height })
    const hint = createImageMetadataText(result.dimensions!)
    if (width !== actual.width || height !== actual.height) expect(hint).toContain(`displayed at ${expectedWidth}x${expectedHeight}`)
    else expect(hint).toBeNull()
  }
})

if (!Object.getOwnPropertyDescriptor(globalThis, 'MACRO')) {
  Reflect.set(globalThis, 'MACRO', { VERSION: 'test' })
}

test('a second compression for the Read token budget retains the final coordinate mapping', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-image-coordinates-'))
  try {
    const file = join(root, 'large.png')
    await sharp({ create: { width: 2700, height: 2698, channels: 3, background: 'blue' } }).png().toFile(file)
    const result = await readImageWithTokenBudget(file, 80)
    const { width, height } = await sharp(Buffer.from(result.file.base64, 'base64')).metadata()
    expect(width).toBeLessThan(1932)
    expect(result.file.dimensions).toEqual({
      originalWidth: 2700, originalHeight: 2698, displayWidth: width, displayHeight: height,
    })
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('image reads always pass a hard input cap, even when callers request a larger one', async () => {
  const original = getFsImplementation()
  const limits: Array<number | undefined> = []
  const sentinel = new Error('stop-before-read')
  setFsImplementation({ ...original, async readFileBytes(_path, maxBytes) {
    limits.push(maxBytes)
    throw sentinel
  } })
  try {
    await expect(readImageWithTokenBudget('/unused', 2000)).rejects.toBe(sentinel)
    await expect(readImageWithTokenBudget('/unused', 2000, 100)).rejects.toBe(sentinel)
    await expect(readImageWithTokenBudget('/unused', 2000, Number.MAX_SAFE_INTEGER)).rejects.toBe(sentinel)
    expect(limits).toEqual([MAX_IMAGE_READ_BYTES, 100, MAX_IMAGE_READ_BYTES])
  } finally { setFsImplementation(original) }
})

test('a misleading image extension or incomplete header never produces an image block', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-invalid-image-'))
  try {
    const file = join(root, 'download.jpg')
    for (const bytes of [
      '<html>login</html>', 'text', '<svg width="12" height="12"></svg>',
      Buffer.from([0, 255, 1, 2]), Buffer.from('89504e470d0a1a0a', 'hex'), 'GIF8', 'RIFF1234WEBP',
    ]) {
      await writeFile(file, bytes)
      await expect(readImageWithTokenBudget(file, 2000)).rejects.toThrow(/image/i)
    }
    for (const format of ['png', 'jpeg', 'gif', 'webp'] as const) {
      const image = sharp({ create: { width: 3, height: 3, channels: 3, background: 'blue' } })
      await writeFile(file, await image.toFormat(format).toBuffer())
      expect((await readImageWithTokenBudget(file, 2000)).file.type).toBe(`image/${format}`)
    }
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('normal PNG reads still work; oversized input, empty images and cancellation fail explicitly', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-image-read-'))
  try {
    const file = join(root, 'image.png')
    const png = await sharp({ create: { width: 20, height: 20, channels: 3, background: 'red' } }).png().toBuffer()
    await writeFile(file, png)
    const result = await readImageWithTokenBudget(file, 2000)
    expect(result.type).toBe('image')
    expect(result.file.type).toBe('image/png')
    expect(result.file.originalSize).toBe(png.length)
    await expect(readImageWithTokenBudget(file, 2000, png.length - 1)).rejects.toThrow('maximum read size')
    const stop = new Error('cancel-image-read')
    await expect(readImageWithTokenBudget(file, 2000, undefined, AbortSignal.abort(stop))).rejects.toBe(stop)
    await writeFile(file, '')
    await expect(readImageWithTokenBudget(file, 2000)).rejects.toThrow('empty')
    // Metadata-only fixture: no large bitmap is created or decoded.
    await writeFile(file, '<svg xmlns="http://www.w3.org/2000/svg" width="10000" height="10000"></svg>')
    await expect(readImageWithTokenBudget(file, 2000)).rejects.toThrow('pixel input limit')
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('image reads use the approved canonical target when a link changes after resolution', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-image-link-race-'))
  const outside = await mkdtemp(join(tmpdir(), 'moss-image-link-race-outside-'))
  const link = join(root, 'approved.png')
  const safe = join(root, 'safe.png')
  const unsafe = join(outside, 'outside.png')
  const original = getFsImplementation()
  try {
    const green = await sharp({ create: { width: 3, height: 3, channels: 3, background: { r: 0, g: 220, b: 0 } } }).png().toBuffer()
    const red = await sharp({ create: { width: 3, height: 3, channels: 3, background: { r: 220, g: 0, b: 0 } } }).png().toBuffer()
    await writeFile(safe, green)
    await writeFile(unsafe, red)
    symlinkSync(safe, link)
    const context = {
      readFileState: createFileStateCacheWithSizeLimit(10),
      options: { mainLoopModel: 'fixture' },
      abortController: new AbortController(),
      messages: [],
      getAppState: () => ({ toolPermissionContext: {
        ...getEmptyToolPermissionContext(),
        workingDirectoriesOverride: [root],
      } }),
    } as unknown as ToolUseContext

    const read = () => FileReadTool.call({ file_path: link }, context)
    const first = await read()
    if (first.data.type !== 'image') throw new Error('expected image result')
    const firstPixels = await sharp(Buffer.from(first.data.file.base64, 'base64')).raw().toBuffer()
    expect([...firstPixels.subarray(0, 3)]).toEqual([0, 220, 0])

    const realpath = original.realpathSync
    setFsImplementation({
      ...original,
      realpathSync(filePath) {
        const resolved = realpath.call(original, filePath)
        if (filePath === link) {
          unlinkSync(link)
          symlinkSync(unsafe, link)
        }
        return resolved
      },
    })
    const raced = await read()
    if (raced.data.type !== 'image') throw new Error('expected image result')
    const racedPixels = await sharp(Buffer.from(raced.data.file.base64, 'base64')).raw().toBuffer()
    expect([...racedPixels.subarray(0, 3)]).toEqual([0, 220, 0])
  } finally {
    setFsImplementation(original)
    await rm(root, { recursive: true, force: true })
    await rm(outside, { recursive: true, force: true })
  }
})

test('image reads reject a link whose current target is outside the workspace', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-image-link-deny-'))
  const outside = await mkdtemp(join(tmpdir(), 'moss-image-link-deny-outside-'))
  const link = join(root, 'approved.png')
  const target = join(outside, 'outside.png')
  try {
    await writeFile(target, await sharp({ create: { width: 3, height: 3, channels: 3, background: { r: 220, g: 0, b: 0 } } }).png().toBuffer())
    symlinkSync(target, link)
    const context = {
      readFileState: createFileStateCacheWithSizeLimit(10),
      options: { mainLoopModel: 'fixture' },
      abortController: new AbortController(),
      messages: [],
      getAppState: () => ({ toolPermissionContext: {
        ...getEmptyToolPermissionContext(),
        workingDirectoriesOverride: [root],
      } }),
    } as unknown as ToolUseContext
    await expect(FileReadTool.call({ file_path: link }, context)).rejects.toThrow('Refusing to read')
  } finally {
    await rm(root, { recursive: true, force: true })
    await rm(outside, { recursive: true, force: true })
  }
})
