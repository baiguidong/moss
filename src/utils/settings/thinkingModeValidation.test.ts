import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseSettingsFile, updateSettingsForSource } from './settings.js'
import { resetSettingsCache } from './settingsCache.js'

let directory: string
let file: string
let previousDirectory: string | undefined

beforeEach(() => {
  previousDirectory = process.env.MOSS_CONFIG_DIR
  directory = mkdtempSync(join(tmpdir(), 'moss-thinking-settings-'))
  process.env.MOSS_CONFIG_DIR = directory
  file = join(directory, 'settings.json')
  resetSettingsCache()
})

afterEach(() => {
  if (previousDirectory === undefined) delete process.env.MOSS_CONFIG_DIR
  else process.env.MOSS_CONFIG_DIR = previousDirectory
  resetSettingsCache()
  rmSync(directory, { recursive: true, force: true })
})

test('invalid thinking modes keep sibling rules and survive unrelated edits', () => {
  for (const thinkingMode of ['retired', null, 42, [], {}]) {
    const permissions = { deny: ['Write'] }
    const raw = { thinkingMode, permissions }
    writeFileSync(file, JSON.stringify(raw))
    resetSettingsCache()
    const { settings, errors } = parseSettingsFile(file)
    expect(settings).toEqual({ permissions })
    expect(errors).toHaveLength(1)
    expect(errors[0]).toMatchObject({
      path: 'thinkingMode',
      severity: 'warning',
      preserveOnWrite: true,
    })
    const update = { language: 'Gaelic' }
    expect(updateSettingsForSource('userSettings', update).error).toBeNull()
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ ...raw, ...update })
  }
})

test('supported thinking modes remain active', () => {
  for (const thinkingMode of ['enabled', 'adaptive', 'disabled'] as const) {
    writeFileSync(file, JSON.stringify({ thinkingMode }))
    resetSettingsCache()
    expect(parseSettingsFile(file)).toEqual({
      settings: { thinkingMode },
      errors: [],
    })
  }
})
