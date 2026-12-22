import { expect, test } from 'bun:test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getManagedFilePath, getManagedSettingsDropInDir } from './managedPath.js'
import { loadManagedFileSettings, updateSettingsForSource } from './settings.js'
import { resetSettingsCache } from './settingsCache.js'

test('unrelated writes preserve rejected MCP entries on disk', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-mcp-settings-'))
  const previous = process.env.MOSS_CONFIG_DIR
  const file = join(root, 'settings.json')
  const raw = { allowedMcpServers: [null, { serverName: 'mixed' }] }
  try {
    process.env.MOSS_CONFIG_DIR = root
    resetSettingsCache()
    await writeFile(file, JSON.stringify(raw))
    expect(updateSettingsForSource('userSettings', { language: 'Gaelic' }).error).toBeNull()
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({ ...raw, language: 'Gaelic' })
  } finally {
    if (previous === undefined) delete process.env.MOSS_CONFIG_DIR
    else process.env.MOSS_CONFIG_DIR = previous
    resetSettingsCache()
    await rm(root, { recursive: true, force: true })
  }
})

test('invalid MCP entries preserve managed policy and an empty allowlist', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-managed-'))
  const file = join(root, 'managed-settings.json')
  const original = JSON.stringify({
    deniedMcpServers: [{ serverName: 'mixed' }, { serverName: 123 }],
    allowedMcpServers: [null],
    permissions: { deny: ['Bash'] },
  })
  const previous = getManagedFilePath.cache.get(undefined)
  try {
    getManagedFilePath.cache.set(undefined, root)
    getManagedSettingsDropInDir.cache.clear?.()
    await writeFile(file, original)
    const { settings, errors } = loadManagedFileSettings()
    expect(settings?.deniedMcpServers).toEqual([{ serverName: 'mixed' }])
    expect(settings?.allowedMcpServers).toEqual([])
    expect(settings?.permissions?.deny).toEqual(['Bash'])
    expect(errors.map(error => error.path).sort()).toEqual([
      'allowedMcpServers[0]',
      'deniedMcpServers[1]',
    ])
    expect(await readFile(file, 'utf8')).toBe(original)
  } finally {
    if (previous === undefined) getManagedFilePath.cache.delete(undefined)
    else getManagedFilePath.cache.set(undefined, previous)
    getManagedSettingsDropInDir.cache.clear?.()
    await rm(root, { recursive: true, force: true })
  }
})
