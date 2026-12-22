import { expect, spyOn, test } from 'bun:test'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SandboxManager } from '../utils/sandbox/sandbox-adapter.js'
import { discoverSkillDirsForPaths } from './loadSkillsDir.js'

test('sandbox settings block nested discovery without caching a miss', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'moss-skill-discovery-'))
  const dir = join(cwd, 'part', '.moss', 'skills')
  const files = [join(cwd, 'part', 'file.txt')]
  const enabled = spyOn(SandboxManager, 'isSandboxEnabledInSettings')
  try {
    await mkdir(dir, { recursive: true })
    enabled.mockReturnValue(true)
    expect(await discoverSkillDirsForPaths(files, cwd)).toEqual([])
    enabled.mockReturnValue(false)
    expect(await discoverSkillDirsForPaths(files, cwd)).toEqual([dir])
    expect(await discoverSkillDirsForPaths(files, cwd)).toEqual([])
  } finally {
    enabled.mockRestore()
    await rm(cwd, { recursive: true, force: true })
  }
})
