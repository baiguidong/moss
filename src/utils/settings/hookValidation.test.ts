import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseCommandOutputAsSettings } from './mdm/settings.js'
import { parseSettingsFile, updateSettingsForSource } from './settings.js'
import { resetSettingsCache } from './settingsCache.js'

let directory: string
let file: string
let previousDirectory: string | undefined

beforeEach(() => {
  previousDirectory = process.env.MOSS_CONFIG_DIR
  directory = mkdtempSync(join(tmpdir(), 'moss-hook-settings-'))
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

test('future events do not discard sibling settings, including after a cache reset or a write', () => {
  const matchers = [{ hooks: [{ type: 'command' as const, command: 'echo ok' }] }]
  const raw = { model: 'example', hooks: { FutureEvent: matchers, SessionStart: matchers } }
  const content = JSON.stringify(raw)
  writeFileSync(file, content)
  for (let attempt = 0; attempt < 2; attempt++) {
    const { settings, errors } = parseSettingsFile(file)
    expect(settings).toEqual({ model: 'example', hooks: { SessionStart: matchers } })
    expect(errors).toHaveLength(1)
    expect(errors[0]).toMatchObject({ file, path: 'hooks.FutureEvent', severity: 'warning', preserveOnWrite: true })
    resetSettingsCache()
  }
  expect(readFileSync(file, 'utf8')).toBe(content)
  expect(updateSettingsForSource('userSettings', { language: 'Gaelic' }).error).toBeNull()
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ ...raw, language: 'Gaelic' })
  expect(parseSettingsFile(file).settings?.language).toBe('Gaelic')
})

test('an all-unknown hook map disappears only from the effective settings', () => {
  const content = JSON.stringify({ hooks: { FutureA: [], 'Future\nB': 'unknown', 'Team👩‍💻': [] } })
  writeFileSync(file, content)
  const parsed = parseSettingsFile(file)
  expect(parsed.settings).toEqual({})
  expect(parsed.errors.map(issue => issue.path)).toEqual(['hooks.FutureA', 'hooks.Future␤B', 'hooks.Team👩‍💻'])
  expect(parsed).toEqual(parseCommandOutputAsSettings(content, file))
  expect(readFileSync(file, 'utf8')).toBe(content)
})

test('an unsupported configuration containing a guard remains invalid', () => {
  const content = JSON.stringify({ hooks: { FutureEvent: { PermissionRequest: 'invalid' } } })
  writeFileSync(file, content)
  const parsed = parseSettingsFile(file)
  expect(parsed.settings).toBeNull()
  expect(parsed.errors.some(error => error.severity !== 'warning')).toBe(true)
})

test('an explicit settings replacement still removes omitted events', () => {
  writeFileSync(file, JSON.stringify({ hooks: { FutureEvent: [] } }))
  expect(updateSettingsForSource('userSettings', { language: 'Gaelic' }, { replace: true }).error).toBeNull()
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ language: 'Gaelic' })
})
