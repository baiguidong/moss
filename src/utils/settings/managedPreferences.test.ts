import { expect, test } from 'bun:test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseCommandOutputAsSettings } from './mdm/settings.js'
import { formatPrintSettingsErrors } from './printSettingsErrors.js'
import { parseSettingsFile } from './settings.js'
import { resetSettingsCache } from './settingsCache.js'

test('invalid managed preferences do not discard valid policies', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-policy-preferences-'))
  const file = join(root, 'managed-settings.json')
  const valid = { outputStyle: 'concise', permissions: { deny: ['Write'] } }
  const raw = JSON.stringify({ ...valid, language: 7, spinnerTipsEnabled: {} })
  try {
    await writeFile(file, raw)
    expect(parseSettingsFile(file).settings).toBeNull()
    const result = parseSettingsFile(file, 'policySettings')
    expect(result.settings).toEqual(valid)
    expect(result.errors.map(error => error.path).sort()).toEqual(['language', 'spinnerTipsEnabled'])
    const message = formatPrintSettingsErrors(result.errors)
    expect(message).toContain('language')
    expect(message).not.toContain('did not load')
    const device = parseCommandOutputAsSettings(raw, file)
    expect(device.settings).toEqual(valid)
    expect(device.errors).toEqual(result.errors)
    expect(await readFile(file, 'utf8')).toBe(raw)
  } finally {
    resetSettingsCache()
    await rm(root, { recursive: true, force: true })
  }
})
