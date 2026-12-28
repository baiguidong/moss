import { expect, test } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { listSessionsImpl } from './listSessionsImpl.js'
import {
  getProjectDir,
  getProjectsDir,
  MAX_SANITIZED_LENGTH,
  resolveSessionFilePath,
  sanitizePath,
} from './sessionStoragePortable.js'

test('long session directory fallback checks the full project and its latest relocation', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'moss-long-')))
  const previous = process.env.MOSS_CONFIG_DIR
  process.env.MOSS_CONFIG_DIR = root
  try {
    const base = join(root, 'a'.repeat(180))
    const dir = join(base, 'one')
    const other = join(base, 'two')
    await mkdir(dir, { recursive: true })
    const prefix = sanitizePath(dir).slice(0, MAX_SANITIZED_LENGTH)
    const stale = join(getProjectsDir(), prefix + '-aaa')
    const valid = join(getProjectsDir(), prefix + '-zzz')
    const id = randomUUID()
    const seed = async (folder: string, cwd?: string, relocatedCwd?: string) => {
      await mkdir(folder, { recursive: true })
      const line = { type: 'user', sessionId: id, cwd, message: { role: 'user', content: 'example' } }
      const records: unknown[] = [line]
      if (relocatedCwd) records.push({ type: 'relocated', relocatedCwd })
      const file = join(folder, id + '.jsonl')
      await writeFile(file, records.map(record => JSON.stringify(record)).join('\n') + '\n')
      return file
    }
    const list = () => listSessionsImpl({ dir, includeWorktrees: false })
    for (const cwd of [other, undefined]) {
      await seed(stale, cwd)
      expect(await list()).toEqual([])
      expect(await resolveSessionFilePath(id, dir)).toBeUndefined()
    }
    await seed(stale, dir, other)
    expect(await list()).toEqual([])
    const moved = await seed(valid, other, dir)
    expect((await list()).map(s => s.cwd)).toEqual([dir])
    expect((await resolveSessionFilePath(id, dir))?.filePath).toBe(moved)
    const exact = await seed(getProjectDir(dir), dir)
    expect((await resolveSessionFilePath(id, dir))?.filePath).toBe(exact)
  } finally {
    if (previous === undefined) delete process.env.MOSS_CONFIG_DIR
    else process.env.MOSS_CONFIG_DIR = previous
    await rm(root, { recursive: true, force: true })
  }
})
