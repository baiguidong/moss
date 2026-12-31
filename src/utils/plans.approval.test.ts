import { expect, test } from 'bun:test'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { saveApprovedPlan } from './plans.js'

test('approved edits survive a blocked plan folder without replacing another plan', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-approved-plan-'))
  const blocked = join(root, 'blocked')
  const fallback = join(root, 'plans')
  try {
    await writeFile(blocked, 'keep')
    const preferred = join(blocked, 'plan.md')
    await mkdir(fallback)
    await writeFile(join(fallback, 'plan.md'), 'unrelated')
    const saved = await saveApprovedPlan(preferred, 'edited', fallback)
    expect(saved.warning).toContain(saved.filePath)
    expect(await readFile(saved.filePath, 'utf8')).toBe('edited')
    expect(await readFile(join(fallback, 'plan.md'), 'utf8')).toBe('unrelated')
    expect(await readFile(blocked, 'utf8')).toBe('keep')
    await expect(saveApprovedPlan(join(blocked, 'bad.md'), 'edited', blocked)).rejects.toThrow()
    const normal = join(root, 'normal.md')
    expect(await saveApprovedPlan(normal, 'ok', fallback)).toEqual({ filePath: normal })
    expect(await readFile(normal, 'utf8')).toBe('ok')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
