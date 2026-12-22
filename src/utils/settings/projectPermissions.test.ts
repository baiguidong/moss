import { expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getOriginalCwd, setOriginalCwd } from '../../bootstrap/state.js'
import {
  getSettingsForSource,
  getSettingsWithErrors,
  parseSettingsFile,
} from './settings.js'
import { resetSettingsCache } from './settingsCache.js'

for (const source of ['projectSettings', 'localSettings'] as const) {
  test(`${source} cannot enable bypass by default`, () => {
    const root = mkdtempSync(join(tmpdir(), 'project-mode-'))
    const previous = process.env.MOSS_CONFIG_DIR
    const cwd = getOriginalCwd()
    try {
      setOriginalCwd(root)
      process.env.MOSS_CONFIG_DIR = root
      mkdirSync(join(root, '.moss'))
      const path = join(root, '.moss', source === 'projectSettings'
        ? 'settings.json'
        : 'settings.local.json')
      const permissions = { defaultMode: 'bypassPermissions', deny: ['Write'] }
      writeFileSync(path, JSON.stringify({ permissions }))
      writeFileSync(join(root, 'settings.json'), JSON.stringify({
        permissions: { defaultMode: 'plan' },
      }))
      resetSettingsCache()
      expect(getSettingsForSource(source)?.permissions).toEqual({ deny: ['Write'] })
      expect(getSettingsWithErrors().settings.permissions).toEqual({
        defaultMode: 'plan',
        deny: ['Write'],
      })
      expect(parseSettingsFile(path).settings?.permissions?.defaultMode)
        .toBe('bypassPermissions')
    } finally {
      setOriginalCwd(cwd)
      if (previous === undefined) delete process.env.MOSS_CONFIG_DIR
      else process.env.MOSS_CONFIG_DIR = previous
      resetSettingsCache()
      rmSync(root, { recursive: true, force: true })
    }
  })
}
