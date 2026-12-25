import { expect, spyOn, test } from 'bun:test'
import { mkdtemp, rm, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFileInRange } from './readFileInRange.js'

test('a decoder failure in a chunk or final flush rejects without hanging the reader', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-decode-'))
  const file = join(root, 'text')
  try {
    await writeFile(file, 'first\nsecond')
    const read = () => readFileInRange(file, 0, 1, undefined, undefined, { keepFirstLinePrefix: true })
    const decode = TextDecoder.prototype.decode
    for (const flush of [false, true]) {
      const failure = new RangeError('failed decoding text')
      const stub = spyOn(TextDecoder.prototype, 'decode').mockImplementation(function (
        this: TextDecoder, ...args: Parameters<typeof decode>
      ) {
        if (!this.fatal && (args[0] === undefined) === flush) throw failure
        return decode.apply(this, args)
      })
      try {
        await expect(read()).rejects.toBe(failure)
      } finally {
        stub.mockRestore()
      }
      expect((await read()).content).toBe('first')
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('whole-file size errors report the file size on both sides of the streaming threshold', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-read-size-'))
  const file = join(root, 'large.txt')
  try {
    await writeFile(file, 'first\n')
    for (const size of [10 * 1024 * 1024 - 1, 10 * 1024 * 1024, 12 * 1024 * 1024]) {
      await truncate(file, size)
      await expect(readFileInRange(file, 0, undefined, 256 * 1024)).rejects.toMatchObject({
        name: 'FileTooLargeError', sizeInBytes: size, maxSizeBytes: 256 * 1024,
      })
    }
    const page = await readFileInRange(file, 0, 1, 256 * 1024, undefined, { truncateOnByteLimit: true })
    expect(page.content).toBe('first')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
