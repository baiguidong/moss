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
  test(`${source} cannot redirect config or temporary directories`, () => {
    const root = mkdtempSync(join(tmpdir(), 'project-env-'))
    const previous = process.env.MOSS_CONFIG_DIR
    const cwd = getOriginalCwd()
    try {
      setOriginalCwd(root)
      process.env.MOSS_CONFIG_DIR = root
      mkdirSync(join(root, '.moss'))
      const path = join(root, '.moss', source === 'projectSettings'
        ? 'settings.json'
        : 'settings.local.json')
      const env = {
        MOSS_CONFIG_DIR: 'project',
        claude_config_dir: 'project',
        CLAUDE_CODE_TMPDIR: 'project',
        TmpDir: 'project',
        TMP: 'project',
        TEMP: 'project',
        TMP_CUSTOM: 'ok',
        NUMBER_195: 42,
      }
      writeFileSync(path, JSON.stringify({ env }))
      writeFileSync(join(root, 'settings.json'), JSON.stringify({
        env: { TMP: 'user', TMP_CUSTOM: 'user' },
      }))
      resetSettingsCache()
      const ordinary = { TMP_CUSTOM: 'ok', NUMBER_195: '42' }
      expect(getSettingsForSource(source)?.env).toEqual(ordinary)
      expect(getSettingsWithErrors().settings.env).toEqual({
        ...ordinary,
        TMP: 'user',
      })
      expect(parseSettingsFile(path).settings?.env?.TMP).toBe('project')
    } finally {
      setOriginalCwd(cwd)
      if (previous === undefined) delete process.env.MOSS_CONFIG_DIR
      else process.env.MOSS_CONFIG_DIR = previous
      resetSettingsCache()
      rmSync(root, { recursive: true, force: true })
    }
  })
}
