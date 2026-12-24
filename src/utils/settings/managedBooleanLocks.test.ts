import { expect, test } from 'bun:test'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getManagedFilePath, getManagedSettingsDropInDir } from './managedPath.js'
import { parseCommandOutputAsSettings } from './mdm/settings.js'
import { formatPrintSettingsErrors } from './printSettingsErrors.js'
import { loadManagedFileSettings, parseSettingsFile } from './settings.js'
import { resetSettingsCache } from './settingsCache.js'

test('managed lock fallbacks preserve sibling restrictions and stay scoped to managed reads', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-locks-'))
  const previous = getManagedFilePath.cache.get(undefined)
  const file = join(root, 'managed-settings.json')
  const raw = JSON.stringify({
    allowManagedPermissionRulesOnly: 'typo',
    skipWebFetchPreflight: 1,
    permissions: { deny: ['Write'] },
  })
  try {
    getManagedFilePath.cache.set(undefined, root)
    getManagedSettingsDropInDir.cache.clear?.()
    await writeFile(file, raw)
    const dir = join(root, 'managed-settings.d')
    await mkdir(dir)
    await writeFile(join(dir, 'team.json'), '{"disableSkillShellExecution":[]}')
    expect(parseSettingsFile(file).settings).toBeNull()
    const { settings, errors } = loadManagedFileSettings()
    expect(settings).toMatchObject({
      allowManagedPermissionRulesOnly: true,
      disableSkillShellExecution: true,
      skipWebFetchPreflight: false,
      permissions: { deny: ['Write'] },
    })
    const warning = formatPrintSettingsErrors(errors)
    expect(warning).toContain('allowManagedPermissionRulesOnly')
    expect(warning).toContain('skipWebFetchPreflight')
    expect(warning).toContain('disableSkillShellExecution')
    expect(warning).not.toContain('did not load')
    expect(await readFile(file, 'utf8')).toBe(raw)
    resetSettingsCache()
    expect(loadManagedFileSettings().settings).toEqual(settings)
    expect(parseSettingsFile(file).settings).toBeNull()
  } finally {
    if (previous === undefined) getManagedFilePath.cache.delete(undefined)
    else getManagedFilePath.cache.set(undefined, previous)
    getManagedSettingsDropInDir.cache.clear?.()
    resetSettingsCache()
    await rm(root, { recursive: true, force: true })
  }
})

test('device policy handles quoted booleans, null and invalid values per field', () => {
  const { settings, errors } = parseCommandOutputAsSettings(JSON.stringify({
    allowManagedHooksOnly: 'false',
    allowManagedMcpServersOnly: 'true',
    fastModePerSessionOptIn: 0,
    skipDangerousModePermissionPrompt: {},
    enableAllProjectMcpServers: 'TRUE',
    allowManagedPermissionRulesOnly: null,
    disableSkillShellExecution: false,
  }), 'fixture')
  expect(settings).toEqual({
    allowManagedHooksOnly: false,
    allowManagedMcpServersOnly: true,
    fastModePerSessionOptIn: true,
    skipDangerousModePermissionPrompt: false,
    enableAllProjectMcpServers: false,
    disableSkillShellExecution: false,
  })
  expect(errors).toHaveLength(5)
  expect(formatPrintSettingsErrors(errors)).not.toContain('allowManagedHooksOnly')
})
