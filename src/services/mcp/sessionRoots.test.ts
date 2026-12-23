import { expect, test } from 'bun:test'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runWithCwdOverride } from '../../utils/cwd.js'
import { runWithSessionIdContext } from '../../utils/sessionIdContext.js'
import { getSessionRoots } from './sessionRoots.js'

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
