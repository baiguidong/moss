import { expect, test } from 'bun:test'
import { mkdtemp, rm, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFileInRange } from './readFileInRange.js'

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
