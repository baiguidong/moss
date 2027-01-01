import { expect, test } from 'bun:test'
import { appendFile, mkdtemp, open, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getEmptyToolPermissionContext } from '../Tool.js'
import { readControlFile, readControlFileBytes } from './readControlFile.js'

test('SDK read_file enforces the byte limit even when the file grows after stat', async () => {
  const root = await mkdtemp(join(tmpdir(), 'sdk-growth-'))
  const path = join(root, 'sample')
  try {
    await writeFile(path, 'ab')
    const file = await open(path, 'r')
    try {
      const before = await file.stat()
      await appendFile(path, 'c'.repeat(100_000))
      const result = await readControlFileBytes(file, before.size, { max_bytes: 4 })
      expect(result).toEqual({ contents: 'abcc', truncated: true, lossy: false })
    } finally {
      await file.close()
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('SDK read_file refuses scope changes, rule prompts and non-files', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'sdk-local-')))
  const path = join(root, 'data')
  const permission = { ...getEmptyToolPermissionContext(), workingDirectoriesOverride: [root] }
  try {
    await writeFile(path, 'HELLO')
    const tail = await readControlFile({ path, offset: -2 }, permission)
    expect(tail).toMatchObject({
      requested_path: path, absPath: path, contents: 'LO', lossy: false,
      offset: 3, read_bytes: 2, total_bytes: 5, etag: expect.stringMatching(/^[a-f0-9]{64}$/),
    })
    expect(await readControlFile({ path, offset: 2, max_bytes: 2, encoding: 'base64' }, permission)).toMatchObject({
      contents: 'TEw=', encoding: 'base64', truncated: true, etag: tail?.etag,
    })
    expect(await readControlFile({ path: root }, permission)).toBeNull()
    await appendFile(path, '!')
    const changed = await readControlFile({ path, offset: 30 }, permission)
    expect(changed?.etag).not.toBe(tail?.etag)
    expect(changed).toMatchObject({ offset: 6, total_bytes: 6, read_bytes: 0, contents: '' })
    expect(await readControlFile({ path: import.meta.path }, permission)).toBeNull()
    for (const key of ['alwaysAskRules', 'alwaysDenyRules']) {
      expect(await readControlFile({ path }, {
        ...permission,
        [key]: { userSettings: ['Read'] },
      })).toBeNull()
      expect(await readControlFile({ path }, {
        ...permission,
        [key]: { userSettings: ['Read(/' + path.replaceAll('\\', '/') + ')'] },
      })).toBeNull()
    }
    if (process.platform !== 'win32') {
      const link = join(root, 'outside')
      await symlink(import.meta.path, link)
      expect(await readControlFile({ path: link }, permission)).toBeNull()
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
