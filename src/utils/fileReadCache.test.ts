import { expect, test } from 'bun:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFileSyncCached } from './file.js'
import { fileReadCache } from './fileReadCache.js'

test('edit preparation retains at most 16 Mi UTF-16 units and keeps recently accessed files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-edit-cache-'))
  const cap = 16 * 1024 * 1024
  fileReadCache.clear()
  try {
    const first = join(dir, 'first')
    const second = join(dir, 'second')
    const third = join(dir, 'third')
    for (const file of [first, second]) {
      await writeFile(file, '界'.repeat(cap / 2))
      expect(readFileSyncCached(file).length).toBe(cap / 2)
    }
    expect(fileReadCache.getStats().totalChars).toBe(cap)
    readFileSyncCached(first)
    await writeFile(third, '')
    expect(readFileSyncCached(third)).toBe('')
    expect(fileReadCache.getStats()).toEqual({
      size: 2, totalChars: cap / 2 + 1, entries: [third, first],
    })

    await writeFile(second, 'x'.repeat(cap + 1))
    expect(readFileSyncCached(second).length).toBe(cap + 1)
    expect(fileReadCache.getStats().entries).toEqual([third, first])
  } finally {
    fileReadCache.clear()
    await rm(dir, { recursive: true, force: true })
  }
})

test('edit preparation keeps the 24 most recently read small files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-small-edits-'))
  fileReadCache.clear()
  try {
    const files = Array.from({ length: 25 }, (_, i) => join(dir, String(i)))
    await Promise.all(files.map(file => writeFile(file, 'x')))
    for (const file of files.slice(0, 24)) readFileSyncCached(file)
    readFileSyncCached(files[0]!)
    readFileSyncCached(files[24]!)
    const stats = fileReadCache.getStats()
    expect(stats.size).toBe(24)
    expect(stats.entries).toContain(files[0]!)
    expect(stats.entries).not.toContain(files[1]!)
  } finally {
    fileReadCache.clear()
    await rm(dir, { recursive: true, force: true })
  }
})
