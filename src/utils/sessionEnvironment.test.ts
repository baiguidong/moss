import { expect, test } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { asSessionId } from '../types/ids.js'
import {
  discardSessionEnvCache,
  getHookEnvFilePath,
  getSessionEnvironmentScript,
} from './sessionEnvironment.js'
import { runWithSessionIdContext } from './sessionIdContext.js'

test('reading optional hook scripts requires no directory and preserves conflicting files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-session-env-'))
  const id = asSessionId(randomUUID())
  try {
    await runWithSessionIdContext(id, dir, async () => {
      const initial = await getSessionEnvironmentScript()
      expect(await readdir(dir)).toEqual([])
      discardSessionEnvCache(id)
      const conflict = join(dir, id)
      await writeFile(conflict, 'keep')
      expect(await getSessionEnvironmentScript()).toBe(initial)
      await expect(getHookEnvFilePath('SessionStart', 0)).rejects.toThrow()
      expect(await readFile(conflict, 'utf8')).toBe('keep')
    })
  } finally {
    discardSessionEnvCache(id)
    await rm(dir, { recursive: true, force: true })
  }
})
