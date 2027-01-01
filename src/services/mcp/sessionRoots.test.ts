import { expect, test } from 'bun:test'
import { mkdir, mkdtemp, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runWithCwdOverride } from '../../utils/cwd.js'
import { runWithSessionIdContext } from '../../utils/sessionIdContext.js'
import { createRepoRootRegistry, getSessionRoots } from './sessionRoots.js'

test('SDK repo registration accepts only stable launch descendants and rechecks them on use', async () => {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'moss-register-')))
  try {
    const work = join(base, 'work')
    const extra = join(base, 'extra')
    const child = join(extra, 'sub')
    const outside = join(base, 'other')
    for (const dir of [work, child, outside]) await mkdir(dir, { recursive: true })
    const registry = createRepoRootRegistry(work, [extra])
    expect(await registry.register(child)).toEqual({ directory: child })
    expect(await registry.register(child)).toHaveProperty('error')
    expect(await registry.register(work)).toHaveProperty('error')
    expect(await registry.register(outside)).toHaveProperty('error')
    expect(await registry.register('bad\0name')).toHaveProperty('error')
    expect(await registry.list()).toEqual([child])
    await rename(extra, join(base, 'previous'))
    await symlink(outside, extra, process.platform === 'win32' ? 'junction' : 'dir')
    await mkdir(child)
    expect(await registry.list()).toEqual([])
    expect(await registry.register(child)).toHaveProperty('error')
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('ordinary MCP roots are validated within each session and encoded once', async () => {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'moss-roots-')))
  try {
    await Promise.all(['first', 'second'].map(async name => {
      const work = join(base, name, 'work')
      const other = join(base, name, 'other dir')
      await mkdir(join(work, 'sub'), { recursive: true })
      await mkdir(other)
      await writeFile(join(base, name, 'file'), 'file')
      const roots = await runWithCwdOverride(work, () => getSessionRoots([]), {
        additionalDirectories: ['../other dir', other, '../file', '../missing', 'sub', work],
      })
      expect(roots).toEqual([work, other].map(path => ({ uri: pathToFileURL(path).href })))
      const embedded = await runWithSessionIdContext(
        name as never, work,
        () => runWithCwdOverride(work, () => getSessionRoots([base + '\0bad', other]), {
          additionalDirectories: [base],
        }),
        undefined, undefined, { executionEnvironment: 'desktop' },
      )
      expect(embedded).toEqual(roots)
    }))
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})
