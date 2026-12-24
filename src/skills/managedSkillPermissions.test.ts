import { expect, test } from 'bun:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { PromptCommand } from '../types/command.js'
import { getManagedFilePath, getManagedSettingsDropInDir } from '../utils/settings/managedPath.js'
import { resetSettingsCache } from '../utils/settings/settingsCache.js'
import { createSkillCommand, parseSkillFrontmatterFields } from './loadSkillsDir.js'

test('cached skills follow managed permission policy at invocation time', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-skill-policy-'))
  const previous = getManagedFilePath.cache.get(undefined)
  async function setPolicy(locked: boolean) {
    await writeFile(
      join(root, 'managed-settings.json'),
      JSON.stringify({ allowManagedPermissionRulesOnly: locked }),
    )
    resetSettingsCache()
  }
  function command(source: PromptCommand['source']) {
    const skill = createSkillCommand({
      ...parseSkillFrontmatterFields({ 'allowed-tools': 'Write' }, 'Text', 'example'),
      skillName: 'example',
      markdownContent: 'Text',
      source,
      loadedFrom: 'skills',
      baseDir: undefined,
      paths: undefined,
    })
    if (skill.type !== 'prompt') throw new Error('Expected a prompt command')
    return skill
  }
  try {
    getManagedFilePath.cache.set(undefined, root)
    getManagedSettingsDropInDir.cache.clear?.()
    await setPolicy(false)
    const local = [command('projectSettings'), command('userSettings'), command('localSettings')]
    const managed = command('policySettings')
    for (const skill of local) expect(skill.allowedTools).toEqual(['Write'])
    await setPolicy(true)
    for (const skill of local) expect(skill.allowedTools).toEqual([])
    expect(managed.allowedTools).toEqual(['Write'])
    await setPolicy(false)
    for (const skill of local) expect(skill.allowedTools).toEqual(['Write'])
  } finally {
    if (previous === undefined) getManagedFilePath.cache.delete(undefined)
    else getManagedFilePath.cache.set(undefined, previous)
    getManagedSettingsDropInDir.cache.clear?.()
    resetSettingsCache()
    await rm(root, { recursive: true, force: true })
  }
})
